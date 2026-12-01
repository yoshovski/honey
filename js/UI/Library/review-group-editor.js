import './review-group-editor.css'
import { FUNCTIONAL_CATEGORIES, defaultCategoryFor, defaultDisplayNameFor } from '../../../lib/review-taxonomy.mjs'
import { esc } from './shared'

async function post(path, body) {
  const response = await fetch('/api/library/' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  if (!response.ok) throw Object.assign(Error(await response.text()), { status: response.status })
  return response.json()
}

export function openGroupEditor(lib, group) {
  const item = lib.state.groupMap.get(group)
  if (!lib.state.isAdminView || !item) return
  const overrides = lib.cfg.library.groupMetadata || {}
  const metadata = Object.hasOwn(overrides, group) ? overrides[group] : {}
  const displayName = metadata.displayName || defaultDisplayNameFor(group, lib.cfg.library.portal?.groups?.[group])
  const category = metadata.category || defaultCategoryFor(group, item.first?.cat, lib.cfg.library.portal?.groups?.[group])
  const choices = FUNCTIONAL_CATEGORIES.map(({ key, label }) =>
    `<option value="${esc(key)}"${key === category ? ' selected' : ''}>${esc(label)}</option>`).join('')
  const environment = lib.activeGroup === group ? lib.activeEnvironment : null
  const environmentAttribute = environment != null ? `data-env="${esc(environment)}"` : ''
  lib.dirty = false
  lib.openSheet('Edit app', `<form class="group-metadata-form" data-group="${esc(group)}" data-revision="${metadata.revision || 0}" ${environmentAttribute}>
    <div class="group-edit-field"><label for="group-display-name">App name</label>
      <input id="group-display-name" name="displayName" required maxlength="90" value="${esc(displayName)}" autocomplete="off"></div>
    <div class="group-edit-field"><label for="group-category">Category</label>
      <select id="group-category" name="category">${choices}</select></div>
    <div role="alert" aria-live="polite"></div>
    <div class="group-edit-actions">
      <button type="button" data-action="edit-group" data-value="${esc(group)}" class="group-reload" hidden>Load latest settings</button>
      <button type="button" class="group-cancel" data-action="inspect" data-value="${esc(group)}" ${environmentAttribute}>Cancel</button>
      <button type="submit" class="group-save">Save changes</button>
    </div>
  </form>`)
  lib.dialog.querySelector('input[name="displayName"]')?.focus({ preventScroll: true })
}

export async function submitGroupEditor(lib, form) {
  const group = form.dataset.group
  const data = new FormData(form)
  try {
    await post('group', {
      group, revision: Number(form.dataset.revision),
      displayName: data.get('displayName'), category: data.get('category'),
    })
  } catch (error) {
    if (error.status === 409) {
      await lib.reloadCatalog()
      form.querySelector('.group-reload').hidden = false
    }
    throw error
  }
  lib.dirty = false
  await lib.reloadCatalog()
  lib.catalogUpdates?.postMessage('saved')
  lib.inspect(group, form.dataset.env)
  lib.dialog.querySelector('[data-action="edit-group"]')?.focus({ preventScroll: true })
  lib.toast('App settings saved')
}

export async function setPersonalPin(lib, group, pinned) {
  await post('pins', { group, pinned })
  await lib.reloadCatalog()
  lib.catalogUpdates?.postMessage('saved')
  if (lib.dialog.open && lib.dialog.querySelector('.service-inspector')) lib.inspect(lib.activeGroup, lib.activeEnvironment)
  const root = lib.dialog.open ? lib.dialog : lib.mount
  const target = [...root.querySelectorAll('[data-action="pin"],[data-action="home-pin"],[data-action="home-unpin"]')]
    .find(el => el.dataset.value === group)
  target?.focus({ preventScroll: true })
  lib.toast(pinned ? 'Pinned to Home' : 'Removed from Home pins')
}

export async function migratePersonalPins(lib) {
  const { hasPersonalPinPreferences, pinsRevision, personalPins } = lib.cfg.library
  if (!lib.combined || (hasPersonalPinPreferences ?? (pinsRevision !== 0))) return
  let rowIds
  try { rowIds = JSON.parse(localStorage.getItem(lib.pinKey)) } catch { return }
  if (!Array.isArray(rowIds) || rowIds.some(id => typeof id !== 'string')) return
  const byId = new Map(lib.cfg.services.map(row => [row.id, row.group]))
  const groups = [...new Set(rowIds.map(id => byId.get(id)).filter(Boolean))]
  if (groups.length === personalPins.length && groups.every((key, index) => key === personalPins[index])) return
  try { await post('pins', {groups, migrateLegacy: true, revision: pinsRevision}) }
  catch (error) { if (error.status !== 409) throw error }
  await lib.reloadCatalog()
  lib.catalogUpdates?.postMessage('saved')
  if (lib.dialog.open && lib.dialog.querySelector('.service-inspector')) lib.inspect(lib.activeGroup, lib.activeEnvironment)
}
