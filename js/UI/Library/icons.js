import { esc, i } from './shared'

// Crisp inline SVG paths (24x24 viewBox) for bespoke brand squircles & micro-actions
const SVG = {
  workflow:
    '<circle cx="6" cy="7" r="2.6" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="18" cy="7" r="2.6" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="17.5" r="2.6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8.5 7.8h7M7.6 9.3l3.1 6M16.4 9.3l-3.1 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  connected:
    '<circle cx="5.5" cy="12" r="2.4" fill="currentColor"/><circle cx="12" cy="7.5" r="2.4" fill="currentColor"/><circle cx="12" cy="16.5" r="2.4" fill="currentColor"/><circle cx="18.5" cy="12" r="2.4" fill="currentColor"/><path d="M7.5 10.8l2.6-2M7.5 13.2l2.6 2M14 8.8l2.6 2M14 15.2l2.6-2" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
  pulse:
    '<path d="M3.5 12.5h3.8l2.3-5.2 3.4 9.4 2.5-6.2 1.8 2h3.2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  containers:
    '<rect x="4" y="5" width="6.8" height="6" rx="1.5" fill="currentColor"/><rect x="13.2" y="5" width="6.8" height="6" rx="1.5" fill="currentColor" opacity=".82"/><rect x="4" y="13" width="6.8" height="6" rx="1.5" fill="currentColor" opacity=".82"/><rect x="13.2" y="13" width="6.8" height="6" rx="1.5" fill="currentColor" opacity=".6"/>',
  flame:
    '<path d="M12.6 3.5c.4 3.2-2.2 4.8-2.2 7.5 0 1.6 1.1 2.8 2.6 2.8 1.9 0 2.9-1.6 2.7-3.7 2.2 1.5 3.3 3.8 3.3 6.2a7 7 0 1 1-14 0c0-3.7 2.6-6.6 5.2-8.7.6 1.2 1.5 1.8 2.4 1.8 0-2.1-.3-4.1 0-5.9Z" fill="currentColor"/>',
  bag:
    '<path d="M7.5 8.5V7a4.5 4.5 0 0 1 9 0v1.5h2.2l1.1 11.2a1.5 1.5 0 0 1-1.5 1.6H5.7a1.5 1.5 0 0 1-1.5-1.6L5.3 8.5h2.2Zm2 0h5V7a2.5 2.5 0 0 0-5 0v1.5Z" fill="currentColor"/>',
  orb:
    '<circle cx="12" cy="12" r="7.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 4.5c2.8 2.2 2.8 12.8 0 15M12 4.5c-2.8 2.2-2.8 12.8 0 15M4.8 12h14.4" fill="none" stroke="currentColor" stroke-width="1.6" opacity=".85"/>',
  spark:
    '<path d="M12 3.5l2.2 6.3 6.3 2.2-6.3 2.2-2.2 6.3-2.2-6.3-6.3-2.2 6.3-2.2L12 3.5Z" fill="currentColor"/>',
  shield:
    '<path d="M12 3.6l7 2.8v5.3c0 4.5-2.9 7.6-7 9.2-4.1-1.6-7-4.7-7-9.2V6.4l7-2.8Zm0 5.1a2.1 2.1 0 0 0-.9 4v2.6h1.8v-2.6a2.1 2.1 0 0 0-.9-4Z" fill="currentColor"/>',
  cube:
    '<path d="M12 3.5l7.5 4.3v8.4L12 20.5l-7.5-4.3V7.8L12 3.5Zm0 2.2L6.8 8.7 12 11.7l5.2-3-5.2-3Zm-6 4.7v5l5 2.9v-5l-5-2.9Zm12 0l-5 2.9v5l5-2.9v-5Z" fill="currentColor"/>',
  wave:
    '<path d="M4.5 13v-2M8.2 16V8M12 18.5v-13M15.8 15.5v-7M19.5 13v-2" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/>',
  link:
    '<path d="M10.2 13.8a4 4 0 0 1 0-5.6l2.2-2.2a4 4 0 0 1 5.6 5.6l-1.2 1.2M13.8 10.2a4 4 0 0 1 0 5.6l-2.2 2.2a4 4 0 0 1-5.6-5.6l1.2-1.2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  bot:
    '<rect x="4.5" y="7.5" width="15" height="11" rx="3.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="9.5" cy="13" r="1.4" fill="currentColor"/><circle cx="14.5" cy="13" r="1.4" fill="currentColor"/><path d="M12 4v3.5M9.5 4h5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  pen:
    '<path d="M12 4l6.5 11.2-3.7 3.8H9.2L5.5 15.2 12 4Zm0 4.5a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4Z" fill="currentColor"/>',
  clock:
    '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.1"/><path d="M12 7.5v4.8l3.3 2" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>',
  bars:
    '<rect x="4.5" y="13" width="3.5" height="6.5" rx="1" fill="currentColor"/><rect x="10.2" y="8.5" width="3.5" height="11" rx="1" fill="currentColor"/><rect x="16" y="4.5" width="3.5" height="15" rx="1" fill="currentColor"/>',
  arrows:
    '<rect x="5" y="5" width="4.4" height="4.4" rx="1.2" fill="currentColor"/><rect x="14.6" y="14.6" width="4.4" height="4.4" rx="1.2" fill="currentColor"/><path d="M14.6 6.2c0 2.8-.6 4-3.1 5.6-2.8 1.8-4.3 3-4.3 6h4.2c0-2.1.8-3.1 3.2-4.6 2.8-1.7 4.4-3.1 4.4-7h-4.4Z" fill="currentColor"/>',
  cells:
    '<path d="M12 3.4l6.8 3.9v7.8L12 19l-6.8-3.9V7.3L12 3.4Zm0 3.2L8 8.9v4.6l4 2.3 4-2.3V8.9l-4-2.3Z" fill="currentColor"/>',
  book:
    '<path d="M4.5 5.5A2.5 2.5 0 0 1 7 3h11.5v15.5H7a2.5 2.5 0 0 0-2.5 2V5.5Zm2.5-.5a.5.5 0 0 0-.5.5v11.2c.44-.13.91-.2 1.4-.2H16.5V5H7Zm2 3h5.5v1.8H9V8Zm0 3.5h4v1.8H9v-1.8Z" fill="currentColor"/>',
  cat:
    '<path d="M12 2C6.48 2 2 6.58 2 12.26c0 4.53 2.87 8.37 6.84 9.73.5.09.68-.22.68-.49 0-.24-.01-.88-.01-1.72-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.49-1.11-1.49-.91-.64.07-.63.07-.63 1 .07 1.53 1.05 1.53 1.05.9 1.57 2.35 1.12 2.92.85.09-.67.35-1.12.63-1.38-2.22-.26-4.56-1.14-4.56-5.07 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.71 0 0 .84-.28 2.75 1.05a9.3 9.3 0 0 1 5 0c1.91-1.33 2.75-1.05 2.75-1.05.55 1.41.2 2.45.1 2.71.64.72 1.03 1.63 1.03 2.75 0 3.94-2.34 4.81-4.57 5.06.36.32.68.94.68 1.9 0 1.37-.01 2.48-.01 2.82 0 .27.18.59.69.49A10.27 10.27 0 0 0 22 12.26C22 6.58 17.52 2 12 2Z" fill="currentColor"/>',
}

export const GITHUB_SVG = `<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">${SVG.github}</svg>`
export const WIKI_SVG = `<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">${SVG.wiki}</svg>`

// Bespoke Apple-style multi-stop squircle definitions by service group
const FALLBACK_GRADIENTS = [
  ['#3b82f6', '#1d4ed8'],
  ['#10b981', '#047857'],
  ['#8b5cf6', '#6d28d9'],
  ['#f59e0b', '#d97706'],
  ['#ec4899', '#be185d'],
  ['#06b6d4', '#0e7490'],
]

export function renderRichMark(row, size = 'md') {
  const groupName = String(row?.group || row?.name || 'App')
  const spec = row?.portalMark
  const shape = spec?.shape && Object.hasOwn(SVG,spec.shape) ? SVG[spec.shape] : ''
  if (shape || spec?.text || spec?.icon) {
    const inner = shape
      ? `<svg viewBox="0 0 24 24" class="yc-brand-svg" aria-hidden="true">${shape}</svg>`
      : spec.text ? `<span class="yc-brand-monogram">${esc(spec.text)}</span>` : i(spec.icon)
    const color = /^#[a-f0-9]{3,8}$/i
    const gradient = /^linear-gradient\(\d{1,3}deg,\s*#[a-f0-9]{3,8},\s*#[a-f0-9]{3,8}\)$/i
    return (
      '<span class="yc-icon yc-icon-' +
      size +
      ' yc-icon-bespoke" style="background:' +
      (color.test(spec.bg) || gradient.test(spec.bg) ? spec.bg : '#475569') +
      ';color:' +
      (color.test(spec.fg) ? spec.fg : '#fff') +
      '">' +
      inner +
      '</span>'
    )
  }

  const source = spec?.img || row?.mark
  if (source && /^\/(?:img|marks)\/(?:[\w-]+\/)*[\w.-]+\.(?:png|svg|jpe?g|webp)$/i.test(source)) {
    const isFullBleed = Boolean(spec?.bleed)
    return (
      '<span class="yc-icon yc-icon-' +
      size +
      (isFullBleed ? ' yc-icon-bleed' : ' yc-icon-plate') +
      '"><img src="' +
      esc(source) +
      '" alt="" loading="lazy" decoding="async"></span>'
    )
  }

  const hash = [...groupName].reduce((n, c) => n + c.charCodeAt(0), 0) % FALLBACK_GRADIENTS.length
  const [c1, c2] = FALLBACK_GRADIENTS[hash]
  const iconName = row?.autoGroup || row?.cat === 'Unsorted' ? 'link' : row?.icon || 'apps'
  return (
    '<span class="yc-icon yc-icon-' +
    size +
    ' yc-icon-bespoke" style="background:linear-gradient(145deg,' +
    c1 +
    ',' +
    c2 +
    ');color:#fff">' +
    i(iconName) +
    '</span>'
  )
}
