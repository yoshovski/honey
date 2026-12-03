import './review-ui.css'
import { button, copyMode, esc, i, resourceTitle, t } from './shared'
import { renderLaunch } from './sheets'
import { DOC_KINDS } from './model'
import { reviewEnvironmentBadges } from './review-environments'

export function reviewTools(lib) {
  return `<div class="rv-tools" role="group" aria-label="Library tools">
    ${lib.state.isAdminView ? button('new',i('add_link') + '<span>' + t('Add link', 'Aggiungi link') + '</span>','rv-save','',t('Add link', 'Aggiungi link')) : ''}
    <div class="yc-top-controls-slot" data-top-controls-slot></div>
  </div>`
}

export function reviewSearch(lib, placeholder = 'Search catalog') {
  return `<div class="rv-search" role="search">${i('search')}
    <input type="text" data-search-input value="${esc(lib.query)}" aria-label="${esc(placeholder)}" placeholder="${esc(placeholder)}" autocomplete="off" spellcheck="false">
    <button type="button" class="rv-clear" data-action="clear-search" aria-label="Clear search"${lib.query ? '' : ' hidden'}>${i('close')}</button>
    <kbd aria-label="Search shortcut"${lib.query ? ' hidden' : ''}>/</kbd>
  </div>`
}

export function reviewLaunch(lib, row, label = '', cls = '') {
  const verb = copyMode(row) ? 'Copy' : 'Open'
  const name = lib.state.groupMap.get(row.group)?.displayName || row.group
  return renderLaunch(lib, row, esc(label || verb), cls, `${verb} ${name} · ${resourceTitle(row)}${row.env ? ' · ' + row.env : ''}`)
}

export function requiresServiceChoice(item) {
  return item.units.length !== 1
}

function inspectResult(item, env, label) {
  const name = item.displayName || item.name
  return `<button type="button" class="rv-action" data-action="inspect" data-value="${esc(item.name)}"
    ${env !== null ? `data-env="${esc(env)}"` : ''} aria-label="${esc(env ? 'View ' + name + ' · ' + env : 'Details for ' + name)}">${esc(label)}</button>`
}

function groupedResult(lib, state, item, rows) {
  const match = rows.length === 1 ? rows[0] : null
  const live = rows.filter(row => !DOC_KINDS.has(row.kind))
  const environments = new Set(live.length ? live.map(row => row.env || '') : rows.map(row => row.env).filter(Boolean))
  const env = environments.size === 1 ? [...environments][0] : null
  const simple = live.length > 0 && !requiresServiceChoice(item)
  const target = match || item.launchRow
  const heading = match ? [match.kind, resourceTitle(match)].filter(Boolean).join(' · ')
    : rows.length ? item.category : 'Inventory'
  const mainAction = simple && target ? reviewLaunch(lib, target, '', 'rv-action')
    : inspectResult(item, env, env ? 'View ' + env : 'Details')
  const details = simple ? button('inspect', 'Details', 'rv-secondary', item.name, 'Details for ' + (item.displayName || item.name)) : ''
  const share = state.isAdminView && match && (match.source === 'Honey' || match.autoGroup)
    ? button('share', 'Share', 'rv-secondary', match.id, 'Share ' + resourceTitle(match)) : ''
  const matchedAction = match && !simple
    ? reviewLaunch(lib, match, copyMode(match) ? 'Copy address' : 'Open ' + match.kind.toLowerCase(), 'rv-child-link') : ''
  return `<li data-result-group="${esc(item.name)}"><div class="rv-result-text">
    <strong>${esc(item.displayName || item.name)}</strong><span>${esc(heading)}</span>${reviewEnvironmentBadges(rows)}${matchedAction}</div>
    <div class="rv-actions">${mainAction}${details}${share}</div></li>`
}

function combinedSearchEntries(lib, state, result, terms) {
  const matches = new Map()
  for (const { group, row } of result.entries) {
    if (!matches.has(group)) matches.set(group, [])
    matches.get(group).push(row)
  }
  // Inventoried repositories can supplement a service's editable destination rows.
  for (const repo of state.repos) {
    for (const name of repo.attached || []) {
      const item = state.groupMap.get(name)
      if (!item) continue
      const text = [name, item.displayName, repo.name, repo.href, repo.env, 'Repository', ...item.projects].join(' ').toLowerCase()
      if (!terms.every(term => text.includes(term))) continue
      const rows = matches.get(item) || []
      if (rows.some(row => row.href === repo.href)) continue
      // Prefer the editable row when only the inventory's repository name matched.
      rows.push(item.docs.find(row => row.href === repo.href) || { ...repo, group: name, kind: 'Repository' })
      matches.set(item, rows)
    }
  }
  const stacksByNode = new Map(state.nodes.map(node => [node.name, new Map(node.rows.map(row => [row.name, row.stack]))]))
  for (const item of state.groupMap.values()) {
    if (matches.has(item)) continue
    const inventoryMatch = item.rows.some(row => {
      if (row.kind !== 'Inventory') return false
      const members = Array.isArray(row.members) ? row.members : []
      const stacks = members.map(name => stacksByNode.get(row.node)?.get(name))
      const text = [item.name, item.displayName, item.desc, item.category, row.kind, row.name, row.node, ...members, ...stacks, ...(row.projects || [])].join(' ').toLowerCase()
      return terms.every(term => text.includes(term))
    })
    if (inventoryMatch) matches.set(item, [])
  }
  return [...matches].map(([item, rows]) => {
    // Shared app descriptions can mention the operator console on every row.
    // Prefer a destination's own title, kind or address when the query names it.
    const context = [item.name, item.displayName, ...item.projects].join(' ').toLowerCase().split(/\s+/)
    const childTerms = terms.filter(term => !context.includes(term))
    const specific = childTerms.length ? rows.filter(row => {
      const fields = [resourceTitle(row), row.kind, row.href, row.env, row.node, row.network].join(' ').toLowerCase()
      return childTerms.every(term => fields.includes(term))
    }) : []
    return groupedResult(lib, state, item, specific.length ? specific : rows)
  }).join('')
}

export function reviewResults(lib, state, result) {
  const terms = lib.query.trim().toLowerCase().split(/\s+/)
  const quickSave = result.pastedUrl && state.isAdminView
    ? `<div class="rv-paste"><span>${esc(result.pastedUrl)}</span>${button('quick-save-url','Add private link','rv-action', result.pastedUrl)}</div>` : ''
  const projects = result.matchedProjects.map(p =>
    `<a class="rv-project" href="/?mode=home&amp;project=${encodeURIComponent(p.name)}">${i('folder')}${esc(p.name)}</a>`).join('')
  const entries = combinedSearchEntries(lib, state, result, terms)
  return `<section class="rv-results" aria-label="Catalog search results">${quickSave}
    ${projects ? '<div class="rv-projects">' + projects + '</div>' : ''}
    ${entries ? '<ul>' + entries + '</ul>' :
      !projects && !quickSave ? '<p class="rv-no-results">No matches for “' + esc(lib.query) + '”.</p>' : ''}
  </section>`
}
