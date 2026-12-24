// Inlined into the single DSH client factory by ui/build.mjs. Components are
// created once per plugin activation, never in a render or a keystroke path.
function createSettings(t) {
  const h = React.createElement
  const { useState, useRef } = React
  const box = (cls, ...children) => h('div', { className: cls }, ...children)
  const hint = text => h('p', { className: 'mf-hint' }, text)
  const warn = text => h('p', { className: 'mf-warn' }, text)
  const error = key => key ? h('p', { className: 'mf-err', role: 'alert' }, t(key)) : null
  const button = (text, onClick, cls = '', props = {}) => h('button', { type: 'button', className: cls, onClick, ...props }, text)
  const icon = (name, size = 16) => h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d: {
    shield: 'M12 3 4 6v5c0 5 4 9 8 10 4-1 8-5 8-10V6L12 3Z M8 12l3 3 5-6',
    edit: 'M4 16 16 4a2.8 2.8 0 0 1 4 4L8 20l-5 1 1-5Z M14 6l4 4',
    up: 'm6 15 6-6 6 6', down: 'm6 9 6 6 6-6', close: 'm6 6 12 12M6 18 18 6',
    back: 'm10 5-7 7 7 7M4 12h17', play: 'M6 4v16l13-8Z', plus: 'M5 12h14M12 5v14',
    trash: 'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
    route: 'M5 8a3 3 0 1 0 0-6 3 3 0 1 0 0 6Zm14 14a3 3 0 1 0 0-6 3 3 0 1 0 0 6ZM5 8v7a4 4 0 0 0 4 4h7M9 5h12m-4-4 4 4-4 4',
    drag: 'M9 5h.2M15 5h.2M9 12h.2M15 12h.2M9 19h.2M15 19h.2',
  }[name] }))
  const action = (glyph, key, fn, extra = {}) => button(icon(glyph), fn, `mf-icon ${['trash','close'].includes(glyph) ? 'mf-remove' : ''}`, { title: t(key), 'aria-label': t(key), ...extra })
  const toggle = (value, fn, label) => button(null, () => fn(!value), 'mf-switch', { role: 'switch', 'aria-checked': value, 'aria-label': label })
  const check = (label, value, fn) => h('label', { className: 'mf-row mf-checkrow' }, h('input', { type: 'checkbox', checked: value, onChange: e => fn(e.target.checked) }), label)
  const options = ids => ids.map(id => h('option', { key: id, value: id }, t(id)))
  const segment = (ids, current, change, title) => h('div', { className: 'mf-segment', role: 'group', 'aria-label': t(title) },
    ...ids.map(id => button(t(id), () => change(id), '', { key: id, 'aria-pressed': id === current })))
  const limitLabel = rule => rule.maxSwitches === 'auto' ? t('auto') : rule.maxSwitches === 0 ? t('zeroShort') : `${t('max')} ${rule.maxSwitches} ${t('times')}`
  const itemName = (r, catalog) => catalog.get(routeKey(r))?.label || r.model
  const tag = (text, cls = '') => h('span', { className: `mf-tag ${cls}` }, text)
  const providerName = (r, catalog) => catalog.get(routeKey(r))?.providerName || r.provider
  function Identity({ route: r, catalog, verbose = false }) {
    const model = itemName(r, catalog)
    const provider = providerName(r, catalog)
    return box('mf-grow mf-identity', h('strong', { title: `${r.provider}/${r.model}` }, model),
      h('small', null, provider, verbose && provider !== r.provider ? ` · ${r.provider}` : '', verbose && model !== r.model ? ` / ${r.model}` : ''))
  }

  function Picker({ value, catalog, label, onChange, effort = false, issue }) {
    const [open, setOpen] = useState(!validRoute(value))
    const [manual, setManual] = useState(false)
    const beforeTyping = useRef(value)
    const [query, setQuery] = useState('')
    const selected = catalog.get(routeKey(value))
    const entries = open && !manual ? [...catalog.values()].filter(m => matchesSearch(m, catalog, query)) : []
    const choose = r => {
      const next = tidyRoute(r)
      onChange(sameRoute(value, next) ? tidyRoute(value) : next); setOpen(false); setManual(false); setQuery('')
    }
    const typeId = (field, text) => {
      const next = { provider: value.provider, model: value.model, [field]: text }
      const old = beforeTyping.current
      if (sameRoute(old, tidyRoute(next)) && old.reasoningEffort) next.reasoningEffort = old.reasoningEffort
      onChange(next)
    }
    const modelButton = button([validRoute(value) ? h(Identity, { key: 'id', route: value, verbose: true, catalog }) : h('span', { key: 'placeholder', className: 'mf-grow' }, t('pick')),
      h('span', { key: 'arrow' }, icon(open ? 'up' : 'down'))], () => setOpen(!open), 'mf-model', {
      'aria-label': `${label} · ${value.model || t('pick')}`, 'aria-expanded': open,
    })
    const efforts = selected?.efforts ?? []
    const setEffort = event => onChange({ ...value, reasoningEffort: event.target.value })
    const current = value.reasoningEffort || ''
    const effortControl = !effort || !validRoute(value) ? null : efforts.length || current && selected
      ? h('select', { className: 'mf-effort', 'aria-label': t('effort'), value: current, onChange: setEffort },
        h('option', { value: '' }, t('defaultEffort')),
        current && !efforts.some(e => e.id === current) ? h('option', { value: current }, `${current} · ${t('missingModel')}`) : null,
        ...efforts.map(e => h('option', { key: e.id, value: e.id }, e.name || e.id)))
      : !selected ? h('input', { className: 'mf-effort', placeholder: t('defaultEffort'), value: current, 'aria-label': t('effort'), onChange: setEffort }) : null
    return box(`mf-grow ${issue ? 'mf-invalid' : ''}`,
      box('mf-picker', modelButton, effortControl),
      open && box('mf-chooser',
        manual ? box('mf-manual', ...['provider','model'].map(field => h('input', { key: field, value: value[field], placeholder: t(field), 'aria-label': t(field), onChange: e => typeId(field, e.target.value) }))) :
          h(React.Fragment, null,
            h('input', { type: 'search', value: query, placeholder: t('search'), 'aria-label': t('search'), onChange: e => setQuery(e.target.value) }),
            box('mf-scroll', entries.length ? entries.map(m => button(h(Identity, { route: m, catalog, verbose: true }), () => choose(m), 'mf-option', { key: routeKey(m), 'aria-pressed': sameRoute(value, m) })) : hint(t('noResults')))),
        box('mf-row mf-split', button(t(manual ? 'list' : 'manual'), () => { beforeTyping.current = value; setManual(!manual) }, 'mf-link'),
          manual && button(t('done'), () => choose(value), 'mf-link', { disabled: !validRoute(value) }))),
      !selected && validRoute(value) && catalog.size > 0 && !open ? hint(t('missingModel')) : null,
      error(issue))
  }

  function Triggers({ values, update }) {
    const [custom, setCustom] = useState('')
    const [message, setMessage] = useState('')
    const toggleCode = (code, on) => update(on ? [...new Set([...values, code])] : values.filter(v => v !== code))
    const add = () => {
      const code = custom.trim()
      const problem = codeProblem(code, values)
      if (problem) { setMessage(problem); return }
      toggleCode(code, true); setMessage(''); setCustom('')
    }
    return box('mf-triggers', hint(t('retryHint')),
      ...Object.entries(TRIGGER_GROUPS).map(([key, list]) => {
        const count = list.filter(c => values.includes(c)).length
        return h('div', { className: 'mf-codegroup', key },
          h('input', { type: 'checkbox', ref: el => { if (el) el.indeterminate = count > 0 && count < list.length },
            checked: count === list.length, 'aria-label': t(key), onChange: e => update(e.target.checked ? [...new Set([...values, ...list])] : values.filter(c => !list.includes(c))) }),
          h('details', null, h('summary', null, icon('down'), h('span', { className: 'mf-grow' }, t(key)), h('small', null, `${count}/${list.length}`)),
            box('mf-checks', ...list.map(code => h('label', { key: code, className: 'mf-check' }, h('input', { type: 'checkbox', checked: values.includes(code), onChange: e => toggleCode(code, e.target.checked) }), code)))) )
      }),
      box('mf-manual mf-divide', h('input', { value: custom, placeholder: t('other'), 'aria-label': t('other'), onChange: e => { setCustom(e.target.value); setMessage('') },
        onKeyDown: e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); add() } } }), button(t('add'), add)),
      box('mf-track', ...values.filter(c => !DEFAULT_FAILURE_CODES.includes(c)).map(code => button(`${code} ×`, () => toggleCode(code, false), 'mf-link', { key: code }))),
      error(message), !values.length && error('emptyCodes'), hint(t('blocked')))
  }

  function Path({ plan, source, catalog }) {
    if (plan.reason) return box('mf-preview', hint(t(plan.reason)), ...plan.skipped.map(({target,reason},i) => h('p',{key:i,className:'mf-hint'},`${target.model} · ${t(reason)}`)))
    const cross = plan.active.some(row => row.target.provider !== source.provider)
    return box('mf-preview',
      box('mf-head', h('strong', null, t('preview')), tag(`${t('max')} ${plan.limit} ${t('times')}`)),
      box('mf-track', h('span', { className: 'mf-node' }, source.provider ? itemName(source, catalog) : t('anyModel')),
        ...plan.active.map(({ target, unlisted, fromDefault }) => h(React.Fragment, { key: routeKey(target) }, '→',
          h('span', { className: 'mf-node' }, `${providerName(target, catalog)} / ${itemName(target, catalog)}`,
            fromDefault && plan.mode === 'custom' ? ` · ${t('fromDefault')}` : '', unlisted ? ` · ${t('missingModel')}` : '')))),
      ...plan.skipped.map(({ target, reason }, i) => h('p', { key: i, className: 'mf-hint' }, `${target.provider}/${target.model} · ${t(reason)}`)),
      plan.active.some(row => row.unlisted) && hint(t('advisory')), cross && warn(t('cross')))
  }

  function RuleEditor({ initial, draft, index, catalog, close, commit }) {
    const [rule, setRule] = useState(initial)
    const [drag, setDrag] = useState(null)
    const [over, setOver] = useState(null)
    const [epoch, resetPickers] = useState(0)
    const [override, setOverride] = useState(!!initial.failureCodes?.length)
    const [leaving, setLeaving] = useState(false)
    const leave = () => equal(rule,initial) ? close() : setLeaving(true)
    const isDefault = index === -1
    const editingList = isDefault || rule.mode === 'custom'
    const change = patch => setRule(old => ({ ...old, ...patch }))
    const replaceTargets = targets => { change({ targets }); resetPickers(n => n + 1) }
    const move = (from, to) => {
      if (from !== null && from !== to) replaceTargets(moves(rule.targets, from, to))
      setDrag(null); setOver(null)
    }
    const input = editingList ? rule : { ...rule, maxSwitches: rule.maxSwitches === '' ? 'auto' : rule.maxSwitches,
      targets: rule.targets.filter(validRoute).filter(r => !sameRoute(r, rule.source)) }
    const { errors, value } = validateRule(input, draft.rules, index)
    if (override && editingList && !isDefault && !rule.failureCodes.length) errors.set('codes', 'emptyCodes')
    const next = isDefault ? { ...draft, defaultRule: value } : { ...draft, rules: [...draft.rules] }
    if (!isDefault) next.rules[index] = value
    const source = isDefault ? blank() : value.source
    const plan = simulate(next, source, null, catalog.size ? catalog : undefined)
    return box('mf-editor',
      box('mf-head', button([h('span', { key: 'a' }, icon('back')), t('back')], leave, 'mf-link'), hint(t('staged'))),
      h('h2', null, t(isDefault ? 'fallback' : index === draft.rules.length ? 'addRule' : 'editor')),
      isDefault ? box('mf-card mf-row mf-split', hint(t('fallbackHint')), toggle(rule.enabled, enabled => change({ enabled }), t('fallback'))) :
        box('mf-card', box('mf-heading', t('start')), h(Picker, { value: rule.source, label: t('start'), catalog, issue: errors.get('source'), onChange: source => change({ source }) }),
          box('mf-heading mf-divide', t('mode')), segment(['custom','default','off'], rule.mode, mode => change({ mode }), 'mode'),
          rule.mode !== 'custom' && hint(t(rule.mode === 'off' ? 'forbidden' : 'useDefault'))),
      editingList && box('mf-card', box('mf-head', h('h3', null, t('target')), button(`+ ${t('addTarget')}`, () => change({ targets: [...rule.targets, blank()] }), 'mf-link', { disabled: rule.targets.length >= MAX_SWITCHES })), hint(t('orderHint')),
        ...rule.targets.map((target, i) => h('div', { key: `${epoch}-${i}`, className: `mf-backup ${over === i ? 'mf-over' : ''}`,
          onDragOver: e => { if (drag !== null) { e.preventDefault(); setOver(i) } }, onDrop: e => { e.preventDefault(); move(drag, i) } },
          h('span', { className: 'mf-grip', draggable: true, title: t('drag'), onDragStart: e => { e.dataTransfer.setData('text/plain', String(i)); e.dataTransfer.effectAllowed = 'move'; setDrag(i) }, onDragEnd: () => { setDrag(null); setOver(null) } }, icon('drag'), h('span', { className: 'mf-rank' }, i + 1)),
          h(Picker, { value: target, catalog, label: `${t('target')} ${i + 1}`, effort: true, issue: errors.get(i),
            onChange: r => change({ targets: rule.targets.map((prev, j) => i === j ? r : prev) }) }),
          box('mf-toolbar', action('up','up', () => move(i, i-1), { disabled: !i }), action('down','down', () => move(i, i+1), { disabled: i === rule.targets.length - 1 }),
            action('close','remove', () => replaceTargets(rule.targets.filter((_,j) => i !== j)))) )),
        error(errors.get('targets')),
        box('mf-divide', h('h3', null, t('limit')), hint(t('limitHint')),
          box('mf-row mf-wrap', segment(['auto','fixed'], rule.maxSwitches === 'auto' ? 'auto' : 'fixed', type => change({ maxSwitches: type === 'auto' ? 'auto' : Math.min(MAX_SWITCHES, rule.targets.length || 1) }), 'limit'),
            rule.maxSwitches !== 'auto' && h('input', { className: 'mf-limit', type: 'number', min: 0, max: MAX_SWITCHES, step: 1, 'aria-label': t('limit'), value: rule.maxSwitches,
              onChange: e => change({ maxSwitches: e.target.value === '' ? '' : Number(e.target.value) }) })), error(errors.get('limit'))),
        !isDefault && box('mf-divide', check(t('append'), rule.appendDefault, appendDefault => change({ appendDefault })), hint(t(draft.defaultRule.enabled ? 'shared' : 'defaultOff')),
          check(t('inherit'), !override, inherit => { setOverride(!inherit); change({ failureCodes: inherit ? [] : [...draft.failureCodes] }) }),
          override && h(Triggers, { values: rule.failureCodes, update: failureCodes => change({ failureCodes }) }))),
      errors.size === 0 && h(Path, { source, plan, catalog }),
      leaving ? box('mf-foot', box('mf-grow', t('leave')), button(t('keep'), () => setLeaving(false)), button(t('discard'), close, 'mf-danger')) :
      box('mf-foot', h('div', { className: 'mf-feedback' }, errors.size ? error(errors.values().next().value) : ''), button(t('cancel'), leave),
        button(t('done'), () => commit(next), 'mf-primary', { disabled: !!errors.size })))
  }

  function Simulator({ draft, catalog, close }) {
    const [source, setSource] = useState(draft.rules[0]?.source ?? blank())
    const [code, setCode] = useState('SERVER')
    const [ran, setResult] = useState(false)
    const result = ran ? simulate(draft, tidyRoute(source), { code }, catalog.size ? catalog : undefined) : null
    const extras = [...new Set([...draft.failureCodes, ...draft.rules.flatMap(r => r.failureCodes || []), ...BLOCKED_CODES])].filter(id => !defaultCodes.includes(id))
    return box('mf-editor', button(t('back'), close, 'mf-link'), h('h2', null, t('simulate')), hint(t('simulateHint')),
      box('mf-card', box('mf-heading', t('start')), h(Picker, { value: source, catalog, label: t('start'), onChange: r => { setSource(r); setResult(null) } }),
        box('mf-heading mf-divide', t('failure')),
        h('select', { 'aria-label': t('failure'), value: code, onChange: e => { setCode(e.target.value); setResult(null) } },
          ...Object.entries(TRIGGER_GROUPS).map(([k, ids]) => h('optgroup', { key: k, label: t(k) }, ...ids.map(id => h('option', { key: id, value: id }, `${t(k)} · ${id}`)))),
          ...extras.map(id => h('option', { key: id, value: id }, id))),
        box('mf-divide mf-row mf-split', hint(t('advisory')), button(t('run'), () => setResult(true), 'mf-primary', { disabled: !validRoute(source) }))),
      result && h('section', { className: 'mf-section', 'aria-live': 'polite' }, box('mf-head', h('h3', null, t('result')), tag(t(result.mode))), h(Path, { source, plan: result, catalog })))
  }
  const defaultCodes = DEFAULT_FAILURE_CODES
  return { RuleEditor, Simulator, Identity, icon, hint, box, warn, error, button, action, toggle, tag, limitLabel, options, Triggers }
}
