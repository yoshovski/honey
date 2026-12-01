import './review-directory.css'
import { categories } from '../../../lib/catalog-options.mjs'
import { resolveReviewProject } from '../../../lib/review-taxonomy.mjs'
import { categoryName } from './categories'
import { address, button, copyMode, esc, i, resourceTitle } from './shared'
import { appMark, formatEndpointAddress, portalBrand } from './model'
import { renderLaunch } from './sheets'
import { reviewEnvironmentBadges } from './review-environments'
import { isExternalWebsite } from './review-websites'
import { requiresServiceChoice, reviewTools, reviewSearch, reviewResults } from './review-ui'

const scopeIcons = {
  'All services': 'apps', 'Home & family': 'home', 'Projects & business': 'work',
  'Creative & productivity': 'brush', 'AI & automation': 'auto_awesome',
  Infrastructure: 'dns', 'Provider consoles': 'cloud', Unsorted: 'inbox',
}

function scopeButton(label, action, value, count, active = false, details = {}) {
  const icon = details.icon || (action === 'project' ? 'folder' : scopeIcons[value] || 'apps')
  return `<button type="button" class="dir-scope${active ? ' is-selected' : ''}"
      data-action="${action}" data-value="${esc(value)}"${details.description ? ` title="${esc(details.description)}"` : ''}${active ? ' aria-current="true"' : ''}>
    ${i(icon)}<span>${esc(label)}</span><span class="dir-numeral">${count}</span></button>`
}

function scopes(lib, state, groups, websiteCount, websitesActive) {
  const counts = new Map()
  for (const group of groups) counts.set(group.category, (counts.get(group.category) || 0) + 1)
  const allKeys = [...new Set([...categories, ...counts.keys()])].filter(key => counts.has(key))
  const all = scopeButton('All services', 'scope', 'all', groups.length, !lib.category && !lib.project && !websitesActive)
  const websites = lib.combined && (websiteCount || websitesActive)
    ? scopeButton('External websites', 'scope', 'external', websiteCount, websitesActive, {icon: 'language'}) : ''
  const filters = lib.combined ? state.categories.map(category =>
    scopeButton(category.label, 'cat', category.key, category.count, lib.category === category.key && !lib.project, category),
  ).join('') : allKeys.map(key =>
    scopeButton(categoryName(key), 'cat', key, counts.get(key), lib.category === key && !lib.project),
  ).join('')
  const projects = state.projects.length ? `
    <details class="dir-projects"${lib.project ? ' open' : ''}>
      <summary>${i('folder_open')} ${lib.combined ? 'Business workspaces' : 'Projects'} ${i('expand_more')}</summary>
      ${state.projects.map(project => {
        const parent = scopeButton(project.label || project.name, 'project', project.name,
          lib.combined ? project.groups.length : project.totalLinks, lib.project === project.name)
        const children = (project.children || []).map(child => scopeButton(child.label, 'project', child.name,
          child.groups.length, lib.project === child.name, {icon:'subdirectory_arrow_right'})).join('')
        return parent + (children ? `<div class="dir-children">${children}</div>` : '')
      }).join('')}
    </details>` : ''
  return `<nav class="dir-scopes" aria-label="Directory scopes">${all}${websites}${lib.combined ? projects + filters : filters + projects}</nav>`
}

function serviceAction(lib, item, websites) {
  const name = item.displayName || item.name
  const choose = websites ? websites.length > 1 : lib.combined ? requiresServiceChoice(item) : !item.launchRow || item.multiChoice
  if (choose) {
    const label = item.launchRow && (!lib.combined || item.units.length) ? 'Choose' : 'Details'
    return button('inspect', `${label} ${i('arrow_forward')}`, 'dir-action', item.name,
      item.launchRow ? `Choose a destination for ${name}` : `View inventory for ${name}`)
  }
  const target = websites ? websites[0] : item.launchRow
  const copying = copyMode(target)
  return renderLaunch(lib, target,
    `${copying ? 'Copy' : 'Open'} ${i(copying ? 'content_copy' : 'north_east')}`,
    'dir-action', `${copying ? 'Copy' : 'Open'} ${name}`)
}

function rowInfo(group, title, description, accessibleGroup = group, badges = '') {
  const subtitle = description ? `<span class="dir-desc" title="${esc(description)}">${esc(description)}</span>` : ''
  return `<div class="dir-row-main">${button('inspect', `<strong>${esc(title)}</strong>${subtitle}${badges}`,
    'dir-row-title', group, `Details for ${accessibleGroup}`)}</div>`
}

function directoryMark(row) {
  // The legacy Calendar tile contains a fixed date. Use its catalog glyph at list size.
  return row.icon === 'calendar_month' && !row.mark
    ? `<span class="yc-icon yc-icon-sm dir-calendar">${i(row.icon)}</span>`
    : appMark(row, 'sm')
}

function renderGroup(lib, item, websites) {
  const inventory = ['Inventory', item.nodeSummary].filter(Boolean).join(' · ')
  const desc = websites ? [...new Set(websites.map(row => address(row.href).host))].join(' · ')
    : lib.combined || item.launchRow ? item.desc || item.primaryAddress || inventory : inventory
  const label = item.displayName || item.name
  return `<li class="dir-row" data-dir-group="${esc(item.name)}">
    <span class="dir-mark" aria-hidden="true">${directoryMark(item.first)}</span>
    ${rowInfo(item.name, label, desc, label, lib.combined && !websites ? reviewEnvironmentBadges(item.rows) : '')}
    <span class="dir-row-category">${esc(categoryName(item.category))}</span>
    ${serviceAction(lib, item, websites)}
  </li>`
}

function renderProjectRow(lib, row) {
  const name = resourceTitle(row)
  return `<li class="dir-row dir-project-row">
    <span class="dir-mark" aria-hidden="true">${directoryMark(row)}</span>
    ${rowInfo(row.group, name, [row.group, formatEndpointAddress(row.href)].join(' · '))}
    <span class="dir-row-category">${esc([row.kind, row.env].filter(Boolean).join(' · '))}</span>
    ${renderLaunch(lib, row, copyMode(row) ? `Copy ${i('content_copy')}` : `Open ${i('north_east')}`,
      'dir-action', `${copyMode(row) ? 'Copy' : 'Open'} ${row.group} · ${name}`)}
  </li>`
}

function listing(lib, state, groups, project, websites) {
  const filtered = lib.category ? groups.filter(item => item.category === lib.category) : groups
  const listDestinations = project && !lib.combined
  const rows = listDestinations ? project.rows.filter(row => address(row.href))
    : websites ? [...websites.keys()] : project ? groups.filter(item => project.groups.includes(item)) : filtered
  const sectionName = websites ? 'External websites'
    : project?.parentName ? project.parentName + ' · ' + project.label : project?.name || (lib.category ? categoryName(lib.category) : 'All services')
  const description = lib.combined ? project?.subtitle || state.categories.find(category => category.key === lib.category)?.description : ''
  const entries = listDestinations ? rows.map(row => renderProjectRow(lib, row)) : rows.map(item => renderGroup(lib, item, websites?.get(item)))
  return `<section class="dir-table${lib.combined && lib.category && !project ? ' dir-category-view' : ''}" aria-labelledby="dir-table-name">
    <header class="dir-table-title"><h2 id="dir-table-name">${esc(sectionName)}</h2>
      <span class="dir-count">${rows.length} ${listDestinations ? (rows.length === 1 ? 'destination' : 'destinations') : (rows.length === 1 ? 'service' : 'services')}</span>
    </header>
    ${description ? `<p class="dir-scope-desc">${esc(description)}</p>` : ''}
    ${rows.length ? `<ul class="dir-list" aria-label="${esc(sectionName)}">${entries.join('')}</ul>` :
      `<p class="dir-empty">${websites ? 'No external websites are available to you.' : 'No services in this scope.'}</p>`}
  </section>`
}

export function renderDirectory(lib, state, searchResult) {
  const brand = portalBrand(lib)
  const groups = [...state.groupMap.values()].sort((a, b) => (a.displayName || a.name).localeCompare(b.displayName || b.name, lib.locale))
  const project = lib.combined ? resolveReviewProject(state.projects, lib.project) : state.projects.find(candidate => candidate.name === lib.project)
  const websites = new Map()
  if (lib.combined) {
    for (const group of groups) {
      const rows = group.rows.filter(isExternalWebsite)
      if (rows.length) websites.set(group, rows)
    }
  }
  const websitesActive = lib.combined && lib.scope === 'external' && !lib.category && !project
  const filters = scopes(lib, state, groups, websites.size, websitesActive)
  const query = lib.query.trim()
  const results = query && websitesActive ? {
    ...searchResult, matchedProjects: [], entries: searchResult.entries.filter(({row}) => isExternalWebsite(row)),
  } : searchResult
  // Only matched website destinations should appear in this scope, even when inventory names also match.
  const resultState = websitesActive ? {...state, repos: [], groupMap: new Map()} : state
  return `<div class="review-directory${lib.combined ? ' dir-functional' : ''}">
    <div class="dir-shell">
      <header class="dir-top">
        ${button('scope', '<img src="' + esc(brand.icon) + '" width="30" height="30" alt=""><span>' + esc(brand.name) + '</span>',
          'dir-brand', 'home', brand.name + ' directory home')}
        ${lib.combined ? '<div data-modes-slot></div>' : ''}
        ${reviewTools(lib)}
      </header>
      <main class="dir-layout">
        <aside class="dir-rail"><h2 class="dir-label">Browse</h2>${filters}</aside>
        <div class="dir-panel">
          <header class="dir-masthead">
            <h1 id="yc-view-heading" tabindex="-1">${i('apps')} Directory</h1>
            <div class="dir-search">${reviewSearch(lib, websitesActive ? 'Find an external website' : 'Find a service or destination')}</div>
          </header>
          <details class="dir-filter">
            <summary>${i('tune')} ${lib.combined ? 'Browse directory' : 'Browse by scope'} ${i('expand_more')}</summary>
            ${filters}
          </details>
          ${query ? `<div class="dir-results">${reviewResults(lib, resultState, results)}</div>`
            : listing(lib, state, groups, project, websitesActive ? websites : null)}
        </div>
      </main>
    </div>
  </div>`
}
