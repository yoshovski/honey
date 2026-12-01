import { esc, i, t, button } from './shared'
import { categories } from '../../../lib/catalog-options.mjs'

const icons = {
  Unsorted: 'inbox',
  'Home & family': 'home',
  'Projects & business': 'work',
  'Creative & productivity': 'palette',
  'AI & automation': 'auto_awesome',
  Infrastructure: 'dns',
  'Provider consoles': 'dashboard',
}
const italian = {
  Unsorted: 'Da organizzare',
  'Home & family': 'Casa e famiglia',
  'Projects & business': 'Progetti e lavoro',
  'Creative & productivity': 'Creatività e produttività',
  'AI & automation': 'IA e automazione',
  Infrastructure: 'Infrastruttura',
  'Provider consoles': 'Console dei fornitori',
}
export const categoryName = (key) => t(key, italian[key] || key)

export function categoryShelf(entries, tile, preferred) {
  const sections = new Map()
  for (const entry of entries) {
    const category = entry.first.cat || 'Unsorted'
    if (!sections.has(category)) sections.set(category, [])
    sections.get(category).push(entry)
  }
  const keys = [...new Set([...categories, ...sections.keys()])].filter((key) => sections.has(key))
  if (!keys.length)
    return (
      '<p class="empty-state">' +
      t('No apps have been shared with this account.', 'Nessuna app è stata condivisa con questo account.') +
      '</p>'
    )
  if (entries.length <= 10)
    return keys
      .map(
        (key) =>
          '<section class="ws-section"><div class="section-heading"><h2>' +
          esc(categoryName(key)) +
          '</h2></div><div class="app-grid">' +
          sections.get(key).map(tile).join('') +
          '</div></section>',
      )
      .join('')
  return (
    '<div class="collection-grid">' +
    keys
      .map((key) => {
        const apps = sections.get(key)
        const names = new Set(apps.map((app) => app.name))
        const samples = preferred
          .filter((name) => names.has(name))
          .slice(0, 3)
          .map(esc)
          .join(' · ')
        return button(
          'collection',
          '<span class="collection-icon tone-' +
            (Math.max(0, categories.indexOf(key) - 1) % 6) +
            '">' +
            i(icons[key] || 'folder') +
            '</span>' +
            '<span class="collection-copy"><strong>' +
            esc(categoryName(key)) +
            '</strong><small>' +
            samples +
            '</small></span>' +
            '<span class="collection-tail"><b>' +
            apps.length +
            '</b>' +
            i('chevron_right') +
            '</span>',
          'collection-card',
          key,
        )
      })
      .join('') +
    '</div>'
  )
}
