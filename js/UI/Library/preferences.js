import { esc, i, t } from './shared'
import {
  onThemeChange,
  onNewTabChange,
  onBlurChange,
  onAnimationChange,
  onPingDotsChange,
} from '../More/Settings/events'
import { analyzeService } from '../More/Overview/analyzer'

const handlers = {
  dark_mode: onThemeChange,
  open_new_tab: onNewTabChange,
  ping_dots: onPingDotsChange,
  blur: onBlurChange,
  animations: onAnimationChange,
}
export function applyPreference(config, control) {
  const key = control.dataset.preference
  if (!Object.hasOwn(handlers, key)) return
  config.set(key, control.type === 'checkbox' ? control.checked : control.value)
  handlers[key](config)
}
export function preferences(config) {
  const row = (icon, label, control) =>
    '<label class="pref-row"><span>' + i(icon) + esc(label) + '</span>' + control + '</label>'
  const toggle = (key, icon, label) =>
    row(
      icon,
      label,
      '<input role="switch" type="checkbox" data-preference="' +
        key +
        '"' +
        (config.get(key) ? ' checked' : '') +
        '>',
    )
  const theme = [
    ['Auto', t('Use device setting', 'Come il dispositivo')],
    ['Off', t('Light', 'Chiaro')],
    ['On', t('Dark', 'Scuro')],
  ]
  const select =
    '<select data-preference="dark_mode">' +
    theme
      .map(
        ([key, label]) =>
          '<option value="' +
          key +
          '"' +
          (config.get('dark_mode') === key ? ' selected' : '') +
          '>' +
          label +
          '</option>',
      )
      .join('') +
    '</select>'
  const links = config
    .getServices()
    .filter((r) => r.href)
    .map((r) => analyzeService(r.href, config.get('trusted_domains') || []))
  return (
    '<div class="ws-preferences"><p class="sheet-desc">' +
    t('Preferences are saved in this browser.', 'Le preferenze vengono salvate in questo browser.') +
    '</p>' +
    row('contrast', t('Appearance', 'Aspetto'), select) +
    toggle('open_new_tab', 'open_in_new', t('Open links in a new tab', 'Apri i link in una nuova scheda')) +
    toggle('animations', 'animation', t('Interface animations', 'Animazioni')) +
    toggle('blur', 'blur_on', t('Blur behind panels', 'Sfocatura dietro i pannelli')) +
    toggle('ping_dots', 'sensors', t('Show service availability', 'Mostra disponibilità dei servizi')) +
    '<details class="editor-section connection-summary"><summary>' +
    t('Connection overview', 'Panoramica connessioni') +
    i('expand_more') +
    '</summary><p>' +
    links.length +
    ' ' +
    t('visible links', 'link visibili') +
    ' · ' +
    links.filter((r) => r.isSecure).length +
    ' HTTPS · ' +
    links.filter((r) => r.isThirdParty).length +
    ' ' +
    t('external links', 'link esterni') +
    '</p></details></div>'
  )
}
