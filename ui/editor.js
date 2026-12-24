import { BLOCKED_CODES, MAX_SWITCHES, normalizePolicy, routeKey, sameRoute } from '../fallback-policy.js'

export const namespace = 'yuchangcq-model-fallback'
export const blank = () => ({ provider: '', model: '' })
export const newRule = () => ({ source: blank(), mode: 'custom', targets: [blank()], maxSwitches: 'auto', appendDefault: false, failureCodes: [] })
const clean = v => typeof v === 'string' ? v.trim() : ''
const validRoute = r => !!(clean(r?.provider) && clean(r?.model))
const tidyRoute = r => ({ provider: clean(r.provider), model: clean(r.model),
  ...(clean(r.reasoningEffort) ? { reasoningEffort: clean(r.reasoningEffort) } : {}) })
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b)
export function editorOf(value) {
  const policy = normalizePolicy(value)
  return { ...policy, rules: policy.rules.map(r => ({ ...r, failureCodes: r.failureCodes ?? [] })) }
}
export function moves(list, from, to) {
  const copy = [...list]
  copy.splice(to, 0, ...copy.splice(from, 1))
  return copy
}
export function codeProblem(code, selected) {
  if (!code || /\s/.test(code) || code.length > 80) return 'codeInvalid'
  if (BLOCKED_CODES.includes(code)) return 'blocked'
  if (selected.includes(code)) return 'codeDuplicate'
}
export function validateRule(rule, rules, index) {
  const errors = new Map()
  const isDefault = index === -1
  const source = !isDefault && tidyRoute(rule.source)
  if (!isDefault) {
    if (!validRoute(source)) errors.set('source', 'incomplete')
    else if (rules.some((r, i) => i !== index && sameRoute(r.source, source))) errors.set('source', 'repeatedSource')
  }
  const active = isDefault ? rule.enabled : rule.mode === 'custom'
  const targets = rule.targets.map(tidyRoute)
  const seen = new Set()
  for (const [i, r] of targets.entries()) {
    if (!validRoute(r)) errors.set(i, 'incomplete')
    else if (sameRoute(r, source)) errors.set(i, 'same')
    else if (seen.has(routeKey(r))) errors.set(i, 'repeatedTarget')
    seen.add(routeKey(r))
  }
  if (active && !targets.length && rule.maxSwitches !== 0) errors.set('targets', 'emptyTargets')
  if (rule.maxSwitches !== 'auto' && (!Number.isInteger(rule.maxSwitches) || rule.maxSwitches < 0 || rule.maxSwitches > MAX_SWITCHES)) errors.set('limit', 'badLimit')
  if (rule.failureCodes?.some(c => BLOCKED_CODES.includes(c))) errors.set('codes', 'blocked')
  return { errors, value: { ...rule, ...(source ? { source } : {}), targets } }
}
export function checkPolicy(policy) {
  if (!policy.failureCodes.length) return 'emptyCodes'
  if (policy.failureCodes.some(c => BLOCKED_CODES.includes(c))) return 'blocked'
  if (!policy.continuationPrompt.trim() || policy.continuationPrompt.length > 500) return 'badPrompt'
  if (validateRule(policy.defaultRule, policy.rules, -1).errors.size ||
    policy.rules.some((r, i) => validateRule(r, policy.rules, i).errors.size)) return 'invalid'
}
export function changes(snapshot, draft) {
  const before = editorOf(snapshot.value)
  const migrate = snapshot.value.schemaVersion !== 2
  const ops = []
  for (const field of Object.keys(before)) {
    if (equal(before[field], draft[field]) && !(migrate && ['schemaVersion','rules','defaultRule'].includes(field))) continue
    ops.push({ op: 'set', path: [field], value: draft[field] })
  }
  if (migrate) for (const field of ['fallbacks','maxFallbacksPerChain']) ops.push({ op: 'unset', path: [field] })
  return ops
}
export function catalogOf(groups) {
  const map = new Map()
  for (const group of groups) for (const m of group.models) {
    const route = { provider: group.id, model: m.id }
    map.set(routeKey(route), { ...route, label: m.name || m.id, providerName: group.name || group.id,
      efforts: m.reasoning?.efforts ?? [] })
  }
  return map
}
export function matchesSearch(r, catalog, query) {
  const item = catalog.get(routeKey(r))
  return [r.provider, r.model, item?.label, item?.providerName].join(' ').toLowerCase().includes(query.trim().toLowerCase())
}
export function savePolicy(form, base, draft) {
  const current = form.getSnapshot()
  if (current.status !== 'ready' || !current.writable || !Number.isInteger(base.revision) || current.revision !== base.revision || checkPolicy(draft)) return Promise.resolve(false)
  return form.mutate(changes(base, draft), base.revision)
}
