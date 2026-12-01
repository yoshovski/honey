import { defaultCategoryFor, defaultDisplayNameFor, validCategory } from './review-taxonomy.mjs'

function problem(status, message) {
  return Object.assign(Error(message), { status })
}

function metadataFields({ displayName, category, revision = 0 }) {
  return { displayName, category, revision }
}

export function visibleMetadata(catalog, records) {
  const saved = catalog.groupMetadata || {}
  const groups = new Set(records.map(row => row.group))
  return Object.fromEntries([...groups].filter(group => Object.hasOwn(saved, group)).map(group => [group, metadataFields(saved[group])]))
}

export function getGroupMetadata(catalog, records, group) {
  const row = records.find(item => item.group === group)
  if (!row) throw problem(404, 'App unavailable for this account.')
  const saved = catalog.groupMetadata || {}
  return {
    group,
    ...(Object.hasOwn(saved, group) ? metadataFields(saved[group]) : {
      displayName: defaultDisplayNameFor(group, catalog.portal?.groups?.[group]), category: defaultCategoryFor(group, row.cat, catalog.portal?.groups?.[group]), revision: 0,
    }),
  }
}

export function changeGroupMetadata(catalog, records, body) {
  const current = getGroupMetadata(catalog, records, body.group)
  const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : ''
  if (!displayName || displayName.length > 90) throw problem(400, 'Enter an app name between 1 and 90 characters.')
  if (!validCategory(body.category)) throw problem(400, 'Choose an available category.')
  if (body.revision !== current.revision) throw problem(409, 'This app changed. Reopen its editor to use the latest version.')
  if (current.displayName === displayName && current.category === body.category) return current
  const updated = { displayName, category: body.category, revision: current.revision + 1 }
  const saved = catalog.groupMetadata || {}
  catalog.groupMetadata = { ...saved, [current.group]: { ...(Object.hasOwn(saved, current.group) ? saved[current.group] : {}), ...updated } }
  return { group: current.group, ...updated }
}

function grantKeys(row) {
  const roles = (row?.roles || []).map(role => String(role).toLowerCase()).filter(role => role && role !== 'admin')
  return [...roles.map(role => 'role:' + role), ...(row?.people || []).map(id => 'person:' + id)]
}

// Keep grant versions with the destination so sharing and the invitation to pin commit together.
export function updateSharedPins(catalog, before, row) {
  const previous = new Set(before?.group === row.group ? grantKeys(before) : [])
  const grants = grantKeys(row)
  const added = grants.filter(key => !previous.has(key))
  if (!added.length && !row.sharePinGrants) return
  const versions = Object.fromEntries(grants.filter(key => previous.has(key) && row.sharePinGrants?.[key])
    .map(key => [key, row.sharePinGrants[key]]))
  if (added.length) {
    catalog.sharePinSequence = (catalog.sharePinSequence || 0) + 1
    for (const key of added) versions[key] = catalog.sharePinSequence
  }
  if (Object.keys(versions).length) row.sharePinGrants = versions
  else delete row.sharePinGrants
}

function pinSelection(records, user, saved, profileKey) {
  const visible = new Set(records.map(row => row.group))
  const profile = profileKey || user?.roles?.[0]
  const defaults = records.filter(row => row.pinOrder?.[profile])
    .sort((a, b) => a.pinOrder[profile] - b.pinOrder[profile]).map(row => row.group)
  const groups = new Set((saved?.groups || defaults).filter(group => visible.has(group)))
  const mine = new Set((user?.roles || []).map(role => 'role:' + role))
  if (user?.sub) mine.add('person:' + user.sub)
  const shares = records.filter(row => row.kind !== 'Inventory').flatMap(row =>
    grantKeys(row).filter(key => mine.has(key)).map(key => ({ group: row.group, version: row.sharePinGrants?.[key] || 0 }))
  ).sort((a, b) => a.version - b.version)
  // An existing shelf already records choices about legacy grants (version zero).
  const dismissed = new Map(Object.entries(saved?.dismissedShares || {}))
  for (const { group, version } of shares) {
    if (version > (dismissed.get(group) ?? (saved ? 0 : -1))) groups.add(group)
  }
  const latest = shares.at(-1)?.version || 0
  const personalRevision = saved?.revision || 0
  const revision = latest ? personalRevision + ':' + latest : personalRevision
  return { groups: [...groups], revision, shares }
}

export function personalPins(records, user, saved, profileKey) {
  const { groups, revision } = pinSelection(records, user, saved, profileKey)
  return { groups, revision }
}

export function changePersonalPins(records, user, saved, body, profileKey) {
  const current = pinSelection(records, user, saved, profileKey)
  const visible = new Set(records.map(row => row.group))
  let groups
  if (Array.isArray(body.groups)) {
    const migration = body.migrateLegacy === true
    if (migration ? Boolean(saved?.revision) : body.revision !== current.revision) {
      throw problem(409, 'Pins changed. Reload your selection and try again.')
    }
    if (body.groups.some(group => !visible.has(group))) throw problem(404, 'App unavailable for this account.')
    const selected = new Set(body.groups)
    if (migration) for (const share of current.shares) if (share.version > 0) selected.add(share.group)
    groups = [...selected]
  } else {
    if (typeof body.pinned !== 'boolean') throw problem(400, 'Choose whether to pin the app.')
    if (!visible.has(body.group)) throw problem(404, 'App unavailable for this account.')
    const selected = new Set(current.groups)
    if (body.pinned) selected.add(body.group)
    else selected.delete(body.group)
    groups = [...selected]
  }
  if (!body.migrateLegacy && groups.length === current.groups.length && groups.every((key, index) => key === current.groups[index])) return saved
  // Changing one visible pin should not change preferences for an archived app.
  const selected = new Set(groups)
  const dismissed = new Map(Object.entries(saved?.dismissedShares || {}))
  for (const group of selected) dismissed.delete(group)
  for (const { group, version } of current.shares) {
    if (!selected.has(group) && version > (dismissed.get(group) || 0)) dismissed.set(group, version)
  }
  for (const group of saved?.groups || []) if (!visible.has(group)) selected.add(group)
  return { groups: [...selected], revision: (saved?.revision || 0) + 1, dismissedShares: Object.fromEntries(dismissed) }
}
