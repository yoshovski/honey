import './redesign.css'
import { address, button, esc, i, primary, t } from './shared'
import { destinationForm, readDestination } from './editor'
import { addLinkForm, linkWorkspace, newPrivateLink, readAddLinkForm, syncAddLinkForm } from './add-link'
import { categoryName } from './categories'
import { applyPreference } from './preferences'
import { onThemeChange } from '../More/Settings/events'
import { linkUrl } from '../../../lib/catalog-options.mjs'
import { legacyReviewCategory, resolveReviewProject } from '../../../lib/review-taxonomy.mjs'
import showAvailability from '../../Utils/PingService'
import { loadConfigForLang, restartSession } from '../../Utils/Config'
import { appMark, buildPortalState, detectPastedUrl, portalBrand, searchCatalog } from './model'
import { renderDirectory } from './review-directory'
import { hasAiContent, renderReviewAI } from './review-ai'
import { renderModeNavigation, readWorkSet } from './review-modes'
import { reviewSearch, reviewTools } from './review-ui'
import { renderServiceSheet, selectServiceEnvironment } from './review-service'
import { renderReviewHome } from './review-home'
import { migratePersonalPins, openGroupEditor, setPersonalPin, submitGroupEditor } from './review-group-editor'

import {
  renderArchiveList,
  renderNodeList,
  renderPreferencesSheet,
  renderRepoInventory,
  renderShareSheet,
  renderSingleNode,
} from './sheets'

import './library-dark.css'
import './library-shell.css'


let cachedDisplayTransition
function canTransitionDisplay() {
  if (cachedDisplayTransition !== undefined) return cachedDisplayTransition
  if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
    return false
  }
  const probe = document.createElement('div')
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;'
  document.body.appendChild(probe)
  getComputedStyle(probe).display
  probe.style.display = 'none'
  cachedDisplayTransition = getComputedStyle(probe).display === 'block'
  probe.remove()
  return cachedDisplayTransition
}

function supportsTopLayerExit() {
  return Boolean(window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay())
}

function retainFormChoices(form, updatedForm, selector) {
  const allowed = new Set([...updatedForm.querySelectorAll(selector)].map(control => control.value))
  for (const control of form.querySelectorAll(selector)) {
    if (!allowed.has(control.value)) (control.closest('.check') || control).remove()
  }
}

export default class Library {
  constructor(config) {
    this.config = config
    this.page = document.querySelector('.page[p="services"]')
    document.body.classList.add('honey-library')

    this.design = 'home'
    this.combined = true
    document.body.classList.add('rv-active')

    this.scope = 'home'
    this.project = ''
    this.category = ''
    this.query = ''
    this.initialRoute = true

    this.page.innerHTML = `<header class="yc-library-header">
      <a class="yc-library-brand" href="/" data-mode-link><img alt=""><span></span></a>
      <div class="yc-library-nav"></div>
      <div class="yc-library-search"></div>
      <div class="yc-library-tools"></div>
    </header><div class="yc-mount"></div>`
    this.header = this.page.querySelector('.yc-library-header')
    this.mount = this.page.querySelector('.yc-mount')
    this.headerMarkup = {}
    this.topControlsEl = document.getElementById('top-controls')

    this.dialog = document.createElement('dialog')
    this.dialog.className = 'yc-dialog'
    this.dialog.setAttribute('closedby', 'any')
    this.dialog.setAttribute('aria-labelledby', 'yc-dialog-title')
    document.body.append(this.dialog)

    this.notice = document.createElement('div')
    this.notice.className = 'yc-toast'
    this.notice.setAttribute('role', 'status')
    this.notice.setAttribute('aria-live', 'polite')
    document.body.append(this.notice)

    for (const option of document.querySelectorAll('#lang-select option')) {
      option.textContent = option.value.toUpperCase()
    }

    this.bindLightDismissFallback(this.dialog, () => this.close())
    this.handleEvents()
  }

  bindLightDismissFallback(dlg, onClose) {
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      dlg.addEventListener('click', (event) => {
        if (event.target !== dlg) return
        const rect = dlg.getBoundingClientRect()
        const inside =
          rect.top <= event.clientY &&
          event.clientY <= rect.top + rect.height &&
          rect.left <= event.clientX &&
          event.clientX <= rect.left + rect.width
        if (!inside) onClose()
      })
    }
  }

  async closeTopLayerElement(dlg) {
    if (!dlg.open) return
    if (!supportsTopLayerExit()) {
      dlg.setAttribute('data-closing', '')
      const animations = dlg.getAnimations({ subtree: true })
      if (animations.length > 0) {
        await Promise.race([
          Promise.allSettled(animations.map((a) => a.finished)),
          new Promise((r) => setTimeout(r, 240)),
        ])
      }
      dlg.removeAttribute('data-closing')
    }
    if (dlg.open) dlg.close()
  }

  get cfg() {
    return this.config.config
  }
  get admin() {
    return Boolean(this.cfg.library?.manage)
  }
  get locale() {
    return window.i18n?.lang || 'en'
  }
  get pinKey() {
    return 'honey.library.pins.' + (this.cfg.user?.email || 'anonymous')
  }

  get workSetKey() {
    return 'honey.library.working-set.' + (this.cfg.user?.email || 'guest')
  }

  reloadCatalog(background = false) {
    // Share, pin and background reads use the same queue so an older response cannot replace a newer catalog.
    const read = async () => {
      const current = this.cfg
      const locale = this.locale
      let next
      try {
        next = await loadConfigForLang(locale)
      } catch (error) {
        if (error.status === 401 || error.status === 403) {
          restartSession()
          return
        }
        throw Error(t('Reload Honey to see the latest catalog.', 'Ricarica Honey per aggiornare il catalogo.'))
      }
      // Changing language can replace the app-wide configuration independently.
      if (locale !== this.locale || current !== this.cfg) return
      if (next.user?.email !== current.user?.email || JSON.stringify(next.user?.roles) !== JSON.stringify(current.user?.roles) ||
          current.library?.manage !== next.library?.manage || !next.library?.portal?.enabled) {
        restartSession()
        return
      }
      if (background && JSON.stringify(current) === JSON.stringify(next)) return
      this.config.config = next
      this.refresh(background)
    }
    const pending = (this.catalogReads || Promise.resolve()).then(read)
    this.catalogReads = pending.catch(() => {})
    return pending
  }

  refreshOpenSheet(previous, previousGroup) {
    const form = this.dialog.querySelector('form')
    if (this.dialog.querySelector('.service-inspector') && this.groups.has(this.activeGroup)) {
      this.inspect(this.activeGroup, this.activeEnvironment)
      return
    }
    if (this.dialog.querySelector('.ws-preferences')) return
    if (form && this.admin) {
      if (form.matches('.add-link-form')) {
        const template = document.createElement('template')
        template.innerHTML = addLinkForm(this, '')
        for (const select of form.querySelectorAll('select')) {
          retainFormChoices(form, template.content, 'select[name="' + select.name + '"] option')
        }
        syncAddLinkForm(this, form)
        return
      }
      if (form.matches('.group-metadata-form') && this.groups.has(form.dataset.group)) return
      const sharing = form.matches('.share-form')
      const row = this.cfg.services.find(item => item.id === (sharing ? this.sharing : this.editing)?.id)
      if (row && form.matches('.lib-editor')) {
        const allowedRoles = new Set((this.cfg.library.audiences || []).map(role => role.role))
        for (const input of form.querySelectorAll('input[name="audiences"]')) {
          if (!allowedRoles.has(input.value)) input.closest('label').remove()
        }
        if (!sharing) {
          const template = document.createElement('template')
          template.innerHTML = destinationForm(this, row, row.group)
          for (const selector of ['#honey-groups option', 'select[name="node"] option', 'input[name="projects"]']) {
            retainFormChoices(form, template.content, selector)
          }
          if (previousGroup && !this.groups.has(previousGroup)) {
            form.elements.group.value = ''
            this.syncAppFields(form)
          }
        }
        return
      }
    } else if (!this.dialog.querySelector('.service-inspector') &&
        JSON.stringify([previous.services, previous.gear, previous.library.archived]) ===
        JSON.stringify([this.cfg.services, this.cfg.gear, this.cfg.library.archived])) return

    // Discard the old sheet immediately when its source record or inventory is no longer current.
    this.dialog.close()
    this.dialog.replaceChildren()
    this.editing = this.sharing = null
    this.activeGroup = ''
    this.dirty = false
    this.syncUrl()
  }

  refresh(preserveSearchFocus = false) {
    // Language changes and explicit saves also replace the whole configuration.
    const previous = this.renderedCatalog
    const sheetChanged = this.dialog.open && previous && previous !== this.cfg
    const groupField = sheetChanged && this.dialog.querySelector('input[name="group"]')
    const enteredGroup = groupField && this.resolveGroupField(groupField.value)
    const previousGroup = enteredGroup && this.groups.has(enteredGroup) ? enteredGroup : null
    this.renderedCatalog = this.cfg
    this.groups = new Map()
    for (const row of this.cfg.services || []) {
      if (!this.groups.has(row.group)) this.groups.set(row.group, [])
      this.groups.get(row.group).push(row)
    }
    this.projects = Object.assign(Object.create(null), ...(this.cfg.services || []).map((r) => r.projectInfo || {}))

    const profile = this.cfg.library.pinProfile || this.cfg.user?.roles?.[0]
    const defaults = (this.cfg.services || [])
      .filter((r) => r.pinOrder?.[profile])
      .sort((a, b) => a.pinOrder[profile] - b.pinOrder[profile])
      .map((r) => r.id)

    this.pins = defaults
    if (Array.isArray(this.cfg.library.personalPins)) {
      this.pins = this.cfg.library.personalPins.map(name => {
        const rows = this.groups.get(name) || []
        return rows.find(row => defaults.includes(row.id))?.id || primary(rows)?.id || rows[0]?.id
      }).filter(Boolean)
    }

    if (this.initialRoute) {
      this.initialRoute = false
      this.readRoute()
      if (this.cfg.user) migratePersonalPins(this).catch(err => this.error(err))
      return
    }

    this.render(preserveSearchFocus)
    if (this.dialog.open && this.dialog.querySelector('.ws-preferences')) {
      this.settings()
    } else if (sheetChanged) this.refreshOpenSheet(previous, previousGroup)
  }

  readRoute(focusHeading = false) {
    const params = new URLSearchParams(location.search)
    const mode = params.get('mode')
    this.design = ['directory', 'ai'].includes(mode) ? mode : 'home'
    this.scope = 'home'
    this.project = ''
    this.category = ''
    this.query = params.get('q') || ''
    const proj = params.get('project')
    const scope = params.get('scope') || (params.get('view') === 'library' ? 'all' : '')
    const cat = params.get('category')
    let app = params.get('app')
    const state = buildPortalState(this.cfg, this.pins, this.locale, 'self', true)
    if (this.design !== 'ai') this.project = resolveReviewProject(state.projects, proj)?.name || ''
    if (!this.project && this.design !== 'ai') {
      if (['home', 'all', 'pins'].includes(scope) || (this.design === 'directory' && scope === 'external')) {
        this.scope = scope === 'all' && this.design === 'home' && !state.isAdminView ? 'home' : scope
      }
      if (this.design === 'directory' && state.categories.some(category => category.key === cat)) this.category = cat
      const previousCategory = proj && legacyReviewCategory(proj, this.cfg.library.portal)
      if (previousCategory && Object.hasOwn(this.projects, proj) && state.categories.some(category => category.key === previousCategory)) {
        this.design = 'directory'
        this.category = previousCategory
        if (!app && this.groups.has(proj)) app = proj
      }
    }
    this.render()
    this.syncUrl()
    if (app && this.groups.has(app)) this.inspect(app, params.get('env'))
    if (focusHeading && !this.dialog.open) {
      this.page.scrollTo({ top: 0 })
      this.focusView()
      this.animateView()
    }
  }

  syncUrl(appParam = '', environment = null) {
    const url = new URL(location.href)
    const pairs = [
      ['mode', this.design === 'home' ? '' : this.design],
      ['project', this.project],
      ['scope', !this.project && this.scope !== 'home' ? this.scope : ''],
      ['category', !this.project ? this.category : ''],
      ['app', appParam],
    ]
    // An inbound search bookmark can start a search. Subsequent search and capture drafts stay in memory.
    for (const obsolete of ['q', 'design', 'preview', 'view', 'sort']) url.searchParams.delete(obsolete)
    for (const [k, v] of pairs) {
      if (v) url.searchParams.set(k, v)
      else url.searchParams.delete(k)
    }
    if (appParam && environment != null) url.searchParams.set('env', environment)
    else url.searchParams.delete('env')
    history.replaceState(null, '', url)
  }

  focusView() {
    this.mount.querySelector('#yc-view-heading')?.focus({ preventScroll: true })
  }

  animateView() {
    if (!this.config.get('animations') || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    this.mount.firstElementChild?.animate?.(
      [{ opacity: .48, transform: 'translateY(7px)' }, { opacity: 1, transform: 'translateY(0)' }],
      { duration: 230, easing: 'cubic-bezier(.2,.7,.25,1)' },
    )
  }

  withTransition(updateFn, focusHeading = false) {
    updateFn()
    if (focusHeading) this.focusView()
    this.animateView()
  }

  searchInput() {
    return this.page.querySelector('[data-search-input]')
  }

  renderHeader() {
    const { name, icon } = portalBrand(this)
    const brand = this.header.querySelector('.yc-library-brand')
    if (brand.firstElementChild.getAttribute('src') !== icon) brand.firstElementChild.src = icon
    if (brand.lastElementChild.textContent !== name) brand.lastElementChild.textContent = name

    const nav = renderModeNavigation(this)
    if (nav !== this.headerMarkup.nav) {
      this.header.querySelector('.yc-library-nav').innerHTML = nav
      this.headerMarkup.nav = nav
    }

    const search = this.header.querySelector('.yc-library-search')
    const editingHome = this.design === 'home' && !this.project &&
      (this.scope === 'pins' || (this.admin && this.scope === 'all'))
    const placeholder = {
      home: 'Find an app or workspace',
      directory: this.scope === 'external' ? 'Find an external website' : 'Find a service or destination',
      ai: 'Search AI tools and providers',
    }[this.design]
    if (editingHome) {
      search.replaceChildren()
    } else {
      if (!search.firstElementChild) search.innerHTML = reviewSearch(this, placeholder)
      const input = search.querySelector('input')
      input.placeholder = placeholder
      input.setAttribute('aria-label', placeholder)
      if (input.value !== this.query) input.value = this.query
      search.querySelector('.rv-clear').hidden = !this.query
      search.querySelector('kbd').hidden = Boolean(this.query)
    }

    const tools = reviewTools(this)
    if (tools !== this.headerMarkup.tools) {
      this.header.querySelector('.yc-library-tools').innerHTML = tools
      this.headerMarkup.tools = tools
    }
    const slot = this.header.querySelector('[data-top-controls-slot]')
    if (this.topControlsEl && this.topControlsEl.parentElement !== slot) slot.appendChild(this.topControlsEl)
  }

  render(preserveSearchFocus = false) {
    this.state = buildPortalState(this.cfg, this.pins, this.locale, 'self', true)
    this.workSet = readWorkSet(this)
    if ((this.project && !resolveReviewProject(this.state.projects, this.project)) ||
        (this.category && !this.state.categories.some(item => item.key === this.category))) {
      this.project = ''
      this.category = ''
      this.syncUrl()
    }
    if (this.design === 'ai' && !hasAiContent(this.state)) {
      this.design = 'home'
      this.query = ''
      this.syncUrl()
    }
    const searchResult = searchCatalog(this.state, this.query)

    let selStart = null
    let selEnd = null
    if (preserveSearchFocus) {
      const activeInput = this.searchInput()
      if (activeInput && document.activeElement === activeInput) {
        selStart = activeInput.selectionStart
        selEnd = activeInput.selectionEnd
      }
    }

    document.body.dataset.ycDesign = this.design
    this.mount.innerHTML = this.design === 'home' ? renderReviewHome(this, searchResult)
      : this.design === 'ai' ? renderReviewAI(this, this.state, searchResult) : renderDirectory(this, this.state, searchResult)
    this.renderHeader()
    const modeName = this.project || {home: 'Home', ai: 'AI', directory: 'Directory'}[this.design]
    document.title = modeName + ' · ' + (this.cfg.ui?.name || 'Honey')

    if (preserveSearchFocus && selStart !== null) {
      const nextInput = this.searchInput()
      if (nextInput) {
        nextInput.focus({ preventScroll: true })
        try {
          nextInput.setSelectionRange(selStart, selEnd)
        } catch {}
      }
    }

    if (this.config.get('ping_dots')) {
      for (const a of this.mount.querySelectorAll('a[data-health-url]')) showAvailability(a, a.dataset.healthUrl)
    }
  }

  openSheet(title, bodyHtml, markHtml = '') {
    this.dialog.innerHTML =
      '<div class="yc-sheet">' +
      '<header class="yc-sheet-top">' +
      '<div class="yc-sheet-heading">' +
      markHtml +
      '<h2 id="yc-dialog-title">' +
      esc(title) +
      '</h2></div>' +
      button('close', i('close'), 'yc-close-btn', '', t('Close', 'Chiudi')) +
      '</header>' +
      '<div class="yc-sheet-content">' +
      bodyHtml +
      '</div></div>'
    if (!this.dialog.open) this.dialog.showModal()
    this.dialog.scrollTop = 0
  }

  async close() {
    this.dirty = false
    await this.closeTopLayerElement(this.dialog)
    this.syncUrl('')
  }

  inspect(groupName, preferredEnvironment) {
    const item = this.state.groupMap.get(groupName)
    if (!item) return
    this.activeGroup = groupName
    this.activeEnvironment = selectServiceEnvironment(item, preferredEnvironment)
    this.syncUrl(groupName, this.activeEnvironment)
    const body = renderServiceSheet(this, item, this.state, this.activeEnvironment)
    this.openSheet(item.displayName || item.name, body, appMark(item.first, 'sm'))
  }

  updateWorkSet(action, groupName) {
    if (!this.state.isAdminView || !this.state.groupMap.has(groupName)) return
    const names = new Set(readWorkSet(this))
    if (action === 'work-add') names.add(groupName)
    else names.delete(groupName)
    this.workSet = [...names]
    try { localStorage.setItem(this.workSetKey, JSON.stringify(this.workSet)) } catch {}
    this.render()
    if (this.dialog.open) {
      this.inspect(this.activeGroup, this.activeEnvironment)
    }
    const root = this.dialog.open ? this.dialog : this.mount
    const next = [...root.querySelectorAll('[data-action^="work-"]')].find(el => el.dataset.value === groupName)
    const focusTarget = next || root.querySelector('#yc-view-heading')
    focusTarget?.focus({preventScroll:true})
    const name = this.state.groupMap.get(groupName).displayName || groupName
    this.toast(name + (action === 'work-add' ? ' added to your working set' : ' removed from your working set'))
  }

  settings() {
    this.dirty = false
    this.openSheet(t('Settings', 'Impostazioni'), renderPreferencesSheet(this.config, this.state))
  }

  share(row) {
    if (!this.admin || !row) return
    this.sharing = row
    this.dirty = false
    this.openSheet(t('Share Link', 'Condividi link'), renderShareSheet(row, this.cfg.library.audiences || []))
  }

  linkDefaults(form) {
    if (!form) return
    const people = form.elements.people?.value.trim() || ''
    const audiences = [...form.querySelectorAll('[name=audiences]:checked')].map(el =>
      this.cfg.library.audiences?.find(audience => audience.role === el.value)?.label || el.value,
    )
    const visibility =
      audiences.length || people
        ? [t('Shared with', 'Condiviso con'), ...audiences].join(' ')
        : t('Private (only you)', 'Privato (solo tu)')
    const category = categoryName(form.elements.cat?.value || 'Unsorted')
    const info = form.querySelector('[data-defaults]')
    if (info) info.textContent = `${visibility} · ${category}`
  }

  syncAppFields(form) {
    if (!form?.elements?.group) return
    const group = this.resolveGroupField(form.elements.group.value)
    const base = this.groups.get(group)?.[0]
    const wasInherited = form.elements.description.readOnly
    const inherit = Boolean(base && this.editing?.group !== group)
    form.elements.description.readOnly = inherit
    // In the combined design, a service's category is edited once in Edit app.
    form.elements.cat.disabled = Boolean(base)
    if (inherit && !wasInherited) {
      form.dataset.draftDescription = form.elements.description.value
      form.dataset.draftCategory = form.elements.cat.value
    } else if (!base && wasInherited) {
      form.elements.description.value = form.dataset.draftDescription || ''
      form.elements.cat.value = form.dataset.draftCategory || 'Unsorted'
    }
    if (base) {
      form.elements.description.value = base.desc
      form.elements.cat.value = this.state.groupMap.get(group)?.category || base.cat
    }
  }

  groupFieldValue(key) {
    const item = this.state.groupMap.get(key)
    if (!item || item.name === item.displayName) return key
    const ambiguous = this.groups.has(item.displayName) ||
      [...this.state.groupMap.values()].some(other => other.name !== key && other.displayName === item.displayName)
    return ambiguous ? item.displayName + ' (' + key + ')' : item.displayName
  }

  resolveGroupField(raw) {
    const group = raw.trim()
    if (this.groups.has(group)) return group
    return [...this.groups.keys()].find(key => this.groupFieldValue(key) === group) || group
  }

  form(row, group = '') {
    if (!this.admin) return
    this.editing = row
    this.formGroup = group || row?.group || ''
    this.dirty = false
    const capture = !row
    const pasted = capture ? detectPastedUrl(this.query) : ''
    this.openSheet(
      row ? t('Edit link', 'Modifica link') : t('Add link', 'Aggiungi link'),
      capture ? addLinkForm(this, this.formGroup, pasted || '') : destinationForm(this, row, this.formGroup),
    )
    const formEl = this.dialog.querySelector('form')
    this.originalLinkFields = null
    if (capture) syncAddLinkForm(this, formEl)
    else {
      this.syncAppFields(formEl)
      this.linkDefaults(formEl)
      if (row) this.originalLinkFields = readDestination(formEl, row)
    }
    formEl?.querySelector('input[name="href"]')?.focus({ preventScroll: true })
  }

  toast(message) {
    this.notice.textContent = message
    this.notice.classList.add('is-visible')
    clearTimeout(this.noticeTimer)
    this.noticeTimer = setTimeout(() => {
      this.notice.classList.remove('is-visible')
      this.notice.textContent = ''
    }, 2800)
  }

  async save(body) {
    const res = await fetch('/api/library/destination', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!res.ok) throw Error(await res.text())
    const { id } = await res.json()
    await this.reloadCatalog()
    this.catalogUpdates?.postMessage('saved')
    this.dirty = false

    if (body.action === 'archive' || body.action === 'restore') {
      this.openSheet(t('Archived', 'Archiviati'), renderArchiveList(this.state.archived))
      this.toast(body.action === 'archive' ? t('Archived', 'Archiviato') : t('Restored', 'Ripristinato'))
      return id
    }
    if (body.action === 'visibility') {
      await this.close()
      this.toast(t('Sharing saved', 'Condivisione salvata'))
      return id
    }
    await this.close()
    if (!body.id || body.action === 'edit-fields') {
      const saved = this.cfg.services.find((r) => r.id === id)
      if (saved) {
        const environment = body.id && this.activeGroup === saved.group ? this.activeEnvironment : saved.env || ''
        this.inspect(saved.group, environment)
        if (!body.id) {
          const entry = [...this.dialog.querySelectorAll('[data-service-row]')].find(el => el.dataset.serviceRow === id)
          const share = entry?.querySelector('[data-action="share"]')
          const menu = share?.closest('details')
          if (menu) menu.open = true
          share?.focus({ preventScroll: true })
        }
      }
    }
    const created = t('Link added privately', 'Link aggiunto privatamente')
    this.toast(!body.id ? created : t('Saved', 'Salvato'))
    return id
  }

  async quickSaveBareUrl(rawHref) {
    const parsed = linkUrl(rawHref)
    this.formGroup = ''
    this.query = ''
    if (this.pendingCapture === parsed.href) return
    this.pendingCapture = parsed.href
    try { return await this.save(newPrivateLink(parsed.href, '', '', linkWorkspace(this))) }
    finally { this.pendingCapture = '' }
  }

  async act(el) {
    const { action, value } = el.dataset
    if (action === 'scope') {
      this.scope = this.design === 'home' && value === 'all' && !this.state.isAdminView ? 'home' : value || 'home'
      this.project = ''
      this.category = ''
      this.query = ''
      this.syncUrl()
      this.withTransition(() => this.render(), true)
      this.page.scrollTo({ top: 0 })
    } else if (action === 'project') {
      this.project = value
      this.category = ''
      this.query = ''
      if (this.dialog.open) await this.close()
      this.syncUrl()
      this.withTransition(() => this.render(), true)
      this.page.scrollTo({ top: 0 })
    } else if (action === 'cat') {
      this.query = ''
      this.category = value
      this.project = ''
      this.scope = 'all'
      this.syncUrl()
      this.render()
    } else if (action === 'inspect' || action === 'details') {
      this.inspect(value, el.dataset.env)
    } else if (action === 'service-env') {
      this.inspect(this.activeGroup, value)
      const selected = [...this.dialog.querySelectorAll('[data-action="service-env"]')].find(option => option.dataset.value === this.activeEnvironment)
      selected?.focus({preventScroll:true})
    } else if (action === 'work-add' || action === 'work-remove') {
      this.updateWorkSet(action, value)
    } else if (action === 'clear-search') {
      this.query = ''
      this.syncUrl()
      this.render()
      this.searchInput()?.focus()
    } else if (action === 'quick-save-url') {
      await this.quickSaveBareUrl(value)
    } else if (action === 'close') {
      await this.close()
    } else if (action === 'new' || action === 'add-related') {
      this.form(null, value || '')
    } else if (action === 'share') {
      const row = this.cfg.services.find((r) => r.id === value)
      this.share(row)
    } else if (action === 'edit') {
      const row = this.cfg.services.find((r) => r.id === value)
      this.form(row)
    } else if (action === 'ask-archive') {
      const wrap = el.closest('.yc-archive-wrap')
      el.hidden = true
      const confirmBox = wrap?.querySelector('.yc-archive-confirm')
      if (confirmBox) confirmBox.hidden = false
    } else if (action === 'cancel-archive') {
      const wrap = el.closest('.yc-archive-wrap')
      const askBtn = wrap?.querySelector('[data-action="ask-archive"]')
      const confirmBox = wrap?.querySelector('.yc-archive-confirm')
      if (confirmBox) confirmBox.hidden = true
      if (askBtn) askBtn.hidden = false
    } else if (action === 'archive' || action === 'restore') {
      const row =
        action === 'archive'
          ? this.editing
          : (this.cfg.library?.archived || []).find((r) => r.id === value)
      if (!row) return
      await this.save({ action, id: row.id, revision: row.revision || 0 })
    } else if (action === 'copy') {
      const row = this.cfg.services.find((r) => r.id === value)
      if (!row) return
      try {
        await navigator.clipboard.writeText(row.href)
        this.toast(`${t('Copied', 'Copiato')} ${row.href}`)
      } catch {
        this.openSheet(
          t('Copy Address', 'Copia indirizzo'),
          '<input readonly class="yc-input" value="' + esc(row.href) + '">',
        )
        this.dialog.querySelector('input')?.select()
      }
    } else if (action === 'edit-group' && this.state.isAdminView) {
      openGroupEditor(this, value)
    } else if (this.cfg.user && ['pin', 'home-pin', 'home-unpin'].includes(action)) {
      if (el.disabled) return
      el.disabled = true
      try {
        const pinned = action === 'pin' ? !this.cfg.library.personalPins.includes(value) : action === 'home-pin'
        await setPersonalPin(this, value, pinned)
      } finally {
        el.disabled = false
      }
    } else if (this.admin && action === 'nodes') {
      this.openSheet(t('Servers', 'Server'), renderNodeList(this.state.nodes, this.state.snapshot))
    } else if (this.admin && action === 'node') {
      const node = this.state.nodes.find((n) => n.name === value)
      if (!node) return
      this.openSheet(node.name, renderSingleNode(node, this.state.snapshot))
    } else if (this.admin && action === 'repos') {
      this.openSheet('GitHub', renderRepoInventory(this, this.state.repos))
    } else if (this.admin && action === 'archive-list') {
      this.openSheet(t('Archived', 'Archiviati'), renderArchiveList(this.state.archived))
    }
  }

  handleEvents() {
    window.addEventListener('storage', event => {
      if (!this.admin || event.key !== this.workSetKey) return
      this.render(true)
      if (this.dialog.open && this.dialog.querySelector('[data-action^="work-"]')) {
        this.inspect(this.activeGroup, this.activeEnvironment)
      }
    })
    const refreshCatalog = () => {
      clearTimeout(this.catalogRefreshTimer)
      this.catalogRefreshTimer = setTimeout(() => this.reloadCatalog(true).catch(err => this.error(err)), 0)
    }
    if ('BroadcastChannel' in window) {
      this.catalogUpdates = new BroadcastChannel('honey.library.catalog')
      this.catalogUpdates.onmessage = refreshCatalog
    }
    window.addEventListener('pageshow', event => { if (event.persisted) refreshCatalog() })
    window.addEventListener('popstate', () => {
      if (this.dialog.open) {
        this.dialog.replaceChildren()
        this.dialog.close()
      }
      this.readRoute(true)
    })
    this.page.addEventListener('click', event => {
      const link = event.target.closest('a[data-mode-link]')
      if (!link || event.defaultPrevented || event.button !== 0 ||
          event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      if (link.getAttribute('aria-current') === 'page') return
      history.pushState(null, '', link.href)
      this.readRoute(true)
    })
    this.dialog.addEventListener('close', () => {
      if (this.dialog.open) return
      const hadSheet = this.dialog.hasChildNodes()
      this.dialog.replaceChildren()
      this.editing = this.sharing = null
      this.formGroup = ''
      this.originalLinkFields = null
      if (hadSheet) this.syncUrl()
    })
    const returningToLibrary = () => {
      if (!this.initialRoute && document.visibilityState === 'visible') refreshCatalog()
    }
    window.addEventListener('focus', returningToLibrary)
    document.addEventListener('visibilitychange', returningToLibrary)
    for (const root of [this.page, this.dialog]) {
      root.addEventListener('click', (e) => {
        const el = e.target.closest('[data-action]')
        if (!el) return
        this.act(el).catch((err) => this.error(err))
      })
    }

    this.page.addEventListener('input', (e) => {
      if (e.target.matches('[data-search-input]')) {
        this.query = e.target.value
        this.render(true)
      }
    })

    // Pressing Enter inside search when a URL is pasted saves it privately immediately
    this.page.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.matches('[data-search-input]')) {
        if (this.design === 'home' && !this.project && ['all', 'pins'].includes(this.scope)) {
          e.preventDefault()
          this.mount.querySelector('[data-action^="work-"], [data-action="pin"], [data-action^="home-pin"], [data-action="home-unpin"]')?.focus()
          return
        }
        const pasted = this.admin ? detectPastedUrl(e.target.value) : null
        if (pasted) {
          e.preventDefault()
          this.quickSaveBareUrl(pasted).catch((err) => this.error(err))
        } else if (this.query.trim()) {
          this.mount.querySelector('.rv-results li a, .rv-results li button, .rv-results .rv-project')?.focus()
        }
      }
    })

    this.dialog.addEventListener('input', (e) => {
      if (!e.target.form) return
      this.dirty = true
      if (e.target.form.matches('.add-link-form')) {
        syncAddLinkForm(this, e.target.form, e.target.name)
        return
      }
      if (e.target.name === 'href') {
        const hint = e.target.form.querySelector('[data-duplicate]')
        let href = ''
        try {
          href = linkUrl(e.target.value).href
        } catch {}
        if (e.target.form.elements.name) {
          e.target.form.elements.name.placeholder = href
            ? new URL(href).host
            : t('Leave blank to use domain name', 'Lascia vuoto per usare il dominio')
        }
        const same =
          href &&
          (this.cfg.services || []).find(
            (r) => r.id !== this.editing?.id && address(r.href)?.href === href,
          )
        if (hint) {
          hint.textContent = same ? `${t('Already in', 'Già in')} ${same.group}` : ''
        }
      }
      if (e.target.name === 'group') {
        this.syncAppFields(e.target.form)
        this.linkDefaults(e.target.form)
      }
    })

    this.dialog.addEventListener('change', (e) => {
      if (e.target.matches('[data-preference]')) {
        applyPreference(this.config, e.target)
        onThemeChange(this.config)
        return
      }
      if (e.target.form?.matches('.add-link-form')) {
        syncAddLinkForm(this, e.target.form, e.target.name)
        return
      }
      if (e.target.form?.matches('.lib-editor') && e.target.form.querySelector('[data-defaults]')) {
        this.linkDefaults(e.target.form)
      }
    })

    this.dialog.addEventListener('submit', async (e) => {
      e.preventDefault()
      const form = e.target
      const submitBtn = form.querySelector('[type="submit"]')
      if (submitBtn) submitBtn.disabled = true
      try {
        if (form.matches('.add-link-form')) {
          await this.save(readAddLinkForm(form))
        } else if (form.matches('.group-metadata-form')) {
          await submitGroupEditor(this, form)
        } else if (form.classList.contains('share-form')) {
          const data = new FormData(form)
          const row = this.sharing
          await this.save({
            action: 'visibility',
            id: row.id,
            revision: row.revision || 0,
            audiences: data.getAll('audiences'),
            people: String(data.get('people') || '')
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
          })
        } else {
          const body = readDestination(form, this.editing)
          if (this.editing && this.originalLinkFields) {
            body.changedFields = Object.keys(body).filter(key => JSON.stringify(body[key]) !== JSON.stringify(this.originalLinkFields[key]))
            body.action = 'edit-fields'
          }
          body.group = this.resolveGroupField(body.group || '')
          if (this.editing?.autoGroup && !body.group) body.keepGroup = true
          await this.save(body)
        }
      } catch (err) {
        this.error(err)
      } finally {
        if (submitBtn) submitBtn.disabled = false
      }
    })

    this.dialog.addEventListener('cancel', (e) => {
      e.preventDefault()
      this.close()
    })

    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        this.searchInput()?.focus()
        return
      }
      if (
        e.key === '/' &&
        !this.dialog.open &&
        !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName || '')
      ) {
        e.preventDefault()
        this.searchInput()?.focus()
      }
      if (e.key === 'Escape' && document.activeElement?.matches('[data-search-input]') && this.query) {
        e.preventDefault()
        this.query = ''
        this.syncUrl()
        this.render()
        this.searchInput()?.focus()
      }
    })
  }

  error(err) {
    const alertEl = (this.dialog.open && this.dialog.querySelector('[role="alert"]')) || null
    if (alertEl) alertEl.textContent = err.message
    else this.toast(err.message)
  }
}
