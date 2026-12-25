/**
 * Pure route/failure policy helpers. Keeping these functions independent from
 * Cordis makes the fallback decision easy to test without starting a profile.
 */

export const DEFAULT_CONTINUATION_PROMPT =
  'The previous model became unavailable. Continue the task from the conversation history without asking me to resend the request.'

export const BLOCKED_CODES = Object.freeze([
  'ABORTED', 'CONTENT_REFUSED', 'CONTEXT_WINDOW_EXCEEDED', 'INVALID_REQUEST', 'IMAGE_OFFLOAD_REQUIRED',
])

export const DEFAULT_FAILURE_CODES = Object.freeze([
  'NO_ADAPTER',
  'UNKNOWN_MODEL',
  'MODEL_UNSUPPORTED',
  'MISSING_CREDENTIAL',
  'INVALID_CREDENTIAL',
  'AUTH',
  'ACCOUNT_SIGN_IN_REQUIRED',
  'ACCOUNT_TOKEN_INVALID',
  'ACCOUNT_QUOTA',
  'QUOTA',
  'RATE_LIMIT',
  'SERVER',
  'UPSTREAM_UNAVAILABLE',
  'TIMEOUT',
  'TRANSPORT',
  'STREAM_CLOSED',
  'EMPTY_RESPONSE',
  'HTTP_404', 'HTTP_408', 'HTTP_429', 'HTTP_500', 'HTTP_502', 'HTTP_503', 'HTTP_504',
])

export function routeKey(route) {
  return JSON.stringify([route.provider, route.model])
}

export function sameRoute(left, right) {
  return !!left && !!right && left.provider === right.provider && left.model === right.model
}

const UPSTREAM_UNAVAILABLE_MESSAGE = /^(?:upstream_error:\s*)?Upstream service temporarily unavailable(?:\b|$)/i

/**
 * Normalize structured provider failures to the codes understood by policy.
 * PI_AI_ERROR can wrap a definite HTTP status or a Codex upstream outage
 * without a status. Only the known upstream-outage envelope is treated as
 * UPSTREAM_UNAVAILABLE; arbitrary PI_AI_ERROR text is not a switch signal.
 */
export function normalizedFailureCode(failure) {
  if (!failure) return undefined
  if (failure.code !== 'PI_AI_ERROR') return failure.code
  if (Number.isInteger(failure.status)) return `HTTP_${failure.status}`
  if (typeof failure.message === 'string' && UPSTREAM_UNAVAILABLE_MESSAGE.test(failure.message.trim())) {
    return 'UPSTREAM_UNAVAILABLE'
  }
  return failure.code
}

export function isConfiguredFailure(failure, failureCodes) {
  if (!failure || BLOCKED_CODES.includes(failure.code)) return false
  return failureCodes.includes(normalizedFailureCode(failure))
}

// V1 only. Expand the old implicit graph once when importing a legacy rule.
export function fallbackChain(fallbacks, start, limit) {
  if (limit < 1) return []
  const routes = [start]
  const seen = new Set([routeKey(start)])
  for (const from of routes) {
    for (const row of fallbacks) {
      if (row.fromProvider !== from.provider || row.fromModel !== from.model) continue
      const target = { provider: row.toProvider, model: row.toModel }
      if (seen.has(routeKey(target))) continue
      seen.add(routeKey(target))
      if (row.toReasoningEffort) target.reasoningEffort = row.toReasoningEffort
      routes.push(target)
      if (routes.length > limit) return routes.slice(1)
    }
  }
  return routes.slice(1)
}

export const MAX_SWITCHES = 15
export const TRIGGER_GROUPS = {
  service: ['SERVER', 'UPSTREAM_UNAVAILABLE', 'HTTP_500', 'HTTP_502', 'HTTP_503', 'HTTP_504'],
  timeout: ['TIMEOUT', 'HTTP_408'],
  network: ['TRANSPORT', 'STREAM_CLOSED'],
  rate: ['RATE_LIMIT', 'HTTP_429'],
  quota: ['ACCOUNT_QUOTA', 'QUOTA'],
  missing: ['NO_ADAPTER', 'UNKNOWN_MODEL', 'MODEL_UNSUPPORTED', 'HTTP_404'],
  auth: ['MISSING_CREDENTIAL', 'INVALID_CREDENTIAL', 'AUTH', 'ACCOUNT_SIGN_IN_REQUIRED', 'ACCOUNT_TOKEN_INVALID'],
  empty: ['EMPTY_RESPONSE'],
}

export function standardDefault() {
  return { enabled: true, maxSwitches: 2, targets: [
    { provider: 'workbuddy', model: 'deepseek-v4.1-flash', reasoningEffort: 'max' },
    { provider: 'deepseek-official', model: 'deepseek-flash' },
  ] }
}

export function importRules(rows, total = 4) {
  const groups = new Map()
  const maxSwitches = Math.max(0, Math.min(MAX_SWITCHES, total - 1))
  for (const row of rows) {
    const source = { provider: row.fromProvider, model: row.fromModel }
    const key = routeKey(source)
    if (groups.has(key)) continue
    const direct = rows.filter(r => r.fromProvider === source.provider && r.fromModel === source.model).length
    const targets = fallbackChain(rows, source, Math.max(direct, maxSwitches))
    groups.set(key, { source, mode: maxSwitches && targets.length ? 'custom' : 'off',
      maxSwitches, targets, appendDefault: false })
  }
  return [...groups.values()]
}

export function normalizePolicy(value = {}) {
  const legacy = value.schemaVersion !== 2 && !value.rules?.length
  return {
    schemaVersion: 2,
    enabled: value.enabled !== false,
    rules: legacy ? importRules(value.fallbacks ?? [], value.maxFallbacksPerChain) : (value.rules ?? []),
    defaultRule: value.defaultRule ?? standardDefault(),
    failureCodes: value.failureCodes ?? [...DEFAULT_FAILURE_CODES],
    continuationPrompt: value.continuationPrompt ?? DEFAULT_CONTINUATION_PROMPT,
  }
}

function budget(rule) {
  if (rule.maxSwitches === 'auto' || rule.maxSwitches == null) return MAX_SWITCHES
  return Number.isInteger(rule.maxSwitches) ? Math.max(0, Math.min(MAX_SWITCHES, rule.maxSwitches)) : 0
}

// Resolve *one* original source. Backup failures never invoke another source's
// rule. The returned list is deliberately not sliced before local preflight.
export function resolvePlan(policy, source, failure) {
  const rule = policy.rules.find(item => sameRoute(item.source, source))
  const mode = rule?.mode ?? 'default'
  const base = policy.defaultRule
  const active = mode === 'custom' ? rule : base
  const codes = mode === 'custom' && rule.failureCodes?.length ? rule.failureCodes : policy.failureCodes
  const result = { mode, codes, candidates: [], skipped: [], limit: 0, defaultLimit: budget(base) }
  const stop = reason => ({ ...result, reason })
  if (!policy.enabled) return stop('disabled')
  if (mode === 'off') return stop('forbidden')
  if (mode === 'default' && !base.enabled) return stop('defaultOff')
  if (failure && !isConfiguredFailure(failure, codes)) return stop('notTriggered')
  if (!budget(active)) return stop('zero')
  const seen = new Set([routeKey(source)])
  function append(targets, fromDefault) {
    for (const target of targets) {
      const key = routeKey(target)
      if (seen.has(key)) {
        result.skipped.push({ target, reason: sameRoute(target, source) ? 'self' : 'duplicate' })
        continue
      }
      seen.add(key)
      result.candidates.push({ target, fromDefault })
    }
  }
  append(active.targets, mode === 'default')
  const direct = result.candidates.length
  if (mode === 'custom' && rule.appendDefault && base.enabled && result.defaultLimit) append(base.targets, true)
  result.limit = Math.min(budget(active), result.candidates.length,
    mode === 'default' ? result.defaultLimit : direct + result.defaultLimit)
  return result.limit ? result : stop('noCandidates')
}

export function canSwitch(plan, candidate, used, defaultUsed) {
  return used < plan.limit && (!candidate.fromDefault || defaultUsed < plan.defaultLimit)
}

// The catalog is advisory. A non-listed ID may still be served by an adapter.
export function simulate(policy, source, failure, catalog) {
  const plan = resolvePlan(policy, source, failure)
  const active = []
  const skipped = [...plan.skipped]
  let defaultUsed = 0
  for (const item of plan.candidates) {
    if (!canSwitch(plan, item, active.length, defaultUsed)) {
      skipped.push({ target: item.target, reason: 'truncated' })
      continue
    }
    active.push({ ...item, unlisted: !!catalog && !catalog.has(routeKey(item.target)) })
    if (item.fromDefault) defaultUsed++
  }
  return { ...plan, active, skipped }
}
