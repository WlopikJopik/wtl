'use strict';
// Трекер билдов (deadlock-api /v1/builds) + показ полного «идеального билда».
// Использует $, esc, t, api, avatar, LANG, S из app.js
const Builds = (() => {
  const nf = () => (LANG === 'ru' ? 'ru-RU' : 'en-US');
  const num = (x) => (Number(x) || 0).toLocaleString(nf());
  const st = { hero: 0, q: '', sort: 'weekly_favorites', lang: '', page: 1, onlyFav: false, list: [], hasMore: false, ready: false };
  const known = new Map(); // id → билд, чтобы открыть без повторного запроса
  let seq = 0;

  // ───────── избранное (в браузере, целиком со снимком билда) ─────────
  const favLoad = () => { try { return JSON.parse(localStorage.getItem('wtl_fav_builds') || '{}') || {}; } catch (e) { return {}; } };
  const favSave = (o) => { try { localStorage.setItem('wtl_fav_builds', JSON.stringify(o)); } catch (e) {} };
  const isFav = (id) => Object.prototype.hasOwnProperty.call(favLoad(), id);
  function toggleFav(id) {
    const f = favLoad();
    const b = known.get(id);
    if (f[id]) delete f[id]; else if (b) f[id] = b;
    favSave(f);
    document.querySelectorAll(`[data-fav="${id}"]`).forEach((el) => { el.classList.toggle('on', Boolean(f[id])); el.textContent = f[id] ? '★' : '☆'; });
    if (st.onlyFav && $('#v-builds').classList.contains('on')) renderList();
  }

  const heroOf = (id) => (S.heroes || []).find((h) => h.id === id) || { name: '#' + id, image: '' };
  const dateOf = (ts) => (ts ? new Date(ts * 1000).toLocaleDateString(nf(), { day: 'numeric', month: 'short', year: '2-digit' }) : '—');

  // ───────── показ одного билда ─────────
  const itemHtml = (i) => `<div class="bit ${i.ability ? 'ab' : ''}" title="${esc(i.note || '')}"><div class="ico">${i.image ? `<img src="${esc(i.image)}" alt="" loading="lazy" onerror="this.remove()">` : esc((i.name || '?')[0])}</div>
    <div style="min-width:0"><b title="${esc(i.name)}">${esc(i.name)}</b>
    <small>${i.tier ? `<span class="tier">${esc(t('buildTier', i.tier))}</span>` : ''}${i.cost ? (i.tier ? ' · ' : '') + num(i.cost) : ''}</small>
    ${i.winrate != null ? `<small>${esc(t('buildWr'))} ${i.winrate}%${i.buyrate != null ? ' · ' + i.buyrate + '%' : ''}</small>` : ''}</div></div>`;

  function orderHtml(order) {
    if (!order || !order.length) return '';
    return `<div class="bslot"><h3>${esc(t('bAbOrder'))}</h3><div class="aorder">${order.map((a, i) => `<span class="ao" title="${esc(a.name)}${a.note ? ' — ' + esc(a.note) : ''}"><i>${i + 1}</i>${a.image ? `<img src="${esc(a.image)}" alt="" onerror="this.parentNode.append(this.alt=${JSON.stringify('')})">` : ''}<em>${esc((a.name || '?').slice(0, 14))}</em></span>`).join('')}</div></div>`;
  }

  function viewHtml(b) {
    known.set(b.id, b);
    const h = heroOf(b.hero_id);
    return `<div class="bld-head">${avatar(h)}<div style="flex:1;min-width:0"><h2>${esc(b.name || t('bNoName'))}</h2>
        <div class="meta" style="margin:0">${esc(h.name)} · ♥ ${num(b.favorites)} · ▲ ${num(b.weekly)} ${esc(t('bWeek'))} · v${b.version} · ${esc(t('bUpdated'))} ${esc(dateOf(b.updated))}${b.cost ? ' · ≈ ' + num(b.cost) + ' ' + esc(t('bSouls')) : ''}</div></div>
        <button type="button" class="favbtn ${isFav(b.id) ? 'on' : ''}" data-fav="${b.id}" title="${esc(t('bFav'))}" onclick="Builds.fav(${b.id})">${isFav(b.id) ? '★' : '☆'}</button></div>
      ${b.description ? `<div class="desc" style="margin:0 0 6px;max-height:120px;overflow:auto">${esc(b.description.slice(0, 600))}</div>` : ''}
      ${orderHtml(b.order)}
      ${b.categories.map((c) => `<div class="bslot"><h3>${esc(c.name || t('bItems'))}${c.optional ? ` <small class="meta">(${esc(t('bOptional'))})</small>` : ''}</h3>${c.description ? `<div class="meta" style="margin:0 0 4px">${esc(c.description.slice(0, 160))}</div>` : ''}<div class="bitems">${c.items.map(itemHtml).join('')}</div></div>`).join('')}
      <div class="row" style="justify-content:flex-start"><button type="button" class="pill" onclick="Builds.copy(${b.id})">⧉ ${esc(t('bCopy'))}</button></div>`;
  }

  // «Идеальный билд» героя из меты
  function ideal(d) {
    const head = (sub) => `<div class="bld-head">${avatar(d.hero)}<div><h2>${esc(t('buildTitle'))}: ${esc(d.hero.name)}</h2><div class="meta" style="margin:0">${sub}</div></div></div>`;
    const sub = d.winrate != null ? esc(t('buildSub', d.days, num(d.matches), d.winrate)) : esc(t('buildNoStat', d.days));
    const go = `<div class="row" style="justify-content:flex-start"><button class="pill" onclick="Builds.openFor(${d.hero.id})">${esc(t('bAllBuilds'))}</button></div>`;
    if (d.build) {
      const b = d.build;
      known.set(b.id, b);
      const extra = d.extra && d.extra.length ? `<div class="bslot"><h3>${esc(t('bExtra'))}</h3><div class="bitems">${d.extra.map(itemHtml).join('')}</div></div>` : '';
      return head(sub) + `<div class="note">${esc(t('bPickNote', b.candidates))}${b.score_mean != null ? ' ' + esc(t('bPickWr', (b.score_mean > 0 ? '+' : '') + b.score_mean)) : ''}</div>` + viewHtml(b).replace(/^<div class="bld-head">[\s\S]*?<\/div><\/div>\s*<button[\s\S]*?<\/button><\/div>/, `<div class="meta" style="margin:6px 0">${esc(b.name)} · ♥ ${num(b.favorites)} · ▲ ${num(b.weekly)} ${esc(t('bWeek'))} · v${b.version}${b.cost ? ' · ≈ ' + num(b.cost) + ' ' + esc(t('bSouls')) : ''} <button type="button" class="favbtn ${isFav(b.id) ? 'on' : ''}" data-fav="${b.id}" onclick="Builds.fav(${b.id})">${isFav(b.id) ? '★' : '☆'}</button></div>`) + extra + `<div class="leg">${esc(t('buildNote2'))}</div>` + go;
    }
    // билдов игроков нет — показываем сборку по статистике покупок
    const slots = [['weapon', 'buildWeapon', 'bs-w'], ['vitality', 'buildVit', 'bs-v'], ['spirit', 'buildSpirit', 'bs-s']];
    return head(sub) + (d.total
      ? slots.map(([k, lbl, cls]) => (d.slots[k].length ? `<div class="bslot"><h3 class="${cls}">${esc(t(lbl))}</h3><div class="bitems">${d.slots[k].map(itemHtml).join('')}</div></div>` : '')).join('') + `<div class="leg">${esc(t('buildNote'))}</div>`
      : `<div class="note">${esc(t('buildNone'))}</div>`) + go;
  }

  // текст для вставки в чат/заметки
  function asText(b) {
    const h = heroOf(b.hero_id);
    const lines = [`${b.name} — ${h.name} (v${b.version})`];
    if (b.order.length) lines.push(`${t('bAbOrder')}: ${b.order.map((a) => a.name).join(' > ')}`);
    for (const c of b.categories) lines.push(`${c.name || t('bItems')}: ${c.items.map((i) => i.name).join(', ')}`);
    return lines.join('\n');
  }
  async function copy(id) {
    const b = known.get(id);
    if (!b) return;
    try { await navigator.clipboard.writeText(asText(b)); } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = asText(b); document.body.append(ta); ta.select();
      try { document.execCommand('copy'); } catch (e2) {}
      ta.remove();
    }
    const el = $('#toast');
    el.textContent = t('bCopied');
    el.classList.add('show');
    setTimeout(() => el.classList.remove('show'), 2500);
  }

  // ───────── страница трекера ─────────
  const heroOptions = () => `<option value="0">${esc(t('bAllHeroes'))}</option>` + [...(S.heroes || [])].sort((a, b) => a.name.localeCompare(b.name)).map((h) => `<option value="${h.id}" ${h.id === st.hero ? 'selected' : ''}>${esc(h.name)}</option>`).join('');

  function open() {
    if (!st.ready) {
      st.ready = true;
      $('#b-hero').innerHTML = heroOptions();
      $('#b-hero').onchange = (e) => { st.hero = +e.target.value; st.page = 1; load(); };
      $('#b-sort').onchange = (e) => { st.sort = e.target.value; st.page = 1; load(); };
      $('#b-lang').onchange = (e) => { st.lang = e.target.value; st.page = 1; load(); };
      $('#b-fav').onclick = (e) => { st.onlyFav = !st.onlyFav; e.currentTarget.classList.toggle('pri', st.onlyFav); st.onlyFav ? renderList() : load(); };
      let timer;
      $('#b-q').oninput = (e) => { clearTimeout(timer); timer = setTimeout(() => { st.q = e.target.value.trim(); st.page = 1; if (!st.onlyFav) load(); }, 400); };
      $('#b-out').addEventListener('click', (e) => {
        const f = e.target.closest('[data-fav]');
        if (f) return toggleFav(+f.dataset.fav);
        const pg = e.target.closest('[data-pg]');
        if (pg) { st.page += +pg.dataset.pg; load(); return; }
        const row = e.target.closest('[data-b]');
        if (row) show(+row.dataset.b);
      });
      load();
    } else if ($('#b-hero').options.length < 2 && (S.heroes || []).length) $('#b-hero').innerHTML = heroOptions();
  }

  async function load() {
    const tok = ++seq;
    const out = $('#b-out');
    out.innerHTML = `<div class="panel">${esc(t('bLoading'))}</div>`;
    try {
      const qs = new URLSearchParams({ hero_id: st.hero, q: st.q, sort: st.sort, page: st.page, lang: st.lang, per: 20 });
      const d = await api('/api/builds?' + qs);
      if (tok !== seq) return;
      st.list = d.builds; st.hasMore = d.has_more;
      d.builds.forEach((b) => known.set(b.id, b));
      renderList();
    } catch (e) {
      if (tok === seq) out.innerHTML = `<div class="panel err">${esc(t('errPrefix'))}${esc(e.message)}</div>`;
    }
  }

  function row(b) {
    const h = heroOf(b.hero_id);
    return `<div class="brow" data-b="${b.id}"><div class="bh">${avatar(h)}</div>
      <div class="bi"><b>${esc(b.name || t('bNoName'))}</b><small>${esc(h.name)} · v${b.version} · ${esc(t('bUpdated'))} ${esc(dateOf(b.updated))}</small>
      <small>${b.items} ${esc(t('bItemsN'))}${b.cost ? ' · ≈ ' + num(b.cost) + ' ' + esc(t('bSouls')) : ''}${b.order.length ? ' · ' + esc(t('bAbOrder')) + ': ' + b.order.length : ''}</small></div>
      <div class="bs"><span>♥ ${num(b.favorites)}</span><span>▲ ${num(b.weekly)}</span></div>
      <button type="button" class="favbtn ${isFav(b.id) ? 'on' : ''}" data-fav="${b.id}" title="${esc(t('bFav'))}">${isFav(b.id) ? '★' : '☆'}</button></div>`;
  }

  function renderList() {
    const out = $('#b-out');
    let list = st.list;
    if (st.onlyFav) {
      const f = Object.values(favLoad()).filter((b) => (!st.hero || b.hero_id === st.hero) && (!st.q || (b.name || '').toLowerCase().includes(st.q.toLowerCase())));
      f.forEach((b) => known.set(b.id, b));
      out.innerHTML = f.length ? `<div class="blist">${f.map(row).join('')}</div>` : `<div class="panel">${esc(t('bNoFav'))}</div>`;
      return;
    }
    out.innerHTML = list.length
      ? `<div class="blist">${list.map(row).join('')}</div><div class="pager"><button type="button" class="pill" data-pg="-1" ${st.page <= 1 ? 'disabled' : ''}>${esc(t('backBtn'))}</button><span class="meta" style="margin:0 12px">${esc(t('pageStr', st.page))}</span><button type="button" class="pill" data-pg="1" ${st.hasMore ? '' : 'disabled'}>${esc(t('fwdBtn'))}</button></div><div class="leg" style="text-align:center">${esc(t('bSource'))}</div>`
      : `<div class="panel">${esc(t('bNone'))}</div>`;
  }

  function show(id) {
    const b = known.get(id);
    if (!b) return;
    $('#modal').hidden = false;
    $('#modal .mdl').classList.add('wide');
    $('#mbody').innerHTML = viewHtml(b);
  }

  // из окна «идеального билда» → трекер с фильтром по герою
  function openFor(heroId) {
    closeModal();
    st.hero = heroId; st.page = 1; st.onlyFav = false;
    go('builds');
    $('#b-hero').value = String(heroId);
    $('#b-fav').classList.remove('pri');
    load();
  }

  return { open, ideal, copy, fav: toggleFav, openFor, show };
})();
