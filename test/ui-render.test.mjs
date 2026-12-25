// Contract checks only. The real DSH Client owns React and renders the page.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { dictionaries } from '../ui/copy.js'
const read = file => readFile(new URL('../' + file, import.meta.url), 'utf8')
const pkg = JSON.parse(await read('package.json'))
const page = await read('ui/page.js')
const controls = await read('ui/controls.js')
const bundle = await read('client.js')

test('web factory and setting, icon, and feedback slots are packaged', () => {
  assert.equal(pkg.version, '2.0.2')
  assert.equal(pkg.engines.dsh, '^0.4.0-alpha.1')
  assert.equal(pkg.exports['./client'], './client.js')
  assert.ok(pkg.files.includes('feedback.js'))
  assert.ok(bundle.includes(JSON.stringify(pkg.name)))
  assert.deepEqual([...bundle.matchAll(/require\('([^']+)'\)/g)].map(m => m[1]), ['react'])
  for (const name of ['settings.section','settings.section.icon','conversation.input.dock']) assert.ok(bundle.includes(`'${name}'`))
  assert.ok(bundle.includes("const namespace = 'yuchangcq-model-fallback'"))
  assert.ok(bundle.includes('const clientPlugin ='))
  assert.ok(page.includes("'remote:models'"), 'Cordis associated service keys use colon notation')
  assert.ok(!page.includes("'remote.models'"), 'legacy dotted associated service key must not remain')
})
test('client only uses theme tokens and local translated copy', async () => {
  for (const [,key] of (page + controls).matchAll(/\bt\('([^']+)'\)/g)) assert.ok(dictionaries.zh[key],key)
  const css = await read('ui/styles.js')
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|\brgba?\(/i)
  assert.match(css, /@container/)
  assert.doesNotMatch(bundle, /document\.body|innerHTML|dangerouslySetInnerHTML|\.querySelector/)
})
