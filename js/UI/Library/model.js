import { address, copyMode, distinct, envLabel, primary, resourceTitle, t } from './shared'
import { categoryName } from './categories'
import { renderRichMark } from './icons'
import { linkUrl } from '../../../lib/catalog-options.mjs'
import { buildReviewProjects, businessProjectsFor, defaultCategoryFor, defaultDisplayNameFor, validCategory, visibleCategories } from '../../../lib/review-taxonomy.mjs'

export const ENV_ORDER = ['Production', 'Staging', 'Lab', 'Development', '', 'Standby']
export const DOC_KINDS = new Set(['Guide', 'Repository', 'Task', 'Runbook', 'Project plan', 'Design file'])

export const CATEGORY_STYLE = {
  'Home & family': {
    order: 0,
    icon: 'photo_library',
    gradient: 'linear-gradient(135deg, #f43f5e, #fb923c)',
  },
  'AI & automation': {
    order: 1,
    icon: 'auto_awesome',
    gradient: 'linear-gradient(135deg, #8b5cf6, #ec4899)',
  },
  'Projects & business': {
    order: 2,
    icon: 'rocket_launch',
    gradient: 'linear-gradient(135deg, #0ea5e9, #2563eb)',
  },
  'Creative & productivity': {
    order: 3,
    icon: 'layers',
    gradient: 'linear-gradient(135deg, #10b981, #0d9488)',
  },
  Infrastructure: {
    order: 4,
    icon: 'dns',
    gradient: 'linear-gradient(135deg, #f59e0b, #d97706)',
  },
  'Provider consoles': {
    order: 5,
    icon: 'cloud',
    gradient: 'linear-gradient(135deg, #6366f1, #4f46e5)',
  },
}

export function shortEnvName(env) {
  return (
    {
      Production: 'Prod',
      Staging: 'Stage',
      Lab: 'Lab',
      Development: 'Dev',
      Standby: 'Standby',
    }[env] || env
  )
}

export function detectPastedUrl(raw) {
  const trimmed = String(raw || '').trim()
  if (!trimmed || /\s/.test(trimmed)) return null
  const looksLikeUrl =
    /^https?:\/\//i.test(trimmed) ||
    (/^[a-z0-9-]+(\.[a-z0-9-]+)+([/:?#].*)?$/i.test(trimmed) && !trimmed.endsWith('.'))
  if (!looksLikeUrl) return null
  try {
    return linkUrl(trimmed).href
  } catch {
    return null
  }
}

export function formatEndpointAddress(href) {
  const url = address(href)
  if (!url) return ''
  const host = url.host
  const cleanPath = url.pathname.replace(/\/+$/, '')
  if (!cleanPath) return host
  const trackerMatch = cleanPath.match(/\/tracker\/([^/]+)$/)
  if (trackerMatch) return `${host} · ${trackerMatch[1]}`
  if (host === 'github.com') {
    const parts = cleanPath.split('/').filter(Boolean)
    return parts.length >= 2 ? `github.com/${parts[0]}/${parts[1]}` : host + cleanPath
  }
  if (cleanPath.length <= 24) return host + cleanPath
  const tail = cleanPath.split('/').filter(Boolean).at(-1) || ''
  return tail ? `${host}/…/${tail}` : host
}

export function networkTag(row) {
  const url = address(row?.href)
  if (row?.network && !['Unspecified', 'Internet'].includes(row.network)) return row.network
  if (url?.hostname.endsWith('.ts.net')) return 'Tailscale'
  if (url?.hostname.endsWith('.local') || /^192\.168\.|^10\./.test(url?.hostname || '')) return 'LAN'
  return ''
}

export function audienceBadges(row) {
  if (!row?.audiences) return []
  const roles = row.audiences.filter((r) => r !== 'admin')
  const out = roles.map(role => row.audienceLabels?.[role] || role)
  if (row.people?.length) out.push(t('Custom', 'Utente'))
  return out
}

export function audienceSummary(row) {
  const list = audienceBadges(row)
  return list.length ? `${t('Shared', 'Condiviso')} · ${list.join(', ')}` : t('Private', 'Privato')
}

export function isSharedExternally(row) {
  return audienceBadges(row).length > 0
}

export function envTone(env) {
  return (
    {
      Production: 'prod',
      Staging: 'staging',
      Lab: 'lab',
      Development: 'dev',
      Standby: 'standby',
    }[env] || 'neutral'
  )
}

export function cleanEndpointTitle(row, groupName = '') {
  const raw = resourceTitle(row)
  const lower = raw.toLowerCase()
  const grp = String(groupName || row.group || '').toLowerCase()
  if (
    row.env &&
    (lower === `open ${grp}` ||
      lower === grp ||
      /^open\s+(staging\s+)?(inbox|studio|editor|scheduler|vault|billing|portal)$/i.test(raw) ||
      lower === 'standby vault' ||
      lower === 'management console')
  ) {
    return envLabel(row.env)
  }
  if (lower === `open ${grp}`) return row.group || raw
  return raw
}

export function appMark(row, size = 'md') {
  return renderRichMark(row, size)
}

export function isLooseLinkGroup(rows) {
  const active = rows.filter((r) => address(r.href))
  if (!active.length) return false
  if (active.length === 1) {
    const only = active[0]
    if (only.autoGroup || only.cat === 'Unsorted' || ['Website', 'Other'].includes(only.kind)) {
      return true
    }
  }
  return false
}

export function buildDeploymentUnits(rows, groupName = '') {
  const live = rows
    .filter((r) => address(r.href) && !DOC_KINDS.has(r.kind) && r.kind !== 'Inventory')
    .sort(
      (a, b) =>
        ENV_ORDER.indexOf(a.env || '') - ENV_ORDER.indexOf(b.env || '') ||
        Number(Boolean(b.primary)) - Number(Boolean(a.primary)) ||
        Number(copyMode(a)) - Number(copyMode(b)),
    )

  const units = []
  const consumed = new Set()

  for (const row of live) {
    if (consumed.has(row.id)) continue
    const url = address(row.href)
    let companionApi = null

    if (!copyMode(row) && row.env && url) {
      companionApi = live.find(
        (other) =>
          other.id !== row.id &&
          !consumed.has(other.id) &&
          other.env === row.env &&
          copyMode(other) &&
          address(other.href)?.host === url.host,
      )
    } else if (copyMode(row) && row.env && url) {
      const companionUi = live.find(
        (other) =>
          other.id !== row.id &&
          !consumed.has(other.id) &&
          other.env === row.env &&
          !copyMode(other) &&
          address(other.href)?.host === url.host,
      )
      if (companionUi) {
        consumed.add(row.id)
        consumed.add(companionUi.id)
        units.push({
          id: companionUi.id,
          env: companionUi.env || '',
          title: cleanEndpointTitle(companionUi, groupName),
          host: url.host,
          fullAddress: formatEndpointAddress(companionUi.href),
          apiAddress: formatEndpointAddress(row.href),
          node: companionUi.node || row.node || '',
          network: networkTag(companionUi) || networkTag(row),
          openRow: companionUi,
          copyRow: row,
          primaryRow: companionUi,
        })
        continue
      }
    }

    consumed.add(row.id)
    if (companionApi) consumed.add(companionApi.id)

    units.push({
      id: row.id,
      env: row.env || '',
      title: cleanEndpointTitle(row, groupName),
      host: url?.host || '',
      fullAddress: formatEndpointAddress(row.href),
      apiAddress: companionApi ? formatEndpointAddress(companionApi.href) : '',
      node: row.node || companionApi?.node || '',
      network: networkTag(row),
      openRow: copyMode(row) ? null : row,
      copyRow: companionApi || row,
      primaryRow: row,
    })
  }

  return units
}

export function buildPortalState(cfg, pins, locale = 'en', previewRole = 'self', combined = false) {
  const realAdmin = Boolean(cfg.library?.manage)
  const realRoles = cfg.user?.roles || []
  const realRole = realAdmin ? 'admin' : realRoles[0] || 'guest'
  const effectiveRole = realRole
  const isAdminView = realAdmin
  const portal = cfg.library?.portal || {}
  const audienceLabels = Object.fromEntries((cfg.library?.audiences || []).map(role => [role.role, role.label]))
  const visibleServices = (cfg.services || []).map(row => ({...row,
    ...(Object.hasOwn(portal.groups || {},row.group) && {portalMark:portal.groups[row.group].mark}),
    ...(realAdmin && {audienceLabels})}))

  const rawGroups = new Map()
  for (const row of visibleServices) {
    if (!rawGroups.has(row.group)) rawGroups.set(row.group, [])
    rawGroups.get(row.group).push(row)
  }

  const activePins = pins || []

  const apps = []
  const looseLinks = []
  const groupMap = new Map()

  for (const [name, rows] of rawGroups) {
    const first = rows[0]
    const units = buildDeploymentUnits(rows, name)
    const primaryUnits = units.filter((u) => (u.openRow || u.copyRow)?.kind !== 'Route')
    const cardUnits = primaryUnits.length ? primaryUnits : units
    const docs = rows.filter((r) => address(r.href) && DOC_KINDS.has(r.kind))
    const guide = docs.find((r) => r.kind === 'Guide') || null
    const repo = docs.find((r) => r.kind === 'Repository') || null
    const inventoryNodes = rows.filter((r) => r.kind === 'Inventory').map((r) => r.node)
    const nodes = distinct([...rows.map((r) => r.node), ...inventoryNodes])
    const sourceProjects = distinct(rows.flatMap((r) => r.projects || []))
    const projects = combined ? businessProjectsFor(sourceProjects, portal.workspaces) : sourceProjects
    const defaults = Object.hasOwn(portal.groups || {}, name) ? portal.groups[name] : null
    const metadata = combined && Object.hasOwn(cfg.library?.groupMetadata || {}, name) ? cfg.library.groupMetadata[name] : null
    const displayName = combined ? metadata?.displayName || defaultDisplayNameFor(name, defaults) : name
    const category = combined
      ? (validCategory(metadata?.category) ? metadata.category : defaultCategoryFor(name, first.cat, defaults))
      : first.cat || 'Unsorted'
    const envs = distinct(cardUnits.map((u) => u.env))
    const pinnedRow = rows.find((r) => activePins.includes(r.id)) || null
    const launchRow = pinnedRow || primary(rows) || null
    const desc =
      (locale === 'it' && first.desc_it ? first.desc_it : first.desc) ||
      first.note ||
      ''

    const loose = isLooseLinkGroup(rows)
    const entityType = loose ? 'link' : 'app'
    const multiChoice = cardUnits.length > 1

    const envCaption = multiChoice
      ? envs.length >= 2
        ? envs.map(shortEnvName).join(' · ')
        : `${cardUnits.length} ${t('endpoints', 'endpoint')}`
      : envs[0]
        ? shortEnvName(envs[0])
        : ''

    const envBadgeTone = multiChoice
      ? envs.includes('Production') && envs.includes('Lab')
        ? 'prod-lab'
        : envs.includes('Production') && envs.includes('Staging')
          ? 'prod-stage'
          : envTone(envs[0] || '')
      : envTone(envs[0] || '')

    const nodeSummary =
      nodes.length === 0
        ? ''
        : nodes.length === 1
          ? nodes[0]
          : nodes.length === 3
            ? 'all 3 nodes'
            : nodes.join(' · ')

    const item = {
      name,
      entityType,
      displayName,
      ai: defaults?.ai,
      summary: defaults?.summary,
      metadataRevision: metadata?.revision || 0,
      sourceProjects,
      first,
      rows,
      units,
      cardUnits,
      docs,
      guide,
      repo,
      nodes,
      nodeSummary,
      projects,
      envs,
      multiChoice,
      envCaption,
      envBadgeTone,
      pinnedRow,
      launchRow,
      desc,
      category,
      primaryAddress: launchRow ? formatEndpointAddress(launchRow.href) : '',
      primaryHost: launchRow ? address(launchRow.href)?.host || '' : '',
    }

    groupMap.set(name, item)
    if (entityType === 'link') looseLinks.push(item)
    else apps.push(item)
  }

  looseLinks.sort((a, b) =>
    String(b.first.editedAt || '').localeCompare(String(a.first.editedAt || '')),
  )
  apps.sort((a, b) => a.displayName.localeCompare(b.displayName))

  const projectNames = distinct(visibleServices.flatMap(row => row.projects || []))
  const sourceProjects = projectNames.map(name => {
      const row = visibleServices.find(entry => entry.projects?.includes(name) && Object.hasOwn(entry.projectInfo || {},name))
      const meta = row?.projectInfo[name] || []
      const projectRows = visibleServices.filter((r) => r.projects?.includes(name) && address(r.href))
      const projectGroups = [...groupMap.values()].filter((g) => g.sourceProjects.includes(name))
      const liveRows = projectRows.filter((r) => !DOC_KINDS.has(r.kind))
      const docRows = projectRows.filter((r) => DOC_KINDS.has(r.kind))

      return {
        name,
        icon: meta[0] || 'folder',
        subtitle: meta[1] || '',
        tone: meta[2] || 'blue',
        leadApp: projectGroups.some(group => group.name === meta[3]) ? meta[3] : '',
        order: meta[4] ?? 99,

        rows: projectRows,
        liveRows,
        docRows,
        groups: projectGroups,
        totalLinks: projectRows.length,
      }
    })
    .filter((p) => p.totalLinks > 0 || (combined && p.groups.length > 0))
    .sort((a, b) => a.order - b.order)
  const projects = combined ? buildReviewProjects(sourceProjects, portal.workspaces) : sourceProjects

  const pinnedGroups = distinct(
    activePins
      .map((id) => visibleServices.find((r) => r.id === id && address(r.href))?.group)
      .filter(Boolean),
  )
    .map((g) => groupMap.get(g))
    .filter(Boolean)

  const homeNames = cfg.library?.home || []

  const everydayApps = homeNames
    .map((n) => groupMap.get(n))
    .filter((g) => g && g.entityType === 'app')

  const favoriteApps = [
    ...pinnedGroups,
    ...everydayApps.filter((e) => !pinnedGroups.some((p) => p.name === e.name)),
  ]

  const directSharedItems = [...groupMap.values()].filter(
    (g) => g.projects.length === 0 && g.rows.some((r) => address(r.href)),
  )

  const rawNodes = isAdminView ? (cfg.gear || []).filter((g) => Array.isArray(g.rows)) : []
  const nodes = rawNodes
    .map((n) => {
      const meta = {
        order: 9,
        shortRole: 'Server Node',
        location: '',
        tailscale: '',
        wikiHref: '',
        cfRoutes: 0,
        tone: 'neutral',
        gradient: 'linear-gradient(135deg, #64748b, #334155)',
        ...(Object.hasOwn(portal.nodes || {},n.name) ? portal.nodes[n.name] : {}),
      }
      const hostedApps = apps.filter((a) => a.nodes.includes(n.name))
      return {
        ...n,
        ...meta,
        hostedApps,
        containerCount: n.rows.length,
      }
    })
    .sort((a, b) => a.order - b.order)

  const totalContainers = nodes.reduce((sum, n) => sum + n.containerCount, 0)

  const heroCategories = Object.entries(CATEGORY_STYLE)
    .map(([key, style]) => {
      const catApps = apps.filter((a) => a.category === key)
      const favNames = new Set(favoriteApps.map((f) => f.name))
      const topApps = [
        ...catApps.filter((a) => favNames.has(a.name)),
        ...catApps.filter((a) => !favNames.has(a.name)),
      ]
      return {
        key,
        label: categoryName(key),
        icon: style.icon,
        gradient: style.gradient,
        order: style.order,
        count: catApps.length,
        sampleNames: topApps
          .slice(0, 3)
          .map((a) => a.name)
          .join(' · '),
        sampleIcons: topApps.slice(0, 3),
        apps: catApps,
      }
    })
    .filter((c) => c.count > 0)
    .sort((a, b) => a.order - b.order)

  return {
    combined,
    categories: combined ? visibleCategories(groupMap.values()) : [],
    realAdmin,
    realRole,
    effectiveRole,
    isAdminView,
    previewRole:'self',
    portal,
    userName: cfg.user?.name || 'Account',
    visibleServices,
    groupMap,
    apps,
    looseLinks,
    projects,
    favoriteApps,
    directSharedItems,
    heroCategories,
    nodes,
    totalContainers,
    repos: isAdminView ? (cfg.gear || []).filter((g) => address(g.href)) : [],
    archived: isAdminView ? cfg.library?.archived || [] : [],
    snapshot: cfg.library?.snapshot || '',
  }
}

export function searchCatalog(state, rawQuery) {
  const q = String(rawQuery || '').trim().toLowerCase()
  if (!q) return { pastedUrl: null, entries: [], matchedProjects: [], matchedNodes: [] }

  const pastedUrl = state.realAdmin ? detectPastedUrl(rawQuery) : null
  const words = q.split(/\s+/).filter(Boolean)
  const envMap = {
    prod: 'production',
    production: 'production',
    stage: 'staging',
    staging: 'staging',
    lab: 'lab',
    dev: 'development',
    development: 'development',
    standby: 'standby',
  }
  const wantsDocs = words.some((w) =>
    ['wiki', 'guide', 'doc', 'docs', 'repo', 'github', 'source', 'task', 'plan', 'runbook'].includes(w),
  )
  const exactGroup = [...state.groupMap.values()].some((g) => g.name.toLowerCase() === q || g.displayName?.toLowerCase() === q)
  const exactNode = state.nodes.some((n) => n.name.toLowerCase() === q)
  // A functional category such as “Software development” names a purpose, even though
  // one of its words is also an environment name.
  const categoryWords = new Set((state.categories || []).filter(category => q.includes(category.label.toLowerCase()))
    .flatMap(category => category.label.toLowerCase().split(/\s+/)))
  const envToken = !exactGroup && !exactNode && words.length > 1
    ? words.find(w => Object.hasOwn(envMap, w) && !categoryWords.has(w)) : null

  const entries = state.visibleServices
    .filter((r) => {
      if (!address(r.href)) return false
      if (envToken && (r.env || '').toLowerCase() !== envMap[envToken]) return false
      const group = state.groupMap.get(r.group)
      const haystack = [
        r.group,
        group?.displayName,
        resourceTitle(r),
        r.name,
        r.alias,
        r.aliases,
        r.desc,
        state.combined ? group?.category : r.cat,
        r.href,
        r.env,
        r.kind,
        r.node,
        networkTag(r),
        ...(r.projects || []),
        ...(state.combined ? businessProjectsFor(r.projects,state.portal?.workspaces) : []),
      ]
        .join(' ')
        .toLowerCase()
      return words.filter((w) => w !== envToken).every((w) => haystack.includes(w))
    })
    .map((r) => {
      let score = 0
      const titleLower = resourceTitle(r).toLowerCase()
      const group = state.groupMap.get(r.group)
      const groupLower = (group?.displayName || r.group || '').toLowerCase()
      const hostLower = (address(r.href)?.host || '').toLowerCase()
      const isDoc = DOC_KINDS.has(r.kind)

      if (groupLower === q || titleLower === q) score += 100
      if (groupLower.startsWith(q) || titleLower.startsWith(q)) score += 50
      for (const w of words) {
        if (titleLower.includes(w)) score += 30
        if (groupLower.includes(w)) score += 22
        if (hostLower.includes(w)) score += 18
        if ((r.alias || '').toLowerCase().includes(w)) score += 16
        if ((r.node || '').toLowerCase() === w) score += 20
        if ((r.projects || []).some((p) => p.toLowerCase().includes(w))) score += 12
      }
      if (!wantsDocs && !isDoc) score += 25
      if (r.kind === 'Console' || r.kind === 'App') score += 12
      if (r.primary) score += 6
      if (r.env === 'Production') score += 4

      return {
        row: r,
        group: state.groupMap.get(r.group),
        score,
        addressText: formatEndpointAddress(r.href),
        network: networkTag(r),
      }
    })
    .sort((a, b) => b.score - a.score || a.row.group.localeCompare(b.row.group))

  const searchableProjects = state.combined ? state.projects.flatMap(project => [project, ...project.children]) : state.projects
  const matchedProjects = searchableProjects.filter((p) =>
    words.every(w => [p.name, p.label, p.sourceName, p.subtitle, p.tracker].join(' ').toLowerCase().includes(w)),
  )

  const matchedNodes = state.nodes.filter((n) =>
    words.every((w) => `${n.name} ${n.shortRole} ${n.location} ${n.tailscale}`.toLowerCase().includes(w)),
  )

  return { pastedUrl, entries, matchedProjects, matchedNodes }
}

export function portalBrand(lib) {
  const name = lib.cfg.ui?.name || 'Honey'
  const configured = lib.cfg.ui?.icon
  const path = typeof configured === 'string' ? '/' + configured.replace(/^\//, '') : ''
  const icon = /^\/(?:config|img|marks)\/[\w.-]+(?:\/[\w.-]+)*\.(?:png|jpe?g|svg|webp|ico)$/i.test(path) &&
    !path.split('/').some(part => part === '.' || part === '..') ? path : '/img/icon.png'
  return { name, icon }
}
