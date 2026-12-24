export const styles = `
.mf-page{--mf-line:var(--dsw-alias-border-l1);--mf-text:var(--dsw-alias-label-primary);--mf-dim:var(--dsw-alias-label-secondary);--mf-accent:var(--dsw-alias-brand-primary);--mf-card:var(--dsw-alias-bg-layer-1);--mf-tint:color-mix(in srgb,var(--mf-accent) 8%,transparent);--mf-error:var(--dsw-alias-state-error-primary);container-type:inline-size;width:100%;max-width:720px;min-width:0;color:var(--mf-text);font-size:14px;line-height:1.5;overflow-wrap:anywhere}
.mf-page *{box-sizing:border-box;min-width:0}
.mf-page .mf-fieldset{border:0;padding:0;margin:0;min-width:0}
.mf-page h2,.mf-page h3,.mf-page p,.mf-page ol,.mf-page fieldset{margin:0;padding:0;border:0}
.mf-page h2{font-size:16px;line-height:24px;font-weight:550}
.mf-page h3,.mf-page summary,.mf-page strong{font-size:14px;font-weight:550}
.mf-page .mf-hint,.mf-page small{font-size:12px;line-height:1.55;color:var(--mf-dim)}
.mf-page .mf-intro{margin-top:3px;font-size:13px;color:var(--mf-dim)}
.mf-page .mf-row{display:flex;align-items:center;gap:8px}
.mf-page .mf-wrap{flex-wrap:wrap}
.mf-page .mf-split{justify-content:space-between}
.mf-page .mf-grow{flex:1 1 0}
.mf-page .mf-section{margin-top:20px}
.mf-page .mf-card{margin-top:10px;border:1px solid var(--mf-line);background:var(--mf-card);padding:14px;border-radius:14px}
.mf-page .mf-divide{border-top:1px solid var(--mf-line);margin-top:12px;padding-top:12px}
.mf-page button,.mf-page select,.mf-page input,.mf-page textarea{font:inherit;font-size:13px;line-height:1.5;color:inherit;border-radius:9px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-base);padding:6px 9px;max-width:100%;min-height:34px;margin:0}
.mf-page input:not([type=checkbox]),.mf-page select,.mf-page textarea{width:100%;display:block}
.mf-page select{appearance:auto;cursor:pointer;text-overflow:ellipsis;padding-right:4px}
.mf-page option,.mf-page optgroup{background:var(--dsw-alias-bg-base);color:var(--mf-text)}
.mf-page textarea{resize:vertical;min-height:100px;line-height:1.65}
.mf-page :is(input,button,select,textarea,summary):focus-visible{outline:2px solid var(--mf-accent);outline-offset:2px}
.mf-page button,.mf-page summary{cursor:pointer;user-select:none}
.mf-page button{display:inline-flex;align-items:center;justify-content:center;gap:4px;font-weight:500;flex-shrink:0;background:transparent;padding:5px 10px}
.mf-page button.mf-link,.mf-page button.mf-icon{border-color:transparent;color:var(--mf-accent);min-height:28px;padding:3px 5px}
.mf-page button.mf-icon{height:28px;width:28px;color:var(--mf-dim);padding:4px;border-radius:7px}
.mf-page button:not(:disabled):hover{background:var(--mf-tint);color:var(--mf-accent)}
.mf-page button.mf-remove:not(:disabled):hover{color:var(--mf-error);background:color-mix(in srgb,var(--mf-error) 8%,transparent)}
.mf-page :disabled:not(fieldset){cursor:not-allowed;opacity:.5}
.mf-page button.mf-primary{background:var(--mf-accent);border-color:transparent;color:var(--dsw-alias-bg-base);padding-inline:16px}
.mf-page button.mf-primary:not(:disabled):hover{background:var(--mf-accent);color:var(--dsw-alias-bg-base);filter:brightness(1.08)}
.mf-page button.mf-switch{display:block;background:var(--dsw-alias-state-idle-primary);height:22px;min-height:0;width:38px;border:0;border-radius:20px;padding:3px}
.mf-page button.mf-switch[aria-checked=true]{background:var(--mf-accent)}
.mf-page .mf-switch:after{content:'';display:block;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-bg-base)}
.mf-page .mf-switch[aria-checked=true]:after{transform:translateX(16px)}
.mf-page input.mf-limit[type=number]{flex:none;width:70px;text-align:center;font-variant-numeric:tabular-nums;appearance:auto}
.mf-page .mf-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px}
.mf-page .mf-preview{background:var(--mf-tint);border-radius:10px;margin-top:14px;padding:10px 12px}
.mf-page .mf-preview select{width:auto;max-width:65%;min-height:28px;padding:2px 5px}
.mf-page .mf-track{display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin:6px 0}
.mf-page .mf-node{font-size:12px;border-radius:7px;padding:4px 7px;max-width:100%;background:var(--mf-card);border:1px solid var(--mf-line)}
.mf-page .mf-node:first-child{color:var(--mf-accent);font-weight:550}
.mf-page .mf-toolbar{display:flex;align-items:center;gap:1px;flex:none}
.mf-page .mf-ruleTop{margin-bottom:6px}
.mf-page .mf-backup{display:grid;grid-template-columns:40px minmax(0,1fr) auto;align-items:start;column-gap:8px;margin:10px 0;border-top:2px solid transparent}
.mf-page .mf-backupError{grid-column:2/-1;margin:-4px 0 6px}
.mf-page .mf-rank{display:grid;place-items:center;color:var(--mf-accent);background:var(--mf-tint);width:22px;height:22px;border-radius:50%;font-size:12px;font-weight:550}
.mf-page .mf-picker{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.mf-page .mf-picker>:first-child{flex:2 1 160px}
.mf-page .mf-picker>.mf-effort{flex:1 1 88px;max-width:130px}
.mf-page .mf-manual{display:flex;gap:5px;align-items:center;flex-wrap:wrap}
.mf-page .mf-manual input{flex:1 1 110px}
.mf-page .mf-manual button{font-size:12px}
.mf-page .mf-triggerGroup{margin-top:12px}
.mf-page .mf-code{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:11px;line-height:16px;overflow-wrap:anywhere}
.mf-page .mf-readOnly{margin-top:12px;color:var(--dsw-alias-state-warn-primary)}
.mf-page .mf-catalogStatus{margin:0 0 8px}
.mf-page .mf-heading{color:var(--mf-dim);font-size:12px;margin:0 0 6px}
.mf-page details.mf-card{padding:0}
.mf-page summary{list-style:none;display:flex;align-items:center;gap:6px;padding:13px 14px}
.mf-page summary::-webkit-details-marker{display:none}
.mf-page details>summary>svg{transform:rotate(-90deg);color:var(--mf-dim)}
.mf-page details[open]>summary>svg{transform:none}
.mf-page .mf-body{padding:0 14px 14px}
.mf-page .mf-checks{display:flex;gap:6px;flex-wrap:wrap}
.mf-page .mf-check{display:inline-flex;align-items:center;gap:6px;font-size:12px;line-height:18px;border:1px solid var(--mf-line);padding:4px 8px;border-radius:7px;cursor:pointer}
.mf-page .mf-check:has(:checked){background:var(--mf-tint);border-color:color-mix(in srgb,var(--mf-accent) 23%,transparent)}
.mf-page input[type=checkbox]{appearance:auto;width:14px;height:14px;min-height:0;padding:0;flex-shrink:0;accent-color:var(--mf-accent)}
.mf-page .mf-warn,.mf-page .mf-err{margin-top:6px;font-size:12px;line-height:1.5;color:var(--dsw-alias-state-warn-primary)}
.mf-page .mf-err,.mf-page .mf-danger{color:var(--mf-error)}
.mf-page .mf-invalid :is(select,input,textarea){border-color:var(--mf-error)}
.mf-page .mf-good{color:var(--dsw-alias-state-success-primary)}
.mf-page .mf-foot{position:sticky;bottom:0;z-index:1;background:var(--dsw-alias-bg-base);border-top:1px solid var(--mf-line);margin-top:18px;padding:12px 0;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.mf-page .mf-feedback{flex:1 1 90px;font-size:12px;color:var(--mf-dim)}
.mf-page :is(button,input,select,textarea){scroll-margin-block:40px 105px}
.mf-page{--mf-green:var(--dsw-alias-state-success-primary);--mf-subtle:var(--dsw-alias-bg-layer-2);padding-bottom:4px}
.mf-page .mf-mark,.mf-page .mf-grip,.mf-page button>span,.mf-page .mf-tag{display:inline-flex;align-items:center}
.mf-page .mf-mark{height:34px;width:34px;border-radius:11px;flex:none;justify-content:center;color:var(--mf-dim);background:var(--mf-subtle)}
.mf-page .mf-default .mf-mark{color:var(--mf-accent);background:var(--mf-tint)}
.mf-page .mf-default{background:color-mix(in srgb,var(--mf-accent) 4%,var(--mf-card));border-color:color-mix(in srgb,var(--mf-accent) 30%,var(--mf-line))}
.mf-page .mf-stats{margin:12px 0 15px}.mf-page .mf-tag{border-radius:7px;padding:3px 8px;font-size:12px;color:var(--mf-accent);background:var(--mf-tint);max-width:48%;font-weight:500}
.mf-page .mf-tag.mf-muted{color:var(--mf-dim);background:var(--mf-subtle)}.mf-page .mf-tag.mf-on{background:color-mix(in srgb,var(--mf-green) 10%,transparent);color:var(--mf-green)}
.mf-page .mf-identity{display:flex;flex-direction:column;align-items:stretch;text-align:start}.mf-page .mf-identity strong,.mf-page .mf-identity small{display:block;white-space:normal;overflow-wrap:anywhere}
.mf-page .mf-identity strong{font-size:13px}.mf-page .mf-summary .mf-identity strong{font-size:14px;font-weight:600}
.mf-page .mf-route-list{list-style:none;margin:12px 0 0}.mf-page .mf-route-list li{min-height:32px;padding:3px 0;gap:10px}.mf-page .mf-route-list .mf-rank{margin:0 6px;flex-shrink:0}
.mf-page .mf-route-list .mf-modelName{font-size:13px}.mf-page .mf-route-list .mf-later{opacity:.6}
.mf-page .mf-summary .mf-divide{margin-top:9px;padding-top:7px}.mf-page .mf-summary{padding-bottom:9px}.mf-page .mf-summary>p{margin:10px 0 4px}
.mf-page .mf-confirm,.mf-page .mf-conflict{padding:10px;border-radius:9px;margin:6px 0;background:var(--mf-subtle);font-size:13px}
.mf-page .mf-filter select{width:auto;max-width:42%}.mf-page .mf-filter input{flex:1}
.mf-page .mf-catalog{justify-content:flex-end;margin-top:6px}.mf-page .mf-catalog button{font-size:12px}
.mf-page .mf-heading{color:var(--mf-text);font-weight:550;font-size:13px}.mf-page .mf-card h3+p,.mf-page .mf-editor h2+p{margin:5px 0 10px}
.mf-page .mf-editor>button:first-child{margin-bottom:8px}.mf-page .mf-editor>h2{margin-top:10px}
.mf-page .mf-picker .mf-model,.mf-page .mf-option{display:flex;text-align:left;justify-content:space-between;gap:8px;font-weight:400;width:100%;padding:8px 10px}
.mf-page .mf-picker .mf-model{background:var(--dsw-alias-bg-base);min-height:39px;flex-shrink:1}.mf-page .mf-option{border:0;margin-top:3px}.mf-page .mf-option[aria-pressed=true]{background:var(--mf-tint);color:var(--mf-accent)}
.mf-page .mf-chooser{padding:10px;margin-top:5px;border:1px solid var(--mf-line);background:var(--dsw-alias-bg-base);border-radius:11px}.mf-page .mf-scroll{max-height:230px;overflow:auto;overscroll-behavior:contain;margin:6px 0}
.mf-page .mf-segment{display:flex;gap:3px;background:var(--mf-subtle);padding:3px;border-radius:11px;flex-wrap:wrap}.mf-page .mf-segment>button{border:0;padding-inline:9px;flex:1 1 auto;font-weight:400;color:var(--mf-dim);min-height:30px}
.mf-page .mf-segment button[aria-pressed=true]{color:var(--mf-accent);background:var(--dsw-alias-bg-base);font-weight:600;box-shadow:0 1px 3px var(--mf-line)}
.mf-page .mf-segment+p{margin-top:8px}.mf-page .mf-checkrow{margin-block:10px 3px;cursor:pointer;font-size:13px}.mf-page .mf-checkrow input{flex:none}
.mf-page .mf-grip{cursor:grab;min-height:42px;color:var(--mf-dim);user-select:none}.mf-page .mf-grip svg{stroke-width:3}.mf-page .mf-over{border-color:var(--mf-accent)}.mf-page .mf-backup .mf-toolbar{padding-top:7px}
.mf-page .mf-codegroup{display:grid;grid-template-columns:18px minmax(0,1fr);gap:6px;align-items:start;border-bottom:1px solid var(--mf-line)}.mf-page .mf-codegroup>input{margin-top:13px}.mf-page .mf-codegroup summary{padding:10px 0;font-size:13px;font-weight:450}.mf-page .mf-codegroup .mf-checks{padding-bottom:10px}.mf-page .mf-check{font-family:ui-monospace,monospace;font-size:11px}
.mf-page .mf-warn{padding:9px 11px;border-radius:9px;background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 9%,transparent);margin:12px 0 6px}.mf-page .mf-feedback.mf-err{color:var(--mf-error)}.mf-page .mf-feedback.mf-good{color:var(--mf-green)}.mf-page textarea{margin-top:8px}
.mf-page .mf-preview .mf-track{align-items:center;color:var(--mf-dim)}.mf-page .mf-invalid .mf-model{border-color:var(--mf-error)}
@container (max-width:450px){.mf-page .mf-card{padding:11px}.mf-page .mf-picker>.mf-effort{max-width:none}.mf-page .mf-feedback{flex-basis:100%;order:-1}.mf-page .mf-feedback:empty{display:none}.mf-page .mf-foot{justify-content:flex-end;gap:5px}.mf-page .mf-foot>.mf-link{margin-right:auto}.mf-page .mf-head{flex-wrap:wrap}.mf-page .mf-backup{grid-template-columns:38px minmax(0,1fr)}.mf-page .mf-backup .mf-toolbar{grid-column:2;justify-content:flex-end;padding-top:2px}.mf-page .mf-summary .mf-divide .mf-hint{flex-basis:45%}.mf-page .mf-route-list li{gap:6px}.mf-page .mf-route-list .mf-row{gap:2px;flex-direction:column;align-items:flex-start}}
`
