export const esc = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch],
  )
export const i = (name) => '<i aria-hidden="true">' + esc(name) + '</i>'
export const t = (english, italian) => (window.i18n.lang === 'it' ? italian : english)
export const options = (list, selected) =>
  list
    .map(
      (item) =>
        '<option value="' +
        esc(item) +
        '"' +
        (item === selected ? ' selected' : '') +
        '>' +
        esc(item || '—') +
        '</option>',
    )
    .join('')
export const button = (action, label, cls = '', value = '', aria = '') =>
  '<button type="button" class="' +
  cls +
  '" data-action="' +
  action +
  '" data-value="' +
  esc(value) +
  '"' +
  (aria ? ' aria-label="' + esc(aria) + '"' : '') +
  '>' +
  label +
  '</button>'
export const materials = ['Guide', 'Repository', 'Task', 'Runbook', 'Project plan', 'Design file']
export const distinct = (items) => [...new Set(items.filter(Boolean))]
export const glyphs = {
  App: 'apps',
  Website: 'language',
  Console: 'terminal',
  API: 'data_object',
  Route: 'route',
  Repository: 'code',
  Guide: 'menu_book',
  Runbook: 'list_alt',
  Task: 'task_alt',
  'Project plan': 'checklist',
  'Design file': 'draw',
}
export const copyMode = (row) =>
  row.actionMode ? row.actionMode === 'copy' : ['API', 'Route'].includes(row.kind)
export function address(href) {
  try {
    const url = new URL(href)
    return ['https:', 'http:'].includes(url.protocol) ? url : null
  } catch {
    return null
  }
}
export function mark(row) {
  const source = row.mark
  if (source && /^\/(img|marks)\/[\w./-]+$/.test(source))
    return '<img class="lib-mark" src="' + esc(source) + '" alt="">'
  const palette = [...row.group].reduce((n, c) => n + c.charCodeAt(0), 0) % 6
  return '<span class="lib-mark symbol tint-' + palette + '">' + i(row.icon || 'apps') + '</span>'
}
export function primary(rows) {
  return (
    rows.find((r) => r.primary && address(r.href)) ||
    rows.find((r) => address(r.href) && !materials.includes(r.kind)) ||
    rows.find((r) => address(r.href))
  )
}
export function envLabel(env) {
  return (
    {
      Production: t('Production', 'Produzione'),
      Staging: 'Staging',
      Development: t('Development', 'Sviluppo'),
      Standby: 'Standby',
      Lab: 'Lab',
    }[env] || env
  )
}
export function resourceTitle(row) {
  return row.kind === 'API' && row.name === 'Copy API address' ? t('API endpoint', 'Endpoint API') : row.name
}
