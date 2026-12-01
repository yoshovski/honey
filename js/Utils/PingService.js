// Only an explicitly configured HTTP(S) health URL may receive a background request.
export default function showAvailability(element, healthUrl) {
    if (typeof healthUrl !== 'string' || !/^(?:https?:\/\/|\/(?!\/))/i.test(healthUrl)) return
    let url
    try { url = new URL(healthUrl, location.origin) } catch { return }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
        (healthUrl.startsWith('/') && url.origin !== location.origin)) return

    element.classList.add('pingdot')
    fetch(url, { credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' })
        .then(response => {
            if (element.isConnected) element.classList.add(response.ok ? 'ping-up' : 'ping-error')
        })
        .catch(() => {})
}
