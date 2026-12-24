import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { installFeedback } from '../feedback.js'

const endpoint = 'yuchangcq-model-fallback/feedback'
const route = model => ({ provider: 'test', model })
const sample = {
  status: 'switching', source: route('alpha'), target: route('beta'), code: 'SERVER',
  mode: 'custom', attempt: 1, limit: 3, details: ['test/alpha · SERVER'],
}
const agent = id => ({ id, session: { id } })

// Plain Request objects are passed straight to an in-memory callback. Nothing
// binds a port, touches the profile, or sends an HTTP or provider request.
function request(sessionId, after = null, signal) {
  return new Request(`https://unit.invalid/api/${endpoint}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, signal,
    body: JSON.stringify({ type: 'client-request', method: endpoint, rpcId: 'test', payload: { sessionId, after } }),
  })
}

function setup() {
  const a = agent('one'), b = agent('two')
  const handlers = new Map()
  let entry, dispose
  const publish = installFeedback({
    agents: new Map([[a.id, a], [b.id, b]]),
    inject(keys, apply) {
      assert.deepEqual(keys, ['connection'])
      apply({
        connection: { fetch: { register(route) { entry = route } } },
        on(name, listener) { handlers.set(name, listener) },
        effect(start) { dispose = start() },
      })
    },
  })
  assert.equal(entry.path, `/api/${endpoint}`)
  assert.deepEqual(entry.methods, ['POST'])
  async function read(id = a.id, after, signal) {
    const response = await entry.fetch(request(id, after, signal))
    assert.equal(response.headers.get('cache-control'), 'no-store')
    const data = await response.json()
    assert.equal(data.rpcId, 'test')
    return data.result.value
  }
  return { a, b, publish, read, dispose, event: (type, data) => handlers.get('session/event')(a.session, { type, data }),
    detach: () => handlers.get('agent/disposed')({ agent: a }), entry }
}

test('live feedback is isolated by session, cleared on manual selection and next turn', async () => {
  const { a, b, publish, read, event, detach } = setup()
  publish(a, sample)
  assert.equal(await read(b.id), null)
  assert.equal(await read('missing'), null)
  event('turn/start')
  const initial = await read()
  assert.deepEqual(initial, { ...sample, source: 'test/alpha', target: 'test/beta', revision: 1 })
  const change = read(a.id, initial.revision)
  await new Promise(resolve => setImmediate(resolve))
  publish(a, { ...sample, status: 'success' })
  assert.equal((await change).status, 'success')
  event('turn/start')
  assert.equal(await read(), null)
  publish(a, sample)
  event('model/selection')
  assert.equal(await read(), null)
  publish(a, sample)
  event('turn/end', { reason: { kind: 'aborted' } })
  assert.equal(await read(), null)
  publish(a, sample)
  detach()
  assert.equal(await read(), null)
})

test('exhaustion after turn/end needs no follow-up and cannot expose raw failures', async () => {
  const { a, publish, read, event } = setup()
  event('turn/end', { reason: { kind: 'error' } })
  const pending = read()
  await new Promise(resolve => setImmediate(resolve))
  publish(a, { ...sample, status: 'exhausted', mode: 'default', target: undefined,
    code: 'SERVER: private error', source: { ...route('alpha'), token: 'private' }, message: 'private',
    details: ['test/alpha · SERVER', 'test/org/beta · UNKNOWN_MODEL', 'private', 'test/sk-private · AUTH', 'https://private · AUTH'] })
  const value = await pending
  assert.equal(value.status, 'exhausted')
  assert.equal(value.target, null)
  assert.equal(value.code, 'UNKNOWN')
  assert.equal(value.mode, 'default')
  assert.deepEqual(value.details, ['test/alpha · SERVER', 'test/org/beta · UNKNOWN_MODEL'])
  assert.ok(!JSON.stringify(value).includes('private'))
})

test('malformed envelopes are rejected; aborted reads and teardown release pending observers', async () => {
  const { a, publish, read, dispose, entry } = setup()
  assert.equal((await entry.fetch(request(''))).status, 400)
  publish(a, sample)
  const controller = new AbortController()
  const aborted = read(a.id, 1, controller.signal)
  const unloading = read(a.id, 1)
  await new Promise(resolve => setImmediate(resolve))
  controller.abort()
  assert.equal(await aborted, null)
  dispose()
  assert.equal(await unloading, null)
  assert.doesNotThrow(() => installFeedback({})(a, sample))
})

test('installed Connection admits only owner peers and rejects foreign origins', {
  skip: !process.versions.electron || !process.env.DSH_INSTALL_DIR,
}, async () => {
  const load = createRequire(join(process.env.DSH_INSTALL_DIR, 'package.json'))
  const { Context } = load('@deepseek-ai/cordis')
  const connection = load('@deepseek-ai/dsh-client-connection')
  const ctx = new Context()
  const a = agent('one')
  try {
    await ctx.plugin(connection.default ?? connection, {})
    ctx.provide('agents', new Map([[a.id, a]]))
    let publish
    const fiber = await ctx.plugin({ name: 'feedback-test', inject: ['agents', 'connection'], apply(scope) {
      publish = installFeedback(scope)
    } })
    const api = ctx.connection.createSharedFetchHandler('/api')
    publish(a, sample)
    assert.equal((await api.fetch(request(a.id), { principal: { kind: 'viewer' } })).status, 403)
    assert.equal(ctx.connection.admit({ headers: { host: 'localhost', origin: 'https://unit.invalid' } }).rejection, 403)
    const result = await api.fetch(request(a.id), ctx.connection.browserPeer)
    assert.equal((await result.json()).result.value.status, 'switching')
    await fiber.dispose()
    assert.equal((await api.fetch(request(a.id), ctx.connection.browserPeer)).status, 404)
  } finally { await ctx.fiber.dispose() }
})
