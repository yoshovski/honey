import { DOC_KINDS, ENV_ORDER, envTone } from './model'
import { address, esc } from './shared'
import './review-environments.css'

// Use only environments recorded on reachable destinations in this view.
export function reviewEnvironmentBadges(rows) {
  const found = new Set(rows.filter(row =>
    row.env && row.kind !== 'Inventory' && !DOC_KINDS.has(row.kind) && address(row.href),
  ).map(row => row.env))
  if (!found.size) return ''
  const ordered = [...new Set([...ENV_ORDER, ...found])].filter(env => found.has(env))
  return `<span class="rv-environments" role="group" aria-label="Available environments">${ordered.map(env =>
    `<span class="rv-env rv-env-${envTone(env)}">${esc(env)}</span>`,
  ).join('')}</span>`
}
