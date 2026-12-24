// Desktop: ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" test/settings-runtime.check.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { editorOf, savePolicy } from '../ui/editor.js'
import { normalizePolicy } from '../fallback-policy.js'

const root = process.env.DSH_INSTALL_DIR
if (!root) throw new Error('DSH_INSTALL_DIR is required for the Settings integration test')
const req = createRequire(join(root, 'package.json'))
const { Context } = req('@deepseek-ai/cordis')
const { Loader } = req('@deepseek-ai/cordis-plugin-loader')
const { SettingsForms } = req('@deepseek-ai/dsh-settings')
const { version } = req('@deepseek-ai/dsh-settings/package.json')
const plugin = await import('../index.js')
const ns = 'yuchangcq-model-fallback'
const ctx = new Context()

// Only the editor's persistence boundary is simulated. The root Loader has a
// no-op commit; its builtin module path also avoids writing resolver helpers.
function memoryEditor(loader) {
  return {
    entries: () => [...loader.entries()],
    configuration: () => [...loader.entries()].map(entry => ({
      entry, inherited: {}, override: structuredClone(entry.options.config),
    })),
    async edit(entry, change) {
      const next = change(structuredClone(entry.options.config), {})
      entry.fiber.resolveConfig(next) // same validation before commit as ConfigEditor
      await loader.update(entry.id, { config: next })
      await loader.await()
    },
  }
}

function describe() {
  const rows = ctx.settings.describe({ redactSecrets: true }).filter(row => row.ns === ns)
  assert.equal(rows.length, 1, `expected one live form for ${ns}`)
  return rows[0]
}

try {
  await ctx.plugin(Loader, { baseUrl: import.meta.url })
  for (const name of ['llm', 'session-data-persisted', 'session-projection', 'agent']) {
    await ctx.plugin(req(`@deepseek-ai/dsh-${name}`).default, {})
  }
  // Settings checks <home>/settings.yaml on startup. A regular file cannot
  // contain that child, so this never imports or renames a profile document.
  ctx.provide('profileContext', { home: fileURLToPath(import.meta.url) })
  ctx.provide('configEditor', memoryEditor(ctx.loader))
  await ctx.plugin(SettingsForms)
  ctx.loader.builtins[ns] = plugin
  await ctx.loader.create({ id: ns, name: `cordis:${ns}`, config: {} })
  await ctx.loader.await()
  const entry = ctx.loader.resolve(ns)
  const original = describe()
  assert.equal(original.applies, 'live')
  assert.equal(original.autoGenerate, false, 'custom Settings page must own this form')
  assert.equal(original.value.enabled, true)
  assert.equal(original.value.schemaVersion, 1, 'unversioned configurations must remain V1')
  assert.ok(original.value.continuationPrompt?.length)
  assert.deepEqual(original.value, original.base)
  assert.deepEqual(original.user, {})

  const route = model => ({ provider: 'test', model })
  const changes = {
    enabled: false,
    continuationPrompt: '继续处理上一次未完成的请求。',
    schemaVersion: 2,
    rules: [
      { source: route('a'), mode: 'custom', targets: [{ ...route('b'), reasoningEffort: 'high' }, route('c')],
        maxSwitches: 'auto', appendDefault: true, failureCodes: ['SERVER'] },
      { source: route('d'), mode: 'default', targets: [], maxSwitches: 2, appendDefault: false },
      { source: route('e'), mode: 'off', targets: [], maxSwitches: 'auto', appendDefault: false },
    ],
    defaultRule: { enabled: true, targets: [route('f'), route('g')], maxSwitches: 2 },
  }

  const keys = Object.keys(changes)
  const refs = { ...entry.fiber.effectiveConfig }
  const ops = Object.entries(changes).map(([key, value]) => ({ op: 'set', path: [key], value }))
  await ctx.settings.mutate(ns, ops, original.revision)
  const saved = describe()
  assert.ok(saved.revision > original.revision)
  assert.deepEqual(saved.user, changes)
  // Unspecified failureCodes inherit the global list via a schema default of [].
  const rules = changes.rules.map(rule => ({ failureCodes: [], ...rule }))
  assert.deepEqual(saved.value, { ...original.value, ...changes, rules })
  assert.deepEqual(saved.base, original.base)
  for (const key of keys) {
    assert.equal(entry.fiber.effectiveConfig[key], refs[key], `${key} reference replaced`)
    assert.deepEqual(refs[key].get(), saved.value[key])
  }
  console.log(`PASS Settings ${version} · ${ns} · live write/read: ${keys.join(', ')}`)

  const reset = keys.map(key => ({ op: 'unset', path: [key] }))
  await assert.rejects(ctx.settings.mutate(ns, reset, original.revision), {
    code: 'SETTINGS_CONFLICT', expected: original.revision, actual: saved.revision,
  })
  const unchanged = describe()
  assert.equal(unchanged.revision, saved.revision)
  assert.deepEqual(unchanged.user, saved.user)
  assert.deepEqual(unchanged.value, saved.value)
  await ctx.settings.mutate(ns, reset, saved.revision)
  const restored = describe()
  assert.ok(restored.revision > saved.revision)
  assert.deepEqual(restored.value, original.value)
  assert.deepEqual(restored.user, original.user)
  assert.deepEqual(entry.options.config, {})
  for (const key of keys) assert.deepEqual(refs[key].get(), original.value[key])
  console.log(`PASS stale revision rejected; defaults restored (${original.revision} → ${saved.revision} → ${restored.revision})`)
  const next = editorOf(restored.value)
  next.rules = changes.rules
  next.defaultRule = changes.defaultRule
  const form = {
    getSnapshot: () => ({...describe(), status:'ready', writable:true}),
    async mutate(ops, revision) { await ctx.settings.mutate(ns, ops, revision); return true },
  }
  assert.ok(await savePolicy(form, form.getSnapshot(), next))
  assert.deepEqual(describe().value.rules, rules)
  assert.equal(describe().value.schemaVersion,2)
  const nextDraft = editorOf(describe().value)
  nextDraft.rules = []
  nextDraft.enabled = false
  assert.ok(await savePolicy(form, form.getSnapshot(), nextDraft))
  assert.deepEqual(describe().value.rules, [])
  assert.equal(describe().value.enabled, false)
  console.log('PASS V2 editor save → Settings → Loader, including deletion of last rule')
  const legacy = { enabled:true, maxFallbacksPerChain:4, fallbacks:[
    {fromProvider:'p',fromModel:'first',toProvider:'q',toModel:'other',toReasoningEffort:'max'},
    {fromProvider:'q',fromModel:'other',toProvider:'p',toModel:'first'},
  ] }
  await ctx.loader.remove(ns)
  const done = Promise.withResolvers()
  const off = ctx.on('settings/document-updated', id => {
    if (id === ns && ctx.loader.resolve(ns)?.options.config?.schemaVersion === 2) done.resolve()
  })
  const deadline = setTimeout(() => done.reject(Error('migration deadline')), 4000)
  try {
    await ctx.loader.create({id:ns,name:`cordis:${ns}`,config:legacy})
    await ctx.loader.await()
    await done.promise
    const migrated = describe()
    assert.equal(migrated.value.schemaVersion,2)
    assert.deepEqual(migrated.user.rules,normalizePolicy(legacy).rules)
    assert.equal(migrated.user.fallbacks,undefined)
    assert.equal(migrated.user.maxFallbacksPerChain,undefined)
    console.log('PASS automatic versioned migration at Loader activation')
  } finally { clearTimeout(deadline); off() }
} finally {
  await ctx.fiber.dispose()
}
