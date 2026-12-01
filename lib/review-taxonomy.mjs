const categoryDefinitions = [
  ["Home & media", "cottage", "Browse photos, listen to music, and control your home."],
  ["Productivity & knowledge", "library_books", "Find information, work with documents, and plan delivery."],
  ["Communication", "forum", "Handle conversations, email, messaging, and phone calls."],
  ["AI & assistants", "auto_awesome", "Use assistants, run models, and manage speech and embedding APIs."],
  ["Automation & scheduling", "schedule", "Book appointments, build workflows, and connect services."],
  ["Design & publishing", "palette", "Create designs, edit video, and publish websites and profiles."],
  ["Software development", "code", "Review code, run builds, and triage product feedback."],
  ["Business operations", "work", "Manage customers, invoices, client assets, and store operations."],
  ["Monitoring & logs", "monitoring", "Check availability and investigate metrics, logs, and model traces."],
  ["Server administration", "dns", "Manage hosts, container stacks, and cloud portals."],
  ["Networking", "lan", "Manage domains, DNS, tunnels, and private network connections."],
  ["Storage & databases", "database", "Administer databases, object storage, and network drives."],
  ["Security & access", "shield", "Manage sign-in, secrets, credentials, and login protection."],
  ["Unsorted", "inbox", "Services and saved links awaiting a category."],
]

export const FUNCTIONAL_CATEGORIES = categoryDefinitions.map(([key,icon,description]) => ({key,label:key,icon,description}))
const categoryKeys = new Set(FUNCTIONAL_CATEGORIES.map(category => category.key))
const legacyCategories = new Map([
  ['Home & family', 'Home & media'],
  ['Projects & business', 'Business operations'],
  ['Creative & productivity', 'Productivity & knowledge'],
  ['AI & automation', 'AI & assistants'],
  ['Infrastructure', 'Server administration'],
])

export const validCategory = key => categoryKeys.has(key)
export const defaultDisplayNameFor = (group, configured) => configured?.displayName || group
export function defaultCategoryFor(group, legacyCategory = 'Unsorted', configured) {
  if (validCategory(configured?.category)) return configured.category
  return (validCategory(legacyCategory) ? legacyCategory : legacyCategories.get(legacyCategory)) || 'Unsorted'
}

function strings(source, keys) {
  return Object.fromEntries(keys.filter(key => typeof source?.[key] === 'string').map(key => [key,source[key]]))
}

// Only describe groups, workspaces, nodes and destinations already authorized for this request.
// The catalog can also hold account configuration. None of those keys belong in this projection.
export function projectPortal(portal = {}, records = [], gear = []) {
  const members = new Map()
  const byProject = new Map()
  for (const row of records) {
    if (!members.has(row.group)) members.set(row.group,[])
    members.get(row.group).push(row)
    for (const project of row.projects || []) {
      if (!byProject.has(project)) byProject.set(project,[])
      byProject.get(project).push(row)
    }
  }
  const groups = Object.fromEntries([...members].flatMap(([name, rows]) => {
    if (!Object.hasOwn(portal.groups || {},name)) return []
    const source = portal.groups[name]
    if (!source || typeof source !== 'object') return []
    const group = strings(source,['displayName','category'])
    if (source.summary && (!source.summarySource || rows.some(row => row.desc === source.summarySource))) group.summary = String(source.summary)
    if (source.mark) {
      group.mark = strings(source.mark,['shape','icon','text','bg','fg','img'])
      if (source.mark.bleed) group.mark.bleed = true
    }
    if (['app','speech','gateway','provider'].includes(source.ai?.section)) {
      group.ai = strings(source.ai,['section','purpose','keywords','cluster','icon'])
      if (Number.isFinite(source.ai.order)) group.ai.order = source.ai.order
      if (source.ai.creatorLabel && rows.some(row => row.kind === 'App' && row.href)) group.ai.creatorLabel = String(source.ai.creatorLabel)
    }
    return [[name, group]]
  }))

  function workspace(source, allowChildren) {
    if (!source || typeof source.name !== 'string' || typeof source.sourceName !== 'string') return null
    const rows = byProject.get(source.sourceName) || []
    const children = allowChildren ? (source.children || []).map(child => workspace(child,false)).filter(Boolean) : []
    if (!rows.length && !children.length) return null
    const usable = [...rows,...children.flatMap(child => byProject.get(child.sourceName) || [])]
    const item = {...strings(source,['name','label','tracker']),sourceName:rows.length ? source.sourceName : '',children}
    if (typeof source.cover === 'string' && /^\/covers\/[\w.-]+\.(?:png|jpe?g|webp)$/i.test(source.cover)) item.cover = source.cover
    if (source.focusRowId && usable.some(row => row.id === source.focusRowId)) item.focusRowId = source.focusRowId
    if (source.priorityGroups) item.priorityGroups = source.priorityGroups.filter(key => usable.some(row => row.group === key))
    return item
  }
  const workspaces = Array.isArray(portal.workspaces) ? portal.workspaces.map(source => workspace(source,true)).filter(Boolean) : undefined
  const projectCategories = Object.fromEntries(Object.entries(portal.projectCategories || {}).filter(([name,cat]) => byProject.has(name) && validCategory(cat)))
  const nodes = Object.fromEntries(gear.filter(node => Array.isArray(node.rows) && Object.hasOwn(portal.nodes || {},node.name)).map(node => {
    const source = portal.nodes[node.name]
    return [node.name, {...strings(source,['shortRole','location','tailscale','wikiHref','tone','gradient']),
      ...(Number.isFinite(source.order) ? {order:source.order} : {}), ...(Number.isFinite(source.cfRoutes) ? {cfRoutes:source.cfRoutes} : {})}]
  }))
  return {enabled:true,groups,...(workspaces && {workspaces}),nodes,projectCategories}
}

export function resolveReviewProject(projects, route) {
  const key = String(route || '').trim().toLowerCase()
  if (!key) return undefined
  return projects.flatMap(project => [project,...(project.children || [])]).find(project =>
    [project.name,project.sourceName].some(value => value && value.toLowerCase() === key))
}
export function businessProjectsFor(sources = [], workspaces) {
  if (!workspaces) return sources
  const names = new Set()
  for (const workspace of workspaces) {
    const children = (workspace.children || []).filter(child => sources.includes(child.sourceName))
    if (sources.includes(workspace.sourceName) || children.length) names.add(workspace.name)
    for (const child of children) names.add(child.name)
  }
  return [...names]
}
export const legacyReviewCategory = (name, portal) => Object.hasOwn(portal?.projectCategories || {}, name) ? portal.projectCategories[name] : ''

export function visibleCategories(groups) {
  const byCategory = new Map()
  for (const group of groups) {
    if (!byCategory.has(group.category)) byCategory.set(group.category, [])
    byCategory.get(group.category).push(group)
  }
  return FUNCTIONAL_CATEGORIES.filter(category => byCategory.has(category.key)).map(category => {
    const members = byCategory.get(category.key)
    return {...category, count:members.length, groups:members}
  })
}

// Every source project already contains only rows this account may see. Native rows and IDs
// are retained so that a union in the parent never changes what editing a child link updates.
export function buildReviewProjects(sourceProjects, workspaces) {
  if (!workspaces) return sourceProjects.map(project => ({...project,sourceName:project.name,sourceNames:[project.name],label:project.name,children:[]}))
  const byName = new Map(sourceProjects.map(project => [project.name, project]))
  return workspaces.flatMap((workspace, order) => {
    const parent = byName.get(workspace.sourceName)
    const children = (workspace.children || []).flatMap(child => {
      const project = byName.get(child.sourceName)
      return project ? [{...project, ...child, sourceNames:[child.sourceName], parentName:workspace.name, children:[]}] : []
    })
    if (!parent && !children.length) return []
    const sources = [parent, ...children].filter(Boolean)
    const union = field => [...new Set(sources.flatMap(project => project[field]))]
    const rows = union('rows')
    return [{
      ...sources[0], ...workspace, label:workspace.label || workspace.name, order,
      sourceNames:[workspace.sourceName, ...children.map(child => child.sourceName)].filter(Boolean), parentName:'', children,
      rows, liveRows:union('liveRows'), docRows:union('docRows'), groups:union('groups'), totalLinks:rows.length,
    }]
  })
}
