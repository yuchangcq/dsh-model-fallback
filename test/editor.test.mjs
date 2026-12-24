import assert from 'node:assert/strict'
import test from 'node:test'
import { BLOCKED_CODES, DEFAULT_FAILURE_CODES, TRIGGER_GROUPS, normalizePolicy, resolvePlan, routeKey, simulate, canSwitch } from '../fallback-policy.js'
import { editorOf, changes, checkPolicy, codeProblem, validateRule, catalogOf, newRule, moves, matchesSearch, savePolicy } from '../ui/editor.js'
import { dictionaries } from '../ui/copy.js'
const r = (model, provider = 'p') => ({ provider, model })
const a = r('a'), b = r('b'), c = r('c'), d = r('d')
const rule = (source, targets, extra) => ({ ...newRule(), source, targets, ...extra })
const policy = (rules = [], other = {}) => normalizePolicy({ schemaVersion: 2, rules, defaultRule: { enabled: true, targets: [c,d], maxSwitches: 2 }, ...other })
const server = { code: 'SERVER' }
const order = (p, start = a, failure = server) => simulate(p, start, failure).active.map(i => i.target.model)
const old = { enabled: true, maxFallbacksPerChain: 4, failureCodes: ['SERVER'], continuationPrompt: 'keep', fallbacks: [
  { fromProvider: 'p', fromModel: 'a', toProvider: 'p', toModel: 'b', toReasoningEffort: 'max' },
  { fromProvider: 'p', fromModel: 'b', toProvider: 'p', toModel: 'a' },
  { fromProvider: 'p', fromModel: 'a', toProvider: 'p', toModel: 'c' },
  { fromProvider: 'p', fromModel: 'b', toProvider: 'p', toModel: 'c' },
  { fromProvider: 'p', fromModel: 'a', toProvider: 'p', toModel: 'd' },
  { fromProvider: 'p', fromModel: 'b', toProvider: 'p', toModel: 'd' },
] }
test('legacy total 4 becomes two independent 3-switch lists; effort, codes and prompt survive', () => {
  const next = normalizePolicy(old)
  assert.deepEqual(next.rules.map(r => r.maxSwitches), [3,3])
  assert.deepEqual(order(next), ['b','c','d'])
  assert.deepEqual(order(next, b), ['a','c','d'])
  assert.equal(next.rules[0].targets[0].reasoningEffort, 'max')
  assert.equal(next.continuationPrompt, 'keep')
  assert.deepEqual(next.failureCodes, ['SERVER'])
  assert.deepEqual(normalizePolicy(next), next)
  assert.deepEqual(next.defaultRule.targets, [{ provider: 'workbuddy', model: 'deepseek-v4.1-flash', reasoningEffort: 'max' }, r('deepseek-flash','deepseek-official')])
  assert.equal(next.defaultRule.maxSwitches, 2)
})
test('empty V2 rules do not restore deleted legacy overrides', () => {
  assert.deepEqual(normalizePolicy({ ...old, rules: [], schemaVersion: 2 }).rules, [])
  assert.equal(normalizePolicy({ ...old, maxFallbacksPerChain: 1 }).rules[0].mode, 'off')
})
test('unknown sources, explicit default, zero and opt-out are distinct', () => {
  const p = policy([rule(a,[b],{mode:'off'}),rule(b,[a],{mode:'default'}),rule(c,[a],{maxSwitches:0})])
  assert.deepEqual(order(p, r('new')), ['c','d'])
  assert.deepEqual(order(p, b), ['c','d'])
  assert.equal(resolvePlan(p,a,server).reason, 'forbidden')
  assert.equal(resolvePlan(p,c,server).reason, 'zero')
  p.defaultRule.enabled = false
  assert.equal(resolvePlan(p,b,server).reason, 'defaultOff')
  p.enabled = false
  assert.equal(resolvePlan(p,b,server).reason, 'disabled')
})
test('direct list only; no recursive switch to another rule, even for mutual backups', () => {
  const p = policy([rule(a,[b]), rule(b,[a,c])])
  assert.deepEqual(order(p), ['b'])
  assert.deepEqual(order(p,b), ['a','c'])
  assert.deepEqual(order(p,r('a','other')), ['c','d'])
})
test('appended defaults cannot reset either cap or repeat previous routes', () => {
  const p = policy([rule(a,[b],{appendDefault:true,maxSwitches:2})])
  assert.deepEqual(order(p), ['b','c'])
  p.defaultRule = {enabled:true, targets:[b,a,d,c], maxSwitches:1}
  p.rules[0].maxSwitches = 'auto'
  const plan = simulate(p,a,server,new Map([[routeKey(b),b]]))
  assert.deepEqual(order(p), ['b','d'])
  assert.equal(plan.active[1].unlisted,true)
  assert.deepEqual(plan.skipped.map(s => s.reason), ['duplicate','self','truncated'])
  assert.equal(canSwitch(plan, plan.candidates[2], 1, 1), false)
  p.defaultRule.enabled = false
  assert.deepEqual(order(p), ['b'])
})
test('preflight skips leave a slot for a later candidate; original model does not count', () => {
  const p = policy([rule(a,[b,c],{maxSwitches:1})])
  const plan = resolvePlan(p,a,server)
  assert.equal(plan.limit,1)
  assert.equal(canSwitch(plan,plan.candidates[1],0,0),true)
  assert.equal(canSwitch(plan,plan.candidates[1],1,0),false)
  assert.deepEqual(order(p),['b'])
})
test('per-rule triggers can narrow or extend globals; mandatory exclusions always win', () => {
  const p = policy([rule(a,[b],{failureCodes:['slow_custom', ...BLOCKED_CODES]})], {failureCodes:['SERVER']})
  assert.deepEqual(order(p),[])
  assert.deepEqual(order(p,a,{code:'slow_custom'}),['b'])
  for (const code of BLOCKED_CODES) assert.deepEqual(order(p,a,{code}),[])
  assert.deepEqual(order(p,r('new')),['c','d'])
  assert.deepEqual(Object.values(TRIGGER_GROUPS).flat().sort(),[...DEFAULT_FAILURE_CODES].sort())
})
test('new rules follow list, editor validates exact route, duplicate and custom codes', () => {
  const fresh = newRule()
  assert.equal(fresh.maxSwitches,'auto')
  assert.equal(validateRule(fresh,[],0).errors.get('source'),'incomplete')
  const bad = rule(a,[a,b,b],{maxSwitches:16})
  const { errors } = validateRule(bad,[bad,bad],0)
  assert.deepEqual([...errors.values()],['repeatedSource','same','repeatedTarget','badLimit'])
  assert.equal(codeProblem('ABORTED',[]),'blocked')
  assert.equal(codeProblem('UP STREAM',[]),'codeInvalid')
  assert.equal(codeProblem('SERVER',['SERVER']),'codeDuplicate')
  assert.equal(checkPolicy(policy()),undefined)
  assert.equal(checkPolicy(policy([],{failureCodes:[]})),'emptyCodes')
})
test('search uses provider display name and exact IDs; moving targets preserves effort', () => {
  const catalog = catalogOf([{id:'p',name:'Forrest',models:[{id:'b',name:'Model B',reasoning:{efforts:[{id:'high'}]}}]}])
  assert.equal(matchesSearch(b,catalog,'FORREST'),true)
  assert.equal(catalog.get(routeKey(b)).efforts[0].id,'high')
  const first = editorOf(old).rules[0]
  assert.equal(moves(first.targets,0,2)[2].reasoningEffort,'max')
  assert.equal(first.targets[0].model,'b')
})
test('save is atomic and refuses stale or read-only snapshots without writing', async () => {
  const snapshot = {status:'ready',value:policy([rule(a,[b])]),revision:3,writable:true}
  const draft = editorOf(snapshot.value)
  assert.deepEqual(changes(snapshot,draft),[])
  draft.enabled=false
  const writes=[]
  const form = {getSnapshot:()=>snapshot, mutate: async (...args) => {writes.push(args);return true}}
  assert.equal(await savePolicy(form,snapshot,draft),true)
  assert.deepEqual(writes,[[[{op:'set',path:['enabled'],value:false}],3]])
  assert.equal(await savePolicy(form,{...snapshot,revision:2},draft),false)
  snapshot.writable=false
  assert.equal(await savePolicy(form,snapshot,draft),false)
  assert.equal(writes.length,1)
})
test('all translated labels are paired', () => {
  assert.deepEqual(Object.keys(dictionaries.en),Object.keys(dictionaries.zh))
  for (const table of Object.values(dictionaries)) for (const value of Object.values(table)) assert.ok(value?.trim())
})
