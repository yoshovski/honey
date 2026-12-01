export const kinds = [
  'App',
  'Website',
  'Console',
  'API',
  'Route',
  'Repository',
  'Guide',
  'Runbook',
  'Project plan',
  'Design file',
  'Task',
  'Other',
]
export const environments = ['', 'Production', 'Staging', 'Lab', 'Development', 'Standby']
export const categories = [
  'Unsorted',
  'Home & family',
  'Projects & business',
  'Creative & productivity',
  'AI & automation',
  'Infrastructure',
  'Provider consoles',
]
export const networks = ['Unspecified', 'Internet', 'Tailscale', 'LAN']
export const logins = ['Unspecified', 'Public', 'ZITADEL', 'App login', 'Provider account', 'Operator login']

export function linkUrl(value) {
  const input = String(value || '').trim()
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(input) && !/^[\w.-]+:\d+(?:[/?#]|$)/.test(input)
  let parsed
  try {
    parsed = new URL(withScheme ? input : 'https://' + input)
  } catch {}
  if (
    !input ||
    /\s/.test(input) ||
    !parsed ||
    !['http:', 'https:'].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password ||
    (!withScheme &&
      !parsed.hostname.includes('.') &&
      !parsed.hostname.startsWith('[') &&
      parsed.hostname !== 'localhost')
  ) {
    throw Error('Enter a web address, such as https://example.com.')
  }
  return parsed
}
