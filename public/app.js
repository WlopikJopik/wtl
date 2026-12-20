'use strict';
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const AR={up:'▲',down:'▼',flat:'•'};
const TOKEN=document.querySelector('meta[name=wtl-token]').content;


let LANG='ru';
try{const l=localStorage.getItem('wtl_lang');if(l==='en'||l==='ru')LANG=l}catch(e){}
const t=(k,...a)=>{let s=(I18N[LANG]&&I18N[LANG][k])??I18N.ru[k]??k;return a.length?s.replace(/%s/g,()=>String(a.shift())):s};
function applyLang(){
  document.querySelectorAll('[data-i18n]').forEach(e=>e.textContent=t(e.dataset.i18n));
  document.querySelectorAll('[data-i18n-ph]').forEach(e=>e.placeholder=t(e.dataset.i18nPh));
  document.querySelectorAll('[data-tt]').forEach(e=>e.title=t(e.dataset.tt));
  ['#seg-home','#seg-heroes','#seg-set'].forEach(id=>{const el=$(id);if(el)el.querySelectorAll('button').forEach(b=>b.textContent=`${b.dataset.d} ${t('daysShort')}`)});
  const sl=$('#seg-lang');if(sl)sl.querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.l===LANG));
  document.documentElement.lang=LANG;
  Music.label();
  if(typeof Profile!=='undefined')Profile.render();
  if(typeof Game!=='undefined')Game.render();
  if(typeof Tour!=='undefined')Tour.render();
  if(typeof ThemeUI!=='undefined')ThemeUI.render();
  if(typeof Update!=='undefined')Update.paint();
  if(typeof Fps!=='undefined'&&Fps.renderPacks)Fps.renderPacks();
  if(typeof Favs!=='undefined')Favs.render();
  if(typeof News!=='undefined')News.render();
  if(typeof Extras!=='undefined')Extras.render();
  if(typeof Ach!=='undefined')Ach.render();
  if(typeof V3!=='undefined')V3.render();
  if(typeof Custom!=='undefined')Custom.render();
  const cur=document.querySelector('.view.on').id.slice(2);$('#crumb').textContent=t(TITLES[cur]);
  if(S.meta&&S.metaDays===S.days&&$('#v-heroes').classList.contains('on'))renderMeta();
  if(M.loaded&&$('#v-mods').classList.contains('on'))loadMods();
  if(S.lastHero&&$('#v-hero').classList.contains('on'))openHero(S.lastHero);
  if($('#v-settings').classList.contains('on'))loadAddons();
}

const S={heroes:[],days:14,meta:null,metaDays:null,sort:{k:'pickrate',d:-1},lastHero:null};
try{const d=+localStorage.getItem('wtl_days');if([7,14,30].includes(d))S.days=d}catch(e){}
const fmtDate=s=>{try{return new Date(s).toLocaleDateString(LANG==='ru'?'ru-RU':'en-US',{day:'numeric',month:'long',year:'numeric'})}catch(e){return s||''}};
const avatar=h=>{const l=esc((h.name||'?').trim()[0]||'?');return h.image?`<div class="avt"><img src="${esc(h.image)}" alt="" onerror="this.parentNode.textContent='${l}'"></div>`:`<div class="avt">${l}</div>`};


if(window.wtlWindow){
  $('#wc').classList.remove('hidden');
  wtlWindow.onMaximized(m=>{$('#ic-max').hidden=m;$('#ic-rest').hidden=!m;const b=$('#bmax');b.dataset.tt=m?'winRestore':'winMax';b.title=t(b.dataset.tt)});
}
function toggleMax(){if(window.wtlWindow)wtlWindow.toggleMaximize()}


const TITLES={home:'t_home',heroes:'t_heroes',mods:'t_mods',settings:'t_settings',hero:'t_hero',profile:'t_profile',fps:'t_fps',builds:'t_builds',downloads:'t_downloads',news:'t_news',custom:'t_custom'};
function go(v,title){
  if(v==='fps'){v='mods';if(typeof ModTabs!=='undefined')ModTabs.set('complock')}
  document.querySelectorAll('.view').forEach(e=>e.classList.toggle('on',e.id==='v-'+v));
  document.querySelectorAll('.nav').forEach(e=>e.classList.toggle('on',e.dataset.v===(v==='hero'?'home':v)));
  $('#crumb').textContent=title||t(TITLES[v]);
  if(v==='heroes')loadMeta();
  if(v==='mods'){if(typeof ModTabs!=='undefined')ModTabs.set(ModTabs.cur,false);else ensureMods()}
  if(v==='settings')loadAddons();
  if(v==='builds')Builds.open();
  if(v==='downloads')Downloads.open();
  if(v==='news'&&typeof News!=='undefined')News.open();
  if(v==='custom'&&typeof Custom!=='undefined')Custom.open();
}
document.querySelectorAll('.nav').forEach(n=>n.addEventListener('click',()=>go(n.dataset.v)));
$('#dlbtn').addEventListener('click',()=>go('downloads'));


function mkSeg(id){const el=$(id);el.innerHTML=[7,14,30].map(d=>`<button data-d="${d}" class="${d===S.days?'on':''}">${d} ${t('daysShort')}</button>`).join('');
  el.onclick=e=>{const d=+e.target.dataset.d;if(!d)return;setDays(d)}}
function setDays(d){S.days=d;try{localStorage.setItem('wtl_days',d)}catch(e){}
  ['#seg-home','#seg-heroes','#seg-set'].forEach(id=>$(id).querySelectorAll('button').forEach(b=>b.classList.toggle('on',+b.dataset.d===d)));
  if($('#v-heroes').classList.contains('on'))loadMeta()}
['#seg-home','#seg-heroes','#seg-set'].forEach(mkSeg);


$('#seg-lang').addEventListener('click',e=>{const b=e.target.closest('button');if(!b||b.dataset.l===LANG)return;
  LANG=b.dataset.l;try{localStorage.setItem('wtl_lang',LANG)}catch(e){}applyLang()});


async function api(url){const r=await fetch(url);const d=await r.json();if(!r.ok)throw Object.assign(new Error(d.error||'Error'),{data:d});return d}
function apiDot(ok){const i=$('#apidot i');i.className=ok?'ok':'bad'}
async function loadHeroes(){
  try{S.heroes=await api('/api/heroes');apiDot(true);
    $('#hl').innerHTML=S.heroes.map(h=>`<option value="${esc(h.name)}">`).join('');
    const pick=[...S.heroes.filter(h=>h.image),...S.heroes.filter(h=>!h.image)].slice(0,7);const rest=Math.max(0,S.heroes.length-pick.length);
    $('#avrow').innerHTML=pick.map(h=>`<div class="avt" style="cursor:pointer" title="${esc(h.name)}" data-n="${esc(h.name)}" onclick="openHero(this.dataset.n)">${h.image?`<img src="${esc(h.image)}" alt="" onerror="this.parentNode.textContent='${esc(h.name[0])}'">`:esc(h.name[0])}</div>`).join('')+(rest?`<div class="avt more">+${rest}</div>`:'');
    if(typeof Favs!=='undefined')Favs.render();
  }catch(e){apiDot(false);$('#herr').textContent=t('connErrPrefix')+e.message}
}
function refreshAll(){fetch('/api/refresh').finally(()=>{S.meta=null;loadHeroes();if($('#v-heroes').classList.contains('on'))loadMeta()})}


$('#f').addEventListener('submit',e=>{e.preventDefault();const q=$('#hero').value.trim();if(q)openHero(q)});
const list=a=>'<ul class="ch">'+a.map(x=>x.kind==='sub'?`<div class="subh">${esc(x.text)}</div>`:`<li class="${x.dir}"><span class="ar">${AR[x.dir]}</span><span>${esc(x.text)}${x.section?` <span class="sect">· ${esc(x.section)}</span>`:''}</span></li>`).join('')+'</ul>';

// TL;DR патчноута героя
function tldrHtml(f){
  const r=TLDR.build(f.block,f.mentions);
  if(!r.total)return `<div class="tldr"><div class="tv mixed">${esc(t('tldrH'))}</div><p>${esc(t('tldrNone'))}</p>${r.mentions?`<p>${esc(t('tldrMentions',r.mentions))}</p>`:''}</div>`;
  const vt={buff:'tldrBuff',nerf:'tldrNerf',mixed:'tldrMixed'}[r.verdict],ic={buff:'▲',nerf:'▼',mixed:'◆'}[r.verdict];
  const ul=a=>'<ul>'+a.map(x=>`<li>${esc(x)}</li>`).join('')+'</ul>';
  return `<div class="tldr"><div class="tv ${r.verdict}">${ic} ${esc(t(vt))}</div>
  <p><span class="tpill buff">▲ ${r.count.buff}</span><span class="tpill nerf">▼ ${r.count.nerf}</span><span class="tpill">• ${r.count.neutral}</span>${esc(t('tldrCount',r.total,r.count.buff,r.count.nerf,r.count.neutral))}</p>
  ${r.abilities.length>1||(r.abilities.length&&r.abilities[0].n>1)?`<p>${esc(t('tldrAbil',r.abilities.map(a=>a.name+' ('+a.n+')').join(', ')))}</p>`:''}
  ${r.buffs.length?`<p><b>${esc(t('tldrTopBuff'))}</b></p>${ul(r.buffs)}`:''}
  ${r.nerfs.length?`<p><b>${esc(t('tldrTopNerf'))}</b></p>${ul(r.nerfs)}`:''}
  ${!r.buffs.length&&!r.nerfs.length&&r.neutrals.length?`<p><b>${esc(t('tldrOther'))}</b></p>${ul(r.neutrals)}`:''}
  ${r.mentions?`<p>${esc(t('tldrMentions',r.mentions))}</p>`:''}
  <div class="tn">${esc(t('tldrNote'))}</div></div>`;
}
function toggleTldr(){
  const box=$('#tldr-box'),btn=$('#tldr-btn');if(!box||!S.patchFound)return;
  const open=box.hidden;
  box.hidden=!open;btn.setAttribute('aria-expanded',open);btn.classList.toggle('pri',open);
  btn.textContent=open?t('tldrHide'):t('tldrBtn');
  if(open)box.innerHTML=tldrHtml(S.patchFound);
}

async function openHero(name){
  S.lastHero=name;
  $('#herr').textContent='';const out=$('#hero-out');const btn=$('#go');btn.disabled=true;
  try{
    out.innerHTML=`<div class="panel">${esc(t('loadingHero'))}</div>`;go('hero',t('t_hero'));
    const d=await api('/api/hero?name='+encodeURIComponent(name)+'&days='+S.days);
    const h=d.hero,s=d.stats,p=d.patch;
    let x=`<div class="back" onclick="go('home')">${esc(t('back'))}</div><div class="panel"><div class="hero">${avatar(h)}<div><h2>${esc(h.name)}</h2><div class="meta" style="margin:0">${esc(t('statsFor',S.days))}</div></div></div>`;
    x+=s?`<div class="tiles"><div class="tile"><b>${s.winrate??'—'}%</b><span>${esc(t('wrOf',s.win_rank,s.heroes_total))}</span></div><div class="tile"><b>${s.pickrate??'—'}%</b><span>${esc(t('prOf',s.pick_rank,s.heroes_total))}</span></div><div class="tile"><b>${s.matches.toLocaleString(LANG==='ru'?'ru-RU':'en-US')}</b><span>${esc(t('matchesTile'))}</span></div></div>`:`<div class="meta" style="margin-top:12px">${esc(t('noStats'))}</div>`;
    x+='</div>';
    if(p.found){const f=p.found;S.patchFound=f;x+=`<div class="panel"><div class="th-row"><h3>${esc(t('balanceH3'))}</h3><button type="button" class="pill tldr-btn" id="tldr-btn" aria-expanded="false" onclick="toggleTldr()">${esc(t('tldrBtn'))}</button></div><div id="tldr-box" hidden></div><div class="meta"><a data-u="${esc(f.post.link)}" onclick="openExt(this.dataset.u)">${esc(f.post.title)}</a> · ${esc(fmtDate(f.post.date))} · ${esc(f.post.source||'')}</div>`;
      if(!f.is_latest)x+=`<div class="note">${esc(t('latestNote',f.post.title,fmtDate(f.post.date)))}</div>`;
      x+=f.block.length?list(f.block):`<div class="meta">${esc(t('noBlock'))}</div>`;
      if(f.mentions.length)x+=`<h3 style="margin-top:18px">${esc(t('mentionsH3'))}</h3>`+list(f.mentions);
      x+=`<div class="leg">${esc(t('legend'))}</div></div>`;
    }else{S.patchFound=null;x+=`<div class="panel"><h3>${esc(t('balanceH3'))}</h3><div class="meta">${esc(t('notMentioned',p.checked))}</div></div>`}
    out.innerHTML=x;
  }catch(err){
    if(err.data&&err.data.suggest!==undefined){go('home');$('#herr').innerHTML=esc(err.message)+(err.data.suggest.length?' · '+err.data.suggest.map(esc).join(', '):'')}
    else{out.innerHTML=`<div class="back" onclick="go('home')">${esc(t('back'))}</div><div class="panel err">${esc(t('errPrefix'))}${esc(err.message)}</div>`;apiDot(false)}
  }finally{btn.disabled=false}
}


async function loadMeta(){
  const out=$('#meta-out');
  if(!S.meta||S.metaDays!==S.days){out.innerHTML=`<div style="padding:12px">${esc(t('metaLoading'))}</div>`;
    try{S.meta=await api('/api/meta?days='+S.days);S.metaDays=S.days;apiDot(true)}catch(e){out.innerHTML=`<div class="err" style="padding:12px">${esc(t('loadFailPrefix'))}${esc(e.message)}</div>`;apiDot(false);return}}
  renderMeta()}
// Δ к предыдущему такому же периоду, в процентных пунктах; null — мало матчей
const trend=v=>v==null?'<span style="color:var(--mut)">—</span>':`<span class="trd ${v>0.05?'up':v<-0.05?'dn':''}">${v>0.05?'▲':v<-0.05?'▼':'•'} ${v>0?'+':''}${v.toFixed(1)}</span>`;
function renderMeta(){
  const {k,d}=S.sort;const rows=[...S.meta].sort((a,b)=>k==='name'?d*-a.name.localeCompare(b.name):d*((a[k]??-1)-(b[k]??-1)));
  const maxP=Math.max(...rows.map(r=>r.pickrate||0),1);
  const th=(key,tit)=>`<th class="${k===key?'on':''}" onclick="sortBy('${key}')">${esc(t(tit))}${k===key?(d<0?' ▾':' ▴'):''}</th>`;
  $('#meta-out').innerHTML=`<table><thead><tr><th>#</th>${th('name','colHero')}${th('winrate','colWin')}${th('win_delta','colWinD')}${th('pickrate','colPick')}${th('pick_delta','colPickD')}${th('matches','colMatches')}<th class="nosort" style="cursor:default">${esc(t('colBuild'))}</th></tr></thead><tbody>`+
    rows.map((r,i)=>`<tr class="hr" data-n="${esc(r.name)}" onclick="openHero(this.dataset.n)"><td class="num" style="color:var(--mut)">${i+1}</td><td><div class="nm">${avatar(r)}${esc(r.name)}</div></td>
    <td class="num" style="color:${r.winrate>=50?'var(--up)':'var(--down)'}">${r.winrate??'—'}%</td>
    <td class="num">${trend(r.win_delta)}</td>
    <td class="num">${r.pickrate??'—'}%<span class="bar"><i style="width:${Math.round(100*(r.pickrate||0)/maxP)}%"></i></span></td>
    <td class="num">${trend(r.pick_delta)}</td>
    <td class="num">${(r.matches||0).toLocaleString(LANG==='ru'?'ru-RU':'en-US')}</td>
    <td class="act"><button type="button" class="pill bbtn" title="${esc(t('buildTip'))}" onclick="event.stopPropagation();openBuild(${+r.hero_id})">⚔ ${esc(t('buildBtn'))}</button></td></tr>`).join('')+'</tbody></table>'}
// «Идеальный билд»: полный билд (порядок способностей + все предметы по этапам) из популярных билдов игроков
async function openBuild(id){
  $('#modal').hidden=false;$('#modal .mdl').classList.add('wide');$('#mbody').innerHTML=`<div class="meta" style="margin:30px 0">${esc(t('buildLoading'))}</div>`;
  try{$('#mbody').innerHTML=Builds.ideal(await api('/api/build?hero_id='+id+'&days='+S.days))}
  catch(e){$('#mbody').innerHTML=`<div class="err" style="margin:30px 0">${esc(t('buildErr'))}${esc(e.message)}</div>`}
}
function sortBy(k){S.sort=S.sort.k===k?{k,d:-S.sort.d}:{k,d:-1};renderMeta()}


const M={page:1,q:'',sort:'default',cat:0,sub:0,recolor:false,cats:null,subs:{},derived:new Map(),per:24,loaded:false,busy:0};
try{S.nsfw=localStorage.getItem('wtl_nsfw')==='1'}catch(e){S.nsfw=false}
try{S.anime=localStorage.getItem('wtl_anime')==='1'}catch(e){S.anime=false}
const fmtN=n=>{n=+n||0;return n>=10000?Math.round(n/1000)+'k':n>=1000?(n/1000).toFixed(1)+'k':String(n)};
const fmtTs=tst=>{if(!tst)return'';try{return new Date(tst*1000).toLocaleDateString(LANG==='ru'?'ru-RU':'en-US',{day:'numeric',month:'short',year:'numeric'})}catch(e){return''}};
const fmtSize=b=>{b=+b||0;return b>=1048576?(b/1048576).toFixed(1)+(LANG==='ru'?' МБ':' MB'):b>=1024?Math.round(b/1024)+(LANG==='ru'?' КБ':' KB'):b?b+(LANG==='ru'?' Б':' B'):''};
function openExt(u){if(u)fetch('/api/open?url='+encodeURIComponent(u)).catch(()=>{})}
function ensureMods(){if(M.loaded)return;M.loaded=true;loadCats();loadMods()}
async function loadCats(){try{M.cats=(await api('/api/mod-cats')).items}catch(e){M.cats=[]}renderCats()}
async function loadSubs(id){if(M.subs[id]===undefined){try{M.subs[id]=(await api('/api/mod-cats?parent='+id)).items}catch(e){M.subs[id]=[]}}renderCats()}
const catList=()=>M.cats&&M.cats.length?M.cats:[...M.derived.values()];
function renderCats(){
  const cl=catList();
  $('#mcats').innerHTML=true?`<span class="cat ${!M.cat&&!M.recolor?'on':''}" data-c="0">${esc(t('allCats'))}</span><span class="cat ${M.recolor?'on':''}" data-c="recolor" title="${esc(t('recolorHint'))}">🎨 ${esc(t('catRecolor'))}</span>`+cl.map(c=>`<span class="cat ${M.cat==c.id?'on':''}" data-c="${c.id}">${esc(c.name)}${c.count?`<em>${fmtN(c.count)}</em>`:''}</span>`).join(''):'';
  const sl=(M.cat&&M.subs[M.cat])||[];
  $('#msubs').innerHTML=M.recolor?`<span class="meta" style="margin:0 4px">${esc(t('recolorHint'))}</span>`:sl.length?`<span class="cat ${!M.sub?'on':''}" data-s="0">${esc(t('wholeCat'))}</span>`+sl.map(c=>`<span class="cat ${M.sub==c.id?'on':''}" data-s="${c.id}">${esc(c.name)}</span>`).join(''):'';
}
$('#mcats').addEventListener('click',e=>{const t2=e.target.closest('.cat');if(!t2)return;M.recolor=t2.dataset.c==='recolor';M.cat=M.recolor?0:+t2.dataset.c;M.sub=0;M.page=1;renderCats();if(M.cat)loadSubs(M.cat);loadMods()});
$('#msubs').addEventListener('click',e=>{const t2=e.target.closest('.cat');if(!t2)return;M.sub=+t2.dataset.s;M.page=1;renderCats();loadMods()});
let mqt;$('#mq').addEventListener('input',e=>{clearTimeout(mqt);const v=e.target.value.trim();$('#mqx').hidden=!v;mqt=setTimeout(()=>{if(v.length===1||v===M.q)return;M.q=v;M.page=1;loadMods()},450)});
$('#mq').addEventListener('keydown',e=>{if(e.key==='Enter'){clearTimeout(mqt);const v=e.target.value.trim();if(v!==M.q&&v.length!==1){M.q=v;M.page=1;loadMods()}}});
$('#mqx').addEventListener('click',()=>{$('#mq').value='';$('#mqx').hidden=true;M.q='';M.page=1;loadMods()});
$('#msort').addEventListener('change',e=>{M.sort=e.target.value;M.page=1;loadMods()});
function mPage(d){M.page=Math.max(1,M.page+d);loadMods()}
async function loadMods(){
  const g=$('#mgrid'),tok=++M.busy;
  g.innerHTML=Array(8).fill('<div class="mc sk"></div>').join('');$('#mpager').innerHTML='';
  const qs=new URLSearchParams({page:M.page,per:M.per,sort:M.sort,q:M.q,cat:M.sub||M.cat||0,nsfw:S.nsfw?1:0,anime:S.anime?1:0,recolor:M.recolor?1:0});
  try{
    const d=await api('/api/mods?'+qs);if(tok!==M.busy)return;
    d.items.forEach(m=>{if(m.category_id&&!M.derived.has(m.category_id))M.derived.set(m.category_id,{id:m.category_id,name:m.category})});
    if(!(M.cats&&M.cats.length))renderCats();
    renderMods(d);
  }catch(e){if(tok!==M.busy)return;g.innerHTML=`<div class="panel err" style="grid-column:1/-1">${esc(t('modsLoadErr'))}${esc(e.message)}</div>`}
}
function renderMods(d){
  const g=$('#mgrid');
  g.innerHTML=d.items.length?d.items.map(m=>`<div class="mc" data-id="${m.id}"><div class="im ${m.nsfw?'nsfw':''}">${m.image?`<img loading="lazy" src="${esc(m.image)}" alt="" onerror="this.remove()">`:''}${m.nsfw?'<b class="tag18">18+</b>':''}</div><div class="bd"><div class="tt">${esc(m.name)}</div><div class="au">${esc(m.author)}${m.category?' · '+esc(m.category):''}</div><div class="st"><span>♥ ${fmtN(m.likes)}</span><span>👁 ${fmtN(m.views)}</span><span>${fmtTs(m.added)}</span></div></div></div>`).join('')
   :`<div class="panel" style="grid-column:1/-1">${esc(t('noMods'))}${M.q?esc(t('byQuery',M.q)):''}.${d.hidden_nsfw?` ${esc(t('hiddenNsfwT',d.hidden_nsfw))}`:''}${d.hidden_anime?` ${esc(t('hiddenAnimeT',d.hidden_anime))}`:''}</div>`;
  const pages=Math.max(1,Math.ceil((d.total||0)/d.per));
  $('#mpager').innerHTML=`<button class="pill" ${M.page<=1?'disabled':''} onclick="mPage(-1)">${esc(t('backBtn'))}</button><span class="pg">${esc(t('pageStr',M.page))}${d.total?' '+esc(t('ofStr'))+' '+pages+' · '+d.total.toLocaleString(LANG==='ru'?'ru-RU':'en-US')+' '+esc(t('modsWord')):''}</span><button class="pill" ${(d.complete||(d.total&&M.page>=pages)||!d.items.length&&!d.hidden_nsfw&&!d.hidden_anime)?'disabled':''} onclick="mPage(1)">${esc(t('fwdBtn'))}</button>`;
  $('.main').scrollTop=0;
}
$('#mgrid').addEventListener('click',e=>{const c=e.target.closest('.mc[data-id]');if(c)openMod(+c.dataset.id)});
async function openMod(id){
  $('#modal').hidden=false;$('#mbody').innerHTML=`<div class="meta" style="margin:30px 0">${esc(t('metaLoading'))}</div>`;
  try{
    const m=await api('/api/mod?id='+id),im=m.images;CUR=m;
    const have=new Set();
    try{const st=await api('/api/addons-status');if(st.found)st.installed.forEach(x=>have.add(x.id+'|'+(x.file||'')))}catch(e){}
    const multi=m.files.filter(f=>f.url).length>1;
    $('#mbody').innerHTML=`<div class="gal">${im.length?`<img id="gmain" src="${esc(im[0].full)}" alt="">`:''}${im.length>1?`<div class="th">${im.map((x,i)=>`<img src="${esc(x.thumb)}" data-f="${esc(x.full)}" class="${i?'':'on'}" alt="">`).join('')}</div>`:''}</div>
    <h2>${esc(m.name)}</h2>
    <div class="meta">${esc(m.author)}${m.category?' · '+esc(m.category):''}${m.version?' · v'+esc(m.version):''} · ♥ ${fmtN(m.likes)} · 👁 ${fmtN(m.views)}${m.downloads?' · ⬇ '+fmtN(m.downloads):''}<br>${esc(t('added',fmtTs(m.added)))}${m.modified?', '+esc(t('updated',fmtTs(m.modified))):''}</div>
    ${m.text?`<div class="desc">${esc(m.text)}</div>`:''}
    <h3 style="margin-top:14px">${esc(t('filesH3'))}</h3>
    ${m.files.length?m.files.map((f,i)=>`<div class="frow"><label class="fchk">${multi&&f.url?`<input type="checkbox" class="fsel" value="${i}" onchange="fileSel()">`:''}<span>${esc(f.name)}${have.has(m.id+'|'+f.name)?` <span class="ntag mine" style="color:var(--up)">${esc(t('installedTag'))}</span>`:''}<br><small>${fmtSize(f.size)}${f.downloads?' · ⬇ '+fmtN(f.downloads):''}</small></span></label><div class="row" style="margin:0"><button class="pill pri" onclick="askInstall(${i})">${esc(t('installBtn'))}</button><button class="pill" data-u="${esc(f.url||m.url)}" onclick="openExt(this.dataset.u)">${esc(t('dlBrowser'))}</button></div></div>`).join(''):`<div class="meta">${esc(t('noFiles'))}</div>`}
    ${multi?`<div class="row" style="justify-content:flex-start;margin-top:8px"><button class="pill pri" id="inst-sel" disabled onclick="installSelected()">${esc(t('installSel'))}</button><button class="pill" onclick="installAllFiles()">${esc(t('installAll'))}</button></div><div class="meta" style="margin:4px 0 10px">${esc(t('multiHint'))}</div>`:''}
    <div class="row" style="justify-content:flex-start"><button class="pill pri" data-u="${esc(m.url)}" onclick="openExt(this.dataset.u)">${esc(t('openGB'))}</button></div>`;
    $('#mbody .th')?.addEventListener('click',e=>{const t2=e.target.closest('img');if(!t2)return;$('#gmain').src=t2.dataset.f;$('#mbody .th img.on')?.classList.remove('on');t2.classList.add('on')});
  }catch(e){$('#mbody').innerHTML=`<div class="err" style="margin:30px 0">${esc(t('modLoadErr'))}${esc(e.message)}</div>`}
}
const closeModal=()=>{$('#modal').hidden=true;$('#modal .mdl').classList.remove('wide','wx')};
$('#mx').addEventListener('click',closeModal);
$('#modal').addEventListener('click',e=>{if(e.target.id==='modal')closeModal()});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeModal()});

function paintSw(){$('#sw-nsfw').setAttribute('aria-pressed',S.nsfw?'true':'false')}
$('#sw-nsfw').addEventListener('click',()=>{S.nsfw=!S.nsfw;try{localStorage.setItem('wtl_nsfw',S.nsfw?'1':'0')}catch(e){}paintSw();if(M.loaded){M.page=1;loadMods()}});
paintSw();


let DOC=null;
async function runDoctor(){
  const out=$('#doc-out'),btn=$('#doc-btn');
  out.hidden=false;btn.disabled=true;
  out.innerHTML=`<div class="meta">${esc(t('docScanning'))}</div>`;
  try{
    const d=await api('/api/doctor-scan');DOC=d;
    if(d.error){out.innerHTML=`<div class="err">${esc(d.error)}</div>`;return}
    let x='';
    if(d.no_logs)x+=`<div class="note">${esc(t('docNoLogs'))}</div>`;
    if(!d.findings.length){x+=`<div class="note">${esc(t('docNone'))}</div>`;out.innerHTML=x;return}
    x+=`<h3>${esc(t('docFound',d.findings.length))}</h3>`;
    x+=d.findings.map((f,i)=>{
      const chk=f.actions.length?`<input type="checkbox" class="docchk" data-i="${i}" checked>`:'<span style="flex:0 0 16px"></span>';
      return `<div class="setrow" style="align-items:flex-start">${chk}<div style="flex:1;min-width:0"><b>${esc(f.title)}</b><br><small>${esc(f.advice)}</small>${f.actions.map(a=>`<div class="meta" style="margin:3px 0 0">• ${esc(a.label)}</div>`).join('')}</div></div>`;
    }).join('');
    x+=`<label style="display:flex;gap:8px;align-items:center;margin-top:12px;color:var(--mut);font-size:13px;cursor:pointer"><input type="checkbox" id="doc-clean" class="docchk" style="margin:0"> ${esc(t('docClean',14))}</label>`;
    x+=`<div class="row" style="justify-content:flex-start;margin:12px 0 0"><button class="pill pri" onclick="applyDoctor()">${esc(t('docApply'))}</button></div><div id="doc-log" hidden class="doclog"></div>`;
    out.innerHTML=x;
  }catch(e){out.innerHTML=`<div class="err">${esc(e.message)}</div>`}
  finally{btn.disabled=false}
}
async function applyDoctor(){
  if(!DOC)return;
  const sel=[...document.querySelectorAll('.docchk[data-i]:checked')].map(c=>DOC.findings[+c.dataset.i]);
  const actions=sel.flatMap(f=>f.actions);
  const clean=document.getElementById('doc-clean')?.checked||false;
  if(!actions.length&&!clean)return;
  const log=$('#doc-log');log.hidden=false;log.textContent=t('docWorking');
  try{
    const r=await fetch('/api/doctor-fix',{method:'POST',headers:{'Content-Type':'application/json','X-WTL-Token':TOKEN},body:JSON.stringify({actions,clean_dumps:clean})});
    const d=await r.json();if(!r.ok)throw new Error(d.error||'error');
    log.textContent=d.log.join('\n');
  }catch(e){log.textContent=e.message}
}


async function viewGameinfo(){
  $('#modal').hidden=false;$('#mbody').innerHTML=`<div class="meta" style="margin:30px 0">${esc(t('metaLoading'))}</div>`;
  try{
    const d=await api('/api/gameinfo');
    $('#mbody').innerHTML=`<h2>gameinfo.gi</h2><div class="meta" style="word-break:break-all">${esc(d.path)}</div><pre class="gi">${esc(d.content)}</pre>`;
  }catch(e){$('#mbody').innerHTML=`<div class="err" style="margin:30px 0">${esc(e.message)}</div>`}
}
function openGameinfoExt(){fetch('/api/open-gameinfo').catch(()=>{})}
function openGameDir(){fetch('/api/open-gamedir').catch(()=>{})}

function paintSwA(){$('#sw-anime').setAttribute('aria-pressed',S.anime?'true':'false')}
$('#sw-anime').addEventListener('click',()=>{S.anime=!S.anime;try{localStorage.setItem('wtl_anime',S.anime?'1':'0')}catch(e){}paintSwA();if(M.loaded){M.page=1;loadMods()}});
paintSwA();


let CUR=null,JOB=null;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function post(url,body){const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json','X-WTL-Token':TOKEN},body:JSON.stringify(body||{})});const d=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(new Error(d.error||'Error'),{data:d});if(url==='/api/mod-install')dispatchEvent(new Event('wtl-mod-install'));return d}
const errText=(code,msg)=>(code&&I18N[LANG]['ierr_'+code])||msg||'Error';
function askInstall(i){askInstallMany([i])}
function askInstallMany(idx){
  const m=CUR;if(!idx.length)return;
  const fl=idx.map(i=>m.files[i]);
  const warn='';
  $('#mbody').innerHTML=`<h2>${esc(t('instH'))}</h2><div class="meta">${esc(m.name)}</div>
  <ul class="steps">${fl.map(f=>`<li>${esc(t('stepDl',f.name))}</li>`).join('')}<li>${esc(t('stepExtract'))}</li><li>${esc(t('stepCopy'))}</li><li>${esc(t('stepGi'))}</li></ul>
  <div class="vac">${esc(t('vacBase'))}</div>${warn}<div id="cf-box"></div><div class="meta">${esc(t('closeGame'))}</div>
  <div class="row" style="justify-content:flex-start"><button class="pill pri" id="inst-go" onclick="doInstallMany([${idx.join(',')}])">${esc(t('instGo'))}${idx.length>1?' ('+idx.length+')':''}</button><button class="pill" onclick="openMod(${m.id})">${esc(t('cancel'))}</button></div>`;
  checkConflicts(m,idx);
}
let CFL=[];
async function checkConflicts(m,idx){
  let r;try{r=await api('/api/mod-conflicts?id='+m.id)}catch{return}
  const box=$('#cf-box');if(!box||!r||!r.conflicts||!r.conflicts.length||CUR!==m)return;
  CFL=r.conflicts;
  box.innerHTML=`<div class="vac cheat"><b>⚠ ${esc(t('cfH',r.hero))}</b> ${esc(t('cfText',r.hero))}<ul class="steps" style="margin:6px 0 0">${r.conflicts.map(c=>`<li>${esc(c.name)}${c.file?' · '+esc(c.file):''}</li>`).join('')}</ul></div>`;
  const go=$('#inst-go');if(go){go.textContent=t('cfContinue');go.insertAdjacentHTML('afterend',`<button class="pill" id="cf-off" onclick="disableAndInstall([${idx.join(',')}])">${esc(t('cfOff'))}</button>`)}
}
async function disableAndInstall(idx){
  const b=$('#cf-off');if(b)b.disabled=true;
  try{
    for(const c of CFL){const r=await post('/api/mod-enable',{id:c.id,file:c.file,enabled:false});if(r.failed&&r.failed.length){addMsg(t('uninstBusy',r.failed.join(', ')),true);if(b)b.disabled=false;return}}
  }catch(e){addMsg(errText(e.data&&e.data.code,e.message),true);if(b)b.disabled=false;return}
  doInstallMany(idx);
}
async function doInstall(i){
  $('#mbody').innerHTML=`<h2>${esc(CUR.name)}</h2><div class="prog"><i style="width:0%"></i></div><div class="meta">${esc(t('pQueued'))}</div>`;
  try{const r=await post('/api/mod-install',{id:CUR.id,file:i});JOB=r.job;pollJob()}
  catch(e){instError(e.data&&e.data.code,e.message)}
}
function instError(code,msg){$('#mbody').innerHTML=`<h2>${esc(CUR?CUR.name:'')}</h2><div class="vac red">${esc(t('instErr'))}${esc(errText(code,msg))}</div><div class="row" style="justify-content:flex-start"><button class="pill" onclick="openMod(${CUR?CUR.id:0})">${esc(t('back'))}</button></div>`}
async function pollJob(){
  for(;;){
    let j;try{j=await api('/api/job?id='+JOB)}catch(e){instError(e.data&&e.data.code,e.message);return}
    if(j.stage==='error'){instError(j.code,j.error);return}
    if(j.stage==='done'){renderDone(j.result);if($('#v-settings').classList.contains('on'))loadAddons();return}
    if(j.stage==='choose'){renderChoose(j);return}
    const pct=j.total?Math.round(100*j.done/j.total):(j.stage==='downloading'?3:100);
    const lab={queued:t('pQueued'),downloading:t('pDl')+(j.done?' '+fmtSize(j.done)+(j.total?' / '+fmtSize(j.total):''):''),extracting:t('pExtract'),checking:t('pCheck'),copying:t('pCopy'),patching:t('pPatch')}[j.stage]||'';
    $('#mbody').innerHTML=`<h2>${esc(CUR.name)}</h2><div class="prog"><i style="width:${pct}%"></i></div><div class="meta">${esc(lab)}</div>`;
    await sleep(400);
  }
}
function renderChoose(j){
  $('#mbody').innerHTML=`<h2>${esc(CUR.name)}</h2><div class="meta">${esc(t('chooseH'))}</div><div style="margin:8px 0">${j.options.map((o,i)=>`<label class="optrow"><input type="radio" name="var" value="${i}" ${i?'':'checked'}> ${esc(o)}</label>`).join('')}</div>
  <div class="row" style="justify-content:flex-start"><button class="pill pri" id="ch-go">${esc(t('chooseGo'))}</button></div>`;
  $('#ch-go').onclick=async()=>{const v=document.querySelector('input[name=var]:checked').value;try{await post('/api/mod-install-choose',{job:JOB,variant:+v});pollJob()}catch(e){instError(e.data&&e.data.code,e.message)}};
}
// ── несколько файлов одного мода (модель + звуки и т.п.): ставятся вместе, прогресс по каждому ──
let JOBS=[],POLLN=0;
function fileSel(){const n=document.querySelectorAll('#mbody .fsel:checked').length;const b=$('#inst-sel');if(b){b.disabled=!n;b.textContent=t('installSel')+(n?' ('+n+')':'')}}
function installSelected(){askInstallMany([...document.querySelectorAll('#mbody .fsel:checked')].map(x=>+x.value))}
function installAllFiles(){askInstallMany(CUR.files.map((f,i)=>i).filter(i=>CUR.files[i].url))}
async function doInstallMany(idx){
  JOBS=[];
  $('#mbody').innerHTML=`<h2>${esc(CUR.name)}</h2><div class="meta">${esc(t('pQueued'))}</div>`;
  for(const i of idx){
    const f=CUR.files[i];
    try{const r=await post('/api/mod-install',{id:CUR.id,file:i});JOBS.push({id:r.job,name:f.name})}
    catch(e){JOBS.push({err:errText(e.data&&e.data.code,e.message),name:f.name})}
  }
  pollJobs();
}
async function pollJobs(){
  const my=++POLLN;
  for(;;){
    if(my!==POLLN)return;
    const js=[];
    for(const j of JOBS){
      if(j.err){js.push({name:j.name,stage:'error',error:j.err});continue}
      try{js.push({...await api('/api/job?id='+j.id),name:j.name})}
      catch(e){js.push({name:j.name,stage:'error',error:e.message,code:e.data&&e.data.code})}
    }
    if(my!==POLLN)return;
    renderJobs(js);
    if(js.every(j=>j.stage==='done'||j.stage==='error')){if($('#v-settings').classList.contains('on'))loadAddons();return}
    await sleep(400);
  }
}
function renderJobs(js){
  let box=$('#jobs');
  if(!box||box.children.length!==js.length){
    $('#mbody').innerHTML=`<h2>${esc(CUR.name)}</h2><div id="jobs">${js.map((j,k)=>`<div class="jrow"><b>${esc(j.name)}</b><div class="prog"><i style="width:0%"></i></div><div class="meta jl"></div><div class="jch"></div></div>`).join('')}</div><div id="jfoot"></div>`;
    box=$('#jobs');
  }
  js.forEach((j,k)=>{
    const row=box.children[k],bar=row.querySelector('.prog i'),lab=row.querySelector('.jl'),ch=row.querySelector('.jch');
    let pct,text,cls='meta jl';
    if(j.stage==='error'){pct=100;text='✖ '+t('instErr')+errText(j.code,j.error);cls+=' err'}
    else if(j.stage==='done'){pct=100;text='✔ '+t('instDone')+' · '+j.result.files.join(', ')}
    else if(j.stage==='choose'){pct=100;text=t('chooseH')}
    else{pct=j.total?Math.round(100*j.done/j.total):(j.stage==='downloading'?3:100);
      text={queued:t('pQueued'),downloading:t('pDl')+(j.done?' '+fmtSize(j.done)+(j.total?' / '+fmtSize(j.total):''):''),extracting:t('pExtract'),checking:t('pCheck'),copying:t('pCopy'),patching:t('pPatch')}[j.stage]||''}
    bar.style.width=pct+'%';lab.className=cls;lab.textContent=text;
    if(j.stage==='choose'&&!ch.children.length){
      ch.innerHTML=`<div style="margin:6px 0">${j.options.map((o,i)=>`<label class="optrow"><input type="radio" name="var${k}" value="${i}" ${i?'':'checked'}> ${esc(o)}</label>`).join('')}</div><button type="button" class="pill pri" onclick="chooseJob(${k})">${esc(t('chooseGo'))}</button>`;
    }else if(j.stage!=='choose'&&ch.children.length)ch.innerHTML='';
  });
  const fin=js.every(j=>j.stage==='done'||j.stage==='error');
  const foot=$('#jfoot');
  if(fin&&!foot.children.length){
    const added=[...new Set(js.flatMap(j=>(j.result&&j.result.gi_added)||[]))];
    const ok=js.some(j=>j.stage==='done');
    foot.innerHTML=`${ok?`<div class="meta" style="margin-top:8px">${added.length?esc(t('giAdded'))+'<br>'+added.map(x=>'<code>'+esc(x)+'</code>').join('<br>'):esc(t('giAlready'))}</div><div class="meta" style="margin-top:8px">${esc(t('restartNote'))}</div>`:''}
    <div class="row" style="justify-content:flex-start"><button class="pill pri" onclick="closeModal()">${esc(t('closeBtn'))}</button><button class="pill" onclick="fetch('/api/open-addons')">${esc(t('openAddons'))}</button><button class="pill" onclick="openMod(${CUR.id})">${esc(t('back'))}</button></div>`;
  }
}
async function chooseJob(k){
  const v=document.querySelector(`input[name=var${k}]:checked`);
  if(!v)return;
  try{await post('/api/mod-install-choose',{job:JOBS[k].id,variant:+v.value})}catch(e){JOBS[k]={err:errText(e.data&&e.data.code,e.message),name:JOBS[k].name}}
}

function renderDone(r){
  $('#mbody').innerHTML=`<h2>${esc(CUR.name)}</h2><div class="okc" style="font-weight:600;margin:6px 0">✔ ${esc(t('instDone'))}</div>
  <div class="meta">${esc(t('instFiles'))} ${r.files.map(esc).join(', ')}<br>${r.gi_added.length?esc(t('giAdded'))+'<br>'+r.gi_added.map(x=>'<code>'+esc(x)+'</code>').join('<br>'):esc(t('giAlready'))}</div>
  <div class="meta" style="margin-top:8px">${esc(t('restartNote'))}</div>
  <div class="row" style="justify-content:flex-start"><button class="pill pri" onclick="closeModal()">${esc(t('closeBtn'))}</button><button class="pill" onclick="fetch('/api/open-addons')">${esc(t('openAddons'))}</button></div>`;
}

async function loadAddons(){
  const el=$('#add-status');if(!el)return;
  try{
    const d=await api('/api/addons-status');
    if(!d.found){el.innerHTML=`<span class="err">${esc(t('stNoGame'))}</span>`;$('#add-list').innerHTML='';return}
    el.innerHTML=`${esc(t('stAddons'))}: <b>${d.addons_exists?'✔':'—'}</b> · gameinfo.gi: <b style="color:var(${d.patched?'--up':'--down'})">${esc(t(d.patched?'stPatchedYes':'stPatchedNo'))}</b>${d.backup?' · '+esc(t('stBackup')):''}`;
    $('#add-list').innerHTML=d.installed.length?`<h3 style="margin:6px 0">${esc(t('addListH'))}</h3>`+d.installed.map(m=>`<div class="inst"><div>${esc(m.name)}${m.file?' · '+esc(m.file):''}<small>${m.files.map(esc).join(', ')}${m.missing?' · <span class="err">'+esc(t('missingFiles'))+'</span>':''}</small></div><button class="pill" data-id="${m.id}" data-f="${esc(m.file||'')}" onclick="uninst(this)">${esc(t('uninstall'))}</button></div>`).join(''):`<div class="meta">${esc(t('addNone'))}</div>`;
  }catch(e){el.innerHTML=`<span class="err">${esc(e.message)}</span>`}
}
function addMsg(s,bad){const m=$('#add-msg');m.textContent=s;m.className='meta'+(bad?' err':'')}
async function addPatch(){try{const r=await post('/api/addons-patch');addMsg(r.added.length?t('patchedOk',r.added.join(' | ')):t('patchedAlready'));loadAddons()}catch(e){addMsg(errText(e.data&&e.data.code,e.message),true)}}
async function giRestore(){try{await post('/api/gameinfo-restore');addMsg(t('restoredOk'));loadAddons()}catch(e){addMsg(errText(e.data&&e.data.code,e.message),true)}}
async function uninst(btn){
  const id=+btn.dataset.id,file=btn.dataset.f||'';
  if(!btn.dataset.armed){btn.dataset.armed='1';const o=btn.textContent;btn.textContent=t('sure');setTimeout(()=>{btn.dataset.armed='';btn.textContent=o},3000);return}
  try{const r=await post('/api/mod-uninstall',{id,file});addMsg(r&&r.failed&&r.failed.length?t('uninstBusy',r.failed.join(', ')):t('uninstalledOk'),!!(r&&r.failed&&r.failed.length));loadAddons()}catch(e){addMsg(errText(e.data&&e.data.code,e.message),true)}
}


Music.init(t);
applyLang();
loadHeroes();
