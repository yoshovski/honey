import Config, { loadConfigForLang, restartSession } from './Utils/Config'
import App from "./App"
import I18n from "./Utils/I18n"
import { initUser, loadJarvis } from "./UI/User/User"

window.addEventListener("DOMContentLoaded", async () => {
	window.i18n = new I18n()
	await window.i18n.load()

	const selector = document.getElementById('lang-select')
	if (selector) {
		selector.value = window.i18n.lang || 'en'
		selector.addEventListener('change', (e) => {
			window.i18n.load(e.target.value)
		})
	}


  let bootRequest = 0
  const boot = async () => {
    const request = ++bootRequest
    let cfg
    try {
      cfg = await loadConfigForLang(window.i18n.lang || 'en')
    } catch (error) {
      if (request !== bootRequest) return
      if (window.app) {
        if (error.status === 401 || error.status === 403) restartSession()
        else location.reload()
        return
      }
      const message = document.createElement('p')
      const it = window.i18n.lang === 'it'
      const denied = error.status === 401 || error.status === 403
      message.textContent = denied
        ? (it ? 'Accedi per aprire Honey.' : 'Sign in to open Honey.')
        : (it ? 'Honey non riesce a caricare la configurazione.' : 'Honey could not load its configuration.')
      const retry = document.createElement('button')
      retry.textContent = it ? 'Ricarica' : 'Reload'
      retry.onclick = () => location.reload()
      const main = document.createElement('main')
      main.className = 'honey-session-message'
      main.append(message, retry)
      document.body.replaceChildren(main)
      document.body.classList.add('loaded')
      return
    }
    if (request !== bootRequest) return
    const previous = window.app?.config?.config
    if (previous && (previous.user?.email !== cfg.user?.email ||
      JSON.stringify(previous.user?.roles) !== JSON.stringify(cfg.user?.roles) ||
      Boolean(previous.library?.portal?.enabled) !== Boolean(cfg.library?.portal?.enabled))) {
      restartSession()
      return
    }
		initUser(cfg)
		loadJarvis(cfg)
		if (window.app) {
			if (window.app.config && typeof window.app.config === 'object') {
				window.app.config.config = cfg
			} else {
				window.app.config = new Config(cfg)
			}

			if (window.app.drawer && window.app.drawer.importApps) window.app.drawer.importApps()
			if (window.app.more && window.app.more.initPager) window.app.more.initPager()
		} else {
			window.app = new App(cfg)
		}
	}

	boot()

	window.addEventListener('langchange', () => {
		boot()
	})

	window.addEventListener('langchange', () => {
		if (window.i18n && typeof window.i18n.apply === 'function') window.i18n.apply()
	})
})
