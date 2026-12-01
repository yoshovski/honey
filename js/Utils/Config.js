export async function loadConfigForLang(lang) {
  const load = language => fetch('/config/config.' + encodeURIComponent(language) + '.json', {cache: 'no-store'})
  let response = await load(lang)
  if (response.status === 404 && lang !== 'en') response = await load('en')
  if (response.status === 404) response = await fetch('/config/config.json', {cache: 'no-store'})
  if (!response.ok) throw Object.assign(Error('Configuration unavailable'), {status: response.status})
  if (response.redirected && response.headers.get('content-type')?.includes('text/html')) {
    throw Object.assign(Error('Sign in to Honey'), {status: 401})
  }
  return response.json()
}

export function restartSession() {
  document.body.replaceChildren()
  location.replace(location.pathname)
}

export default class Config {

	// Initialization & localStorage availability check
	constructor(config) {
		this.config = config
		try {
			window.localStorage
			this.storageAvailable = true
		}
		catch (e) {
			this.storageAvailable = false
		}
	}

	// Get value from config or localStorage (if set)
	get(key) {
		let value = this.config["ui"][key]

		if (this.storageAvailable) {
			let type = typeof(value)
			let stored_value = window.localStorage.getItem(key)

			if (stored_value != null) {
				value = stored_value
				if (type == "number") value = Number(value)
				else if (type == "boolean") value = value == "true"
			}
		}

		return value
	}

	// Save value to localStorage
	set(key, value) {
		key = key.toLowerCase()
		this.config["ui"][key] = value

		if (this.storageAvailable) {
			window.localStorage.setItem(key, value)
		}
	}

	// Get services from config.json file
	getServices() {
		return this.config["services"]
	}

	// Get admin/gear links from config.json file
	getGear() {
		return this.config["gear"] || []
	}
}
