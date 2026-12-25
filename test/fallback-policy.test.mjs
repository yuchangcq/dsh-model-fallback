import assert from 'node:assert/strict'
import test from 'node:test'
import {
  isConfiguredFailure,
  normalizedFailureCode,
  fallbackChain,
  routeKey,
  sameRoute,
  DEFAULT_FAILURE_CODES,
  TRIGGER_GROUPS,
  normalizePolicy,
  resolvePlan,
  standardDefault,
} from '../fallback-policy.js'

test('selects the first unattempted route in declaration order', () => {
  const routes = [
    { fromProvider: 'a', fromModel: 'one', toProvider: 'b', toModel: 'two' },
    { fromProvider: 'a', fromModel: 'one', toProvider: 'c', toModel: 'three' },
  ]
  assert.deepEqual(fallbackChain(routes, { provider: 'a', model: 'one' }, 4), [
    { provider: 'b', model: 'two' },
    { provider: 'c', model: 'three' },
  ])
})

test('does not loop back to the failed route', () => {
  const route = { provider: 'a', model: 'one' }
  assert.equal(sameRoute(route, { provider: 'a', model: 'one' }), true)
  assert.deepEqual(fallbackChain([{ fromProvider: 'a', fromModel: 'one', toProvider: 'a', toModel: 'one' }], route, 4), [])
})

test('matches only configured failure codes', () => {
  assert.equal(isConfiguredFailure({ code: 'TIMEOUT' }, ['TIMEOUT']), true)
  assert.equal(isConfiguredFailure({ code: 'INVALID_REQUEST' }, ['TIMEOUT']), false)
  assert.equal(isConfiguredFailure(undefined, ['TIMEOUT']), false)
})

test('normalizes PI_AI_ERROR without status only for the known upstream-outage envelope', () => {
  const outage = { code: 'PI_AI_ERROR', message: 'upstream_error: Upstream service temporarily unavailable', requestId: 'req-1' }
  assert.equal(normalizedFailureCode(outage), 'UPSTREAM_UNAVAILABLE')
  assert.equal(isConfiguredFailure(outage, DEFAULT_FAILURE_CODES), true)
  assert.ok(DEFAULT_FAILURE_CODES.includes('UPSTREAM_UNAVAILABLE'))
  assert.ok(TRIGGER_GROUPS.service.includes('UPSTREAM_UNAVAILABLE'))
  assert.equal(normalizedFailureCode({ code: 'PI_AI_ERROR', status: 503, message: outage.message }), 'HTTP_503')
  assert.equal(isConfiguredFailure({ code: 'PI_AI_ERROR', status: 503, message: outage.message }, ['HTTP_503']), true)
  assert.equal(normalizedFailureCode({ code: 'PI_AI_ERROR', message: 'upstream_error: invalid response' }), 'PI_AI_ERROR')
  assert.equal(isConfiguredFailure({ code: 'PI_AI_ERROR', message: 'upstream_error: invalid response' }, DEFAULT_FAILURE_CODES), false)
  assert.equal(isConfiguredFailure({ code: 'ABORTED', message: outage.message }, DEFAULT_FAILURE_CODES), false)
  assert.equal(isConfiguredFailure(outage, ['SERVER']), false)
})

test('custom rule inherits the upstream-outage trigger and selects the first backup', () => {
  const source = { provider: 'fixture-primary', model: 'main' }
  const policy = normalizePolicy({
    schemaVersion: 2,
    enabled: true,
    rules: [{
      source, mode: 'custom', maxSwitches: 3, appendDefault: false,
      targets: [
        { provider: 'fixture-secondary', model: 'backup-a', reasoningEffort: 'max' },
        { provider: 'fixture-primary', model: 'backup-b', reasoningEffort: 'xhigh' },
        { provider: 'fixture-tertiary', model: 'backup-c', reasoningEffort: 'max' },
      ],
    }],
    defaultRule: standardDefault(),
  })
  const failure = { code: 'PI_AI_ERROR', message: 'upstream_error: Upstream service temporarily unavailable', requestId: 'fixture-request' }
  const plan = resolvePlan(policy, source, failure)
  assert.equal(plan.reason, undefined)
  assert.equal(plan.limit, 3)
  assert.equal(plan.candidates[0].target.provider, 'fixture-secondary')
  assert.equal(plan.candidates[0].target.model, 'backup-a')
  assert.equal(plan.candidates[0].target.reasoningEffort, 'max')
})
