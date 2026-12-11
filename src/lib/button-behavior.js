const SAFE_HREF_RE = /^(https?:|mailto:)/i

export function isSafeHref(href) {
  return typeof href === "string" && SAFE_HREF_RE.test(href.trim())
}

export function isBlockedByChecks(checks) {
  if (!Array.isArray(checks)) return false
  return checks.some((check) => {
    // CopilotKit passes { condition: { valid, … }, message }; older shapes are the result itself.
    const c = check?.condition ?? check
    return c === false || (Boolean(c) && typeof c === "object" && !c.valid && (c.severity ?? "error") === "error")
  })
}

export function resolveButtonProps(p = {}) {
  const label = p.children ?? p.child ?? p.label ?? p.text
  const name = !label && p.icon ? String(p.icon) : undefined
  const disabled = Boolean(p.disabled || p.loading || isBlockedByChecks(p.checks))
  const solid = p.variant === "primary" || p.variant === "solid"
  return { label, name, disabled, solid }
}
