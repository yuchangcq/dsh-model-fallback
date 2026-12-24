// A decision can finish *after* turn/end without another committed event (all
// backups failed validation). This is live UI, not a projection or a message.
const endpoint = 'yuchangcq-model-fallback/feedback'
const waitMs = 25_000

function identifier(value) {
  return typeof value === 'string' && /^[\p{L}\p{N}._+][\p{L}\p{N}._:+/-]{0,127}$/u.test(value)
    && !/(?:\/\/|(?:^|\/)(?:sk-|gh[pousr]_|eyJ|AKIA))/i.test(value) ? value : null
}

function reason(value) {
  return typeof value === 'string' && /^[A-Z][A-Z0-9_]{0,47}$/.test(value) ? value : 'UNKNOWN'
}

function label(route) {
  const provider = identifier(route?.provider)
  const model = identifier(route?.model)
  return provider && model ? `${provider}/${model}` : '…'
}

function notice(info) {
  if (!['switching', 'success', 'exhausted', 'stopped'].includes(info?.status)) return null
  const details = []
  for (const line of Array.isArray(info.details) ? info.details.slice(0, 32) : []) {
    if (typeof line !== 'string' || line.length > 310) continue
    const match = /^([^/]+)\/(.+) · ([A-Z][A-Z0-9_]{0,47})$/.exec(line)
    if (match && identifier(match[1]) && identifier(match[2])) details.push(line)
  }
  // Never forward an adapter error, request, message, complete route, or config.
  return {
    status: info.status, source: label(info.source), target: info.target ? label(info.target) : null,
    code: reason(info.code), mode: info.mode === 'custom' ? 'custom' : 'default',
    attempt: Number.isSafeInteger(info.attempt) ? info.attempt : 0,
    limit: Number.isSafeInteger(info.limit) ? info.limit : 0, details,
  }
}

export function installFeedback(ctx) {
  let publish = () => {}
  ctx.inject?.(['connection'], scope => {
    const snapshots = new WeakMap()
    const failed = new WeakMap()
    const waiting = new Set()
    let revision = 0
    let closed = false
    function put(session, value) {
      if (value) snapshots.set(session, { ...value, revision: ++revision })
      else snapshots.delete(session)
      for (const waiter of waiting) if (waiter.session === session) waiter.finish()
    }
    function read(session, after, signal) {
      if (!session || closed || signal.aborted) return null
      const current = snapshots.get(session)
      // Idle and ordinary turns only need one read. Wait for a change only
      // during a switch or in the short post-error validation window.
      const pending = !current && failed.has(session) && Date.now() - failed.get(session) < waitMs
      if (!pending && !(current?.status === 'switching' && current.revision === after)) return current ?? null
      return new Promise(resolve => {
        function finish() {
          clearTimeout(timer)
          signal.removeEventListener('abort', finish)
          waiting.delete(waiter)
          resolve(closed || signal.aborted ? null : snapshots.get(session) ?? null)
        }
        const waiter = { session, finish }
        const timer = setTimeout(finish, waitMs)
        waiting.add(waiter)
        signal.addEventListener('abort', finish, { once: true })
      })
    }

    // DSH Connection enforces owner-only access for exact /api routes, on
    // both Desktop and Web. Use its ordinary unary RPC envelope and transport.
    scope.connection.fetch.register({
      path: `/api/${endpoint}`, methods: ['POST'], requestBody: 'buffered',
      async fetch(request) {
        if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return new Response(null, { status: 415 })
        const body = await request.json().catch(() => null)
        const id = body?.payload?.sessionId
        if (body?.type !== 'client-request' || body.method !== endpoint || typeof body.rpcId !== 'string'
          || !body.rpcId || body.rpcId.length > 128 || typeof id !== 'string' || !id || id.length > 256) {
          return new Response(null, { status: 400 })
        }
        const session = ctx.agents.get(id)?.session
        const value = await read(session, body.payload.after, request.signal)
        return Response.json({ type: 'server-response', rpcId: body.rpcId, result: { ok: true, value } },
          { headers: { 'cache-control': 'no-store' } })
      },
    })
    scope.on('session/event', (session, event) => {
      if (event.type === 'turn/end' && event.data.reason.kind === 'error') failed.set(session, Date.now())
      if (event.type === 'turn/start' || event.type === 'model/selection') failed.delete(session)
      const current = snapshots.get(session)
      if (!current) return
      if (event.type === 'model/selection' || (event.type === 'turn/start' && current.status !== 'switching')
        || (event.type === 'turn/end' && (current.status === 'switching'
          || (event.data.reason.kind === 'error' && current.status === 'success')))) put(session, null)
    })
    scope.on('agent/disposed', ({ agent }) => {
      failed.delete(agent.session)
      put(agent.session, null)
    })
    publish = (agent, info) => {
      const value = notice(info)
      if (!value) return
      failed.delete(agent.session)
      put(agent.session, value)
    }
    scope.effect(() => () => {
      closed = true
      publish = () => {}
      for (const waiter of waiting) waiter.finish()
    }, 'model-fallback: end feedback reads')
  })
  return (agent, info) => publish(agent, info)
}
