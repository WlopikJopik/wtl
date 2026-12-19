'use strict';
// Версия 2.8 — «Конструктор»: раскладка лаунчера, свой CSS и свои виджеты.
// Использует $, t, esc, api, post, go, S из app.js и CustomCore
const Custom = (() => {
  const C = CustomCore;
  const K = { layout: 'wtl_layout', css: 'wtl_ucss', widgets: 'wtl_widgets', safe: 'wtl_safe' };
  const rd = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } };
  const wr = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const jp = (s, d) => { try { return JSON.parse(s); } catch (e) { return d; } };

  const safe = () => rd(K.safe, '0') === '1' || /[#&]safe\b/.test(location.hash);
  let layout = C.normalizeLayout(jp(rd(K.layout, 'null'), null));
  let widgets = C.normalizeWidgets(jp(rd(K.widgets, '[]'), []));
  let editing = null;                 // id | 'new' | null
  let tab = 'widgets';
  const inst = new Map();             // id → { timers, box, err }
  let toastTimer = 0;

  const touched = () => dispatchEvent(new CustomEvent('wtl-ach', { detail: 'lego' })); // достижение «Нравится лего»
  const saveLayout = () => { wr(K.layout, JSON.stringify(layout)); touched(); };
  const saveWidgets = () => { wr(K.widgets, JSON.stringify(widgets)); touched(); };

  function toast(text) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = text; el.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 4500);
  }

  // ── раскладка ──
  const SEL = { downloads: '#dlbtn', tour: '[data-tour]', game: '#gamebtn', profile: '#apidot' };
  const elOf = (id) => document.querySelector(C.NAV.includes(id) ? `.nav[data-v="${id}"]` : SEL[id]);

  function applyLayout() {
    const l = safe() ? C.defaultLayout() : layout;
    const map = C.orderMap(l);
    for (const id of C.NAV.concat(C.ROWS)) {
      const el = elOf(id);
      if (!el) continue;
      el.style.order = map[id];
      el.classList.toggle('x-hid', l.hidden.includes(id));
    }
    const grow = document.querySelector('.side .grow');
    if (grow) grow.style.order = 50;
    const wside = $('#x-wside');
    if (wside) wside.style.order = 60;
    const root = document.documentElement;
    root.dataset.side = l.side;
    root.style.setProperty('--x-scale', String(l.scale / 100));
    document.body.classList.toggle('x-scaled', l.scale !== 100);
  }

  // ── свой CSS ──
  function applyCss(text) {
    let st = $('#x-ucss');
    if (!st) { st = document.createElement('style'); st.id = 'x-ucss'; document.head.appendChild(st); }
    st.textContent = safe() ? '' : C.boostCss(String(text == null ? rd(K.css, '') : text).slice(0, C.MAX_CSS));
  }

  // ── виджеты ──
  const slotBox = (w) => (w.slot === 'top' ? $('#x-wtop') : w.slot === 'side' ? $('#x-wside') : $('#c-grid'));

  function unmount(id) {
    const i = inst.get(id);
    if (!i) return;
    i.timers.forEach((x) => clearInterval(x));
    if (i.box && i.box.parentNode) i.box.remove();
    inst.delete(id);
  }

  function makeCtx(w, body, rec) {
    const sameApi = (u) => { if (typeof u !== 'string' || !/^\/api\/[\w\-./?=&,%]*$/.test(u)) throw new Error('only /api/ allowed'); return u; };
    const key = (k) => { if (!/^[\w-]{1,30}$/.test(String(k))) throw new Error('bad store key'); return `wtl_w_${w.id}_${k}`; };
    return Object.freeze({
      el: body,
      lang: LANG,
      t, esc,
      api: (u) => api(sameApi(u)),
      post: (u, b) => { if (!w.perm) throw new Error(t('cNoPerm')); return post(sameApi(u), b); },
      go: (v) => go(v),
      toast,
      every: (ms, fn) => { const x = setInterval(() => { try { fn(); } catch (e) { rec.err = String(e && e.message || e); } }, Math.max(500, Number(ms) || 1000)); rec.timers.push(x); return x; },
      store: {
        get: (k) => { try { return localStorage.getItem(key(k)); } catch (e) { return null; } },
        set: (k, v) => { const s = String(v); if (s.length > 50000) throw new Error('too large'); try { localStorage.setItem(key(k), s); } catch (e) {} },
      },
    });
  }

  function mount(w) {
    unmount(w.id);
    if (safe() || !w.on) return;
    const host = slotBox(w);
    if (!host) return;
    const box = document.createElement('div');
    box.className = `xw xw-${w.slot} xw-${w.size}`;
    box.dataset.w = w.id;
    box.innerHTML = w.slot === 'page' ? `<div class="xwh">${esc(w.name)}</div><div class="xwb"></div>` : '<div class="xwb"></div>';
    host.appendChild(box);
    const body = box.querySelector('.xwb');
    const rec = { timers: [], box, err: '' };
    inst.set(w.id, rec);
    try { C.compile(w.code)(makeCtx(w, body, rec)); } catch (e) {
      rec.err = String(e && e.message || e);
      body.innerHTML = `<div class="xwe">⚠ ${esc(rec.err)}</div>`;
    }
  }

  function mountAll() {
    [...inst.keys()].forEach(unmount);
    widgets.forEach(mount);
    if (tab === 'widgets') paintEmptyGrid();
  }

  const paintEmptyGrid = () => {
    const g = $('#c-grid');
    if (!g) return;
    const has = widgets.some((w) => w.on && w.slot === 'page') && !safe();
    let e = g.querySelector('.xw-empty');
    if (!has && !e) { e = document.createElement('div'); e.className = 'xw-empty'; g.appendChild(e); }
    if (e) { e.textContent = has ? '' : t('cGridEmpty'); e.hidden = has; }
  };

  // ── интерфейс ──
  const label = (id) => {
    if (C.NAV.includes(id)) { const s = document.querySelector(`.nav[data-v="${id}"] span`); return s ? s.textContent : id; }
    return t('cRow_' + id);
  };

  function renderLayout() {
    const box = $('#c-layout');
    if (!box) return;
    const sides = [['left', t('cLeft')], ['right', t('cRight')], ['top', t('cTop')], ['bottom', t('cBottom')]].map(([v, l]) => `<button type="button" data-side="${v}" class="${layout.side === v ? 'on' : ''}">${l}</button>`).join('');
    const scales = C.SCALES.map((v) => `<button type="button" data-scale="${v}" class="${layout.scale === v ? 'on' : ''}">${v}%</button>`).join('');
    const item = (id, i, arr) => {
      const locked = C.LOCKED.includes(id);
      const hid = layout.hidden.includes(id);
      return `<div class="citem${hid ? ' off' : ''}"><span>${esc(label(id))}${locked ? ' 🔒' : ''}</span><span class="cbtns"><button type="button" class="pill sm" data-mv="${id}" data-d="-1"${i === 0 ? ' disabled' : ''} aria-label="${esc(t('cUp'))}">↑</button><button type="button" class="pill sm" data-mv="${id}" data-d="1"${i === arr.length - 1 ? ' disabled' : ''} aria-label="${esc(t('cDown'))}">↓</button><button type="button" class="pill sm" data-eye="${id}"${locked ? ' disabled' : ''} aria-label="${esc(t('cHide'))}">${hid ? '🚫' : '👁'}</button></span></div>`;
    };
    box.innerHTML = `<h3>${esc(t('cLookH'))}</h3>
      <div class="setrow"><div><span>${esc(t('cSide'))}</span><small>${esc(t('cSideSub'))}</small></div><div class="seg" id="c-side">${sides}</div></div>
      <div class="setrow"><div><span>${esc(t('cScale'))}</span><small>${esc(t('cScaleSub'))}</small></div><div class="seg" id="c-scale">${scales}</div></div>
      <div class="cgroups"><div><div class="meta">${esc(t('cNavH'))}</div><div class="clist" id="c-nav">${layout.nav.map(item).join('')}</div></div>
      <div><div class="meta">${esc(t('cRowsH'))}</div><div class="clist" id="c-rows">${layout.rows.map(item).join('')}</div></div></div>
      <div class="row" style="justify-content:flex-start;gap:8px;margin:12px 0 0"><button type="button" class="pill" id="c-reset">${esc(t('cReset'))}</button></div>`;
  }

  function renderCss() {
    const box = $('#c-css');
    if (!box) return;
    const cur = rd(K.css, '');
    box.innerHTML = `<h3>${esc(t('cCssH'))}</h3><div class="meta" style="margin:2px 0 8px">${esc(t('cCssSub'))}</div>
      <textarea id="c-ucss" class="ccode-ta" spellcheck="false" placeholder="${esc(t('cCssPh'))}">${esc(cur)}</textarea>
      <div class="row" style="justify-content:flex-start;gap:8px;margin:8px 0 0"><button type="button" class="pill" id="c-ucss-clear">${esc(t('cCssClear'))}</button><button type="button" class="pill" id="c-safe-on">${esc(t('cSafeOn'))}</button></div>
      <div class="meta" style="margin:8px 0 0">${esc(t('cSafeSub'))}</div>`;
  }

  function renderManage() {
    const box = $('#c-manage');
    if (!box) return;
    const sel = (cls, opts, cur, data) => `<select class="sel ${cls}" ${data}>${opts.map(([v, l]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    const rows = widgets.map((w, i) => `<div class="cw${w.on ? '' : ' off'}" data-id="${w.id}">
      <label class="cwon"><input type="checkbox" data-f="on"${w.on ? ' checked' : ''}><b>${esc(w.name)}</b></label>
      ${sel('', C.SLOTS.map((s) => [s, t('cSlot_' + s)]), w.slot, 'data-f="slot"')}
      ${w.slot === 'page' ? sel('', C.SIZES.map((s) => [s, t('cSize_' + s)]), w.size, 'data-f="size"') : ''}
      <label class="cwperm" title="${esc(t('cPermTip'))}"><input type="checkbox" data-f="perm"${w.perm ? ' checked' : ''}>${esc(t('cPerm'))}</label>
      <span class="cbtns"><button type="button" class="pill sm" data-act="up"${i === 0 ? ' disabled' : ''}>↑</button><button type="button" class="pill sm" data-act="down"${i === widgets.length - 1 ? ' disabled' : ''}>↓</button><button type="button" class="pill sm" data-act="edit">✎</button><button type="button" class="pill sm" data-act="del">🗑</button></span></div>`).join('');
    const tpl = `<option value="">${esc(t('cTplEmpty'))}</option>` + C.TEMPLATES.map((x) => `<option value="${x.key}">${esc(x.name)}</option>`).join('');
    let ed = '';
    if (editing) {
      const w = editing === 'new' ? { name: '', code: '' } : widgets.find((x) => x.id === editing) || { name: '', code: '' };
      ed = `<div class="cedit"><div class="search" style="margin-bottom:8px"><input id="cw-name" maxlength="40" placeholder="${esc(t('cNamePh'))}" value="${esc(w.name)}"></div>
        <textarea id="cw-code" class="ccode-ta tall" spellcheck="false">${esc(w.code)}</textarea>
        <div class="meta" id="cw-err" style="margin:6px 0 0"></div>
        <div class="row" style="justify-content:flex-start;gap:8px;margin:8px 0 0"><button type="button" class="pill pri" id="cw-save">${esc(t('cSaveRun'))}</button><button type="button" class="pill" id="cw-cancel">${esc(t('cCancel'))}</button></div></div>`;
    }
    box.innerHTML = `<h3>${esc(t('cWH'))}</h3><div class="note">⚠ ${esc(t('cWarn'))}</div>
      <div class="clist">${rows || `<div class="meta">${esc(t('cNoWidgets'))}</div>`}</div>
      <div class="row" style="justify-content:flex-start;gap:8px;margin:12px 0 0"><select class="sel" id="cw-tpl">${tpl}</select><button type="button" class="pill pri" id="cw-new"${widgets.length >= C.MAX_WIDGETS ? ' disabled' : ''}>＋ ${esc(t('cAdd'))}</button></div>
      ${ed}
      <details class="cdocs"><summary>${esc(t('cDocsH'))}</summary><div>${t('cDocs')}</div></details>`;
    if (editing) checkCode();
  }

  function checkCode() {
    const ta = $('#cw-code'), er = $('#cw-err'), sv = $('#cw-save');
    if (!ta || !er) return;
    const r = C.check(ta.value);
    er.textContent = r.ok ? t('cSyntaxOk') : (r.error === 'empty' ? t('cEmptyCode') : r.error === 'long' ? t('cLongCode') : '⚠ ' + r.error);
    er.style.color = r.ok ? '' : 'var(--down)';
    if (sv) sv.disabled = !r.ok;
  }

  function render() {
    const bn = $('#x-safe'); if (bn) bn.hidden = !safe();
    document.querySelectorAll('#c-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.ct === tab));
    document.querySelectorAll('.cpane').forEach((p) => p.classList.toggle('on', p.id === 'c-' + tab));
    const sb = $('#c-safebar'); if (sb) sb.hidden = !safe();
    renderLayout(); renderCss(); renderManage();
    const nl = document.querySelector('.nav[data-v="custom"] span'); if (nl) nl.textContent = t('nav_custom');
  }

  const upd = (fn) => { fn(); widgets = C.normalizeWidgets(widgets); saveWidgets(); };

  function onManage(e) {
    const row = e.target.closest('.cw');
    const id = row && row.dataset.id;
    const act = e.target.closest('[data-act]');
    if (e.target.id === 'cw-new') {
      const tp = C.TEMPLATES.find((x) => x.key === $('#cw-tpl').value);
      const w = { id: C.makeId(widgets), name: tp ? tp.name : t('cNewName'), slot: tp ? tp.slot : 'page', size: tp ? tp.size : 'm', code: tp ? tp.code : t('cBlankCode'), on: true, perm: false };
      upd(() => widgets.push(w));
      editing = w.id; mount(w); renderManage();
      return;
    }
    if (e.target.id === 'cw-cancel') { editing = null; renderManage(); return; }
    if (e.target.id === 'cw-save') {
      const w = widgets.find((x) => x.id === editing);
      if (!w || !C.check($('#cw-code').value).ok) return;
      upd(() => { w.name = $('#cw-name').value.trim() || w.name; w.code = $('#cw-code').value; });
      editing = null; mount(widgets.find((x) => x.id === w.id)); renderManage();
      return;
    }
    if (!act || !id) return;
    const i = widgets.findIndex((x) => x.id === id);
    if (act.dataset.act === 'edit') { editing = id; renderManage(); return; }
    if (act.dataset.act === 'del') {
      if (!confirm(t('cDelAsk', widgets[i].name))) return;
      unmount(id); upd(() => widgets.splice(i, 1)); if (editing === id) editing = null; renderManage(); return;
    }
    const j = act.dataset.act === 'up' ? i - 1 : i + 1;
    if (j < 0 || j >= widgets.length) return;
    upd(() => { [widgets[i], widgets[j]] = [widgets[j], widgets[i]]; });
    mountAll(); renderManage();
  }

  function onField(e) {
    const f = e.target.dataset && e.target.dataset.f;
    const row = e.target.closest('.cw');
    if (!f || !row) return;
    const w = widgets.find((x) => x.id === row.dataset.id);
    if (!w) return;
    const val = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    if (f === 'perm' && val && !confirm(t('cPermAsk'))) { e.target.checked = false; return; }
    upd(() => { w[f] = val; });
    mountAll(); renderManage();
  }

  function onLayout(e) {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.side) layout.side = ['left', 'right', 'top', 'bottom'].includes(b.dataset.side) ? b.dataset.side : 'left';
    else if (b.dataset.scale) layout = C.normalizeLayout({ ...layout, scale: Number(b.dataset.scale) });
    else if (b.dataset.mv) layout = C.move(layout, b.dataset.mv, Number(b.dataset.d));
    else if (b.dataset.eye) layout = C.toggle(layout, b.dataset.eye);
    else if (b.id === 'c-reset') layout = C.defaultLayout();
    else return;
    saveLayout(); applyLayout(); renderLayout();
  }

  function setSafe(on) { wr(K.safe, on ? '1' : '0'); if (!on && /[#&]safe\b/.test(location.hash)) location.hash = ''; location.reload(); }

  function init() {
    applyLayout(); applyCss();
    const on = (sel, ev, fn) => { const el = $(sel); if (el) el.addEventListener(ev, fn); };
    on('#c-tabs', 'click', (e) => { const b = e.target.closest('button'); if (!b) return; tab = b.dataset.ct; render(); if (tab === 'widgets') paintEmptyGrid(); });
    on('#c-layout', 'click', onLayout);
    on('#c-manage', 'click', onManage);
    on('#c-manage', 'change', onField);
    on('#c-manage', 'input', (e) => { if (e.target.id === 'cw-code') checkCode(); });
    on('#c-manage', 'keydown', (e) => {
      if (e.target.id === 'cw-code' && e.key === 'Tab') { e.preventDefault(); const ta = e.target, s = ta.selectionStart; ta.setRangeText('  ', s, ta.selectionEnd, 'end'); checkCode(); }
    });
    let cssT = 0;
    on('#c-css', 'input', (e) => { if (e.target.id !== 'c-ucss') return; clearTimeout(cssT); cssT = setTimeout(() => { wr(K.css, e.target.value.slice(0, C.MAX_CSS)); applyCss(); touched(); }, 250); });
    on('#c-css', 'click', (e) => {
      if (e.target.id === 'c-ucss-clear') { wr(K.css, ''); applyCss(''); const ta = $('#c-ucss'); if (ta) ta.value = ''; }
      if (e.target.id === 'c-safe-on') setSafe(true);
    });
    on('#c-safe-off', 'click', () => setSafe(false));
    on('#x-safe', 'click', () => setSafe(false));
    // аварийный выход: Alt+Shift+0 включает/выключает безопасный режим всегда, даже при выключенных горячих клавишах
    document.addEventListener('keydown', (e) => { if (e.altKey && e.shiftKey && (e.key === ')' || e.key === '0')) { e.preventDefault(); setSafe(!safe()); } });
    render();
    mountAll();
  }

  init();
  return { render, open: () => { render(); paintEmptyGrid(); }, state: () => ({ layout, widgets, safe: safe() }), mountAll, applyLayout };
})();
