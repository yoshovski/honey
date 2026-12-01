import { address, button, copyMode, esc, i, resourceTitle, t } from './shared'
import { preferences } from './preferences'
import { formatEndpointAddress } from './model'

export function renderLaunch(ctx, row, innerHtml, cls = '', ariaLabel = '') {
  if (!row || !address(row.href)) return ''
  if (copyMode(row)) {
    return button('copy', innerHtml, cls, row.id, ariaLabel || `${t('Copy', 'Copia')} ${resourceTitle(row)}`)
  }
  const newTab = ctx.config.get('open_new_tab')
  return (
    '<a data-launch class="' +
    esc(cls) +
    '" href="' +
    esc(row.href) +
    '"' +
    (typeof row.healthUrl === 'string' && row.healthUrl ? ' data-health-url="' + esc(row.healthUrl) + '"' : '') +
    (newTab ? ' target="_blank" rel="noopener noreferrer"' : '') +
    (ariaLabel ? ' aria-label="' + esc(ariaLabel) + '"' : '') +
    '>' +
    innerHtml +
    '</a>'
  )
}

export function renderShareSheet(row, audiences = []) {
  const check = (key, title, descText) =>
    '<label class="yc-share-option">' +
    '<div><strong>' +
    esc(title) +
    '</strong><small>' +
    esc(descText) +
    '</small></div>' +
    '<input type="checkbox" name="audiences" value="' +
    esc(key) +
    '"' +
    (row.audiences?.includes(key) ? ' checked' : '') +
    '>' +
    '</label>'

  return (
    '<div class="yc-share-header">' +
    '<strong>' +
    esc(resourceTitle(row)) +
    '</strong>' +
    '<span>' +
    esc(formatEndpointAddress(row.href)) +
    '</span>' +
    '</div>' +
    '<form class="lib-editor share-form yc-clean-form">' +
    '<div class="yc-list-card">' +
    '<div class="yc-share-option is-owner">' +
    '<div><strong>' + t('Administrators', 'Amministratori') + '</strong><small>' +
    t('Always have access', 'Hanno sempre accesso') +
    '</small></div>' +
    '<span class="yc-owner-tag">' +
    t('Included', 'Inclusi') +
    '</span>' +
    '</div>' +
    audiences.map(({ role, label }) => check(role, label || role, t('Share this link', 'Condividi questo link'))).join('') +
    '</div>' +
    '<details class="yc-quiet-details"><summary>' +
    t('Share with specific account IDs', 'Condividi con ID account specifici') +
    i('expand_more') +
    '</summary><input name="people" class="yc-input" value="' +
    esc((row.people || []).join(', ')) +
    '" aria-label="' + esc(t('Account IDs, separated by commas', 'ID account separati da virgole')) + '"></details>' +
    '<p class="yc-sheet-lead">' + t(
      'Sharing grants access to this link only. Its app is pinned on Home for each new recipient.',
      'La condivisione dà accesso solo a questo link. La sua app viene fissata nella Home di ogni nuovo destinatario.',
    ) + '</p>' +
    '<p role="alert" class="yc-alert"></p>' +
    '<div class="yc-form-actions">' +
    button('close', t('Cancel', 'Annulla'), 'yc-secondary-pill') +
    '<button type="submit" class="yc-primary-pill">' +
    t('Save', 'Salva') +
    '</button>' +
    '</div></form>'
  )
}

export function renderNodeList(nodes, snapshot) {
  return (
    (snapshot ? '<p class="yc-sheet-lead">' + t('Snapshot', 'Aggiornato') + ' · ' + esc(snapshot) + '</p>' : '') +
    '<div class="yc-list-card">' +
    nodes
      .map((n) =>
        button(
          'node',
          '<span class="yc-sheet-row-main"><strong>' +
            esc(n.name) +
            '</strong><span class="yc-sheet-host">' +
            esc(n.rows.length + ' containers') +
            '</span></span>' +
            i('chevron_right'),
          'yc-sheet-row yc-clickable-row',
          n.name,
        ),
      )
      .join('') +
    '</div>'
  )
}

export function renderSingleNode(node, snapshot) {
  return (
    '<div class="yc-node-back">' +
    button('nodes', i('arrow_back') + '<span>' + t('Servers', 'Server') + '</span>', 'yc-soft-chip') +
    '<small>' +
    esc(node.rows.length + ' containers' + (snapshot ? ' · ' + snapshot : '')) +
    '</small></div>' +
    '<div class="yc-list-card">' +
    node.rows
      .map(
        (r) =>
          '<div class="yc-sheet-row">' +
          '<div class="yc-sheet-row-main"><strong>' +
          esc(r.name) +
          '</strong><span class="yc-sheet-host">' +
          esc(r.stack || 'standalone') +
          '</span></div>' +
          '<span class="yc-muted-tag">' +
          esc(r.state) +
          '</span></div>',
      )
      .join('') +
    '</div>'
  )
}

export function renderRepoInventory(ctx, repos) {
  return (
    '<div class="yc-list-card">' +
    repos
      .map((r) =>
        renderLaunch(
          ctx,
          r,
          '<span class="yc-sheet-row-main"><strong>' +
            esc(r.name) +
            '</strong><span class="yc-sheet-host">' +
            esc(formatEndpointAddress(r.href)) +
            '</span></span>' +
            i('north_east'),
          'yc-sheet-row yc-clickable-row',
        ),
      )
      .join('') +
    '</div>'
  )
}

export function renderArchiveList(archived) {
  if (!archived.length) {
    return '<p class="yc-empty-note">' + t('Nothing archived.', 'Nessun elemento archiviato.') + '</p>'
  }
  return (
    '<div class="yc-list-card">' +
    archived
      .map(
        (r) =>
          '<div class="yc-sheet-row">' +
          '<div class="yc-sheet-row-main"><strong>' +
          esc(r.group) +
          '</strong><span class="yc-sheet-host">' +
          esc(r.name) +
          '</span></div>' +
          button('restore', t('Restore', 'Ripristina'), 'yc-secondary-pill', r.id) +
          '</div>',
      )
      .join('') +
    '</div>'
  )
}

export function renderPreferencesSheet(config, state) {
  const links = []
  if (state.isAdminView) {
    if (state.nodes.length) links.push(button('nodes', i('dns') + t('Servers', 'Server'), 'yc-secondary-pill'))
    if (state.repos.length) links.push(button('repos', i('code') + t('Repositories', 'Repository'), 'yc-secondary-pill'))
    if (state.archived.length) links.push(button('archive-list', i('archive') + t('Archived links', 'Link archiviati'), 'yc-secondary-pill'))
  }
  return preferences(config) + (links.length ? '<div class="yc-form-actions">' + links.join('') + '</div>' : '')
}
