import assert from 'node:assert/strict'
import test from 'node:test'
import {
  isConfiguredFailure,
  fallbackChain,
  routeKey,
  sameRoute,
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
