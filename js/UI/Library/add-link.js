import './add-link.css'
import { linkUrl } from '../../../lib/catalog-options.mjs'
import { resolveReviewProject } from '../../../lib/review-taxonomy.mjs'
import { esc, i, button } from './shared'

// Generate a label from the address already entered. Query parameters and fragments never become labels.
export function inferredLinkName(url) {
  const parts = url.pathname.split('/').filter(Boolean)
  const host = url.host.replace(/^www\./i, '')
  if (url.hostname.toLowerCase() === 'github.com' && parts.length === 2) {
    return (parts[0] + '/' + parts[1].replace(/\.git$/i, '')).slice(0, 90)
  }
  let leaf
  try { leaf = decodeURIComponent(parts.at(-1) || '') } catch { return host }
  if (/^[A-Z][A-Z0-9_]{0,16}-\d+$/.test(leaf)) return leaf
  leaf = leaf.replace(/\.(?:html?|md|pdf|docx?|xlsx?|pptx?)$/i, '').trim()
  if (!leaf || !/^[\p{L}\d _-]{2,72}$/u.test(leaf) || !/\p{L}/u.test(leaf) ||
      /^(?:home|index|login|auth|view|edit|open|share|[a-f\d]{12,})$/i.test(leaf) ||
      /[a-z\d]{30,}/i.test(leaf) || /^[a-f\d]{8}-[a-f\d]{4}-/i.test(leaf)) return host
  const title = leaf.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim()
  return title.charAt(0).toUpperCase() + title.slice(1)
}

function workspaces(lib) {
  return lib.state.projects.flatMap(project => [
    { key:project.sourceName, label:project.name },
    ...(project.children || []).map(child => ({ key:child.sourceName, label:project.name + ' / ' + child.label })),
  ])
}

export function linkWorkspace(lib, group = '') {
  const current = resolveReviewProject(lib.state.projects, lib.project)?.sourceName
  if (current) return current
  const item = lib.state.groupMap.get(group)
  if (!item) return ''
  const memberships = new Set(item.rows.flatMap(row => row.projects || []))
  const choices = workspaces(lib).filter(workspace => memberships.has(workspace.key))
  return choices.length === 1 ? choices[0].key : ''
}

function pickOption(key, label, selected) {
  return `<option value="${esc(key)}"${key === selected ? ' selected' : ''}>${esc(label)}</option>`
}

export function addLinkForm(lib, group, url = '') {
  const selectedWorkspace = linkWorkspace(lib, group)
  const apps = [...lib.state.groupMap.values()].filter(item => item.entityType === 'app' || item.name === group)
    .sort((a,b) => (a.displayName || a.name).localeCompare(b.displayName || b.name, lib.locale))
  const appOptions = apps.map(item => pickOption(item.name, lib.groupFieldValue(item.name), group)).join('')
  const workspaceOptions = workspaces(lib).map(item => pickOption(item.key, item.label, selectedWorkspace)).join('')
  return `<form class="add-link-form">
    <div class="al-field"><label for="al-url">URL</label>
      <input id="al-url" name="href" type="text" inputmode="url" required autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="Paste a web address" value="${esc(url)}">
      <small data-link-preview aria-live="polite"></small><small data-duplicate role="status"></small>
    </div>
    <details class="al-options"><summary><span>Name and location</span><small data-link-location></small>${i('expand_more')}</summary>
      <div class="al-fields">
        <div class="al-field"><label for="al-name">Name <small>(optional)</small></label>
          <input id="al-name" name="name" maxlength="90" autocomplete="off" placeholder="Use the address to name this link"></div>
        <div class="al-field"><label for="al-app">App</label>
          <select id="al-app" name="group">${pickOption('', 'No app', group)}${appOptions}</select></div>
        <div class="al-field"><label for="al-workspace">Workspace</label>
          <select id="al-workspace" name="workspace">${pickOption('', 'No workspace', selectedWorkspace)}${workspaceOptions}</select></div>
      </div>
    </details>
    <div class="al-privacy">${i('lock')} Private · Only you</div>
    <p role="alert" class="yc-alert"></p>
    <footer>${button('close','Cancel','al-cancel')}<button type="submit" class="al-submit">Add link</button></footer>
  </form>`
}

export function syncAddLinkForm(lib, form, changed = '') {
  const { href, name, group, workspace } = form.elements
  if (changed === 'workspace') form.dataset.manualWorkspace = '1'
  if (changed === 'group' && !form.dataset.manualWorkspace) workspace.value = linkWorkspace(lib, group.value)
  const location = [group, workspace].filter(select => select.value).map(select => select.selectedOptions[0].textContent)
  form.querySelector('[data-link-location]').textContent = location.join(' · ')
  let url
  try { url = linkUrl(href.value) } catch {}
  const inferred = url ? inferredLinkName(url) : ''
  name.placeholder = inferred || 'Use the address to name this link'
  form.querySelector('[data-link-preview]').textContent = inferred ? 'Link name · ' + (name.value.trim() || inferred) : ''
  const same = url && lib.cfg.services.find(row => row.href === url.href)
  form.querySelector('[data-duplicate]').textContent = same ? 'Already in ' + lib.groupFieldValue(same.group) : ''
}

export function newPrivateLink(href, name = '', group = '', workspace = '') {
  const url = linkUrl(href)
  return { href:url.href, name:name.trim() || inferredLinkName(url), group, projects:workspace ? [workspace] : [], audiences:[], people:[] }
}

export function readAddLinkForm(form) {
  const { href, name, group, workspace } = form.elements
  return newPrivateLink(href.value, name.value, group.value, workspace.value)
}
