function installFeedbackUI(ctx) {
  ctx.inject?.(['connection', 'locale', 'slots'], scope => {
    const ns = 'conversation.modelFallbackYuchangcq'
    const h = React.createElement
    const slot = 'conversation.input.dock'
    scope.effect(() => scope.locale.register(ns, {
      zh: {
        switching: '正在切换模型', success: '已切换模型', exhausted: '备用模型已耗尽', stopped: '当前错误不触发继续降级',
        custom: '专属', default: '兜底', details: '失败详情', dismiss: '关闭模型切换提示',
        manual: '请点击输入框工具栏中的模型名称，手动换模后重试。',
      },
      en: {
        switching: 'Switching model', success: 'Model switched', exhausted: 'No backups left', stopped: 'Stopped on a non-triggering error',
        custom: 'Custom', default: 'Default', details: 'Failure details', dismiss: 'Dismiss model notice',
        manual: 'Select another model from the message toolbar, then retry.',
      },
    }), 'model-fallback: feedback translations')
    const t = scope.locale.bind(ns)
    function Feedback({ sessionId, useSession, useProjection }) {
      const running = useSession(s => s.running)
      const next = useProjection('modelSelection', s => s?.next)
      const [item, setItem] = React.useState(null)
      const [hidden, hide] = React.useState(null)
      React.useEffect(() => {
        const controller = new AbortController()
        const { signal } = controller
        async function observe() {
          let after = null
          do {
            const result = await scope.connection.rpc.call('/api', 'yuchangcq-model-fallback/feedback', { sessionId, after }, signal)
            if (signal.aborted) return
            const data = result.ok ? result.value : null
            setItem(data && { sessionId, ...data })
            if (data?.status !== 'switching') return
            after = data.revision
          } while (!signal.aborted)
        }
        void observe().catch(() => { if (!signal.aborted) setItem(null) })
        return () => controller.abort()
      }, [sessionId, running, next])
      if (!item || item.sessionId !== sessionId || hidden === item.revision) return null
      const exhausted = item.status === 'exhausted' || item.status === 'stopped'
      const color = exhausted ? 'var(--dsw-alias-state-warn-primary)' : item.status === 'success'
        ? 'var(--dsw-alias-state-success-primary)' : 'var(--dsw-alias-brand-primary)'
      const route = item.target ? `${item.source} → ${item.target}` : item.source
      return h('div', { key: item.revision, style: {
        fontSize: 12, lineHeight: 1.55, padding: '6px 10px', borderRadius: 10, minWidth: 0,
        background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)',
        border: '1px solid var(--dsw-alias-border-l1)', overflowWrap: 'anywhere',
      } },
      h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
        h('div', { role: 'status', 'aria-atomic': true, style: { flex: 1, minWidth: 0 } },
          h('strong', { style: { color } }, t(item.status)), ` · ${route} `,
          h('span', { style: { color: 'var(--dsw-alias-label-secondary)' } },
            `· ${item.code} · ${t(item.mode)} ${item.attempt}/${item.limit}`),
          exhausted ? h('div', null, t('manual')) : null),
        h('button', { type: 'button', title: t('dismiss'), 'aria-label': t('dismiss'), onClick: () => hide(item.revision),
          style: { width: 26, height: 26, border: 0, background: 'none', color: 'inherit', fontSize: 16, cursor: 'pointer' } }, '×')),
      exhausted ? h('details', null,
        h('summary', { style: { cursor: 'pointer', color: 'var(--dsw-alias-brand-primary)' } }, t('details')),
        h('ul', { style: { margin: '4px 0', paddingInlineStart: 18, maxHeight: '16vh', overflowY: 'auto' } },
          ...(item.details.length ? item.details : [`${item.source} · ${item.code}`]).map((text, i) => h('li', { key: i }, text)))) : null)
    }
    scope.slots.inject(slot, () => scope.slots.register({
      name: slot, id: 'yuchangcq-model-fallback', order: 40, locale: ns,
    }, Feedback))
  })
}
