import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { installFeedback } from './feedback.js'
import {
  DEFAULT_CONTINUATION_PROMPT, DEFAULT_FAILURE_CODES, MAX_SWITCHES, standardDefault,
  isConfiguredFailure, normalizedFailureCode, sameRoute, normalizePolicy, resolvePlan, canSwitch,
} from './fallback-policy.js'

export const name = 'model-fallback'
export const inject = ['agents', 'llm']

// Local bundles are linked outside node_modules. Resolve the running Host's
// schema library, not a possibly different version in the profile.
const root = process.env.DSH_INSTALL_DIR || (process.resourcesPath &&
  join(process.resourcesPath, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh'))
let schema
try {
  const loaded = createRequire(root ? join(root, 'package.json') : import.meta.url)('@deepseek-ai/schemastery')
  schema = loaded.default ?? loaded
} catch (error) {
  // Plain Node policy tests have no access to the Desktop ASAR.
  if (error.code !== 'MODULE_NOT_FOUND' || process.versions.electron) throw error
}
const legacySchema = schema?.object({
  fromProvider: schema.string().min(1).required(),
  fromModel: schema.string().min(1).required(),
  toProvider: schema.string().min(1).required(),
  toModel: schema.string().min(1).required(),
  toReasoningEffort: schema.string().min(1),
})
const route = () => ({ provider: schema.string().min(1).required(), model: schema.string().min(1).required() })
const codes = () => schema.array(schema.string().min(1).required()).min(1)
const targetSchema = schema?.object({ ...route(), reasoningEffort: schema.string().min(1) }).required()
const chainFields = () => ({
  targets: schema.array(targetSchema).default([]),
  maxSwitches: schema.union([schema.const('auto'), schema.number().step(1).min(0).max(MAX_SWITCHES)]).default('auto'),
})
const ruleSchema = schema?.object({
  source: schema.object(route()).required(), mode: schema.union(['custom', 'default', 'off']).default('custom'),
  ...chainFields(), appendDefault: schema.boolean().default(false), failureCodes: schema.array(schema.string().min(1).required()).default([]),
}).required()
export const Config = schema?.object({
  enabled: schema.boolean().default(true).volatile(),
  schemaVersion: schema.union([schema.const(1), schema.const(2)]).default(1).volatile(),
  rules: schema.array(ruleSchema).default([]).volatile(),
  defaultRule: schema.object({ enabled: schema.boolean().default(true), ...chainFields() }).default(standardDefault()).volatile(),
  failureCodes: codes().default([...DEFAULT_FAILURE_CODES]).volatile(),
  // Read-only compatibility input for old deployments. V2 never uses these
  // fields after migration, even when an intentionally empty rule list is saved.
  fallbacks: schema.array(legacySchema).default([]).volatile(),
  maxFallbacksPerChain: schema.number().step(1).min(1).max(16).default(4).volatile(),
  continuationPrompt: schema.string().min(1).max(500).default(DEFAULT_CONTINUATION_PROMPT).volatile(),
})

// References update in place without rerunning apply. Snapshot the complete
// policy for each failure decision and compare its key after async boundaries.
function readPolicy(config = {}) {
  const policy = normalizePolicy(Object.fromEntries(Object.entries(config).map(([key, value]) =>
    [key, typeof value?.get === 'function' ? value.get() : value])))
  return { ...policy, key: JSON.stringify(policy) }
}

// Loader activation can itself run under the profile lock. Submit migration
// only after activation and re-check the current row *inside* the editor lock.
// Read-time migration is also used if the editor is absent or read-only.
function upgradeEntry(ctx, config) {
  const ns = 'yuchangcq-model-fallback'
  if (!ctx.inject || config.schemaVersion?.get?.() === 2 || !config.fallbacks?.get?.()?.length) return
  ctx.inject(['settings'], scope => {
    scope.effect(() => {
      let active = true
      const migrate = async () => {
        const row = scope.settings.describe({redactSecrets:true}).find(item => item.ns === ns)
        if (!active || !row || row.value.schemaVersion === 2 || !row.value.fallbacks?.length) return
        const next = normalizePolicy(row.value)
        await scope.settings.mutate(ns, [
          ...['schemaVersion','rules','defaultRule'].map(key => ({op:'set',path:[key],value:next[key]})),
          ...['fallbacks','maxFallbacksPerChain'].map(key => ({op:'unset',path:[key]})),
        ], row.revision)
      }
      const warn = () => { if (active) scope.logger.warn('model-fallback: using legacy policy in memory; save in Settings to upgrade') }
      const timer = setTimeout(() => { if (active) void migrate().catch(error => {
        if (!active) return
        // The activation timer inherits an HMR transaction's async context.
        // In that case defer once to ordinary session activity, outside reload.
        // Do not retry revision conflicts or bypass the Host's writer lock.
        if (error.message !== 'HMR transactions cannot be nested') { warn(); return }
        scope.once('session/event', () => {
          if (active) void Promise.resolve().then(migrate).catch(warn)
        })
      }) }, 0)
      return () => { active = false; clearTimeout(timer) }
    }, 'model-fallback: migrate legacy settings')
  })
}

function continuation(text, summary) {
  return Object.freeze({
    id: randomUUID(), role: 'user',
    content: Object.freeze([Object.freeze({ type: 'text', text })]),
    source: Object.freeze({ kind: 'model-fallback', form: 'notice', summary: summary.slice(0, 120) }),
  })
}

function sameChoice(a, b) {
  return sameRoute(a, b) && a?.reasoningEffort === b?.reasoningEffort
}

function routeOfHeader(header) {
  if (!header?.config?.provider || !header?.config?.model) return undefined
  const route = { ...header.config }
  // Omitted controls use adapter defaults. Retain only an explicit effort.
  if (header.adapterDefaults?.reasoningEffort) delete route.reasoningEffort
  return route
}

function inboxOf(agent) {
  return [...(agent.inbox?.nextStep ?? []), ...(agent.inbox?.nextTurn ?? [])]
}

/**
 * DSH freezes provider/model for a prepared step. A fallback therefore runs
 * as a new turn in the same Session: a committed request keeps its history,
 * while input not yet committed is replayed after selecting the backup.
 * Nothing writes back into a frozen request or a committed Session event.
 */
export function apply(ctx, config = {}) {
  upgradeEntry(ctx, config)
  ctx.inject?.(['settings'], scope => {
    scope.effect(() => scope.settings.configure({ auto: false }, ctx.fiber), 'model-fallback: custom page')
  })
  const lifetime = new AbortController()
  const publish = installFeedback(ctx)
  const states = new WeakMap()
  const stateOf = agent => {
    let state = states.get(agent.session)
    if (!state) {
      state = { claims: new Map(), agent }
      states.set(agent.session, state)
    }
    return state
  }
  const end = (agent, state) => {
    if (states.get(agent.session) === state) states.delete(agent.session)
  }

  function feedback(state, chain, status, target) {
    const info = { status, source: chain.source, target: target ?? chain.target,
      mode: chain.fromDefault ? 'default' : chain.plan.mode, attempt: chain.used, limit: chain.plan.limit,
      code: chain.code, details: [...chain.details] }
    try { publish(state.agent, info) } catch { ctx.logger.warn('model-fallback: notice unavailable') }
  }

  // Exact input claimed by a turn. If DSH fails before step/start, its
  // returnClaims path restores these to the inbox for us to replay.
  ctx.on('agent/inbox/claimed', ({ agent, message, turn }) => {
    const state = stateOf(agent)
    state.claimTurn = turn
    state.claimRoute = agent.model.current()
    const list = state.claims.get(turn) ?? new Map()
    list.set(message.id, message)
    state.claims.set(turn, list)
  })
  // Capture the step's fixed model selection and its uncommitted input.
  ctx.on('agent/pre-step', async ({ agent, turn, step, signal, messages, modelSelection }, next) => {
    const decision = await next()
    if (decision.kind === 'enter' && !signal.aborted) {
      stateOf(agent).proposal = { turn, step, signal, route: { ...modelSelection }, messages, started: false }
    }
    return decision
  }, { prepend: true })
  ctx.on('session/event', (session, event) => {
    const state = states.get(session)
    if (!state) return
    switch (event.type) {
      case 'step/start':
        if (state.proposal?.turn === event.data.turn && state.proposal.step === event.data.step) {
          state.proposal.started = true
        }
        break
      case 'assistant/message':
        if (state.chain && !event.data.interrupted && sameRoute(event.data.message.source, state.chain.target)) {
          feedback(state, state.chain, 'success')
          state.chain = undefined
        }
        state.request = undefined
        state.proposal = undefined
        break
      case 'assistant/attempt': case 'user/message':
        state.proposal = undefined
        break
      case 'turn/end': {
        const { turn, reason } = event.data
        if (reason.kind !== 'error' || state.pending?.turn !== turn || reason.error.code !== state.pending?.failureCode) {
          states.delete(session)
        }
        state.claims.clear()
        state.proposal = state.request = undefined
        break
      }
    }
  })

  // Built-in retries remain authoritative for normal policies. Always-mode
  // would retry forever, so take ownership for failures this chain can serve.
  ctx.on('agent/request-finish', async ({ agent, config: callConfig, reason, signal, retryPolicy, turn, step }, next) => {
    if ((reason.kind !== 'error' && reason.kind !== 'aborted') || signal.aborted) return next()
    const failure = reason.failure
    const header = agent.session.requestHeader()
    if (header?.config?.provider !== callConfig.provider) return next()
    const route = routeOfHeader(header)
    const policy = readPolicy(config)
    const state = stateOf(agent)
    const request = { route, turn, step, signal, failure, key: policy.key }
    state.request = request
    if (retryPolicy?.mode === 'always' && route && policy.enabled && sameChoice(agent.model.current(), route)) {
      if (state.chain || resolvePlan(policy, route, failure).limit > 0) return undefined
    }
    const action = await next()
    if (action?.kind === 'retry' || signal.aborted) state.request = undefined
    return action
  }, { prepend: true })

  // One terminal failure hook covers stream failures, exhausted retries and
  // preparation errors that never reached agent/request-finish.
  ctx.on('agent/error', ({ agent, turn, step, error }) => {
    if (lifetime.signal.aborted) return
    const state = states.get(agent.session)
    if (!state || state.pending) return
    // Ignore tool/plugin exceptions, including those that happen to carry a
    // transport error code. Only the structured LLM boundary owns fallback.
    const failure = error?.failure
    const policy = readPolicy(config)
    if (!failure?.code || !policy.enabled) return
    const proposal = state.proposal?.turn === turn ? state.proposal : undefined
    const request = state.request
    if (request && (request.turn !== turn || request.step !== step || request.key !== policy.key
      || request.signal.aborted || request.failure.code !== failure.code)) return
    const returnedClaim = !request && !proposal && state.claimTurn === turn && inboxOf(agent).some(m => state.claims.get(turn)?.has(m.id))
    const route = request?.route ?? proposal?.route ?? (returnedClaim ? state.claimRoute : undefined)
    if (!route || !sameChoice(agent.model.current(), route) || proposal?.signal.aborted) return
    let chain = state.chain
    if (chain) {
      if (chain.key !== policy.key || !sameChoice(chain.target, route)) return
    } else {
      const plan = resolvePlan(policy, route, failure)
      if (!plan.limit) return
      chain = { source: route, plan, key: policy.key, cursor: 0, used: 0, defaultUsed: 0, details: [] }
    }
    chain.code = String(normalizedFailureCode(failure)).replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 56)
    chain.details.push(`${route.provider}/${route.model} · ${chain.code}`)
    if (!isConfiguredFailure(failure, chain.plan.codes)) {
      if (failure.code !== 'ABORTED') feedback(state, chain, 'stopped')
      return
    }

    // Replay only input that did not reach history. A started proposal still
    // holds input claimed out of the inbox; an early failure returns claims.
    let replay = []
    let replayFromInbox = false
    if (proposal?.messages?.length) {
      replay = [...proposal.messages]
      const inbox = inboxOf(agent)
      const ids = new Set(replay.map(message => message.id))
      if (inbox.length > 0 && inbox.every(message => ids.has(message.id))) replayFromInbox = true
    } else {
      const claimed = [...(state.claims.get(turn)?.values() ?? [])]
      const inboxIds = new Set(inboxOf(agent).map(message => message.id))
      if (claimed.length > 0 && claimed.every(message => inboxIds.has(message.id))) {
        replay = claimed
        replayFromInbox = true
      }
    }

    state.pending = { policy, route, chain, replay, replayFromInbox, turn, failureCode: failure.code,
      signal: request?.signal ?? proposal?.signal }
  })

  async function resume(agent, state, pending, maintenanceSignal) {
    const signal = AbortSignal.any([lifetime.signal, pending.signal, maintenanceSignal].filter(Boolean))
    state.proposal = undefined
    const inboxReady = () => {
      const messages = inboxOf(agent)
      if (!pending.replayFromInbox) return messages.length === 0
      const ids = new Set(pending.replay.map(message => message.id))
      return messages.length === ids.size && messages.every(message => ids.has(message.id))
    }
    const eligible = () => !signal.aborted && states.get(agent.session) === state && agent.status === 'idle'
      && sameChoice(agent.model.current?.(), pending.route)
      && inboxReady() && readPolicy(config).key === pending.policy.key

    const { chain } = pending
    while (chain.cursor < chain.plan.candidates.length) {
      if (!eligible()) break
      const candidate = chain.plan.candidates[chain.cursor++]
      if (!canSwitch(chain.plan, candidate, chain.used, chain.defaultUsed)) break
      const { target } = candidate
      try {
        await ctx.llm.resolveCallConfig(target, signal)
      } catch {
        chain.details.push(`${target.provider}/${target.model} · SKIPPED`)
        continue
      }
      if (!eligible()) break

      // All async validation is done. Apply synchronously so a user change
      // cannot interleave between the final check and the selection.
      if (pending.replayFromInbox) {
        for (const message of pending.replay) {
          if (!agent.inbox.remove(message.id)) {
            end(agent, state)
            return
          }
        }
      }
      chain.target = target
      chain.fromDefault = candidate.fromDefault
      chain.used++
      if (candidate.fromDefault) chain.defaultUsed++
      state.chain = chain
      agent.model.select(target)
      feedback(state, chain, 'switching', target)
      if (pending.replay.length) {
        for (const message of pending.replay.slice(0, -1)) agent.inject(message)
        agent.followup(pending.replay.at(-1))
      } else {
        const summary = `${pending.route.model} → ${target.model} · ${chain.code} · ${chain.used}/${chain.plan.limit}`
        agent.followup(continuation(pending.policy.continuationPrompt, summary))
      }
      ctx.logger.info(`model-fallback: continued ${agent.id} on ${target.provider}/${target.model} after ${pending.failureCode}`)
      return
    }
    if (eligible()) {
      feedback(state, chain, 'exhausted')
      ctx.logger.warn(`model-fallback: exhausted backups for ${pending.route.provider}/${pending.route.model}`)
    }
    end(agent, state)
  }

  ctx.on('agent/status', ({ agent, status }) => {
    if (status !== 'idle') return
    const state = states.get(agent.session)
    if (!state) return
    const pending = state.pending
    if (!pending) {
      // Completed fallback turns reset the chain for future failures.
      end(agent, state)
      return
    }
    state.pending = undefined
    const failed = () => end(agent, state)
    try {
      const run = signal => resume(agent, state, pending, signal)
      const task = typeof agent.runMaintenance === 'function'
        ? agent.runMaintenance(run)
        : Promise.resolve().then(() => run(undefined))
      void task.catch(failed)
    } catch {
      failed()
    }
  })
  ctx.on('agent/disposed', ({ agent }) => states.delete(agent.session))
  ctx.effect(() => () => lifetime.abort(), 'model-fallback: cancel pending validation')
}
