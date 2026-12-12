const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"])

/**
 * Blocks cross-site and DNS-rebinding requests to the local API: the Host
 * must be a loopback name, and any Origin must be exactly http://<Host>.
 */
export function isAllowedApiRequest({ host, origin } = {}) {
  if (typeof host !== "string" || !host) return false
  const hostname = host.startsWith("[") ? host.slice(0, host.indexOf("]") + 1) : host.split(":")[0]
  if (!LOOPBACK.has(hostname.toLowerCase())) return false
  if (origin === undefined) return true
  return origin === `http://${host}`
}
