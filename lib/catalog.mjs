import { randomUUID } from 'node:crypto'

import { kinds, environments, categories, networks, logins, linkUrl } from './catalog-options.mjs'
import { FUNCTIONAL_CATEGORIES } from './review-taxonomy.mjs'
import { updateSharedPins } from './library-profiles.mjs'

const serviceCategories = [...new Set([...categories, ...FUNCTIONAL_CATEGORIES.map(category => category.key)])]

const editableFields = {
  href:['href'], name:['name'], group:['group','autoGroup'], description:['desc'], cat:['cat'],
  note:['note'], kind:['kind','actionMode'], actionMode:['actionMode'], env:['env'], node:['node'],
  network:['network'], login:['login'], owner:['owner'], aliases:['aliases'],
  projects:['projects','projectInfo'], audiences:['roles'], people:['people'],
}

function text(value, max) {
  return String(value ?? '')
    .trim()
    .slice(0, max)
}
function selected(value, list, field) {
  if (!list.includes(value)) throw Error('Choose a valid ' + field + '.')
  return value
}
export function catalogAudiences(catalog) {
  const choices = new Map()
  const add = (value, label) => {
    if (typeof value !== 'string') return
    const role = value.trim().toLowerCase()
    if (!role || role === 'admin' || choices.has(role)) return
    choices.set(role, {role, label: typeof label === 'string' && label.trim() || role})
  }
  for (const entry of catalog.portal?.audiences || []) add(entry?.role ?? entry?.id, entry?.label)
  for (const row of catalog.services) for (const role of row.roles || []) add(role)
  return [...choices.values()]
}
export function editDestination(catalog, body) {
  const existing = body.id ? catalog.services.find((x) => x.id === body.id) : null
  const priorGrants = existing && {group:existing.group, roles:existing.roles, people:existing.people}
  const id = saveDestination(catalog, body, existing)
  updateSharedPins(catalog, priorGrants, existing || catalog.services.at(-1))
  return id
}

function saveDestination(catalog, body, existing) {
  if (body.id && (!existing || existing.kind === 'Inventory'))
    throw Error('This destination cannot be edited.')
  if (existing && (existing.revision || 0) !== body.revision) {
    const err = Error('Another edit was saved. Reopen the editor to use the latest version.')
    err.status = 409
    throw err
  }
  const patch = body.action === 'edit-fields'
  if (patch && (!existing || !Array.isArray(body.changedFields))) throw Error('Choose an existing link to edit.')
  const changed = patch ? new Set(body.changedFields) : null
  const available = catalogAudiences(catalog).map(choice => choice.role)
  const requested = body.audiences ?? []
  if (!Array.isArray(requested) || requested.some(role => typeof role !== 'string')) throw Error('Choose an available sharing audience.')
  const selectedRoles = requested.map(role => role.trim().toLowerCase())
  if (selectedRoles.some(role => role !== 'admin' && !available.includes(role))) {
    throw Error('Choose an available sharing audience.')
  }
  const roles = ['admin', ...available.filter(role => selectedRoles.includes(role))]
  const subjects = body.people ?? []
  if (!Array.isArray(subjects) || subjects.some(value => typeof value !== 'string' || value.length > 255)) {
    throw Error('Choose valid account IDs.')
  }
  const people = [...new Set(subjects.map(value => value.trim()).filter(Boolean))]
  if (body.action === 'visibility') {
    if (!existing || existing.archived) throw Error('Choose an active destination.')
    Object.assign(existing, {
      roles,
      people,
      revision: (existing.revision || 0) + 1,
      editedAt: new Date().toISOString(),
    })
    return existing.id
  }
  const id = existing?.id || randomUUID()
  if (body.action === 'archive' || body.action === 'restore') {
    if (!existing) throw Error('Choose an existing destination.')
    existing.archived = body.action === 'archive'
    existing.revision = (existing.revision || 0) + 1
    return id
  }
  const href = linkUrl(body.href)
  const name = text(body.name, 90) || href.host
  let group = text(body.group, 80)
  if (!group) {
    const stem = text(name, 72)
    const occupied = new Set(catalog.services.filter((row) => row !== existing).map((row) => row.group))
    if (existing?.autoGroup && (body.keepGroup === true || name === existing.name || occupied.has(existing.group)))
      group = existing.group
    else {
      group = stem
      for (let suffix = 2; occupied.has(group); suffix++) group = stem + ' (' + suffix + ')'
    }
  }
  const base = catalog.services.find((x) => x.group === group && !x.archived)
  const projects = [...new Set((body.projects || []).map((p) => text(p, 64)).filter(Boolean))]
  const projectInfo = Object.assign({}, ...catalog.services.map((x) => x.projectInfo || {}))
  for (const p of projects) if (!Object.hasOwn(projectInfo, p)) throw Error('Choose an existing project.')
  const kind = selected(body.kind || 'Website', kinds, 'resource type')
  const how = selected(body.actionMode || 'open', ['open', 'copy'], 'launch action')
  const belongsToSameApp = existing?.group === group
  const inheritApp = base && !belongsToSameApp
  const row = {
    ...(existing || {}),
    id,
    group,
    autoGroup: !text(body.group, 80),
    name,
    href: href.href,
    kind,
    actionMode: how,
    env: selected(body.env || '', environments, 'environment'),
    node: selected(body.node || '', ['', ...catalog.gear.filter((x) => x.rows).map((x) => x.name)], 'node'),
    network: selected(body.network || 'Unspecified', networks, 'network'),
    login: selected(body.login || 'Unspecified', logins, 'sign-in method'),
    note: text(body.note, 500),
    owner: text(body.owner, 80),
    aliases: text(body.aliases, 160),
    cat: inheritApp ? base.cat : selected(body.cat || base?.cat || 'Unsorted', serviceCategories, 'category'),
    desc: inheritApp ? base.desc : text(body.description ?? base?.desc, 150),
    alias: base?.alias || '',
    icon: base?.icon || 'apps',
    mark: base?.mark || '',
    projects,
    projectInfo: Object.fromEntries(projects.map((p) => [p, projectInfo[p]])),
    roles,
    revision: (existing?.revision || 0) + 1,
    people,
    source: existing?.source || 'Honey',
    editedAt: new Date().toISOString(),
  }
  const changeDescription = base && row.desc !== base.desc && (!patch || changed.has('description'))
  const changeCategory = base && row.cat !== base.cat && (!patch || changed.has('cat'))
  if (changeDescription || changeCategory) {
    for (const sibling of catalog.services.filter((item) => item.group === group && item !== existing)) {
      if (changeCategory || !patch) sibling.cat = row.cat
      if (changeDescription || !patch) sibling.desc = row.desc
      sibling.revision = (sibling.revision || 0) + 1
    }
  }
  if (!belongsToSameApp) {
    delete row.primary
    delete row.pinOrder
  }
  if (patch) {
    // The edit form supplies every field for validation. Persist only the controls
    // the person changed, preserving inherited defaults and imported row metadata.
    const fields = new Set([...changed].flatMap(key => Object.hasOwn(editableFields, key) ? editableFields[key] : []))
    if (changed.has('group') && !belongsToSameApp) {
      for (const key of ['cat','desc','alias','icon','mark','primary','pinOrder']) fields.add(key)
    }
    if (fields.size) {
      for (const field of fields) {
        if (row[field] === undefined) delete existing[field]
        else existing[field] = row[field]
      }
      existing.revision = row.revision
      existing.editedAt = row.editedAt
    }
    return id
  }
  if (existing)
    Object.assign(existing, row, {
      primary: row.primary,
      pinOrder: row.pinOrder,
    })
  else catalog.services.push(row)
  return id
}
