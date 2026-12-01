import { esc, i, t, button, options, copyMode } from './shared'
import { categories, kinds, linkUrl } from '../../../lib/catalog-options.mjs'
import { FUNCTIONAL_CATEGORIES, resolveReviewProject } from '../../../lib/review-taxonomy.mjs'

const field = (label, inputHtml) =>
  '<label class="editor-field"><span>' + label + '</span>' + inputHtml + '</label>'
const input = (name, value = '', attrs = '') =>
  '<input name="' + name + '" value="' + esc(value) + '" ' + attrs + '>'
const select = (name, list, value) => '<select name="' + name + '">' + options(list, value) + '</select>'
const check = (name, value, label, on) =>
  '<label class="check"><input type="checkbox" name="' +
  name +
  '" value="' +
  esc(value) +
  '"' +
  (on ? ' checked' : '') +
  '><span>' +
  esc(label) +
  '</span></label>'
const section = (name, contents, on = false) =>
  '<details class="editor-section"' +
  (on ? ' open' : '') +
  '><summary>' +
  name +
  i('expand_more') +
  '</summary><div class="editor-section-body">' +
  contents +
  '</div></details>'

export function destinationForm(lib, row, group) {
  const r = row || {}
  const base = lib.groups.get(group)?.[0] || {}
  const standalone = row?.autoGroup && lib.groups.get(group)?.length === 1

  const url = field(
    t('Web address (URL)', 'Indirizzo web (URL)'),
    input(
      'href',
      r.href,
      'type="text" inputmode="url" required autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="https://example.com/path"',
    ),
  )
  const name = field(
    t('Label (optional for bare URLs)', 'Etichetta (facoltativa per URL)'),
    input(
      'name',
      r.name,
      'maxlength="90" placeholder="' + t('Leave blank to use domain name', 'Lascia vuoto per usare il dominio') + '"',
    ),
  )

  const serviceName = key => lib.groupFieldValue(key)
  const app = field(
    t('Attach to service (optional)', 'Collega a un servizio (opzionale)'),
    input(
      'group',
      standalone ? '' : lib.combined ? serviceName(group) : group,
      'list="honey-groups" maxlength="80" placeholder="' +
        t('Standalone saved link', 'Link salvato indipendente') +
        '"',
    ) +
      '<datalist id="honey-groups">' +
      options([...lib.groups.keys()].map(key => lib.combined ? serviceName(key) : key)) +
      '</datalist>',
  )
  const desc = field(
    t('Service summary', 'Descrizione servizio'),
    input(
      'description',
      base.desc,
      'maxlength="150" placeholder="' + t('Short optional summary', 'Breve descrizione opzionale') + '"',
    ),
  )
  const note = field(
    t('Note', 'Nota'),
    '<textarea name="note" maxlength="500" rows="2" placeholder="' +
      t('Context or instructions for collaborators', 'Contesto o note utili') +
      '">' +
      esc(r.note) +
      '</textarea>',
  )
  const category = field(
    t('Category', 'Categoria'),
    select('cat', lib.combined ? FUNCTIONAL_CATEGORIES.map(c => c.key) : categories,
      (lib.combined ? lib.state.groupMap.get(group)?.category : base.cat) || lib.category || 'Unsorted'),
  )
  const layout =
    field(t('Resource kind', 'Tipo di risorsa'), select('kind', kinds, r.kind || 'Website')) +
    field(
      t('Environment', 'Ambiente'),
      select('env', ['', 'Production', 'Staging', 'Lab', 'Development', 'Standby'], r.env || ''),
    ) +
    field(
      t('Node', 'Nodo'),
      select('node', ['', ...(lib.cfg.gear || []).filter((x) => x.rows).map((x) => x.name)], r.node || ''),
    )
  const choice = field(
    t('Primary click behavior', 'Azione principale'),
    '<select name="actionMode"><option value="open">' +
      t('Open in browser', 'Apri nel browser') +
      '</option><option value="copy"' +
      (copyMode(r) ? ' selected' : '') +
      '>' +
      t('Copy address to clipboard', 'Copia indirizzo negli appunti') +
      '</option></select>',
  )
  const audience =
    '<p class="editor-hint">' +
    t(
      'Private to Admins unless shared below. You can also share later in 1 click.',
      'Privato per gli Admin salvo diversa scelta qui sotto.',
    ) +
    '</p><div class="check-group"><span class="check-locked">' +
    i('lock') +
    t('Admins (Always)', 'Admin (Sempre)') +
    '</span>' +
    (lib.cfg.library.audiences || [])
      .map(({ role, label }) => check('audiences', role, label || role, r.audiences?.includes(role)))
      .join('') +
    '</div>' +
    field(
      t('Individual account IDs', 'ID account individuali'),
      input(
        'people',
        (r.people || []).join(', '),
        'placeholder="' + t('Optional, comma-separated', 'Opzionale, separati da virgole') + '"',
      ),
    )
  const workspaceOptions = lib.combined ? lib.state.projects.flatMap(p => [
    {key:p.sourceName, label:p.name},
    ...p.children.map(child => ({key:child.sourceName, label:p.name + ' / ' + child.label})),
  ]) : Object.keys(lib.projects).map(key => ({key, label:key}))
  const currentSource = lib.combined ? resolveReviewProject(lib.state.projects, lib.project)?.sourceName : lib.project
  const memberships = r.projects || (currentSource ? [currentSource] : base.projects) || []
  const retained = lib.combined ? memberships.filter(key => !workspaceOptions.some(choice => choice.key === key)) : []
  const projects =
    retained.map(key => input('projects', key, 'type="hidden"')).join('') +
    '<div class="check-group">' +
    workspaceOptions
      .map((p) =>
        check(
          'projects',
          p.key,
          p.label,
          memberships.includes(p.key),
        ),
      )
      .join('') +
    '</div>'
  const more =
    field(
      t('Network', 'Rete'),
      select(
        'network',
        ['Unspecified', 'Internet', 'Tailscale', 'LAN'],
        r.network || (r.href?.includes('.ts.net') ? 'Tailscale' : 'Unspecified'),
      ),
    ) +
    field(
      t('Sign-in method', 'Metodo di accesso'),
      select(
        'login',
        ['Unspecified', 'Public', 'ZITADEL', 'App login', 'Provider account', 'Operator login'],
        r.login || 'Unspecified',
      ),
    ) +
    field(t('Owner', 'Responsabile'), input('owner', r.owner)) +
    field(t('Search aliases', 'Alias di ricerca'), input('aliases', r.aliases))

  const details =
    section(t('Visibility & sharing', 'Visibilità e condivisione'), audience, Boolean(row)) +
    '<div class="editor-grid">' +
    category +
    app +
    '</div>' +
    note +
    desc +
    section(lib.combined ? 'Business workspaces' : t('Assign to projects', 'Assegna a progetti'), projects) +
    section(
      t('Environment, type & network', 'Ambiente, tipo e rete'),
      '<div class="editor-grid">' + layout + choice + more + '</div>',
    )

  return (
    '<form class="lib-editor link-editor yc-form">' +
    url +
    '<small data-duplicate class="yc-dup-hint" role="status"></small>' +
    name +
    '<div class="yc-defaults-pill">' +
    i('shield_lock') +
    '<span data-defaults></span>' +
    '</div>' +
    (row ? details : section(t('Organize, attach to app, or share now', 'Organizza o condividi subito'), details)) +
    '<p role="alert" class="yc-alert"></p>' +
    '<footer class="yc-sheet-footer">' +
    (row
      ? '<div class="yc-archive-wrap">' +
        button('ask-archive', i('archive') + '<span>' + t('Archive', 'Archivia') + '</span>', 'yc-btn yc-btn-danger-ghost') +
        '<span class="yc-archive-confirm" hidden>' +
        button('archive', t('Confirm archive', 'Conferma archiviazione'), 'yc-btn yc-btn-danger') +
        button('cancel-archive', t('Keep', 'Annulla'), 'yc-btn yc-btn-ghost') +
        '</span></div>'
      : button('close', t('Cancel', 'Annulla'), 'yc-btn yc-btn-ghost')) +
    '<button type="submit" class="yc-btn yc-btn-primary">' +
    i('check') +
    '<span>' +
    (row ? t('Save changes', 'Salva modifiche') : t('Add link', 'Aggiungi link')) +
    '</span></button>' +
    '</footer></form>'
  )
}

export function readDestination(form, row) {
  const data = new FormData(form)
  return {
    ...Object.fromEntries(data),
    href: linkUrl(data.get('href')).href,
    id: row?.id,
    revision: row?.revision || 0,
    projects: data.getAll('projects'),
    audiences: data.getAll('audiences'),
    people: String(data.get('people') || '')
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean),
  }
}
