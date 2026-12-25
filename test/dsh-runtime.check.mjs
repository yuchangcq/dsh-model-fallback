// Run against the installed DSH runtime (not a browser):
//   ELECTRON_RUN_AS_NODE=1 DSH_INSTALL_DIR=<...>/@deepseek-ai/dsh \
//     "$DSH_NODE_EXECUTABLE" test/dsh-runtime.check.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = process.env.DSH_INSTALL_DIR
if (!root) throw new Error('DSH_INSTALL_DIR is required for runtime integration tests')
const req = createRequire(join(root, 'package.json'))
const { Context } = req('@deepseek-ai/cordis')
const llm = req('@deepseek-ai/dsh-llm')
const plugin = await import(pathToFileURL(resolve('index.js')).href)
const HOST_MODULES = ['llm', 'session-store', 'session-data-persisted', 'session-projection', 'agent',
  'system-prompt', 'tools', 'tool-registry-native', 'agent-loop', 'llm-retry']
const FALLBACKS = [
  { fromProvider: 'fake', fromModel: 'a', toProvider: 'fake', toModel: 'b' },
  { fromProvider: 'fake', fromModel: 'b', toProvider: 'fake', toModel: 'c' },
]

function user(text) {
  return llm.createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } })
}
function textOf(content) {
  return content.filter(block => block.type === 'text').map(block => block.text).join(' ')
}

async function harness({ fallbacks = FALLBACKS, maxFallbacksPerChain = 3, retry = { mode: 'normal', maxRetries: 0 },
  failModels = ['a'], resolveFail = new Set(), prepareFail = new Set(), enabled = true, asyncResolve,
  policy, failures = {}, initial = 'a' } = {}) {
  const ctx = new Context()
  for (const name of HOST_MODULES) {
    const mod = req('@deepseek-ai/dsh-' + name)
    await ctx.plugin(mod.default ?? mod, {})
  }
  const calls = []
  class Adapter extends llm.LlmAdapter {
    providerInfo(provider) { return { id: provider, name: provider } }
    providerRetryPolicy() { return llm.resolveRetryPolicy(retry, 'fake') }
    async resolveModel(provider, id) {
      if (resolveFail.has(id)) throw new llm.LlmError(`${id} is absent from the catalog`, 'UNKNOWN_MODEL')
      return { provider, id, name: id, context: { contextWindow: 100000 } }
    }
    async *stream(options) {
      calls.push(options.model)
      assert.equal(options.provider, 'fake')
      if (failModels.includes(options.model)) {
        const failure = failures[options.model]
        const detail = typeof failure === 'object' && failure !== null
          ? failure
          : { code: failure ?? 'SERVER', message: `${options.model} down` }
        yield { type: 'finish', reason: { kind: 'error', failure: detail } }
        return
      }
      const text = `${options.model}:` + options.messages.filter(m => m.role === 'user').map(m => textOf(m.content)).join('|')
      yield { type: 'block-start', index: 0, blockType: 'text' }
      yield { type: 'text-delta', index: 0, text }
      yield { type: 'block-end', index: 0, block: { type: 'text', text } }
      yield { type: 'finish', reason: { kind: 'stop' } }
    }
  }
  ctx.llm.registerAdapter(['fake'], new Adapter())
  let preparedFailures = prepareFail
  if (preparedFailures.size > 0) {
    ctx.on('agent/request', async function (payload, continuation) {
      if (preparedFailures.size > 0) {
        preparedFailures = new Set()
        throw new llm.LlmError('model unavailable during request preparation', 'UNKNOWN_MODEL')
      }
      return continuation()
    })
  }
  if (asyncResolve) {
    const original = ctx.llm.resolveCallConfig.bind(ctx.llm)
    ctx.llm.resolveCallConfig = async (target, signal) => {
      await asyncResolve(target, signal)
      signal?.throwIfAborted()
      return original(target, signal)
    }
  }
  const fiber = await ctx.plugin(plugin, policy ?? { enabled, maxFallbacksPerChain, fallbacks })
  const handle = await ctx.agents.create({
    sessionId: `runtime-${Math.random().toString(36).slice(2)}`,
    agentOptions: { provider: 'fake', model: initial },
  })
  const agent = handle.agent
  const errors = []
  const cleanups = [
    ctx.on('agent/error', ({ error }) => { errors.push(error) }),
  ]
  return {
    ctx, agent, calls, errors, fiber,
    setFailModels(models) { failModels.splice(0, failModels.length, ...models) },
    async send(text) {
      agent.followup(user(text))
      await agent.whenIdle()
    },
    texts() {
      return agent.session.deriveMessages().filter(m => m.role === 'assistant')
        .map(m => textOf(m.content))
        .filter(Boolean)
    },
    async close() {
      for (const off of cleanups) off()
      await handle.dispose()
      await ctx.fiber.dispose()
    },
  }
}

const scenarios = [
  ['stream failure continues on a backup', async () => {
    const h = await harness()
    await h.send('hello')
    assert.deepEqual(h.calls, ['a', 'b'])
    assert.deepEqual(h.agent.model.current(), { provider: 'fake', model: 'b' })
    assert.match(h.texts().at(-1), /^b:hello/)
    await h.close()
  }],
  ['multiple failed backups exhaust the bounded chain', async () => {
    const h = await harness({ failModels: ['a', 'b', 'c'], maxFallbacksPerChain: 3 })
    await h.send('hello')
    assert.deepEqual(h.calls, ['a', 'b', 'c'])
    assert.equal(h.agent.status, 'idle')
    assert.equal(h.texts().length, 0)
    await h.close()
  }],
  ['always retry policy cannot loop forever with a configured chain', async () => {
    const h = await harness({ retry: { mode: 'always' }, failModels: ['a', 'b', 'c'] })
    await h.send('hello')
    assert.deepEqual(h.calls, ['a', 'b', 'c'])
    assert.equal(h.agent.inbox.nextTurn.length + h.agent.inbox.nextStep.length, 0)
    await h.close()
  }],
  ['catalog error before pre-step replays the original input returned to the inbox', async () => {
    const h = await harness({ resolveFail: new Set(['a']), failModels: [] })
    await h.send('keep this task')
    assert.deepEqual(h.calls, ['b'])
    assert.match(h.texts().at(-1), /^b:.*keep this task/)
    await h.close()
  }],
  ['request-preparation error replays uncommitted input', async () => {
    const h = await harness({ prepareFail: new Set(['a']) })
    await h.send('prepare fails once')
    assert.deepEqual(h.calls, ['b'])
    assert.match(h.texts().at(-1), /^b:prepare fails once/)
    await h.close()
  }],
  ['disabled policy leaves original failure terminal', async () => {
    const h = await harness({ enabled: false })
    await h.send('hello')
    assert.deepEqual(h.calls, ['a'])
    assert.equal(h.texts().length, 0)
    await h.close()
  }],
]

scenarios.push(
  ['live volatile configuration updates apply without a restart', async () => {
    const h = await harness({ failModels: ['a'] })
    await h.send('first')
    assert.deepEqual(h.calls, ['a', 'b'])
    assert.match(h.texts().at(-1), /^b:first/)
    h.setFailModels(['b'])
    await h.fiber.update({ enabled: false, maxFallbacksPerChain: 3, fallbacks: FALLBACKS })
    await h.send('second')
    assert.deepEqual(h.calls, ['a', 'b', 'b'])
    assert.equal(h.texts().length, 1)
    await h.fiber.update({ enabled: true, maxFallbacksPerChain: 3, fallbacks: FALLBACKS })
    await h.send('third')
    assert.deepEqual(h.calls, ['a', 'b', 'b', 'b', 'c'])
    assert.match(h.texts().at(-1), /^c:.*third/)
    await h.close()
  }],
  ['manual model change during async validation cancels automatic switch', async () => {
    let enter, release
    const entered = new Promise(resolve => { enter = resolve })
    const gate = new Promise(resolve => { release = resolve })
    const h = await harness({
      failModels: ['a'],
      asyncResolve: async target => { if (target.model === 'b') { enter(); await gate } },
    })
    h.agent.followup(user('hello'))
    await entered
    h.agent.model.select({ provider: 'fake', model: 'c' })
    release()
    await h.agent.whenIdle()
    assert.deepEqual(h.calls, ['a'])
    assert.deepEqual(h.agent.model.current(), { provider: 'fake', model: 'c' })
    assert.equal(h.texts().length, 0)
    await h.close()
  }],
  ['new input during async validation is preserved and processed', async () => {
    let enter, release
    const entered = new Promise(resolve => { enter = resolve })
    const gate = new Promise(resolve => { release = resolve })
    const h = await harness({
      failModels: ['a'],
      asyncResolve: async target => { if (target.model === 'b') { enter(); await gate } },
    })
    h.agent.followup(user('first task'))
    await entered
    h.agent.followup(user('urgent follow up'))
    h.agent.model.select({ provider: 'fake', model: 'c' })
    release()
    await h.agent.whenIdle()
    const last = h.texts().at(-1) || ''
    assert.match(last, /urgent follow up/)
    assert.equal(h.agent.inbox.nextTurn.length + h.agent.inbox.nextStep.length, 0)
    await h.close()
  }],
)

const route = model => ({ provider: 'fake', model })
const rule = (id, models, extra = {}) => ({ source: route(id), mode: 'custom', targets: models.map(route), maxSwitches: 'auto', ...extra })
const v2 = (rules = [], fallback = {}) => ({ schemaVersion: 2, rules,
  defaultRule: {enabled: true, targets: ['c','d'].map(route), maxSwitches: 2, ...fallback} })
const cases = [
  ['unknown model uses both fallback providers in order', v2(), ['a','c','d']],
  ['dedicated list does not recurse or append defaults', v2([rule('a',['b']),rule('b',['a','c'])]), ['a','b']],
  ['off wins over the default', v2([rule('a',[],{mode:'off'})]), ['a']],
  ['use-default mode ignores private targets', v2([rule('a',['b'],{mode:'default'})]), ['a','c','d']],
  ['zero overrides defaults', v2([rule('a',['b'],{maxSwitches:0,appendDefault:true})]), ['a']],
  ['disabled fallback does nothing', v2([],{enabled:false}), ['a']],
  ['append shares a fixed limit', v2([rule('a',['b'],{appendDefault:true,maxSwitches:2})]), ['a','b','c']],
  ['default cap remains effective after append', v2([rule('a',['b'],{appendDefault:true})],{maxSwitches:1}), ['a','b','c']],
  ['local rejection does not spend a switch', v2([rule('a',['b','c'],{maxSwitches:1})]), ['a','c'], { resolveFail:new Set(['b']) }],
  ['skip primary and already seen candidates', v2([],{targets:['a','c','c','d'].map(route)}), ['a','c','d']],
  ['trigger override survives backup switch', v2([rule('a',['b','c'],{failureCodes:['SERVER']})]), ['a','b'], { failures:{b:'QUOTA'} }],
  ['override rejects initial trigger without switching to default', v2([rule('a',['b'],{failureCodes:['RATE_LIMIT']})]), ['a']],
  ['refusal never triggers', v2(), ['a'], { failures:{a:'CONTENT_REFUSED'} }],
  ['same model retries do not lower switch count', v2([rule('a',['b'],{maxSwitches:1})]), ['a','a','b','b'], {retry:{mode:'normal',maxRetries:1,backoff:{initialDelayMs:1,maxDelayMs:2,jitterRatio:0}}}],
]
for (const [label, policy, expected, extra] of cases) scenarios.push([`V2 ${label}`, async () => {
  const h = await harness({policy, failModels:['a','b','c','d'], ...extra})
  try {
    await h.send('original')
    assert.deepEqual(h.calls,expected)
    assert.equal(h.agent.session.deriveMessages().filter(m=>m.source.kind==='user').length,1)
    assert.equal(h.agent.inbox.nextTurn.length,0)
  } finally { await h.close() }
}])
scenarios.push(['V2 upstream outage PI_AI_ERROR without HTTP status triggers configured backup', async () => {
  const failure = { code: 'PI_AI_ERROR', message: 'upstream_error: Upstream service temporarily unavailable', requestId: 'req-outage' }
  const h = await harness({ policy: v2([rule('a', ['b'], { maxSwitches: 1 })]), failModels: ['a'], failures: { a: failure } })
  try {
    await h.send('continue after outage')
    assert.deepEqual(h.calls, ['a', 'b'])
    assert.equal(h.agent.model.current().model, 'b')
    assert.match(h.texts().at(-1), /^b:.*continue after outage/)
  } finally { await h.close() }
}])
scenarios.push(['V2 unrelated PI_AI_ERROR stays terminal', async () => {
  const failure = { code: 'PI_AI_ERROR', message: 'upstream_error: invalid response', requestId: 'req-other' }
  const h = await harness({ policy: v2([rule('a', ['b'], { maxSwitches: 1 })]), failModels: ['a'], failures: { a: failure } })
  try {
    await h.send('should not switch')
    assert.deepEqual(h.calls, ['a'])
    assert.equal(h.agent.model.current().model, 'a')
  } finally { await h.close() }
}])
scenarios.push(['V2 success resets the budget for a later failure', async () => {
  const h = await harness({policy:v2([rule('a',['b'],{maxSwitches:1}),rule('b',['c'],{maxSwitches:1})])})
  try {
    await h.send('alpha')
    h.setFailModels(['b'])
    await h.send('beta')
    assert.deepEqual(h.calls,['a','b','b','c'])
    assert.equal(h.agent.model.current().model,'c')
    assert.equal(h.texts().length,2)
  } finally { await h.close() }
}])
scenarios.push(['successful request finishes on the first attempt even with always retry', async () => {
  const h = await harness({ retry: { mode: 'always' }, failModels: [] })
  try {
    await h.send('once')
    assert.deepEqual(h.calls, ['a'])
    assert.match(h.texts().at(-1), /^a:once/)
  } finally { await h.close() }
}])
const deadline = setTimeout(() => { console.error('FAIL integration deadline'); process.exit(1) }, 15000)
for (const [name, run] of scenarios) {
  try {
    await run()
    console.log('PASS', name)
  } catch (error) {
    console.error('FAIL', name)
    console.error(error)
    process.exitCode = 1
  }
}
clearTimeout(deadline)
if (process.exitCode) process.exit(process.exitCode)
