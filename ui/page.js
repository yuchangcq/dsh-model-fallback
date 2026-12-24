function PageIcon({ size = 18 }) {
  return React.createElement('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true },
    React.createElement('path', { d: 'M3 6h4c4 0 5 12 10 12h4m-3-3 3 3-3 3M3 18h4q2 0 3-3m4-6q1-3 3-3h4m-3-3 3 3-3 3', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }))
}

function pageFactory(form, loadCatalog, t) {
  const h = React.createElement
  const { useState, useEffect, useSyncExternalStore, useRef } = React
  const { RuleEditor, Simulator, Identity, icon, hint, box, warn, error, button, action, toggle, tag, limitLabel, options, Triggers } = createSettings(t)
  const get = () => form.getSnapshot()
  const subscribe = fn => form.subscribe(fn)
  const frame = (...children) => box('mf-page', h('style', null, styles), ...children)

  function Summary({ rule, catalog, isDefault, onEdit, remove, onToggle, base }) {
    const [confirm, ask] = useState(false)
    const active = isDefault ? rule.enabled : rule.mode === 'custom'
    const candidates = active ? rule.targets : []
    const mode = isDefault ? 'fallback' : rule.mode
    const effective = isDefault ? rule.enabled && rule.maxSwitches !== 0 : rule.mode === 'default' ? base.enabled && base.maxSwitches !== 0 : active && rule.maxSwitches !== 0
    const cap = rule.maxSwitches === 'auto' ? MAX_SWITCHES : rule.maxSwitches
    return h('article', { className: `mf-card mf-summary ${isDefault ? 'mf-default' : ''}` },
      box('mf-row', box('mf-mark', icon(isDefault ? 'shield' : 'route', 19)),
        isDefault ? box('mf-grow', h('h3', null, t('fallback')), hint(t('fallbackHint'))) : h(Identity, { route: rule.source, catalog }),
        isDefault ? toggle(rule.enabled, onToggle, t('fallback')) : tag(t(mode), effective ? '' : 'mf-muted')),
      !!candidates.length && h('ol', { className: 'mf-route-list' }, ...candidates.map((r, i) => h('li', {
        key: routeKey(r) + i, className: `mf-row ${i >= cap ? 'mf-later' : ''}`, title: `${r.provider}/${r.model}` },
        h('span', { className: 'mf-rank' }, i + 1),
        box('mf-row mf-grow mf-wrap', h('span', { className: 'mf-modelName' }, catalog.get(routeKey(r))?.label ?? r.model),
          h('small', null, catalog.get(routeKey(r))?.providerName ?? r.provider)),
        r.reasoningEffort && tag(r.reasoningEffort, 'mf-muted')))),
      !active && !isDefault && hint(t(mode === 'off' ? 'forbidden' : 'useDefault')),
      !isDefault && active && rule.appendDefault && hint(t('append')),
      box('mf-row mf-divide mf-wrap', box('mf-grow mf-hint', !effective ? t('zeroShort') : limitLabel(mode === 'default' ? base : rule),
        !isDefault && active && !!rule.failureCodes?.length ? ` · ${t('triggers')} ${rule.failureCodes.length}` : ''),
        button([h('span', { key: 'icon' }, icon('edit', 14)), t('edit')], onEdit, 'mf-link', { 'aria-label': `${t('edit')} · ${isDefault ? t('fallback') : rule.source.model}` }),
        !isDefault && action('trash', 'delete', () => ask(true))),
      confirm && box('mf-row mf-wrap mf-confirm', box('mf-grow', t('deleteConfirm')), button(t('cancel'), () => ask(false)), button(t('delete'), remove, 'mf-remove mf-danger')))
  }

  return function Page() {
    const snapshot = useSyncExternalStore(subscribe, get, get)
    const [work, setWork] = useState(null)
    const [screen, setScreen] = useState(null)
    const [feedback, setFeedback] = useState('')
    const [query, setQuery] = useState('')
    const [filter, setFilter] = useState('all')
    const [data, setData] = useState(() => ({ catalog: new Map(), status: 'fetching' }))
    const [reload, refresh] = useState(0)
    const busy = useRef(false)
    const top = useRef(null)
    useEffect(() => {
      let alive = true
      setData(previous => ({ ...previous, status: 'fetching' }))
      void Promise.resolve().then(loadCatalog).then(response => {
        if (!alive) return
        if (!response.ok) throw Error('catalog')
        const catalog = catalogOf(response.value.groups)
        setData({ catalog, status: response.value.failures?.length || !catalog.size ? 'catalogError' : 'ready' })
      }).catch(() => { if (alive) setData(previous => ({ ...previous, status: 'catalogError' })) })
      return () => { alive = false }
    }, [reload])
    const offline = snapshot.status !== 'ready' || !snapshot.value
    if (offline && !work) return frame(h('h2', null, t('title')), hint(t(snapshot.status === 'loading' ? 'loading' : 'unavailable')))
    const { catalog } = data
    const base = work?.base ?? snapshot
    const draft = work?.draft ?? editorOf(snapshot.value)
    const saving = feedback === 'saving'
    const stale = !saving && !!work && snapshot.revision !== base.revision
    const locked = offline || !snapshot.writable || stale || saving
    const dirty = changes(base, draft).length > 0
    const invalid = checkPolicy(draft)
    const update = patch => {
      const next = { ...draft, ...patch }
      setWork({ base, draft: next }); setFeedback('')
    }
    const navigate = dest => {
      setScreen(dest)
      top.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
    }
    const edit = (index, initial) => {
      if (!work) setWork({ base: snapshot, draft })
      navigate({ index, initial })
    }
    const close = () => { if (!dirty) setWork(null); navigate(null) }
    const discard = () => { setWork(null); setFeedback(''); navigate(null) }
    const save = async () => {
      if (busy.current || locked || invalid || !dirty) return
      busy.current = true
      setFeedback('saving')
      try {
        if (await savePolicy(form, base, draft)) { setWork(null); setFeedback('saved') }
        else setFeedback('refused')
      } catch { setFeedback('refused') }
      finally { busy.current = false }
    }
    const status = offline ? warn(t('unavailable')) : stale ? box('mf-conflict', error('conflict'), button(t('loadLatest'), discard, 'mf-link'))
      : !snapshot.writable ? warn(t('readOnly')) : null
    const catalogStatus = box('mf-row mf-wrap mf-split mf-catalog',
      data.status !== 'ready' && hint(t(data.status)),
      button(t('refresh'), () => refresh(x => x + 1), 'mf-link', { disabled: data.status === 'fetching' }))
    const anchor = h('div', { ref: top, 'aria-hidden': true })
    if (screen?.simulate) return frame(anchor, status, h(Simulator, { draft, catalog, close: () => navigate(null) }), catalogStatus)
    if (screen) return frame(anchor, status, h('fieldset', { disabled: locked }, h(RuleEditor, {
      ...screen, draft, catalog, close, commit: next => { update(next); setFilter('all'); setQuery(''); navigate(null) },
    })), locked && button(t('back'), close, 'mf-link'), catalogStatus)
    const filtered = draft.rules.map((rule, index) => ({ rule, index })).filter(({ rule }) =>
      (filter === 'all' || rule.mode === filter) && [rule.source, ...rule.targets].some(r => matchesSearch(r, catalog, query)))
    const defaultRule = draft.defaultRule
    const hasCross = defaultRule.enabled || draft.rules.some(r => r.mode === 'custom' && r.targets.some(m => m.provider !== r.source.provider))
    const indicator = saving ? 'saving' : feedback === 'refused' ? 'refused' : invalid || (dirty ? 'unsaved' : feedback)
    return frame(anchor,
      box('mf-row mf-split', box('mf-grow', h('h2', null, t('title')), hint(t('intro'))),
        h('fieldset', { disabled: locked }, toggle(draft.enabled, enabled => update({ enabled }), t('enable')))),
      box('mf-row mf-wrap mf-stats', tag(t(draft.enabled ? 'active' : 'inactive'), draft.enabled ? 'mf-on' : 'mf-muted'),
        hint(`${draft.rules.length} ${t('ruleCount')} · ${t(defaultRule.enabled ? 'fallbackOn' : 'fallbackOff')}`)),
      status,
      h('fieldset', { disabled: locked },
        h(Summary, { isDefault: true, rule: defaultRule, catalog, onEdit: () => edit(-1, defaultRule), onToggle: enabled => update({ defaultRule: { ...defaultRule, enabled } }) }),
        box('mf-section', box('mf-head', h('h3', null, t('rules')), button(`+ ${t('addRule')}`, () => edit(draft.rules.length, newRule()), 'mf-link')),
          (!!draft.rules.length || query || filter !== 'all') && box('mf-row mf-filter',
            h('input', { type: 'search', placeholder: t('search'), 'aria-label': t('search'), value: query, onChange: e => setQuery(e.target.value) }),
            h('select', { value: filter, 'aria-label': t('filter'), onChange: e => setFilter(e.target.value) }, ...options(['all','custom','default','off']))),
          ...filtered.map(({ rule, index }) => h(Summary, { key: routeKey(rule.source), rule, base: defaultRule, catalog, onEdit: () => edit(index, rule),
            remove: () => update({ rules: draft.rules.filter((_, i) => i !== index) }) })),
          !filtered.length && box('mf-card', hint(t(draft.rules.length ? 'noResults' : 'noRules')))),
        catalogStatus,
        h('details', { className: 'mf-card' }, h('summary', null, icon('down'), box('mf-grow', t('triggers')), tag(String(draft.failureCodes.length))),
          box('mf-body', h(Triggers, { values: draft.failureCodes, update: failureCodes => update({ failureCodes }) }))),
        h('details', { className: 'mf-card' }, h('summary', null, icon('down'), t('advanced')),
          box('mf-body', box('mf-head', h('strong', null, t('prompt')), hint(`${draft.continuationPrompt.length}/500`)), hint(t('promptHint')),
            h('textarea', { 'aria-label': t('prompt'), maxLength: 500, value: draft.continuationPrompt, onChange: e => update({ continuationPrompt: e.target.value }) }))),
        draft.enabled && hasCross && warn(t('cross')), hint(t('scope'))),
      box('mf-foot',
        button([h('span', { key: 'p' }, icon('play', 14)), t('simulate')], () => navigate({ simulate: true }), 'mf-link', { disabled: saving || !!invalid }),
        h('div', { role: 'status', className: `mf-feedback ${invalid || feedback === 'refused' ? 'mf-err' : feedback === 'saved' ? 'mf-good' : ''}` }, indicator && t(indicator)),
        button(t('discard'), discard, '', { disabled: !dirty || saving || stale }),
        button(t(saving ? 'saving' : 'save'), save, 'mf-primary', { disabled: locked || !dirty || !!invalid })))
  }
}

export const clientPlugin = {
  name: '@yuchangcq/dsh-model-fallback',
  inject: ['slots', 'locale', 'configForms', 'remote', 'remote.models'],
  apply(ctx) {
    const ns = 'settings.modelFallbackYuchangcq'
    ctx.effect(() => ctx.locale.register(ns, dictionaries), 'model-fallback: settings copy')
    const t = ctx.locale.bind(ns)
    const form = ctx.configForms.get(namespace)
    const Page = pageFactory(form, () => ctx.remote.models.catalog(), t)
    ctx.slots.inject('settings.section', () => ctx.slots.register({
      name: 'settings.section', id: 'yuchangcq-model-fallback', order: 25, locale: ns, label: () => t('title'),
    }, Page))
    ctx.slots.inject('settings.section.icon', () => ctx.slots.register({ name: 'settings.section.icon', id: 'yuchangcq-model-fallback' }, PageIcon))
    installFeedbackUI(ctx)
  },
}
