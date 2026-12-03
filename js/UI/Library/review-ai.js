import './review-ai.css'
import { address, button, copyMode, esc, i, resourceTitle } from './shared'
import { appMark, portalBrand, DOC_KINDS, ENV_ORDER } from './model'
import { renderLaunch } from './sheets'
import { reviewEnvironmentBadges } from './review-environments'
import { reviewResults, reviewSearch, reviewTools } from './review-ui'

function sectionsFor(state) {
  const groups = [...state.groupMap.values()].filter(item => item.ai).sort((a,b) => (a.ai.order || 0) - (b.ai.order || 0))
  const bySection = name => groups.filter(item => item.ai.section === name)
  const providers = new Map()
  for (const item of bySection('provider')) {
    const title = item.ai.cluster || 'Providers'
    if (!providers.has(title)) providers.set(title,{title,icon:item.ai.icon || 'cloud',keys:[]})
    providers.get(title).keys.push(item.name)
  }
  return {
    apps:bySection('app').map(item => item.name),
    gateways:bySection('gateway'),
    speech:bySection('speech').map(item => [item.name,item.ai.purpose || '',item.ai.keywords || '']),
    providers:[...providers.values()],
  }
}
const nameOf = item => item.displayName || item.name
const liveRows = item => item.rows.filter(row => address(row.href) && row.kind !== 'Inventory' && !DOC_KINDS.has(row.kind))
const inAIWorkspace = item => Boolean(item.ai) || item.category === 'AI & assistants'

export function hasAiContent(state) {
  return [...state.groupMap.values()].some(inAIWorkspace)
}

function inspect(item, label = 'Details', cls = 'ai-secondary', env) {
  const action = label === 'View inventory' ? 'View inventory for ' : 'Details for '
  return `<button type="button" class="${cls}" data-action="inspect" data-value="${esc(item.name)}"
    ${env !== undefined ? 'data-env="' + esc(env) + '"' : ''}
    aria-label="${esc(action + nameOf(item) + (env ? ' · ' + env : ''))}">${label}</button>`
}

// Each shortcut uses the same catalog row that the destination sheet would launch or copy.
function launch(lib, item, row, label, cls = 'ai-launch') {
  if (!row) return ''
  const aria = [...new Set([label, nameOf(item), row.env, resourceTitle(row)].filter(Boolean))].join(' · ')
  const text = cls === 'ai-copy' ? '<span>Copy<span class="ai-copy-qualifier">' + esc(label.slice(4)) + '</span></span>' : esc(label)
  return renderLaunch(lib, row, text + i(copyMode(row) ? 'content_copy' : 'north_east'), cls, aria)
}

function cardTitle(title, id) {
  return `<h2 class="ai-section-title" id="${id}">${esc(title)}</h2>`
}

function appSection(lib, state, apps) {
  const tiles = apps.map(key => {
    const item = state.groupMap.get(key)
    if (!item) return ''
    const available = liveRows(item)
    const row = available.find(row => row.name === 'Open ' + key || row.name === key) || available[0]
    const openLabel = row && (row.name === 'Open ' + key || row.name === key) ? 'Open app' : row && resourceTitle(row)
    return `<article class="ai-app" data-ai-group="${esc(key)}">
      ${appMark(item.first, 'md')}<div class="ai-app-info"><h3>${esc(nameOf(item))}</h3>
      ${item.desc ? '<p>' + esc(item.desc) + '</p>' : ''}
      ${reviewEnvironmentBadges(available)}</div>
      <div class="ai-actions">${launch(lib, item, row, openLabel)}
        ${inspect(item)}</div></article>`
  }).join('')
  return tiles ? `<section class="ai-apps ai-panel" aria-labelledby="ai-apps-title">${cardTitle('AI apps', 'ai-apps-title')}
    <div class="ai-app-list">${tiles}</div></section>` : ''
}

function gateway(lib, item, index) {
  const titleId = 'ai-gateway-title-' + index
  const rows = liveRows(item)
  const environments = new Set(rows.map(row => row.env || ''))
  const ordered = [...new Set([...ENV_ORDER, ...environments])].filter(env => environments.has(env))
  const deployments = ordered.map(env => {
    const scoped = rows.filter(row => (row.env || '') === env)
    const endpoints = scoped.filter(copyMode)
    const controls = scoped.filter(row => !copyMode(row))
    const badge = reviewEnvironmentBadges(scoped)
    const actions = controls.map(row =>
      launch(lib, item, row, row.name === 'Management console' ? 'Console' : resourceTitle(row), 'ai-secondary')).join('')
    return `<article class="ai-deploy" data-ai-environment="${esc(env)}">
      <div class="ai-deploy-head">${badge || '<strong>Unassigned</strong>'}
        <div class="ai-actions">${actions}${inspect(item, 'Details', 'ai-secondary', env)}</div></div>
      ${endpoints.map(row => `<div class="ai-address"><code>${esc(row.href)}</code>
        ${launch(lib, item, row, row.kind === 'API' ? 'Copy API' : 'Copy address', 'ai-copy')}</div>`).join('')}
      </article>`
  }).join('')
  return `<section class="ai-gateway ai-panel" aria-labelledby="${titleId}" data-ai-group="${esc(item.name)}">
    <div class="ai-gateway-head">${appMark(item.first, 'md')}<div><p>Model gateway</p>${cardTitle(nameOf(item), titleId)}</div></div>
    ${deployments || inspect(item)}</section>`
}

function speechSection(lib, state, speech) {
  const cards = speech.map(([key, purpose]) => {
    const item = state.groupMap.get(key)
    if (!item) return ''
    const rows = liveRows(item)
    const opens = rows.filter(row => !copyMode(row))
    const direct = opens.length === 1 ? opens[0] : rows.length === 1 ? rows[0] : null
    const inventoryOnly = !item.rows.some(row => address(row.href)) && item.rows.some(row => row.kind === 'Inventory')
    const action = direct ? launch(lib, item, direct, copyMode(direct) ? 'Copy address' : 'Open', 'ai-pill') : ''
    return `<article class="ai-speech-row" data-ai-group="${esc(key)}">${appMark(item.first, 'sm')}
      <div class="ai-speech-name"><h3>${esc(nameOf(item))}</h3><span>${esc(purpose)}</span>${reviewEnvironmentBadges(rows)}</div>
      <div class="ai-actions">${action}${inspect(item, inventoryOnly ? 'View inventory' : 'Details')}</div></article>`
  }).join('')
  return cards ? `<section class="ai-panel ai-speech" aria-labelledby="ai-speech-title">${cardTitle('Hosted speech tools', 'ai-speech-title')}
    <div class="ai-speech-list">${cards}</div></section>` : ''
}

function providerRow(lib, item) {
  const rows = liveRows(item)
  const creatorLabel = item.ai.creatorLabel
  const creator = creatorLabel ? rows.find(row => row.kind === 'App' && !copyMode(row)) : null
  const accountRows = rows.filter(row => row !== creator && !copyMode(row) && (!creatorLabel || row.kind === 'Console'))
  const billing = accountRows.find(row => /billing|credits/i.test(resourceTitle(row)))
  const account = billing || accountRows.find(row => row.primary) || accountRows[0]
  let accountLabel = 'Dashboard'
  if (account) {
    const title = resourceTitle(account)
    if (/studio.*billing/i.test(title)) accountLabel = 'Studio billing'
    else if (/api[-_ ]?keys/i.test(title + ' ' + address(account.href).pathname)) accountLabel = 'API keys'
    else if (title && title !== item.name) accountLabel = title
  }
  const identity = inspect(item,
    appMark(item.first, 'sm') + '<strong>' + esc(nameOf(item)) + '</strong>' + i('chevron_right'), 'ai-provider-name')
  return `<li class="ai-provider" data-ai-group="${esc(item.name)}">${identity}
    <div class="ai-actions">${launch(lib, item, creator, creatorLabel, 'ai-pill')}
      ${launch(lib, item, account, accountLabel, 'ai-secondary')}</div></li>`
}

function providers(lib, state, providerSections) {
  const groups = providerSections.map(section => {
    const members = section.keys.map(key => state.groupMap.get(key)).filter(Boolean)
    if (!members.length) return ''
    return `<section class="ai-provider-group"><h3>${i(section.icon)}${esc(section.title)}</h3>
      <ul>${members.map(item => providerRow(lib, item)).join('')}</ul></section>`
  }).join('')
  return groups ? `<section class="ai-panel ai-providers" aria-labelledby="ai-provider-title">${cardTitle('Provider accounts', 'ai-provider-title')}
    <div class="ai-provider-grid">${groups}</div></section>` : ''
}

function moreTools(state) {
  const items = [...state.groupMap.values()].filter(item => inAIWorkspace(item) && !item.ai)
    .sort((a,b) => nameOf(a).localeCompare(nameOf(b)))
  if (!items.length) return ''
  const links = items.map(item => `<li data-ai-group="${esc(item.name)}">${inspect(item,
    appMark(item.first, 'sm') + '<strong>' + esc(nameOf(item)) + '</strong>' + i('chevron_right'), 'ai-provider-name')}</li>`).join('')
  return `<section class="ai-panel ai-more" aria-labelledby="ai-more-title">${cardTitle('More AI tools', 'ai-more-title')}
    <ul>${links}</ul></section>`
}

function searchAI(lib, state, result, curation) {
  const groupMap = new Map([...state.groupMap].filter(([,item]) => inAIWorkspace(item)))
  const entries = result.entries.filter(entry => groupMap.has(entry.row.group))
  const found = new Set(entries.map(entry => entry.row.id))
  // Match the visible workspace section titles as well as native catalog search terms.
  const sections = [
    { title: 'AI apps', keys: curation.apps }, { title: 'Model gateway endpoints', keys: curation.gateways.map(item => item.name) },
    ...curation.speech.map(([key, purpose, keywords]) => ({
      title: ['Hosted speech tools', purpose, keywords].join(' '), keys: [key],
    })), ...curation.providers,
  ]
  const words = lib.query.trim().toLowerCase().split(/\s+/)
  for (const section of sections) {
    for (const key of section.keys) {
      const group = groupMap.get(key)
      if (!group || !words.every(word => (section.title + ' ' + nameOf(group)).toLowerCase().includes(word))) continue
      for (const row of liveRows(group)) {
        if (found.has(row.id)) continue
        found.add(row.id)
        entries.push({ group, row })
      }
      if (!group.rows.some(row => address(row.href)) && !entries.some(entry => entry.group === group)) {
        const row = group.rows.find(row => row.kind === 'Inventory')
        if (row) entries.push({ group, row })
      }
    }
  }
  return reviewResults(lib, { ...state, groupMap }, { ...result, entries, matchedProjects: [], matchedNodes: [] })
}

export function renderReviewAI(lib, state, searchResult) {
  const query = lib.query.trim()
  const curation = sectionsFor(state)
  const brand = portalBrand(lib)
  const lead = query ? '' : appSection(lib,state,curation.apps) + curation.gateways.map((item,index) => gateway(lib,item,index)).join('')
  const body = query ? searchAI(lib,state,searchResult,curation) :
    (lead ? `<div class="ai-lead">${lead}</div>` : '') + speechSection(lib,state,curation.speech) + providers(lib,state,curation.providers) + moreTools(state)
  return `<div class="review-home review-ai"><header class="hm-bar">
    <a class="hm-brand" data-mode-link href="/?mode=home"><img src="${esc(brand.icon)}" alt="">${esc(brand.name)}</a>
    <div data-modes-slot></div><div class="hm-search">${reviewSearch(lib, 'Search AI tools and providers')}</div>${reviewTools(lib)}</header>
    <main class="ai-main"><h1 id="yc-view-heading" tabindex="-1">${query ? 'AI search results' : 'AI workspace'}</h1>
      ${body || '<p class="ai-panel ai-empty">No AI tools are shared with this profile.</p>'}
    </main></div>`
}
