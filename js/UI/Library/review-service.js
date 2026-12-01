import './review-service.css'
import { address, button, copyMode, esc, glyphs, i, resourceTitle } from './shared'
import { DOC_KINDS, ENV_ORDER } from './model'
import { renderLaunch } from './sheets'
import { isExternalWebsite } from './review-websites'

function serviceData(item) {
  const links = item.rows.filter(row => address(row.href))
  const destinations = links.filter(row => !DOC_KINDS.has(row.kind) && row.kind !== 'Inventory')
  const resources = links.filter(row => DOC_KINDS.has(row.kind))
  const nodeEnvironments = new Map()
  for (const row of destinations) {
    if (!row.node) continue
    const environments = nodeEnvironments.get(row.node) || new Set()
    environments.add(row.env || '')
    nodeEnvironments.set(row.node, environments)
  }

  const inventory = item.rows.filter(row => row.kind === 'Inventory').map(row => {
    const linked = nodeEnvironments.get(row.node)
    // An untagged inventory row can be paired to a deployment only through an unambiguous exact node.
    const environment = row.env || (linked?.size === 1 ? [...linked][0] : '')
    return { row, environment, ambiguous: !row.env && linked?.size > 1 }
  })
  const keys = new Set([
    ...destinations.map(row => row.env || ''),
    ...resources.map(row => row.env).filter(Boolean),
    ...inventory.map(entry => entry.environment),
  ])
  if (!keys.size) keys.add('')
  const order = [...ENV_ORDER.filter(Boolean), ...[...keys].filter(key => key && !ENV_ORDER.includes(key)), '']
  return { destinations, resources, inventory, environments: order.filter(key => keys.has(key)) }
}

function chooseEnvironment(item, data, preferred) {
  const choices = data.environments
  if (choices.includes(preferred)) return preferred
  const pinned = item.pinnedRow
  if (pinned && choices.includes(pinned.env || '') && (!DOC_KINDS.has(pinned.kind) || pinned.env)) return pinned.env || ''
  const primary = data.destinations.find(row => row.primary) || data.destinations[0]
  return primary ? primary.env || '' : choices[0]
}

// null / undefined selects the catalog default. An explicit empty string selects unassigned rows.
export function selectServiceEnvironment(item, preferredEnvironment) {
  return chooseEnvironment(item, serviceData(item), preferredEnvironment)
}

function renderSwitch(environments, active, websiteTab) {
  if (environments.length === 1 && !environments[0]) return ''
  if (environments.length === 1) return `<div class="svc-one-env"><span>Deployment</span><strong>${esc(active)}</strong></div>`
  const heading = websiteTab ? 'Destinations' : 'Deployment'
  return `<section class="svc-section svc-environments"><h3>${heading}</h3><div class="svc-switch" role="group" aria-label="${websiteTab ? 'Environment or website' : 'Deployment environment'}">
    ${environments.map(env => `<button type="button" class="svc-env" data-action="service-env"
      data-value="${esc(env)}" aria-controls="svc-deployment" aria-pressed="${env === active}">${env === active ? i('check_circle') : ''}${esc(env || (websiteTab ? 'External websites' : 'Unassigned'))}</button>`).join('')}
  </div></section>`
}

function renderRowActions(lib, row, state, title, name, resource, standalone) {
  const copying = copyMode(row)
  const aria = [name, title, row.env].filter(Boolean).join(' · ')
  const verb = copying ? 'Copy' : 'Open'
  const launch = renderLaunch(lib, row, verb + i(copying ? 'content_copy' : 'north_east'),
    'svc-control svc-launch', verb + ' ' + aria)
  const canManage = state.isAdminView && state.realAdmin && row.id
  const canCopy = !copying && Boolean(row.id)
  const copyInMore = canManage && (resource || standalone)
  const copy = canCopy ? button('copy', i('content_copy') + (copyInMore ? 'Copy address' : ''),
    'svc-control', row.id, 'Copy ' + aria) : ''
  if (!canManage) return launch + copy
  const share = button('share', i('group_add') + 'Share', 'svc-control svc-share', row.id, 'Share ' + title)
  const edit = button('edit', i('edit') + 'Edit', 'svc-control', row.id, 'Edit ' + title)
  const more = `<details class="svc-more"><summary aria-label="More actions for ${esc(aria)}">
    ${i('more_horiz')}<span>More</span></summary>
    <div class="svc-more-actions">${copyInMore ? copy : ''}${standalone ? '' : share}${edit}</div>
  </details>`
  return launch + (copyInMore ? '' : copy) + (standalone ? share : '') + more
}

function renderLink(lib, row, state, item, resource = false) {
  const title = resourceTitle(row) || row.group || item.name
  const kind = row.kind || 'Link'
  const typeLabel = resource ? `<small>${esc(kind)}</small>` : ''
  const standalone = item.entityType === 'link' && row.source === 'Honey'
  return `<li class="svc-row" data-service-row="${esc(row.id || '')}">
    <div class="svc-link-info"><span class="svc-link-mark">${i(isExternalWebsite(row) ? 'language' : glyphs[kind] || 'link')}</span>
      <div class="svc-link-text"><div class="svc-link-name"><strong>${esc(title)}</strong>${typeLabel}</div>
        <code>${esc(row.href)}</code>
      </div>
    </div>
    <div class="svc-actions">${renderRowActions(lib, row, state, title, item.displayName || item.name, resource, standalone)}</div>
  </li>`
}

function renderResources(lib, item, state, data, active) {
  const shared = data.resources.filter(row => !row.env)
  const specific = data.resources.filter(row => row.env && row.env === active)
  // An attached repository can also be represented by an editable destination row.
  // Reserve every resource URL here, including hidden environment-specific resources.
  const recorded = new Set(data.resources.map(row => row.href))
  for (const repo of state.repos || []) {
    if (!repo.attached?.includes(item.name) || !address(repo.href) || recorded.has(repo.href)) continue
    if (repo.env && repo.env !== active) continue
    recorded.add(repo.href)
    const list = repo.env ? specific : shared
    list.push({ ...repo, group: item.name, kind: 'Repository', source: 'gear' })
  }
  const section = (rows, label) => rows.length ? `<section class="svc-section svc-resources">
    <h3>${esc(label)}</h3><ul class="svc-links">${rows.map(row => renderLink(lib, row, state, item, true)).join('')}</ul></section>` : ''
  return { common: section(shared, 'Service resources'), scoped: section(specific, active + ' resources') }
}

function containerDetails(nodeName, inventory, state) {
  const records = state.nodes.find(node => node.name === nodeName)?.rows || []
  const byName = new Map(records.map(row => [row.name, row]))
  const members = new Set(inventory.flatMap(({ row }) => Array.isArray(row.members) ? row.members : []))
  const stacks = new Map()
  const unmatched = []
  for (const name of members) {
    const match = byName.get(name)
    if (!match) { unmatched.push(name); continue }
    const key = match.stack || ''
    const stack = stacks.get(key) || []
    stack.push(name)
    stacks.set(key, stack)
  }
  const group = (label, names, count) => `<details class="svc-containers"><summary>
      ${i('layers')}<strong>${esc(label)}</strong><span>${esc(count)}</span>${i('expand_more')}
    </summary><ul>${names.map(name => `<li><code>${esc(name)}</code></li>`).join('')}</ul></details>`
  const sections = [...stacks].map(([stack, names]) => group(stack ? 'Stack · ' + stack : 'Stack unrecorded', names,
    names.length + (names.length === 1 ? ' container' : ' containers')))
  if (unmatched.length) sections.push(group('Missing from node snapshot', unmatched,
    unmatched.length + (unmatched.length === 1 ? ' member' : ' members')))
  if (!members.size) sections.push('<p class="svc-note">No container membership recorded.</p>')
  return sections.join('')
}

function renderHosting(state, item, data, destinations, active, scope) {
  if (!state.isAdminView) return ''
  const selected = data.inventory.filter(entry => entry.environment === active)
  const nodeNames = [...new Set([...destinations.map(row => row.node || ''), ...selected.map(({ row }) => row.node || '')])]
  if (!nodeNames.length || (item.entityType === 'link' && !selected.length && !nodeNames.some(Boolean))) return ''
  const hostCards = nodeNames.map(node => {
    const inventory = selected.filter(entry => (entry.row.node || '') === node)
    const ambiguous = data.inventory.some(entry => entry.row.node === node && entry.ambiguous)
    let contents
    if (inventory.length) {
      contents = (inventory.some(entry => entry.ambiguous)
        ? '<p class="svc-note">This inventory belongs to the service on this node. Its containers have no recorded environment.</p>' : '') +
        containerDetails(node, inventory, state)
    } else if (ambiguous) {
      contents = '<p class="svc-note">Multiple environments use this node. Container membership is recorded only at node level.</p>' +
        button('service-env', 'View unassigned inventory', 'svc-inline', '', 'View unassigned inventory on ' + node)
    } else {
      contents = '<p class="svc-note">No container inventory recorded for this deployment.</p>'
    }
    return `<div class="svc-node"><div class="svc-node-heading">${i('dns')}
      <span>Node</span><strong>${esc(node || 'Unrecorded')}</strong></div>${contents}</div>`
  }).join('')
  const heading = scope ? scope + ' inventory' : 'Hosting & inventory'
  return `<section class="svc-section svc-hosting"><h3>${esc(heading)}</h3>${hostCards}</section>`
}

function serviceTools(lib, item, state) {
  const name = item.displayName || item.name
  const inWorkbench = (lib.workSet || []).includes(item.name)
  const workAction = inWorkbench ? 'Remove from working set' : 'Add to working set'
  const workspace = state.isAdminView && state.realAdmin && state.previewRole === 'self'
    ? button(inWorkbench ? 'work-remove' : 'work-add',
        i(inWorkbench ? 'playlist_remove' : 'playlist_add') + esc(workAction), 'svc-tool', item.name, workAction + ' · ' + name)
    : ''
  const pinned = lib.cfg.library.personalPins?.includes(item.name)
  const pin = state.previewRole === 'self'
    ? button('pin', i('push_pin') + (pinned ? 'Unpin from Home' : 'Pin to Home'),
        'svc-tool', item.name, (pinned ? 'Unpin ' : 'Pin ') + name) : ''
  const add = state.isAdminView && state.realAdmin
    ? button('add-related', i('add_link') + 'Add link', 'svc-tool', item.name, 'Add a link to ' + item.name) : ''
  return `<div class="svc-tools">${pin}${workspace}${add}</div>`
}

export function renderServiceSheet(lib, item, state, preferredEnvironment) {
  const data = serviceData(item)
  const active = chooseEnvironment(item, data, preferredEnvironment)
  const destinations = data.destinations.filter(row => (row.env || '') === active)
  const websites = destinations.filter(isExternalWebsite)
  const deployments = destinations.filter(row => !isExternalWebsite(row))
  const unassigned = data.destinations.filter(row => !row.env)
  const websiteTab = unassigned.length > 0 && unassigned.every(isExternalWebsite) && !data.inventory.some(entry => !entry.environment)
  const scope = active || (data.environments.length > 1 && !websiteTab ? 'Unassigned' : '')
  const resources = renderResources(lib, item, state, data, active)
  const hosting = renderHosting(state, item, data, deployments, active, scope)
  const noEndpoint = data.destinations.length || data.inventory.length || !(resources.common || resources.scoped)
  const entryList = deployments.length
    ? `<ul class="svc-links">${deployments.map(row => renderLink(lib, row, state, item)).join('')}</ul>`
    : noEndpoint && !websites.length ? '<p class="svc-note">No launch address is recorded.</p>' : ''
  const entries = entryList ? `<section class="svc-section svc-destinations"><h3>${esc(scope ? scope + ' destinations' : 'Destinations')}</h3>${entryList}</section>` : ''
  const webSection = websites.length ? `<section class="svc-section svc-websites"><h3>${websites.length === 1 ? 'External website' : 'External websites'}</h3>
    <ul class="svc-links">${websites.map(row => renderLink(lib, row, state, item)).join('')}</ul></section>` : ''
  const deployed = entries + webSection + hosting + resources.scoped
  return `<div class="service-inspector" data-service-environment="${esc(active)}">
    <div class="svc-identity"><div><span class="svc-category">${i('category')}${esc(item.category)}</span>
      ${item.desc ? `<p class="svc-description">${esc(item.desc)}</p>` : ''}</div>
      ${state.isAdminView && state.realAdmin ? button('edit-group', i('edit') + 'Edit app', 'svc-tool', item.name, 'Edit app') : ''}
    </div>
    ${renderSwitch(data.environments, active, websiteTab)}
    ${deployed ? `<div id="svc-deployment" class="svc-deployment${scope ? ' svc-scoped' : ''}">${deployed}</div>` : ''}
    ${resources.common}${serviceTools(lib, item, state)}
  </div>`
}
