'use strict';
// Моды с GameBanana
const { fetchUrl, net } = require('./util');
const { toLines, loadHeroes } = require('./patches');
const hero = require('./hero');

const GB = 'https://gamebanana.com/apiv11';
const GB_GAME = 20948;
const GB_SORTS = {
  new: 'Generic_Newest', updated: 'Generic_LatestModified', downloads: 'Generic_MostDownloaded',
  likes: 'Generic_MostLiked', views: 'Generic_MostViewed',
};
const OPEN_HOSTS = ['gamebanana.com', 'playdeadlock.com', 'steampowered.com', 'steamcommunity.com', 'deadlock-api.com', 'statlocker.gg', 'deadlockit.com', 'deadlockconfig.com', 'github.com'];

const NSFW_RE = /(?<![a-z0-9])(nsfw|lewd|nudes?|nudity|naked|topless|hentai|porn\w*|erotic\w*|ecchi|futanari|fetish|nipples?|boobs?|bikini|lingerie|thong|sexy|r18|xxx|18\+)(?![a-z0-9])/i;
const ANIME_RE = /(?<![a-z0-9])(anime|manga|waifu|loli(?:ta)?|kawaii|uwu|chibi|vtuber|hololive|nijisanji|hatsune|miku|genshin|honkai|naruto|sasuke|goku|dragon\s?ball|one\s?piece|jujutsu|gojo|demon\s?slayer|nezuko|evangelion|zero\s?two|cat\s?girl|neko|senpai|otaku|weeb|touhou|azur\s?lane|sailor\s?moon|bocchi|frieren|makima|chainsaw\s?man|spy\s?x\s?family|attack\s?on\s?titan|jojo)(?![a-z0-9])/i;
// Явные признаки игрового преимущества (читы, миникарта, радар…). Проверяются только по названию.
const QOL_STRONG_RE = /(?<![a-z0-9])(qol|quality\s?of\s?life|minimap|mini-map|radar|crosshair|no\s?fog|fullbright|wallhack|esp|aimbot|trigger\s?bot|macros?|autohotkey|ahk|cheats?|damage\s?numbers?|sound\s?cues?|auto[\s_-]?(imbue|parry|heal|aim|cast|abilit(y|ies)|buy|upgrade|melee|dash|dodge|shop|reload|swap|spirit|jump|pick|ult|use|click|fire|shoot|dodge|stack|soul|orb|secure))(?![a-z0-9])/i;
// Слова послабее: имеют смысл только у модов НЕ из косметических категорий (интерфейс, скрипты…)
const QOL_WEAK_RE = /(?<![a-z0-9])(hud|ui|interface|fov|gameplay|script|overlay|cooldown|timer|tracker|footsteps?)(?![a-z0-9])/i;
// Рескины / реколоры: меняют только внешний вид. Для них плашку «QoL» не показываем,
// пока в названии нет явного чит-признака (QOL_STRONG_RE).
const RESKIN_CATS = ['skin', 'model', 'texture', 'recolor', 'recolour', 'reskin', 'retexture', 'costume', 'outfit', 'cosmetic', 'palette', 'particle', 'effect', 'icon', 'portrait', 'wallpaper', 'loading'];
const RESKIN_NAME_RE = /(?<![a-z0-9])(re-?skins?|skins?|re-?colou?rs?|re-?textures?|retex|models?|outfits?|costumes?|palette|colou?r\s?swap|colorway)(?![a-z0-9])/i;
// Остальные косметические категории (звук и т.п.): без «неизвестная категория = QoL», но название проверяем
const COSMETIC_CATS = ['sound', 'music', 'voice', 'sfx', 'audio', 'animation'];
const hasAny = (name, words) => words.some((w) => name.includes(w));

async function gbGet(path, params = {}, ttl = 300) {
  const qs = Object.entries(params).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  const data = await fetchUrl(GB + path + (qs ? '?' + qs : ''), ttl);
  if (data && !Array.isArray(data) && data._sErrorCode) throw new Error(data._sErrorMessage || data._sErrorCode);
  return data;
}

function imgUrl(im, size) {
  const base = (im._sBaseUrl || 'https://images.gamebanana.com/img/ss/mods').replace(/\/+$/, '');
  const f = im[size] || im._sFile530 || im._sFile220 || im._sFile;
  return f ? `${base}/${f}` : '';
}

const ftext = (r, root) => `${r._sName || ''} ${(root || {})._sName || ''}`;

// names: названия категорий (корневая и вложенная); text — название мода; extra — описание (только для детальной карточки)
function isQol(text, catName = '', extra = '', subName = '') {
  const cats = [catName, subName].map((c) => (c || '').toLowerCase()).filter(Boolean);
  const reskin = cats.some((c) => hasAny(c, RESKIN_CATS)) || RESKIN_NAME_RE.test(text);
  if (QOL_STRONG_RE.test(text)) return true;
  if (reskin) return false; // косметика: описание и слабые слова не считаем
  if (extra && QOL_STRONG_RE.test(extra.slice(0, 600)) && !cats.some((c) => hasAny(c, COSMETIC_CATS))) return true;
  if (QOL_WEAK_RE.test(text)) return true;
  if (!cats.length || cats.some((c) => hasAny(c, COSMETIC_CATS))) return false;
  return true; // неизвестная некосметическая категория (интерфейс, скрипты, «прочее»)
}

function card(r) {
  const sub = r._aSubmitter || {};
  const root = r._aRootCategory || r._aCategory || {};
  const imgs = (r._aPreviewMedia || {})._aImages || [];
  return {
    id: r._idRow,
    name: r._sName || '?',
    url: r._sProfileUrl || '',
    image: imgs.length ? imgUrl(imgs[0], '_sFile530') : '',
    author: sub._sName || '',
    category: root._sName || '',
    category_id: root._idRow,
    cat_ids: [root._idRow, (r._aCategory || {})._idRow].filter(Boolean),
    likes: r._nLikeCount || 0,
    views: r._nViewCount || 0,
    added: r._tsDateAdded || 0,
    modified: r._tsDateModified || 0,
    nsfw: ['warn', 'hide'].includes(r._sInitialVisibility) || Boolean(r._bHasContentRatings) || NSFW_RE.test(ftext(r, root)),
    anime: ANIME_RE.test(ftext(r, root)),
    qol: isQol(ftext(r, root), root._sName || '', '', (r._aCategory || {})._sName || ''),
  };
}

// Виртуальная категория «Recolor»: обычные реколоры героев (без 18+ и аниме), ищем по слову recolor
const RECOLOR_RE = /re-?colou?r|colou?r\s?swap|colorway|palette\s?swap/i;
const RECOLOR_SKIP_CATS = /(^|[^a-z])(ui|hud|sounds?|music|maps?|scripts?)([^a-z]|$)/i;

async function list({ page = 1, q = '', sort = 'default', cat = 0, nsfw = false, anime = false, per = 24, recolor = false }) {
  page = Math.max(1, page);
  q = q.trim();
  if (recolor) { nsfw = false; anime = false; q = (q + ' recolor').trim(); cat = 0; }
  const search = q.length >= 2;
  let sortedByApi = false;
  let data = null;
  if (search) {
    data = await gbGet('/Util/Search/Results',
      { _sSearchString: q, _idGameRow: GB_GAME, _sModelName: 'Mod', _nPage: page, _nPerpage: per }, 120);
  } else {
    const params = { _nPage: page, _nPerpage: per, '_aFilters[Generic_Game]': GB_GAME };
    if (cat) params['_aFilters[Generic_Category]'] = cat;
    if (GB_SORTS[sort]) {
      try {
        data = await gbGet('/Mod/Index', { ...params, _sSort: GB_SORTS[sort] }, 120);
        sortedByApi = true;
      } catch { data = null; }
    }
    if (data === null) data = await gbGet('/Mod/Index', params, 120);
  }
  const meta = (data && data._aMetadata) || {};
  const items = [];
  let hidden = 0;
  let hiddenAnime = 0;
  for (const r of (data && data._aRecords) || []) {
    if (!r || typeof r !== 'object') continue;
    const g = (r._aGame || {})._idRow;
    if (g && g !== GB_GAME) continue;
    const c = card(r);
    if (search && cat && !c.cat_ids.includes(cat)) continue;
    if (recolor && (!RECOLOR_RE.test(r._sName || '') || RECOLOR_SKIP_CATS.test(c.category))) continue;
    if (c.nsfw && !nsfw) { hidden++; continue; }
    if (c.anime && !anime) { hiddenAnime++; continue; }
    items.push(c);
  }
  const key = { likes: 'likes', views: 'views', new: 'added', updated: 'modified' }[sort];
  if (key && !sortedByApi && !search) items.sort((a, b) => (b[key] || 0) - (a[key] || 0));
  return {
    items, page, per, total: meta._nRecordCount || 0, complete: Boolean(meta._bIsComplete),
    hidden_nsfw: hidden, hidden_anime: hiddenAnime,
  };
}

const catNorm = (rows) => (Array.isArray(rows) ? rows : [])
  .filter((c) => c && c._idRow && c._sName)
  .map((c) => ({ id: c._idRow, name: c._sName, count: c._nItemCount }));

// Корневые категории или подкатегории. Пробуем несколько вариантов запроса.
async function categories(parent = 0) {
  let rootIds = [];
  let attempts;
  if (parent) {
    rootIds = (await categories()).items.map((c) => c.id);
    attempts = ['_idCategoryRow', '_idParentRow'].map(
      (k) => ['/Mod/Categories', { [k]: parent, _sSort: 'a_to_z', _bShowEmpty: 'false' }, null]);
  } else {
    attempts = [
      [`/Game/${GB_GAME}/ProfilePage`, {}, '_aModRootCategories'],
      ['/Mod/Categories', { _idGameRow: GB_GAME, _sSort: 'a_to_z', _bShowEmpty: 'false' }, null],
    ];
  }
  for (const [path, params, key] of attempts) {
    let data;
    try { data = await gbGet(path, params, 3600); } catch { continue; }
    const rows = data && !Array.isArray(data) ? data[key || '_aRecords'] : data;
    const cats = catNorm(rows);
    const ids = cats.map((c) => c.id);
    const sameAsRoot = ids.length === rootIds.length && ids.every((i) => rootIds.includes(i));
    if (parent && (ids.includes(parent) || sameAsRoot)) continue;
    if (cats.length) return { items: cats };
  }
  return { items: [] };
}

async function detail(id) {
  const d = await gbGet(`/Mod/${Math.trunc(id)}/ProfilePage`, {}, 300);
  const g = (d._aGame || {})._idRow;
  if (g && g !== GB_GAME) throw new Error('Этот мод не относится к Deadlock');
  const sub = d._aSubmitter || {};
  const root = d._aRootCategory || d._aCategory || {};
  const images = ((d._aPreviewMedia || {})._aImages || [])
    .map((im) => ({ full: imgUrl(im, '_sFile'), thumb: imgUrl(im, '_sFile220') || imgUrl(im, '_sFile') }))
    .filter((x) => x.full);
  const files = (d._aFiles || []).filter((f) => f && typeof f === 'object').map((f) => ({
    name: f._sFile || 'file', size: f._nFilesize || 0, url: f._sDownloadUrl || '', downloads: f._nDownloadCount || 0,
  }));
  const text = toLines(d._sText || d._sDescription || '').filter(Boolean).join('\n');
  let roster = null;
  try { roster = await loadHeroes(); } catch { /* нет сети: возьмём запасной список имён */ }
  const name = d._sName || '?';
  return {
    hero: hero.detect(name, (d._aCategory || {})._sName || '', roster), kind: hero.kindOf(name, root._sName || ''),
    id, name, url: d._sProfileUrl || '', author: sub._sName || '', category: root._sName || '',
    version: d._sVersion || '', likes: d._nLikeCount || 0, views: d._nViewCount || 0, downloads: d._nDownloadCount || 0,
    added: d._tsDateAdded || 0, modified: d._tsDateModified || 0, text: text.slice(0, 4000), images, files,
    nsfw: NSFW_RE.test(ftext(d, root)), anime: ANIME_RE.test(ftext(d, root)),
    qol: isQol(ftext(d, root), root._sName || '', text.slice(0, 1500), (d._aCategory || {})._sName || ''),
  };
}

async function openExternal(url) {
  const u = new URL(url);
  const host = u.hostname.toLowerCase();
  if (u.protocol !== 'https:' || !OPEN_HOSTS.some((h) => host === h || host.endsWith('.' + h))) {
    throw new Error('адрес не разрешён');
  }
  await net.openUrl(u.href);
}

module.exports = { list, categories, detail, openExternal, isQol };
