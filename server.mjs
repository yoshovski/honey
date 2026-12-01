// honey server: serves the built dashboard, shows each signed-in person only what their roles allow, and forwards
// the Jarvis widget's calls. No dependencies (Node 20+).
//
// Sign-in happens in front of it (oauth2-proxy with Zitadel). oauth2-proxy passes the OIDC ID token as
// `Authorization: Bearer …` (--pass-authorization-header); this server checks its signature against the issuer's keys,
// so a forged header gets nowhere even if something else could reach the container.
//
// Environment (all optional; without OIDC_ISSUER honey behaves like before: everything visible, no user):
//   PORT                 4173
//   OIDC_ISSUER          identity provider's issuer URL
//   OIDC_CLIENT_ID       the Zitadel app's client ID (the ID token's audience)
//   OIDC_ROLES_CLAIM     urn:zitadel:iam:org:project:roles (object, array or comma list)
//   PUBLIC_URL           public Honey origin (also used for sign-out and authenticated writes)
//   LOGOUT_URL           overrides the sign-out link (default: oauth2-proxy sign-out → the issuer's end_session)
//   JARVIS_API_URL       Jarvis Core; the widget is off without it
//   JARVIS_API_TOKEN     Core's CORE_TOKEN_WIDGET
//   HONEY_LIBRARY_FILE   private writable catalog file, outside dist
//   HONEY_DEV_USER       test process on loopback only, without OIDC: "Name <mail>|role1,role2"

import { createServer, request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { createHash, createPublicKey, verify } from 'node:crypto'
import { access, constants, readdir, readFile, realpath, stat, writeFile, rename } from 'node:fs/promises'
import { basename, dirname, extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

import { catalogAudiences, editDestination } from './lib/catalog.mjs'
import { projectPortal } from './lib/review-taxonomy.mjs'
import { changeGroupMetadata, changePersonalPins, getGroupMetadata, personalPins, visibleMetadata } from './lib/library-profiles.mjs'

const env = process.env
const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), 'dist')
const PORT = Number(env.PORT || 4173)
const ISSUER = (env.OIDC_ISSUER || '').replace(/\/+$/, '')
const CLIENT_ID = env.OIDC_CLIENT_ID || ''
const ROLES_CLAIM = env.OIDC_ROLES_CLAIM || 'urn:zitadel:iam:org:project:roles'
const PUBLIC_URL = (env.PUBLIC_URL || '').replace(/\/+$/, '')
const JARVIS_URL = (env.JARVIS_API_URL || '').replace(/\/+$/, '')
const JARVIS_TOKEN = env.JARVIS_API_TOKEN || ''
const JARVIS_PATHS = new Set(['me', 'overview', 'ask', 'decide', 'stt', 'tts', 'voice', 'voice-worklet.js', 'jarvis-widget.js'])
const MAX_BODY = 6 * 1024 * 1024
const TYPES = {
	'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
	'.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
	'.woff': 'font/woff', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json',
}

if (ISSUER && !CLIENT_ID) {
	console.error('OIDC_ISSUER is set but OIDC_CLIENT_ID is not: every visitor will be anonymous')
}

// ---- OIDC: verify the ID token oauth2-proxy passes on --------------------------------------------------------------

let jwks = { keys: new Map(), fetched: 0, uri: '' }
let endSession = ''

async function discover() {
	const d = await (await fetch(`${ISSUER}/.well-known/openid-configuration`)).json()
	jwks.uri = d.jwks_uri
	endSession = d.end_session_endpoint || ''
}

/** oauth2-proxy drops its cookie, then the issuer ends the Zitadel session and sends the person back to PUBLIC_URL. */
function logoutUrl() {
	if (env.LOGOUT_URL) return env.LOGOUT_URL
	if (!endSession || !PUBLIC_URL) return '/oauth2/sign_out'
	const end = `${endSession}?client_id=${encodeURIComponent(CLIENT_ID)}&post_logout_redirect_uri=${encodeURIComponent(PUBLIC_URL + '/')}`
	return `/oauth2/sign_out?rd=${encodeURIComponent(end)}`
}

async function loadKeys(force = false) {
	if (!force && jwks.keys.size && Date.now() - jwks.fetched < 3600e3) return
	if (force && Date.now() - jwks.fetched < 60e3) return            // an unknown kid refetches at most once a minute
	if (!jwks.uri) await discover()
	const set = await (await fetch(jwks.uri)).json()
	jwks = { ...jwks, fetched: Date.now(), keys: new Map((set.keys || []).map((k) => [k.kid, k])) }
}

const b64 = (s) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64')

export async function verifyIdToken(token, now = Date.now(), keyLoader = loadKeys, keys = () => jwks.keys) {
	const parts = String(token || '').split('.')
	if (parts.length !== 3) return null
	let header, claims
	try {
		header = JSON.parse(b64(parts[0]).toString('utf8'))
		claims = JSON.parse(b64(parts[1]).toString('utf8'))
	} catch { return null }
	const algs = { RS256: ['sha256', {}], RS384: ['sha384', {}], RS512: ['sha512', {}], ES256: ['sha256', { dsaEncoding: 'ieee-p1363' }] }
	if (!header || !claims || !Object.hasOwn(algs, header.alg)) return null
	await keyLoader()
	let jwk = keys().get(header.kid)
	if (!jwk) { await keyLoader(true); jwk = keys().get(header.kid) }
	if (!jwk) return null
	const [hash, opts] = algs[header.alg]
	const ok = verify(hash, Buffer.from(`${parts[0]}.${parts[1]}`), { key: createPublicKey({ key: jwk, format: 'jwk' }), ...opts }, b64(parts[2]))
	if (!ok) return null
	const aud = [].concat(claims.aud || [])
	if (String(claims.iss || '').replace(/\/+$/, '') !== ISSUER || !aud.includes(CLIENT_ID)) return null
	if ((aud.length > 1 || claims.azp !== undefined) && claims.azp !== CLIENT_ID) return null
	if (!Number.isFinite(claims.exp) || claims.exp * 1000 < now - 60e3) return null
	if (claims.nbf !== undefined && (!Number.isFinite(claims.nbf) || claims.nbf * 1000 > now + 60e3)) return null
	return claims
}

export function rolesOf(claims, claim = ROLES_CLAIM) {
	const v = Object.hasOwn(claims, claim) ? claims[claim] : undefined
	const list = Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : v && typeof v === 'object' ? Object.keys(v) : []
	return [...new Set(list.map((r) => String(r).trim().toLowerCase()).filter(Boolean))].sort()
}

function devUser() {
	const m = String(env.HONEY_DEV_USER || '').match(/^(.*?)\s*<([^>]+)>\s*\|\s*(.*)$/)
	return m ? { name: m[1], email: m[2], roles: m[3].split(',').map((r) => r.trim()).filter(Boolean) } : null
}

/** The signed-in person, `null` when anonymous. `false` = OIDC is off (legacy mode: everything visible). */
async function userOf(req) {
	if (!ISSUER) return devUser() || false
	const auth = String(req.headers.authorization || '')
	if (!auth.toLowerCase().startsWith('bearer ')) return null
	let claims = null
	try { claims = await verifyIdToken(auth.slice(7).trim()) } catch (e) { console.warn('id token check failed:', e.message) }
	if (!claims || (libraryPath && (typeof claims.sub !== 'string' || !claims.sub.trim()))) return null
	return {
		name: claims.name || claims.given_name || claims.preferred_username || claims.email || 'You',
		email: claims.email || claims.preferred_username || claims.sub,
		sub: claims.sub,
		sessionExpiresAt: claims.exp * 1000,
		roles: rolesOf(claims),
	}
}

// ---- config: each role sees its own services ------------------------------------------------------------------------

const allowed = (roles, user) => !roles || !roles.length || (user && roles.some((r) => user.roles.includes(String(r).toLowerCase())))

export function filterConfig(cfg, user, jarvisReady = Boolean(JARVIS_URL && JARVIS_TOKEN)) {
	const out = structuredClone(cfg)
	const auth = out.auth || {}
	delete out.auth
	const jarvisRoles = (out.jarvis && out.jarvis.roles) || ['admin']
	const strip = ({ roles, ...item }) => item
	if (user === false) {             // OIDC off: as before
		out.services = (out.services || []).map(strip)
		out.gear = (out.gear || []).map(strip)
		out.user = null
		out.jarvis = { enabled: false }
		return out
	}
	out.services = (out.services || []).filter((s) => allowed(s.roles, user)).map(strip)
	const admin = allowed(auth.admin_roles || ['admin'], user) && Boolean(user)
	out.gear = admin ? (out.gear || []).filter((s) => allowed(s.roles, user)).map(strip) : []
	out.user = user ? { name: user.name, email: user.email, roles: user.roles, logout: logoutUrl() } : null
	out.jarvis = { enabled: Boolean(jarvisReady && user && allowed(jarvisRoles, user)), script: '/jarvis-api/jarvis-widget.js' }
	return out
}

// ---- Jarvis: /jarvis-api/<x> → Core /widget/<x> -----------------------------------------------------------------------

async function jarvisRoles() {
	try {
		const cfg = JSON.parse(await readFile(join(ROOT, 'config', 'config.json'), 'utf8'))
		return (cfg.jarvis && cfg.jarvis.roles) || ['admin']
	} catch { return ['admin'] }
}

function widgetOriginMatches(req, publicUrl) {
	try {
		let base = publicUrl
		if (!base) {
			const host = req.headers.host || ''
			if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.localAddress)) return false
			if (!/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host)) return false
			base = (req.socket.encrypted ? 'https://' : 'http://') + host
		}
		const expected = new URL(base)
		return ['https:', 'http:'].includes(expected.protocol) && req.headers.origin === expected.origin
	} catch { return false }
}

async function proxyJarvis(req, res, path) {
	if (!JARVIS_URL || !JARVIS_TOKEN) return send(res, 404, { error: 'Jarvis is not configured' })
	if (!JARVIS_PATHS.has(path) || !['GET', 'POST'].includes(req.method)) return send(res, 404, { error: 'not found' })
	if (req.method === 'POST' && !widgetOriginMatches(req, PUBLIC_URL)) return send(res, 403, { error: 'Invalid widget origin' })
	if (Number(req.headers['content-length'] || 0) > MAX_BODY) return send(res, 413, { error: 'too large' })
	const user = await userOf(req)
	if (!user) return send(res, 401, { error: 'signed out' })
	if (!allowed(await jarvisRoles(), user)) return send(res, 403, { error: "Jarvis isn't enabled for your account." })
	const target = new URL(`${JARVIS_URL}/widget/${path}`)
	const headers = {
		authorization: `Bearer ${JARVIS_TOKEN}`,
		'x-jarvis-user': user.email,
		'x-jarvis-name': encodeURIComponent(user.name),
		'x-jarvis-roles': user.roles.join(','),
		accept: req.headers.accept || '*/*',
	}
	if (req.headers['content-type']) headers['content-type'] = req.headers['content-type']
	if (req.headers['content-length']) headers['content-length'] = req.headers['content-length']
	const up = (target.protocol === 'https:' ? httpsRequest : httpRequest)(target, { method: req.method, headers }, (r) => {
		const keep = ['content-type', 'x-jarvis-voice', 'content-length']
		const h = Object.fromEntries(keep.filter((k) => r.headers[k]).map((k) => [k, r.headers[k]]))
		h['cache-control'] = 'private, no-store'
		h.vary = 'authorization'
		if (String(r.headers['content-type'] || '').startsWith('text/event-stream')) h['x-accel-buffering'] = 'no'
		res.writeHead(r.statusCode || 502, h)
		r.pipe(res)
	})
	up.setTimeout(310e3, () => up.destroy(new Error('timeout')))
	up.on('error', (e) => {
		console.warn('jarvis proxy:', e.message)
		if (!res.headersSent) send(res, 502, { error: "Jarvis didn't answer" })
		else res.destroy()
	})
	res.on('close', () => { if (!res.writableFinished) up.destroy() })
	let size = 0
	req.on('data', (c) => {
		size += c.length
		if (size > MAX_BODY) { up.destroy(); if (!res.headersSent) send(res, 413, { error: 'too large' }); req.destroy() }
	})
	req.pipe(up)
}


/** Upgrade only the widget voice route. Authenticate again; never trust caller-supplied Jarvis headers. */
export function voiceUpgrade({ userResolver = userOf, rolesResolver = jarvisRoles,
	jarvisUrl = JARVIS_URL, jarvisToken = JARVIS_TOKEN, publicUrl = PUBLIC_URL } = {}) {
	return async (req, socket, head) => {
		let upstream, peer, lifetime
		const reject = (code) => {
			clearTimeout(lifetime)
			if (peer) return cleanup()
			if (!socket.destroyed && !socket.writableEnded) socket.end(`HTTP/1.1 ${code} Rejected\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
		}
		const cleanup = () => {
			clearTimeout(lifetime)
			upstream?.destroy()
			peer?.destroy()
			socket.destroy()
		}
		socket.on('error', cleanup)
		socket.once('close', cleanup)
		try {
			const url = new URL(req.url, 'http://honey')
			if (url.pathname !== '/jarvis-api/voice' || req.method !== 'GET' || String(req.headers.upgrade).toLowerCase() !== 'websocket') return reject(404)
			if (!jarvisUrl || !jarvisToken) return reject(404)
			// Cookies authenticate WebSockets: Origin must match the dashboard to block cross-site calls.
			if (!widgetOriginMatches(req, publicUrl)) return reject(403)
			const user = await userResolver(req)
			if (!user) return reject(401)
			if (!allowed(await rolesResolver(), user)) return reject(403)
			if (socket.destroyed) return
			const maximumLifetime = 60 * 60 * 1000
			const duration = user.sessionExpiresAt == null ? maximumLifetime : Math.min(maximumLifetime, user.sessionExpiresAt - Date.now())
			if (!Number.isFinite(duration) || duration <= 0) return reject(401)
			const conv = url.searchParams.get('conversation_id') || ''
			if (!/^[A-Za-z0-9_-]{1,64}$/.test(conv)) return reject(400)
			const target = new URL(`${jarvisUrl}/widget/voice`)
			target.searchParams.set('conversation_id', conv)
			const headers = { connection: 'Upgrade', upgrade: 'websocket',
				'sec-websocket-key': req.headers['sec-websocket-key'], 'sec-websocket-version': req.headers['sec-websocket-version'],
				authorization: `Bearer ${jarvisToken}`, 'x-jarvis-user': user.email,
				'x-jarvis-name': encodeURIComponent(user.name), 'x-jarvis-roles': user.roles.join(',') }
			// Extensions are deliberately omitted: passthrough PCM requires no compression negotiation.
			upstream = (target.protocol === 'https:' ? httpsRequest : httpRequest)(target, { headers })
			lifetime = setTimeout(cleanup, duration)
			lifetime.unref()
			upstream.setTimeout(5000, cleanup)
			upstream.on('upgrade', (reply, upstreamSocket, upstreamHead) => {
				peer = upstreamSocket
				upstream.setTimeout(0)
				peer.setTimeout(0)
				peer.on('error', cleanup)
				peer.once('close', () => socket.destroy())
				if (socket.destroyed) return cleanup()
				const response = ['HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade',
					`Sec-WebSocket-Accept: ${reply.headers['sec-websocket-accept']}`, '', ''].join('\r\n')
				socket.write(response)
				if (upstreamHead.length) socket.write(upstreamHead)
				if (head.length) peer.write(head)
				peer.pipe(socket); socket.pipe(peer)
			})
			upstream.on('response', (reply) => { reply.resume(); reject(reply.statusCode || 502) })
			upstream.on('error', () => { if (!socket.destroyed) reject(502) })
			upstream.end()
		} catch { reject(502) }
	}
}

// ---- static files -----------------------------------------------------------------------------------------------------

function send(res, code, body, headers = {}) {
	const json = typeof body !== 'string'
	res.writeHead(code, { 'content-type': json ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8', 'cache-control': 'no-store', ...headers })
	res.end(json ? JSON.stringify(body) : body)
}

const imagePath = /\.(?:png|jpe?g|webp|gif|ico|svg)$/i
const privateImagePath = /^\/(?:marks|covers)\/[\w-][\w.-]*\.(?:png|jpe?g|webp|gif|ico|svg)$/i
const siteAsset = /^\/(?:index\.html|favicon\.ico|type\/(?:instrument-sans\.woff2|OFL\.txt)|i18n\/[a-z]{2}\.json|(?:assets|fonts|img)\/(?:[\w-]+\/)*[\w.-]+\.(?:js|css|woff2?|ttf|png|jpe?g|webp|gif|ico|svg))$/i
const within = (file, root) => file === root || file.startsWith(root + sep)

async function serveFile(req, res, path, cache, root = ROOT) {
  try {
    const base = await realpath(root)
    const file = await realpath(join(base, path))
    if (!within(file, base)) return send(res, 404, 'not found')
    if (libraryPath && root === ROOT && !path.startsWith('/config/') && !siteAsset.test(file.slice(base.length))) return send(res, 404, 'not found')
    if (root !== ROOT && (base !== join(await realpath(dirname(libraryPath)), 'assets') || file !== join(base, path) || !imagePath.test(file))) return send(res, 404, 'not found')
    if (root === ROOT && within(file, join(base, 'config')) && !path.startsWith('/config/')) return send(res, 404, 'not found')
    if (path.startsWith('/config/') && !imagePath.test(file)) return send(res, 404, 'not found')
    const s = await stat(file)
    if (s.isDirectory()) return serveFile(req, res, join(path, 'index.html'), 'no-cache', root)
    if (!s.isFile()) return send(res, 404, 'not found')
    const headers = { 'content-type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream',
      'content-length': s.size, 'cache-control': cache, 'x-content-type-options':'nosniff' }
    if (imagePath.test(file)) headers['content-security-policy'] = "default-src 'none'; style-src 'unsafe-inline'; sandbox"
    if (root === ROOT && file === join(base, 'index.html')) {
      headers['content-security-policy'] = "frame-ancestors 'none'"
      headers['x-frame-options'] = 'DENY'
    }
    if (cache === 'private, no-store') headers.vary = 'authorization'
    const data = req.method === 'HEAD' ? undefined : await readFile(file)
    res.writeHead(200, headers)
    res.end(data)
  } catch {
    send(res, 404, 'not found')
  }
}

// Library data lives outside dist so the static file handler cannot serve private records.
const libraryPath = env.HONEY_LIBRARY_FILE && resolve(env.HONEY_LIBRARY_FILE)
let pendingSave = Promise.resolve()
async function readLibrary() {
  const contents = await readFile(libraryPath, 'utf8')
  try { return JSON.parse(contents) } catch { throw Error('Invalid catalog JSON') }
}

async function validateRuntime() {
  const localTest = env.NODE_ENV === 'test' && env.HONEY_BIND === '127.0.0.1' && !ISSUER
  if (env.HONEY_REVIEW_PORT || (env.HONEY_DEV_USER && !localTest)) throw Error('Developer identities require an isolated loopback test process')
  if (!libraryPath) return
  if (!localTest && (!ISSUER || !CLIENT_ID || !PUBLIC_URL)) throw Error('A private catalog requires OIDC_ISSUER, OIDC_CLIENT_ID and PUBLIC_URL')
  if (!localTest) {
    for (const address of [ISSUER, PUBLIC_URL]) {
      const url = new URL(address)
      const loopback = env.HONEY_BIND === '127.0.0.1' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname)
      if (url.username || url.password || (url.protocol !== 'https:' && !(loopback && url.protocol === 'http:'))) throw Error('Catalog sign-in requires HTTPS or a loopback test issuer')
    }
    if (new URL(PUBLIC_URL).origin !== PUBLIC_URL) throw Error('PUBLIC_URL must be an origin')
  }
  const actual = await realpath(libraryPath)
  const staticRoot = await realpath(ROOT).catch(() => ROOT)
  const configRoot = await realpath(join(staticRoot,'config')).catch(() => join(staticRoot,'config'))
  if (within(libraryPath, ROOT) || within(actual, staticRoot) || within(actual, configRoot)) throw Error('Keep the private catalog outside dist')
  if (actual !== join(await realpath(dirname(libraryPath)), basename(libraryPath))) throw Error('Mount the catalog directory, not a catalog symlink')
  const catalog = await readLibrary()
  if (!Array.isArray(catalog?.services) || !Array.isArray(catalog.gear) || !Array.isArray(catalog.home)) throw Error('The catalog needs services, gear and home arrays')
  if (catalog.portal?.audiences != null && !Array.isArray(catalog.portal.audiences)) throw Error('Catalog audiences must be an array')
  if (catalog.services.some(row => !row || [row.roles, row.people].some(grants =>
    grants != null && (!Array.isArray(grants) || grants.some(value => typeof value !== 'string'))))) throw Error('Invalid catalog destination grants')
  await access(dirname(libraryPath), constants.W_OK)
}

function visibleLibraryRows(catalog, user) {
  if (!user) return []
  return catalog.services.filter(row => {
    if (row.archived) return false
    if (row.people?.includes(user.sub)) return true
    if (row.roles?.length) return allowed(row.roles, user)
    return !row.people?.length
  })
}

function pinPath(user) {
  const account = ISSUER ? user?.sub : user?.email
  if (!account || !libraryPath) return null
  const key = createHash('sha256').update(JSON.stringify([ISSUER || 'local-test', account])).digest('hex')
  return libraryPath + '.pins-' + key + '.json'
}
function pinProfile(catalog, user) {
  const profiles = catalog.portal?.pinProfiles || {}
  const role = user?.roles?.find(role => Object.hasOwn(profiles, role))
  return role && typeof profiles[role] === 'string' ? profiles[role] : undefined
}

async function readPins(path) {
  if (!path) return null
  try { return JSON.parse(await readFile(path, 'utf8')) }
  catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

async function writeJson(path, data) {
  await writeFile(path + '.tmp', JSON.stringify(data), { mode: 0o600 })
  await rename(path + '.tmp', path)
}

async function libraryEndpoint(req, res, kind, url) {
  if (!libraryPath) return send(res, 404, 'not found')
  const user = await userOf(req)
  if (!user) return send(res, 403, 'An authenticated library account is required.')
  const accountPath = kind === 'pins' ? pinPath(user) : null
  if (kind === 'pins' && !accountPath) return send(res, 403, 'Account unavailable.')
  if (req.method === 'GET' && kind !== 'destination') {
    const catalog = await readLibrary()
    const rows = visibleLibraryRows(catalog, user)
    if (kind === 'pins') return send(res, 200, personalPins(rows, user, await readPins(accountPath), pinProfile(catalog, user)))
    try { return send(res, 200, getGroupMetadata(catalog, rows, url.searchParams.get('group'))) }
    catch (error) { return send(res, error.status || 400, error.message) }
  }
  if (req.method !== 'POST') return send(res, 405, 'Method not allowed.')
  if (kind !== 'pins' && !user.roles.includes('admin')) return send(res, 403, 'Administrator access required')
  const origin = PUBLIC_URL || ('http://' + req.headers.host)
  if (!PUBLIC_URL && !['127.0.0.1:' + PORT, 'localhost:' + PORT].includes(req.headers.host)) return send(res, 403, 'Unknown origin')
  if (req.headers.origin !== origin || req.headers['content-type']?.split(';')[0] !== 'application/json') return send(res, 403, 'Invalid origin or content type')
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 12000) return send(res, 413, 'Entry too large')
    chunks.push(chunk)
  }
  let body
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')) }
  catch { return send(res, 400, 'Invalid JSON body.') }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return send(res, 400, 'Invalid request.')
  const job = pendingSave.then(async () => {
    const catalog = await readLibrary()
    const rows = visibleLibraryRows(catalog, user)
    let result
    let write = catalog
    try {
      if (kind === 'group') result = changeGroupMetadata(catalog, rows, body)
      else if (kind === 'pins') {
        const saved = await readPins(accountPath)
        const profile = pinProfile(catalog, user)
        const next = changePersonalPins(rows, user, saved, body, profile)
        result = personalPins(rows, user, next, profile)
        if (next === saved) return send(res, 200, result)
        write = next
      } else result = { id: editDestination(catalog, body) }
    } catch (error) {
      return send(res, error.status || 400, error.message)
    }
    await writeJson(accountPath || libraryPath, write)
    send(res, 200, result)
  })
  pendingSave = job.catch(() => {})
  return job
}

const sharedRowFields = [
  'id', 'group', 'name', 'name_it', 'alias', 'aliases', 'desc', 'desc_it', 'kind', 'href', 'healthUrl',
  'icon', 'mark', 'env', 'node', 'network', 'login', 'cat', 'note', 'owner', 'actionMode',
  'primary', 'projects', 'projectInfo', 'revision', 'source',
]

export function libraryConfig(cfg, catalog, user, savedPins = null) {
  const admin = Boolean(user && user.roles.includes('admin'))
  const visible = visibleLibraryRows(catalog, user)
  const profile = pinProfile(catalog, user)
  const visibleProjectGroups = new Map()
  for (const row of visible) for (const project of row.projects || []) {
    if (!visibleProjectGroups.has(project)) visibleProjectGroups.set(project, new Set())
    visibleProjectGroups.get(project).add(row.group)
  }
  const records = visible.map(({roles, people, pinOrder, sharePinGrants, ...row}) => {
    if (admin) return { ...row, ...(pinOrder && {pinOrder}), audiences: roles?.map(role => role.toLowerCase()), people: people || [] }
    const shared = Object.fromEntries(sharedRowFields.filter(key => Object.hasOwn(row, key)).map(key => [key, row[key]]))
    const mine = Object.entries(pinOrder || {}).filter(([key]) => key === profile || user.roles.includes(key))
    if (row.projectInfo) {
      shared.projectInfo = Object.fromEntries((row.projects || []).filter(key => Array.isArray(row.projectInfo[key])).map(key => {
        const info = row.projectInfo[key].slice(0,5)
        if (info[3] && !visibleProjectGroups.get(key)?.has(info[3])) info[3] = ''
        return [key, info]
      }))
    }
    return mine.length ? { ...shared, pinOrder: Object.fromEntries(mine) } : shared
  })
  const out = filterConfig({ui:cfg.ui || {}, strings:cfg.strings, auth:cfg.auth, jarvis:cfg.jarvis,
    services: records, gear: admin ? catalog.gear : []}, user || null)
  const pins = personalPins(visible, user, savedPins, profile)
  out.library = {
    home: catalog.home.filter(name => records.some(row => row.group === name)),
    snapshot: typeof catalog.snapshot === 'string' ? catalog.snapshot : '', manage: admin,
    pinProfile: profile || user?.roles?.[0] || '',
    portal: projectPortal(catalog.portal, records, out.gear),
    ...(admin && {audiences:catalogAudiences(catalog)}),
    groupMetadata: visibleMetadata(catalog, records),
    personalPins: pins.groups, pinsRevision: pins.revision, hasPersonalPinPreferences: Boolean(savedPins?.revision),
    archived: admin ? catalog.services.filter(row => row.archived).map(row => ({id: row.id, name: row.name, group: row.group, revision: row.revision})) : []
  }
  return out
}

const configRoute = /^\/config\/config(?:\.[a-z]{2})?\.json$/
async function siteConfig(path) {
  const dir = await realpath(join(ROOT, 'config'))
  for (const file of new Set([path.slice('/config/'.length), 'config.en.json', 'config.json'])) {
    try {
      const target = join(dir, file)
      if (await realpath(target) !== target) continue
      return JSON.parse(await readFile(target, 'utf8'))
    } catch (error) {
      if (error.code !== 'ENOENT') throw Error('Invalid site configuration')
    }
  }
}

async function serveConfig(req, res, path) {
  const user = await userOf(req)
  if (libraryPath && !user) return send(res, 401, 'Sign in to Honey')
  const cfg = await siteConfig(path)
  if (!cfg) return send(res, 404, 'not found')
  const out = libraryPath ? libraryConfig(cfg, await readLibrary(), user, await readPins(pinPath(user))) : filterConfig(cfg, user)
  return send(res, 200, out, { vary: 'authorization' })
}

const matchesImage = (value, path) => value === path || (typeof value === 'string' && '/' + value === path)
function siteUsesImage(ui, path) {
  return [ui?.icon, ui?.wallpaper, ui?.wallpaper_dark].some(value => matchesImage(value, path))
}
function usesImage(config, path) {
  const matches = value => matchesImage(value, path)
  const {ui, services, gear, library:{portal}} = config
  if (siteUsesImage(ui, path)) return true
  if ([...services, ...gear].some(row => [row.mark,row.icon].some(matches))) return true
  if (Object.values(portal.groups).some(group => matches(group.mark?.img))) return true
  return (portal.workspaces || []).some(workspace => matches(workspace.cover) || workspace.children?.some(child => matches(child.cover)))
}

async function serveConfiguredImage(req, res, path) {
  const custom = privateImagePath.test(path)
  if (!imagePath.test(path) || (!custom && !path.startsWith('/config/'))) return send(res, 404, 'not found')
  if (!libraryPath) return custom ? send(res, 404, 'not found') : serveFile(req, res, path, 'no-cache')
  const user = await userOf(req)
  if (!user) return send(res, 401, 'Sign in to Honey')
  const cfg = await siteConfig('/config/config.json')
  const visible = libraryConfig(cfg || {}, await readLibrary(), user)
  if (!usesImage(visible, path)) {
    // Localized Honey configs may choose different site artwork.
    const locales = (await readdir(join(ROOT, 'config'))).filter(name => /^config\.[a-z]{2}\.json$/.test(name))
    const sites = await Promise.all(locales.map(name => siteConfig('/config/' + name)))
    if (!sites.some(site => siteUsesImage(site?.ui, path))) return send(res, 404, 'not found')
  }
  return serveFile(req, res, path, 'private, no-store', custom ? join(dirname(libraryPath),'assets') : ROOT)
}

const server = createServer(async (req, res) => {
	try {
		const url = new URL(req.url, 'http://honey')
		const path = normalize(decodeURIComponent(url.pathname))
		const libraryRoute = /^\/api\/library\/(destination|group|pins)$/.exec(path)
    if (libraryRoute) return await libraryEndpoint(req, res, libraryRoute[1], url)
		if (path === '/healthz') return send(res, 200, 'ok')
		if (path.startsWith('/jarvis-api/')) return await proxyJarvis(req, res, path.slice('/jarvis-api/'.length))
		if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'method not allowed')
		if (configRoute.test(path)) return await serveConfig(req, res, path)
		if (/^\/(?:config|marks|covers)(?:\/|$)/.test(path)) return await serveConfiguredImage(req, res, path)
		const asset = path === '/' ? '/index.html' : path
		if (libraryPath && !siteAsset.test(asset)) return send(res, 404, 'not found')
		return await serveFile(req, res, asset, path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache')
	} catch (e) {
		console.error(e)
		if (!res.headersSent) send(res, 500, 'error')
	}
})

server.on('upgrade', voiceUpgrade())

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	await validateRuntime()
	server.listen(PORT, env.HONEY_BIND || undefined, () => console.log(`honey on :${PORT}${ISSUER ? `, sign-in by ${ISSUER}` : ', no sign-in (OIDC_ISSUER unset)'}${JARVIS_URL ? ', Jarvis on' : ''}`))
}
