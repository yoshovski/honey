import './review-home.css'
import { resolveReviewProject } from '../../../lib/review-taxonomy.mjs'
import { address, button, copyMode, esc, i, resourceTitle } from './shared'
import { appMark, portalBrand, DOC_KINDS, searchCatalog } from './model'
import { renderLaunch } from './sheets'
import { reviewEnvironmentBadges } from './review-environments'
import { requiresServiceChoice, reviewResults, reviewSearch, reviewTools } from './review-ui'

const label = item => item.displayName || item.name
const pinKeys = lib => lib.cfg.library.personalPins ?? [...lib.state.groupMap.values()].filter(item => item.pinnedRow).map(item => item.name)
const workKeys = lib => lib.workSet || []
const plural = (number, noun) => number + ' ' + noun + (number === 1 ? '' : 's')

function directRow(item) {
  const links = item.rows.filter(row => address(row.href))
  // A shared checklist or profile can be the only destination in its group.
  if (links.length === 1) return links[0]
  if (requiresServiceChoice(item)) return null
  return item.launchRow
}

function serviceDescription(item, rows) {
  if (item.summary) return item.summary
  if (item.desc) return item.desc
  const link = rows.find(row => address(row.href))
  if (!link) return 'Container inventory for ' + label(item)
  if (DOC_KINDS.has(link.kind)) return resourceTitle(link) || link.kind
  return (copyMode(link) ? 'API address at ' : 'Link to ') + address(link.href).host
}

function pinTile(lib, item, index) {
  const row = directRow(item)
  const infoId = 'hm-pin-info-' + index
  const description = serviceDescription(item, item.rows)
  const badges = reviewEnvironmentBadges(item.rows.filter(link => address(link.href)))
  const body = `${appMark(item.first, 'md')}<strong class="hm-pin-name">${esc(label(item))}</strong>
    <span class="hm-pin-info" id="${infoId}"><small>${esc(description)}</small>
      ${row && copyMode(row) ? '<span class="hm-pin-copy-action">' + i('content_copy') + 'Copy address</span>' : ''}${badges}</span>`
  const verb = row && copyMode(row) ? 'Copy' : 'Open'
  const control = row ? renderLaunch(lib, row, body, 'hm-pin', verb + ' ' + label(item)) :
    button('inspect', body, 'hm-pin', item.name, 'Details for ' + label(item))
  return control.replace('>', ' aria-describedby="' + infoId + '">')
}

function pins(lib) {
  const items = pinKeys(lib).map(key => lib.state.groupMap.get(key)).filter(Boolean)
  const manage = button('scope', i('push_pin') + 'Customize pins', 'hm-quiet', 'pins')
  return `<section class="hm-glass hm-pins" aria-labelledby="hm-pin-title">
    <div class="hm-section-heading"><h2 id="hm-pin-title">${i('push_pin')} Pinned apps</h2>${manage}</div>
    ${items.length ? `<div class="hm-pin-grid">${items.map((item, index) => pinTile(lib, item, index)).join('')}</div>` : '<p class="hm-empty">Choose the apps and links you want to open from Home.</p>'}
  </section>`
}

function workspaceCard(project) {
  const name = project.label || project.name
  const children = project.children || []
  const childNames = children.map(child => child.label || child.name)
  const info = [plural(project.groups.length, 'service'), ...childNames].join(' · ')
  const art = project.cover ? `<img src="${esc(project.cover)}" alt="" loading="lazy">` : i(project.icon || 'folder')
  return button('project', `<span class="hm-workspace-art">${art}</span>
    <span class="hm-workspace-info"><span class="hm-workspace-title"><strong>${esc(name)}</strong>${i('arrow_forward')}</span>
    ${project.subtitle ? `<small>${esc(project.subtitle)}</small>` : ''}<span class="hm-workspace-count">${esc(info)}</span></span>`,
    'hm-workspace-card', project.name, 'Open ' + name + ' workspace')
}

function workspaces(state) {
  if (!state.projects.length) return ''
  return `<section class="hm-workspaces" aria-labelledby="hm-workspaces-title">
    <div class="hm-section-heading"><h2 id="hm-workspaces-title">${i('workspaces')} Workspaces</h2></div>
    <div class="hm-workspace-grid">${state.projects.map(workspaceCard).join('')}</div></section>`
}

function service(lib, item, projectRows) {
  const rows = projectRows ? projectRows.filter(row => row.group === item.name) : item.rows
  const live = rows.filter(row => address(row.href) && !DOC_KINDS.has(row.kind))
  const opens = live.filter(row => !copyMode(row))
  const environments = new Set(live.map(row => row.env).filter(Boolean))
  const direct = environments.size < 2 ? (opens.length === 1 ? opens[0] : live.length === 1 ? live[0] : null) : null
  const description = serviceDescription(item, rows)
  const actionHint = direct?.kind === 'Console' ? resourceTitle(direct) : ''
  const badges = reviewEnvironmentBadges(rows.filter(row => address(row.href)))
  const main = button('inspect', `${appMark(item.first, 'sm')}<span class="hm-service-copy"><strong>${esc(label(item))}</strong>
    <small>${esc(description)}</small>${actionHint ? '<span class="hm-endpoint-name">' + esc(actionHint) + '</span>' : ''}${badges}</span>`,
    'hm-service-name', item.name, 'Details for ' + label(item))
  const open = direct ? renderLaunch(lib, direct, copyMode(direct) ? 'Copy' : 'Open ' + i('north_east'),
    'hm-inline', (copyMode(direct) ? 'Copy ' : 'Open ') + label(item) + ' · ' + resourceTitle(direct)) : ''
  return `<div class="hm-service${direct ? '' : ' hm-choose'}">${main}${open || '<span aria-hidden="true">' + i('chevron_right') + '</span>'}</div>`
}

function workingSet(lib) {
  const items = workKeys(lib).map(key => lib.state.groupMap.get(key)).filter(Boolean)
  const manage = button('scope', i(items.length ? 'tune' : 'add') + (items.length ? 'Manage services' : 'Add services'), 'hm-quiet', 'all')
  const categories = lib.state.categories.map(category => {
    const members = items.filter(item => item.category === category.key)
    if (!members.length) return ''
    return `<section class="hm-work-category" aria-label="${esc(category.label)}"><h3>${i(category.icon)}${esc(category.label)}</h3>
      <div class="hm-service-grid">${members.map(item => service(lib, item)).join('')}</div></section>`
  }).join('')
  return `<section class="hm-glass hm-working" aria-labelledby="hm-work-title"><div class="hm-section-heading">
    <div><h2 id="hm-work-title">${i('space_dashboard')} My working set</h2><p>Saved in this browser</p></div>${manage}</div>
    ${categories ? `<div class="hm-work-categories">${categories}</div>` :
    '<p class="hm-empty">Add services for work that spans projects.</p>'}</section>`
}

function picker(lib, result, editingPins) {
  const state = lib.state
  const selected = new Set(editingPins ? pinKeys(lib) : workKeys(lib))
  const query = lib.query.trim().toLowerCase()
  const matches = new Set(result.entries.map(entry => entry.row.group))
  const terms = query.split(/\s+/)
  const groups = [...state.groupMap.values()].filter(group => !query || matches.has(group.name) ||
    terms.every(term => [label(group), group.name, group.desc, group.category, ...group.projects].join(' ').toLowerCase().includes(term)))
  groups.sort((a, b) => label(a).localeCompare(label(b)))
  const rows = groups.map(item => {
    const included = selected.has(item.name)
    const verb = editingPins ? included ? 'Unpin' : 'Pin' : included ? 'Remove' : 'Add'
    const action = editingPins ? 'pin' : included ? 'work-remove' : 'work-add'
    const icon = editingPins ? (included ? 'remove' : 'push_pin') : (included ? 'remove' : 'add')
    const toggle = button(action, i(icon) + verb, 'hm-toggle' + (included ? ' hm-selected' : ''), item.name,
      verb + ' ' + label(item) + (editingPins ? '' : included ? ' from working set' : ' to working set'))
    const text = `${appMark(item.first, 'sm')}<span class="hm-service-copy"><strong>${esc(label(item))}</strong><small>${esc(item.category)}</small></span>`
    return `<div class="hm-service">${button('inspect', text, 'hm-service-name', item.name, 'Details for ' + label(item))}${toggle}</div>`
  }).join('')
  return `<section class="hm-glass hm-picker"><div class="hm-picker-tools">
    ${reviewSearch(lib, editingPins ? 'Find an app to pin' : 'Find services to add')}
    <span role="status">${selected.size} ${editingPins ? 'pinned' : 'in working set'}</span>
    ${button('scope', i('check') + 'Done', 'hm-quiet', 'home')}
    </div><div class="hm-service-grid">${rows || '<p class="hm-empty">No matching services.</p>'}</div></section>`
}

function taskCard(lib, row) {
  const issue = address(row.href)?.pathname.match(/\/tracker\/([\w.-]+)\/?$/)?.[1]
  const source = lib.state.groupMap.get(row.source)?.first || row
  return `<article class="hm-task"><div class="hm-task-source">${appMark(source, 'sm')}
    <span>${esc([row.source, issue].filter(Boolean).join(' · '))}</span></div>
    <h3>${esc(resourceTitle(row))}</h3>
    ${renderLaunch(lib, row, 'Open task ' + i('north_east'), 'hm-task-open', 'Open ' + resourceTitle(row))}</article>`
}

function workspaceContents(lib, project) {
  const parent = lib.state.projects.find(p => p.children?.some(child => child.name === project.name))
  const children = project.children || []
  const tasks = project.docRows.filter(row => row.kind === 'Task')
  const focus = tasks.find(row => row.id === project.focusRowId) || tasks[0]
  const related = tasks.filter(row => row !== focus)
  const priority = [project.leadApp, ...(project.priorityGroups || [])]
  const groups = [...new Set([...priority.map(key => project.groups.find(item => item.name === key)).filter(Boolean), ...project.groups])]
  const parentAction = parent ? button('project', i('arrow_back') + esc(parent.label || parent.name), 'hm-back', parent.name) :
    button('scope', i('arrow_back') + 'Home', 'hm-back', 'home')
  const nav = children.length ? `<nav class="hm-areas" aria-label="Workspace areas"><span>Areas</span>${children.map(child =>
    button('project', i(child.icon || 'folder') + esc(child.label || child.name) + i('chevron_right'), 'hm-area', child.name)).join('')}</nav>` : ''
  return `${parentAction}<div class="hm-project-intro"><div><h1 id="yc-view-heading" tabindex="-1">${esc(project.label || project.name)}</h1>
    ${project.subtitle ? `<p>${esc(project.subtitle)}</p>` : ''}</div>${nav}</div>
    <div class="hm-project-board${focus ? '' : ' hm-no-task'}">${focus ? `<section class="hm-task-side" aria-label="Project task">${taskCard(lib, focus)}
      ${related.length ? `<details class="hm-other-tasks"><summary>${i('task_alt')} Other tasks ${i('expand_more')}</summary>
        ${related.map(row => renderLaunch(lib, row, esc(resourceTitle(row)) + i('north_east'), 'hm-other-link')).join('')}</details>` : ''}</section>` : ''}
      <section class="hm-glass hm-project-services"><div class="hm-section-heading"><div><h2>Workspace services</h2><p>From catalog links attached to this workspace</p></div><span>${groups.length}</span></div>
      <div class="hm-project-list">${groups.map(item => service(lib, item, project.rows)).join('')}</div></section></div>`
}

export function renderReviewHome(lib, searchResult = searchCatalog(lib.state, lib.query || '')) {
  const state = lib.state
  const project = resolveReviewProject(state.projects, lib.project)
  const editingPins = !project && lib.scope === 'pins'
  const editingWork = state.isAdminView && !project && lib.scope === 'all'
  const editing = editingPins || editingWork
  const query = lib.query.trim()
  const person = state.userName
  const brand = portalBrand(lib)
  let content
  if (editing) {
    content = `<header class="hm-heading"><div><h1 id="yc-view-heading" tabindex="-1">${editingPins ? 'Customize pins' : 'Manage working set'}</h1>
      <p>${editingPins ? 'Saved to ' + esc(person) + '’s profile.' : 'Saved in this browser.'}</p></div></header>${picker(lib, searchResult, editingPins)}`
  } else if (query) {
    content = `<header class="hm-heading"><h1 id="yc-view-heading" tabindex="-1">Search results</h1></header>${reviewResults(lib, state, searchResult)}`
  } else if (project) {
    content = workspaceContents(lib, project)
  } else {
    content = `<h1 id="yc-view-heading" class="yc-sr-only" tabindex="-1">${esc(person)}’s home</h1>
      ${pins(lib)}${workspaces(state)}${state.isAdminView ? workingSet(lib) : ''}`
  }
  return `<div class="review-home"><header class="hm-bar">
    ${button('scope', '<img src="' + esc(brand.icon) + '" alt="">' + esc(brand.name), 'hm-brand', 'home', brand.name + ' home')}
    <div data-modes-slot></div>${editing ? '' : `<div class="hm-search">${reviewSearch(lib, 'Find an app or workspace')}</div>`}${reviewTools(lib)}
    </header><main class="hm-main">${content}</main></div>`
}
