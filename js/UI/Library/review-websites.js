import { DOC_KINDS } from './model'
import { address } from './shared'

export function isExternalWebsite(row) {
  return !row.node && row.kind !== 'Inventory' && !DOC_KINDS.has(row.kind) &&
    (row.login === 'Provider account' || row.cat === 'Provider consoles') && Boolean(address(row.href))
}
