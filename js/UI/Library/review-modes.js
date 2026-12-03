import './review-modes.css'
import { esc, i } from './shared'
import { hasAiContent } from './review-ai'

const modes = [
  ['home', 'Home', 'home'],
  ['ai', 'AI', 'auto_awesome'],
  ['directory', 'Directory', 'list_alt'],
]

export function renderModeNavigation(lib) {
  const links = modes.filter(([key]) => key !== 'ai' || hasAiContent(lib.state)).map(([key, name, icon]) => {
    const url = new URL('/', location.origin)
    url.searchParams.set('mode', key)
    // An explicit URL always wins. Only tabs in this window remember where the person left a mode.
    try {
      const storageKey = 'honey.portal.route.' + (lib.cfg.user?.email || lib.state.userName) + '.' + key
      if (key === lib.design) {
        const scope = new URLSearchParams()
        if (lib.project) scope.set('project', lib.project)
        if (!lib.project && lib.scope !== 'home') scope.set('scope', lib.scope)
        if (lib.category && !lib.project) scope.set('category', lib.category)
        sessionStorage.setItem(storageKey, scope.toString())
      } else if (key === 'directory') {
        const previous = new URLSearchParams(sessionStorage.getItem(storageKey) || '')
        for (const field of ['project', 'scope', 'category']) {
          if (previous.has(field)) url.searchParams.set(field, previous.get(field))
        }
      }
    } catch {}
    return `<a data-mode-link href="${esc(url.pathname + url.search)}"${lib.design === key ? ' aria-current="page"' : ''}>
      ${i(icon)}<span>${name}</span></a>`
  })
  return '<nav class="honey-modes" aria-label="Workspace views">' + links.join('') + '</nav>'
}

export function readWorkSet(lib) {
  if (!lib.state.realAdmin || !lib.state.isAdminView) return []
  let names
  try { names = JSON.parse(localStorage.getItem(lib.workSetKey)) } catch {}
  if (!Array.isArray(names)) {
    names = lib.workSet || []
  }
  return [...new Set(names.filter(name => lib.state.groupMap.has(name)))]
}
