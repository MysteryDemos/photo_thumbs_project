'use strict';
(() => {
// ---------- справочники ----------
const GARMENTS = window.SP_GARMENTS, PATTERNS = window.SP_PATTERNS, COLORS = window.SP_COLORS;
const COMBOS = window.SP_COMBOS, SRC = window.SP_SRC, HINTS = window.SP_HINTS, SETS = window.SP_SETS, TPL = window.SP_TEMPLATES;
const GMAP = Object.fromEntries(GARMENTS.map(g => [g.t, g]));
const G = t => GMAP[t] || GMAP['Другое'];
const GROUPS = ['Верх', 'Низ', 'Обувь', 'Аксессуары', 'Прочее'];

const KEY = 'shoot-planner:v1', SEEDED = 'shoot-planner:seeded';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const hex = c => /^#[0-9a-f]{6}$/i.test(c || '') ? c.toLowerCase() : '#888888';
const lum = c => { const n = parseInt(hex(c).slice(1), 16); return (0.299 * (n >> 16) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255; };
const colorName = c => (COLORS.find(([, v]) => v === hex(c)) || [''])[0];
const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20) ? b : c; };
const fmtDate = d => { const t = new Date(d + 'T12:00'); return isNaN(t) ? d : t.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }); };
const PALETTE = ['#151515', '#9cc3ea', '#2f7d4a', '#ffffff', '#d8c3a5', '#c62828', '#6b4fa0', '#f2c230'];

// ---------- картинки (IndexedDB) ----------
let dbp;
const db = () => dbp ??= new Promise((res, rej) => {
  const r = indexedDB.open('shoot-planner', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('img');
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
const tx = async (mode, fn) => {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction('img', mode), q = fn(t.objectStore('img'));
    t.oncomplete = () => res(q && q.result);
    t.onerror = t.onabort = () => rej(t.error);
  });
};
const urls = new Map();
const imgPut = (id, blob) => { const u = urls.get(id); if (u) { URL.revokeObjectURL(u); urls.delete(id); } return tx('readwrite', s => s.put(blob, id)); };
const imgGet = id => tx('readonly', s => s.get(id));
const imgDel = id => { const u = urls.get(id); if (u) { URL.revokeObjectURL(u); urls.delete(id); } return tx('readwrite', s => s.delete(id)).catch(() => {}); };
async function imgURL(id) {
  if (!id) return '';
  if (urls.has(id)) return urls.get(id);
  const b = await imgGet(id).catch(() => null);
  if (!b) return '';
  const u = URL.createObjectURL(b);
  urls.set(id, u);
  return u;
}
const isrc = id => urls.has(id) ? ` src="${urls.get(id)}"` : '';
function hydrate() {
  $$('img[data-img]').forEach(async el => {
    if (el.getAttribute('src')) return;
    const u = await imgURL(el.dataset.img);
    if (u && el.isConnected) el.src = u;
  });
}
async function shrink(file, max = 1400) {
  let src;
  try { src = await createImageBitmap(file); }
  catch { src = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); }); }
  const w = src.width || src.naturalWidth, hh = src.height || src.naturalHeight, k = Math.min(1, max / Math.max(w, hh));
  const c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(hh * k);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return new Promise(res => c.toBlob(b => res(b || file), 'image/jpeg', 0.85));
}
const blobToURL = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
const urlToBlob = async u => (await fetch(u)).blob();

// ---------- проекты (localStorage) ----------
const arr = a => Array.isArray(a) ? a : [];
function normItem(i) {
  // старый формат: {text, kind}
  const type = GMAP[i.type] ? i.type : 'Другое';
  return {
    id: i.id || uid(), type, name: String(i.name ?? (i.type ? '' : i.text) ?? ''),
    color: hex(i.color || '#151515'), pattern: PATTERNS.includes(i.pattern) ? i.pattern : 'Однотонный',
    note: String(i.note ?? ''), ok: !!i.ok
  };
}
function normalize(p) {
  p = p && typeof p === 'object' ? p : {};
  const chk = x => ({ id: x.id || uid(), text: String(x.text ?? x ?? ''), ok: !!x.ok });
  return {
    id: p.id || uid(), title: String(p.title || 'Без названия'), who: String(p.who || ''), date: String(p.date || ''), tip: String(p.tip || ''),
    seed: p.seed || '', created: p.created || Date.now(), updated: p.updated || Date.now(),
    looks: arr(p.looks).map(l => ({ id: l.id || uid(), name: String(l.name ?? ''), note: String(l.note ?? ''), items: arr(l.items).map(normItem) })),
    shots: arr(p.shots).map(s => ({
      id: s.id || uid(), look: String(s.look || ''), title: String(s.title ?? ''), note: String(s.note ?? ''), img: String(s.img || ''),
      src: SRC[s.src] ? s.src : 'draft', link: String(s.link ?? ''), done: !!s.done
    })),
    prep: arr(p.prep).map(x => chk(typeof x === 'string' ? { text: x } : x)),
    after: arr(p.after).map(x => chk(typeof x === 'string' ? { text: x } : x)),
    pos: { look: String(p.pos?.look || ''), i: +p.pos?.i || 0 }
  };
}
let projects = [];
try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); if (Array.isArray(v)) projects = v.map(normalize); } catch {}
let saveT;
function save(now) {
  clearTimeout(saveT);
  const w = () => { try { localStorage.setItem(KEY, JSON.stringify(projects)); } catch { toast('Не получилось сохранить: память браузера заполнена'); } };
  if (now) w(); else saveT = setTimeout(w, 200);
}
addEventListener('pagehide', () => save(true));
const touch = p => { if (p) p.updated = Date.now(); };

function fromTemplate(key, f) {
  const t = TPL[key] || TPL.blank;
  return normalize({
    title: (f.title || '').trim() || t.name, who: f.who, date: f.date, tip: t.tip,
    looks: t.looks.map(l => ({ ...l, items: l.items.map(i => ({ ...i })) })),
    prep: t.prep.map(text => ({ text })), after: t.after.map(text => ({ text }))
  });
}
function cloneIds(src) {
  const p = JSON.parse(JSON.stringify(src)), map = {}, lm = {};
  p.id = uid();
  p.looks.forEach(l => { const n = uid(); lm[l.id] = n; l.id = n; l.items.forEach(i => { i.id = uid(); }); });
  p.shots.forEach(s => { s.id = uid(); s.look = lm[s.look] || ''; if (s.img) { const n = uid(); map[s.img] = n; s.img = n; } });
  p.prep.forEach(x => { x.id = uid(); });
  p.after.forEach(x => { x.id = uid(); });
  p.pos = { look: lm[p.pos.look] || '', i: 0 };
  p.seed = '';
  p.created = p.updated = Date.now();
  return { p, map };
}

// ---------- образы: названия, цвета, картинка ----------
const tops = l => l.items.filter(i => G(i.type).g === 'Верх');
const itemShort = it => it.name.trim() || it.type;
function itemLabel(it) {
  if (it.name.trim()) return it.name.trim();
  const c = colorName(it.color);
  return [it.type, c && c.toLowerCase(), it.pattern !== 'Однотонный' && it.pattern.toLowerCase()].filter(Boolean).join(', ');
}
const lookName = l => (l && l.name.trim()) || (l && tops(l).map(itemShort).join(' + ')) || (l && l.items.map(itemShort).join(' + ')) || 'Образ без вещей';
function swatch(it) {
  const C = hex(it.color), L = lum(C) > 0.55 ? '0,0,0' : '255,255,255';
  switch (it.pattern) {
    case 'Клетка': return `repeating-linear-gradient(0deg,rgba(${L},.3) 0 3px,transparent 3px 7px),repeating-linear-gradient(90deg,rgba(${L},.3) 0 3px,transparent 3px 7px),${C}`;
    case 'Полоска': return `repeating-linear-gradient(0deg,rgba(${L},.4) 0 2px,transparent 2px 5px),${C}`;
    case 'Деним': return `repeating-linear-gradient(45deg,rgba(${L},.22) 0 1px,transparent 1px 3px),${C}`;
    case 'Меланж': return `radial-gradient(rgba(${L},.25) 1px,transparent 1.5px) 0 0/4px 4px,${C}`;
    default: return C;
  }
}
const lookSwatch = l => { const t = tops(l); const it = t[t.length - 1] || l?.items[0]; return it ? swatch(it) : 'transparent'; };
const sw = l => `<span class="sw" style="background:${l ? lookSwatch(l) : 'transparent'}"></span>`;

// силуэты верха, viewBox 0 0 120 120
const P = {
  tee: 'M46 24 Q60 34 74 24 L90 29 L106 46 L95 57 L86 51 L86 108 L34 108 L34 51 L25 57 L14 46 L30 29 Z',
  long: 'M46 24 Q60 34 74 24 L90 29 L101 52 L108 100 L96 103 L86 60 L86 108 L34 108 L34 60 L24 103 L12 100 L19 52 L30 29 Z',
  tank: 'M47 24 Q60 40 73 24 L78 25 L84 46 L86 108 L34 108 L36 46 L42 25 Z',
  vest: 'M46 24 L38 27 L34 48 L34 108 L86 108 L86 48 L82 27 L74 24 Z'
};
const CUT = 'M53 20 L67 20 L73 112 L47 112 Z';
const ST = 'stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"';
function paint(it, pid, def) {
  const C = hex(it.color), L = lum(C) > 0.55 ? '#000' : '#fff';
  const pat = (w, inner) => { def(`<pattern id="${pid}" patternUnits="userSpaceOnUse" width="${w}" height="${w}"><rect width="${w}" height="${w}" fill="${C}"/>${inner}</pattern>`); return `url(#${pid})`; };
  switch (it.pattern) {
    case 'Клетка': return pat(10, `<rect width="10" height="4" fill="${L}" opacity=".3"/><rect width="4" height="10" fill="${L}" opacity=".3"/>`);
    case 'Полоска': return pat(6, `<rect width="6" height="2" fill="${L}" opacity=".4"/>`);
    case 'Деним': return pat(4, `<path d="M0 4L4 0" stroke="${L}" stroke-width=".7" opacity=".3"/>`);
    case 'Меланж': return pat(6, `<circle cx="1" cy="1" r=".6" fill="${L}" opacity=".3"/><circle cx="4" cy="3" r=".5" fill="${L}" opacity=".3"/><circle cx="2" cy="5" r=".5" fill="${L}" opacity=".3"/>`);
    default: return C;
  }
}
function garment(it, fill, open) {
  const g = G(it.type), C = hex(it.color), L = lum(C) > 0.55 ? '#000' : '#fff';
  const body = d => `<path d="${d}" fill="${fill}" ${ST}/>`;
  const line = d => `<path d="${d}" fill="none" ${ST} opacity=".7"/>`;
  const collar = `<path d="M46 24 L60 29 L52 37 Z M74 24 L60 29 L68 37 Z" fill="${fill}" ${ST}/>`;
  const buttons = open ? '' : line('M60 30 L60 108') + [44, 60, 76, 92].map(y => `<circle cx="63" cy="${y}" r="1.3" fill="currentColor"/>`).join('');
  const mark = it.pattern === 'Логотип' ? `<circle cx="73" cy="45" r="3.5" fill="${L}" opacity=".75"/>`
    : it.pattern === 'Принт' ? `<rect x="46" y="44" width="28" height="22" rx="2" fill="${L}" opacity=".6"/>` : '';
  switch (g.shape) {
    case 'tee': return body(P.tee) + mark;
    case 'long': return body(P.long) + mark;
    case 'tank': return body(P.tank) + mark;
    case 'polo': return body(P.tee) + collar + line('M60 30 L60 44') + mark;
    case 'turtle': return body(P.long) + `<rect x="50" y="13" width="20" height="15" rx="3" fill="${fill}" ${ST}/>` + mark;
    case 'shirt': return body(P.long) + collar + buttons + mark;
    case 'shirtS': return body(P.tee) + collar + buttons + mark;
    case 'hoodie': return `<path d="M41 28 Q60 2 79 28 Z" fill="${fill}" ${ST}/>` + body(P.long)
      + (open ? '' : line('M44 84 L76 84 L81 102 L39 102 Z') + line('M56 31 L55 47 M64 31 L65 47'))
      + (g.open && !open ? line('M60 30 L60 108') : '') + mark;
    case 'sweater': return body(P.long) + line('M47 25 Q60 37 73 25') + line('M34 101 L86 101') + line('M13 94 L25 97 M107 94 L95 97') + mark;
    case 'vest': return body(P.vest) + line('M46 24 L60 62 L74 24') + mark;
    case 'blazer': return body(P.long) + line('M46 24 L54 54 L60 64 M74 24 L66 54 L60 64') + mark;
    default: return body(P.tee);
  }
}
function figure(l, pre) {
  const t = tops(l);
  let defs = '', out = '';
  t.forEach((it, k) => {
    const pid = `${pre}-${it.id}`, fill = paint(it, `p-${pid}`, d => { defs += d; });
    const open = !!G(it.type).open && k > 0;
    let mask = '';
    if (open) { defs += `<mask id="m-${pid}"><rect width="120" height="120" fill="#fff"/><path d="${CUT}" fill="#000"/></mask>`; mask = ` mask="url(#m-${pid})"`; }
    out += `<g${mask}>${garment(it, fill, open)}</g>`;
  });
  if (!t.length) out = `<path d="${P.tee}" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="3 3" opacity=".45"/>`;
  return `<svg class="fig" viewBox="0 0 120 120" aria-hidden="true"><defs>${defs}</defs>${out}</svg>`;
}
const chips = items => items.map(it => `<span class="chip"><i style="background:${swatch(it)}"></i>${h(itemLabel(it))}</span>`).join('');

// ---------- группы кадров ----------
const lookOf = (p, s) => p.looks.some(l => l.id === s.look) ? s.look : '';
const shotsOf = (p, id) => p.shots.filter(s => lookOf(p, s) === id);
function groups(p) {
  const g = p.looks.map(l => ({ id: l.id, name: lookName(l), look: l }));
  if (p.shots.some(s => lookOf(p, s) === '')) g.push({ id: '', name: 'Без образа', look: null });
  return g;
}
const newShot = (look, extra) => ({ id: uid(), look: look || '', title: '', note: '', img: '', src: 'draft', link: '', done: false, ...extra });
const move = (a, i, d) => { const j = i + d; if (i < 0 || j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; };
function moveShot(p, id, dir) {
  const s = p.shots.find(x => x.id === id), g = lookOf(p, s);
  const same = p.shots.map((x, i) => [x, i]).filter(([x]) => lookOf(p, x) === g);
  const k = same.findIndex(([x]) => x.id === id), o = same[k + dir];
  if (!o) return;
  const i = same[k][1], j = o[1];
  [p.shots[i], p.shots[j]] = [p.shots[j], p.shots[i]];
}
const stats = p => ({ done: p.shots.filter(s => s.done).length, total: p.shots.length });

// ---------- роутинг и отрисовка ----------
const TABS = [{ k: 'looks', n: 'Образы' }, { k: 'shots', n: 'Кадры' }, { k: 'prep', n: 'Сборы' }, { k: 'shoot', n: 'Съёмка' }, { k: 'after', n: 'После' }];
let R = { view: 'home' }, focusSel = null, seeds = [];
function route() {
  const m = location.hash.match(/^#\/p\/([^/]+)(?:\/(\w+))?/);
  const p = m && projects.find(x => x.id === m[1]);
  if (!p) return { view: 'home' };
  const tab = TABS.some(t => t.k === m[2]) ? m[2] : (p.shots.length ? 'shoot' : 'looks');
  return { view: 'project', p, tab };
}
function render() {
  R = route();
  document.body.dataset.view = R.view;
  document.body.dataset.tab = R.tab || '';
  $('#app').innerHTML = R.view === 'home' ? homeHTML() : projectHTML(R.p, R.tab);
  document.title = R.view === 'home' ? 'Съёмка — план образов и кадров' : `${R.p.title} · Съёмка`;
  $$('textarea').forEach(autosize);
  hydrate();
  if (focusSel) { const f = $(focusSel); if (f) { f.focus(); f.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' }); } focusSel = null; }
  wake(R.view === 'project' && R.tab === 'shoot');
}
addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
function autosize(t) { t.style.height = 'auto'; t.style.height = (t.scrollHeight + 2) + 'px'; }

const canShare = (() => { try { return !!(navigator.canShare && navigator.canShare({ files: [new File(['{}'], 'x.json', { type: 'application/json' })] })); } catch { return false; } })();

// --- главная ---
function homeHTML() {
  const list = [...projects].sort((a, b) => b.updated - a.updated);
  const missing = seeds.filter(s => !projects.some(p => p.seed === s.file));
  return `
<header class="band top"><div class="wrap">
  <h1>Съёмка</h1>
  <p class="lead">Пайплайн съёмки: собери образы (что надеть), привяжи к ним кадры (свои черновики обложек или чужие референсы), проверь сборы. На съёмке телефон показывает референс, а ты жмёшь «Снято».</p>
</div></header>
<main class="band"><div class="wrap">
  <section>
    <div class="row-h"><h2>Проекты</h2><label class="btn sm ghost file">Импорт файла<input class="vh" type="file" accept=".json,application/json" data-act="import"></label></div>
    ${list.length ? `<ul class="plist">${list.map(projCard).join('')}</ul>` : `<p class="mut empty">Пока пусто. Создай проект ниже или импортируй файл.</p>`}
    ${missing.length ? `<div class="seeds"><p class="mut small">Готовые проекты из репозитория:</p>${missing.map(s => `<button class="btn sm" data-act="add-seed" data-file="${h(s.file)}">+ ${h(s.title)}</button>`).join('')}</div>` : ''}
  </section>
  <section class="card new">
    <h2>Новый проект</h2>
    <form id="new">
      <div class="grid2">
        <label class="fld"><span>Название</span><input name="title" placeholder="Например, обложки, январь" autocomplete="off"></label>
        <label class="fld"><span>Для кого</span><input name="who" placeholder="Я, клиент или канал" autocomplete="off"></label>
        <label class="fld"><span>Дата съёмки</span><input name="date" type="date"></label>
        <label class="fld"><span>Шаблон</span><select name="tpl">${Object.entries(TPL).map(([k, t]) => `<option value="${k}">${h(t.name)}</option>`).join('')}</select></label>
      </div>
      <p class="mut small" id="tplhint">${h(Object.values(TPL)[0].hint)}</p>
      <button class="btn red" type="submit">Создать проект</button>
    </form>
  </section>
  <section class="note">
    <h3>Где хранятся данные</h3>
    <p>В этом браузере на этом устройстве, на сервер ничего не уходит. Перенести проект на телефон или отдать человеку: «Экспорт» → отправь файл (AirDrop, Telegram) → открой этот сайт там → «Импорт файла».</p>
    <p class="small"><a href="old/">Старая шпаргалка «Съёмка эмоций»</a> лежит здесь же как запасной вариант.</p>
  </section>
</div></main>`;
}
function projCard(p) {
  const s = stats(p);
  const meta = [p.who, p.date && fmtDate(p.date), `${p.looks.length} ${plural(p.looks.length, 'образ', 'образа', 'образов')}`, `${s.total} ${plural(s.total, 'кадр', 'кадра', 'кадров')}`].filter(Boolean).join(' · ');
  return `<li class="pcard">
    <a class="pmain" href="#/p/${p.id}">
      <span class="pt"><b>${h(p.title)}</b><span class="pls">${p.looks.map(l => sw(l)).join('')}</span></span>
      <span class="mut small">${h(meta)}</span>
      <span class="bar"><i style="width:${s.total ? s.done / s.total * 100 : 0}%"></i></span>
      <span class="small">Снято ${s.done} из ${s.total}</span>
    </a>
    <div class="pact">
      <button class="btn sm" data-act="export" data-id="${p.id}">Экспорт</button>
      ${canShare ? `<button class="btn sm" data-act="share" data-id="${p.id}">Отправить</button>` : ''}
      <button class="btn sm" data-act="dup" data-id="${p.id}" title="Копия с теми же образами и кадрами, без отметок">Копия</button>
      <button class="btn sm warn" data-act="del-project" data-id="${p.id}" data-confirm>Удалить</button>
    </div>
  </li>`;
}

// --- проект ---
function projectHTML(p, tab) {
  const s = stats(p), items = p.looks.flatMap(l => l.items);
  const chk = a => a.length ? `${a.filter(x => x.ok).length}/${a.length}` : '';
  const badge = { looks: p.looks.length || '', shots: s.total || '', prep: chk([...p.prep, ...items]), shoot: s.total ? `${s.done}/${s.total}` : '', after: chk(p.after) };
  const view = { looks: looksHTML, shots: shotsHTML, prep: prepHTML, shoot: shootHTML, after: afterHTML }[tab](p);
  return `
<header class="band top proj"><div class="wrap">
  <a class="back" href="#/">← Все проекты</a>
  <h1>${h(p.title)}</h1>
  ${p.who || p.date ? `<p class="mut">${h([p.who, p.date && fmtDate(p.date)].filter(Boolean).join(' · '))}</p>` : ''}
</div></header>
<nav class="tabs" aria-label="Этапы"><div class="wrap">${TABS.map((t, i) => `<a href="#/p/${p.id}/${t.k}" class="tab${t.k === tab ? ' cur' : ''}"${t.k === tab ? ' aria-current="page"' : ''}><span class="n">${i + 1}</span>${t.n}${badge[t.k] !== '' ? `<small>${badge[t.k]}</small>` : ''}</a>`).join('')}</div></nav>
<main>${view}</main>`;
}
const fld = (scope, id, f, label, val, ph = '', type = 'text') =>
  `<label class="fld"><span>${label}</span><input type="${type}" data-scope="${scope}" data-id="${id}" data-f="${f}" value="${h(val)}" placeholder="${h(ph)}" autocomplete="off"></label>`;

// 1. Образы — конструктор одежды
function looksHTML(p) {
  return `<div class="band"><div class="wrap">
  <details class="card about"${p.looks.length ? '' : ' open'}>
    <summary>О проекте</summary>
    <div class="grid2">
      ${fld('project', p.id, 'title', 'Название', p.title)}
      ${fld('project', p.id, 'who', 'Для кого', p.who, 'Я, клиент или канал')}
      ${fld('project', p.id, 'date', 'Дата съёмки', p.date, '', 'date')}
      ${fld('project', p.id, 'tip', 'Главная подсказка на съёмке', p.tip, 'Например: повторяй позу и утрируй вдвое')}
    </div>
  </details>
  <p class="lead2">Образ — всё, что надето за один раз. Собери его из вещей: тип, цвет, узор. Вещи сверху списка ближе к телу, следующие надеваются поверх (футболка, потом рубашка).</p>
  ${p.looks.map((l, i) => lookCard(p, l, i)).join('')}
  <button class="btn red big" data-act="add-look">+ Образ</button>
</div></div>`;
}
function lookCard(p, l, i) {
  const n = shotsOf(p, l.id).length, ok = l.items.filter(x => x.ok).length;
  const other = l.items.filter(it => G(it.type).g !== 'Верх');
  return `<section class="card look" id="look-${l.id}">
    <div class="lhead">
      <div class="figbox">${figure(l, 'c' + i)}${other.length ? `<div class="chips">${chips(other)}</div>` : ''}</div>
      <div class="lmain">
        <div class="lname-row"><span class="num">${i + 1}</span><input class="lname" data-scope="look" data-id="${l.id}" data-f="name" value="${h(l.name)}" placeholder="${h(lookName({ ...l, name: '' }))}" aria-label="Название образа"></div>
        <textarea rows="2" data-scope="look" data-id="${l.id}" data-f="note" placeholder="Заметка: как надеть, где снимать, что убрать в Photoshop">${h(l.note)}</textarea>
      </div>
      <div class="combos" aria-label="Добавить вещи">${COMBOS.map((c, k) => `<button class="chipbtn" data-act="combo" data-id="${l.id}" data-k="${k}">+ ${h(c.join(' + '))}</button>`).join('')}
          <select class="chipsel" data-act-sel="add-type" data-id="${l.id}" aria-label="Добавить другую вещь"><option value="">+ Другая вещь…</option>${GROUPS.map(g => `<optgroup label="${g}">${GARMENTS.filter(x => x.g === g).map(x => `<option>${h(x.t)}</option>`).join('')}</optgroup>`).join('')}</select>
      </div>
    </div>
    ${l.items.length ? `<ul class="items">${l.items.map((it, k) => itemRow(l, it, k)).join('')}</ul>` : '<p class="mut small">Вещей пока нет: нажми кнопку выше.</p>'}
    <div class="lfoot">
      <span class="mut small">Собрано ${ok} из ${l.items.length} · <a href="#/p/${p.id}/shots">${n} ${plural(n, 'кадр', 'кадра', 'кадров')}</a></span>
      <span class="sp"></span>
      <button class="btn sm icon" data-act="up-look" data-id="${l.id}" aria-label="Образ выше"${i ? '' : ' disabled'}>↑</button>
      <button class="btn sm icon" data-act="down-look" data-id="${l.id}" aria-label="Образ ниже"${i < p.looks.length - 1 ? '' : ' disabled'}>↓</button>
      <button class="btn sm" data-act="dup-look" data-id="${l.id}">Дублировать</button>
      <button class="btn sm warn" data-act="del-look" data-id="${l.id}" data-confirm>Удалить образ</button>
    </div>
  </section>`;
}
function itemRow(l, it, k) {
  const named = colorName(it.color);
  return `<li class="item${it.ok ? ' ok' : ''}">
    <input type="checkbox" class="ok" data-scope="item" data-id="${it.id}" data-f="ok"${it.ok ? ' checked' : ''} aria-label="Собрано" title="Собрано">
    <select class="itype" data-scope="item" data-id="${it.id}" data-f="type" aria-label="Вещь">${GROUPS.map(g => `<optgroup label="${g}">${GARMENTS.filter(x => x.g === g).map(x => `<option${x.t === it.type ? ' selected' : ''}>${h(x.t)}</option>`).join('')}</optgroup>`).join('')}</select>
    <span class="colorpick">
      <label class="cbox" style="background:${swatch(it)}" title="Свой цвет"><input class="vh" type="color" value="${hex(it.color)}" data-scope="item" data-id="${it.id}" data-f="color" aria-label="Свой цвет"></label>
      <select data-scope="item" data-id="${it.id}" data-f="color" aria-label="Цвет">${named ? '' : `<option value="${hex(it.color)}" selected>Свой цвет</option>`}${COLORS.map(([n, v]) => `<option value="${v}"${v === hex(it.color) ? ' selected' : ''}>${n}</option>`).join('')}</select>
    </span>
    <select data-scope="item" data-id="${it.id}" data-f="pattern" aria-label="Узор">${PATTERNS.map(x => `<option${x === it.pattern ? ' selected' : ''}>${x}</option>`).join('')}</select>
    <input class="inote" data-scope="item" data-id="${it.id}" data-f="note" value="${h(it.note)}" placeholder="Детали: рукав, логотип, марка" aria-label="Детали">
    <span class="iact">
      <button class="x" data-act="up-item" data-id="${it.id}" aria-label="Ближе к телу"${k ? '' : ' disabled'}>↑</button>
      <button class="x" data-act="down-item" data-id="${it.id}" aria-label="Дальше от тела"${k < l.items.length - 1 ? '' : ' disabled'}>↓</button>
      <button class="x" data-act="del-item" data-id="${it.id}" aria-label="Удалить вещь">✕</button>
    </span>
  </li>`;
}

// 2. Кадры
function shotsHTML(p) {
  const g = groups(p);
  const opts = sel => `<option value="">Без образа</option>` + p.looks.map(l => `<option value="${l.id}"${l.id === sel ? ' selected' : ''}>${h(lookName(l))}</option>`).join('');
  const list = g.length ? g : [{ id: '', name: 'Без образа', look: null }];
  return `<div class="band"><div class="wrap">
  <p class="lead2">Кадр — один снимок, который нужно получить: картинка-референс, эмоция или ракурс, подпись. Референс — твой черновик обложки, чужая обложка или пример позы. Картинки хранятся только на этом устройстве.</p>
  ${p.looks.length ? '' : `<p class="warnbox">Образов пока нет. Добавь их на шаге «<a href="#/p/${p.id}/looks">Образы</a>» или снимай всё в одном.</p>`}
  <datalist id="hints">${HINTS.map(x => `<option value="${h(x)}">`).join('')}</datalist>
  ${list.map(gr => {
    const sh = shotsOf(p, gr.id);
    return `<section class="group">
      <h2 class="gh">${gr.look ? sw(gr.look) : ''}${h(gr.name)} <small class="mut">${sh.length}</small></h2>
      ${sh.length ? `<ul class="shots">${sh.map((s, i) => shotRow(p, s, i, sh.length, opts)).join('')}</ul>` : ''}
      <div class="gadd">
        <label class="btn sm red file">+ Мои черновики<input class="vh" type="file" accept="image/*" multiple data-act="upload" data-look="${gr.id}" data-src="draft"></label>
        <label class="btn sm file">+ Чужие обложки<input class="vh" type="file" accept="image/*" multiple data-act="upload" data-look="${gr.id}" data-src="ref"></label>
        <button class="btn sm" data-act="add-shot" data-look="${gr.id}">+ Кадр без картинки</button>
        <span class="setadd"><select aria-label="Набор кадров" data-setsel="${gr.id}">${Object.entries(SETS).map(([k, s]) => `<option value="${k}">${h(s.name)}</option>`).join('')}</select><button class="btn sm" data-act="add-set" data-look="${gr.id}">+ Набор</button></span>
      </div>
    </section>`;
  }).join('')}
</div></div>`;
}
function shotRow(p, s, i, n, opts) {
  return `<li class="shot${s.done ? ' ok' : ''}" id="shot-${s.id}">
    <label class="ph${s.img ? '' : ' none'}" title="${s.img ? 'Заменить картинку' : 'Добавить картинку'}">
      ${s.img ? `<img data-img="${s.img}"${isrc(s.img)} alt="">` : '<span>+ картинка</span>'}
      <span class="srcb src-${s.src}">${h(SRC[s.src])}</span>
      <input class="vh" type="file" accept="image/*" data-act="shot-img" data-id="${s.id}">
    </label>
    <div class="sf">
      <input class="stitle" list="hints" data-scope="shot" data-id="${s.id}" data-f="title" value="${h(s.title)}" placeholder="Эмоция, поза или ракурс" aria-label="Эмоция, поза или ракурс">
      <input data-scope="shot" data-id="${s.id}" data-f="note" value="${h(s.note)}" placeholder="Подпись: для какой обложки или поста" aria-label="Подпись">
      ${s.src === 'ref' ? `<input type="url" data-scope="shot" data-id="${s.id}" data-f="link" value="${h(s.link)}" placeholder="Ссылка на видео с этой обложкой" aria-label="Ссылка на видео">` : ''}
      <div class="srow">
        <select data-scope="shot" data-id="${s.id}" data-f="look" aria-label="Образ">${opts(lookOf(p, s))}</select>
        <select data-scope="shot" data-id="${s.id}" data-f="src" aria-label="Откуда референс">${Object.entries(SRC).map(([k, v]) => `<option value="${k}"${k === s.src ? ' selected' : ''}>${v}</option>`).join('')}</select>
        <label class="chk"><input type="checkbox" data-scope="shot" data-id="${s.id}" data-f="done"${s.done ? ' checked' : ''}> Снято</label>
        <span class="sp"></span>
        <button class="btn sm icon" data-act="up-shot" data-id="${s.id}" aria-label="Кадр выше"${i ? '' : ' disabled'}>↑</button>
        <button class="btn sm icon" data-act="down-shot" data-id="${s.id}" aria-label="Кадр ниже"${i < n - 1 ? '' : ' disabled'}>↓</button>
        ${s.img ? `<button class="btn sm" data-act="clear-img" data-id="${s.id}" data-confirm>Убрать картинку</button>` : ''}
        <button class="btn sm warn" data-act="del-shot" data-id="${s.id}" data-confirm>Удалить</button>
      </div>
    </div>
  </li>`;
}

// 3. Сборы
function prepHTML(p) {
  const items = p.looks.flatMap(l => l.items), ok = items.filter(x => x.ok).length;
  return `<div class="band"><div class="wrap two">
    <section>${checklist(p, 'prep', 'Перед съёмкой', 'Свет, фон, камера: всё, что проверить до первого кадра.')}</section>
    <section>
      <h2>Что взять и надеть <small class="mut">${ok}/${items.length}</small></h2>
      <p class="mut">Список собирается из образов. Отмечай, что уже лежит в сумке или висит наготове.</p>
      ${p.looks.length ? p.looks.map(l => `<h3 class="gh">${sw(l)}${h(lookName(l))}</h3>
        <ul class="chk-list">${l.items.length ? l.items.map(it => `<li class="${it.ok ? 'ok' : ''}"><label class="chk"><input type="checkbox" data-scope="item" data-id="${it.id}" data-f="ok"${it.ok ? ' checked' : ''}><i class="dot" style="background:${swatch(it)}"></i><span>${h(itemLabel(it))}${it.note ? ` <em class="mut">${h(it.note)}</em>` : ''}</span></label></li>`).join('') : `<li class="mut">Вещей нет. <a href="#/p/${p.id}/looks">Добавить</a></li>`}</ul>`).join('') : `<p class="mut">Образов пока нет. <a href="#/p/${p.id}/looks">Добавить образ</a></p>`}
    </section>
  </div></div>`;
}
function checklist(p, key, title, sub) {
  const a = p[key];
  return `<h2>${title} <small class="mut">${a.filter(x => x.ok).length}/${a.length}</small></h2>
  ${sub ? `<p class="mut">${sub}</p>` : ''}
  <ul class="chk-list edit">${a.map(x => `<li class="${x.ok ? 'ok' : ''}"><input type="checkbox" data-scope="${key}" data-id="${x.id}" data-f="ok"${x.ok ? ' checked' : ''} aria-label="Готово"><textarea rows="1" data-scope="${key}" data-id="${x.id}" data-f="text" aria-label="Пункт" placeholder="Новый пункт">${h(x.text)}</textarea><button class="x" data-act="del-check" data-scope="${key}" data-id="${x.id}" aria-label="Удалить пункт">✕</button></li>`).join('')}</ul>
  <div class="btns"><button class="btn sm" data-act="add-check" data-scope="${key}">+ Пункт</button>
  ${a.some(x => x.ok) ? `<button class="btn sm ghost" data-act="uncheck" data-scope="${key}">Снять все отметки</button>` : ''}</div>`;
}

// 4. Съёмка
function shootHTML(p) {
  if (!p.shots.length) return `<div class="band"><div class="wrap"><p class="empty">Кадров пока нет. Добавь их на шаге «<a href="#/p/${p.id}/shots">Кадры</a>».</p></div></div>`;
  const g = groups(p).filter(x => shotsOf(p, x.id).length);
  const cur = g.find(x => x.id === p.pos.look) || g[0];
  const list = shotsOf(p, cur.id);
  if (!(p.pos.i >= 0 && p.pos.i < list.length)) p.pos.i = 0;
  p.pos.look = cur.id;
  const x = list[p.pos.i], d = list.filter(s => s.done).length, total = p.shots.length, all = p.shots.filter(s => s.done).length;
  const next = g.find(y => shotsOf(p, y.id).some(s => !s.done));
  const wear = l => l && l.items.length ? `<span class="wear">${chips(l.items)}</span>` : '';
  const tip = d === list.length
    ? (next ? `<b>Образ снят.</b> Переодевайся: ${h(next.name)}. ${wear(next.look)}` : `<b>Всё снято.</b> <a href="#/p/${p.id}/after">Дальше — шаг «После»</a>.`)
    : `<b>${h(cur.name)}.</b> ${h(cur.look?.note || '')} ${wear(cur.look)}`;
  const tag = s => s.src !== 'draft' ? `<span class="srcb src-${s.src}">${h(SRC[s.src])}</span>` : '';
  return `
<section class="band shoot-top"><div class="wrap">
  ${p.tip ? `<p class="maintip">${h(p.tip)}</p>` : ''}
  <p class="tot">Снято ${all} из ${total} ${plural(total, 'кадра', 'кадров', 'кадров')}</p>
  <nav class="pills" aria-label="Образ">${g.map(y => { const l = shotsOf(p, y.id), m = l.filter(s => s.done).length; return `<button class="pill${y.id === cur.id ? ' cur' : ''}${m === l.length ? ' full' : ''}" data-act="pill" data-look="${y.id}" aria-pressed="${y.id === cur.id}">${y.look ? sw(y.look) : ''}${h(y.name)}<b>${m}/${l.length}</b></button>`; }).join('')}</nav>
  <div class="otip">${cur.look && d < list.length ? `<span class="minifig">${figure(cur.look, 'tip')}</span>` : ''}<p>${tip}</p></div>
</div></section>
<section id="stage" class="band stage-b" aria-live="polite"><div class="wrap stage">
  <div class="ref">${x.img ? `<img id="shot" data-img="${x.img}"${isrc(x.img)} alt="Референс: ${h(x.title)}">` : `<div class="noimg">${h(x.title || 'Кадр')}</div>`}
    <p class="cap">${tag(x)}${h(x.note)}${x.link ? ` <a href="${h(x.link)}" target="_blank" rel="noopener">Открыть видео ↗</a>` : ''}</p></div>
  <div>
    <div class="num"><span>Кадр ${p.pos.i + 1} из ${list.length}</span><span>Снято ${d}</span></div>
    <div class="bar"><i style="width:${d / list.length * 100}%"></i></div>
    <h2 class="sname">${h(x.title || 'Без названия')}</h2>
    <div class="ctrl">
      <button data-act="prev" aria-label="Предыдущий кадр">← Назад</button>
      <button id="done" data-act="done" class="${x.done ? 'on' : ''}">${x.done ? 'Снято ✓ · отменить' : 'Снято'}</button>
      <button data-act="next" aria-label="Следующий кадр">Дальше →</button>
    </div>
  </div>
</div></section>
<section class="band"><div class="wrap">
  ${g.map(y => `<h3 class="gh">${y.look ? sw(y.look) : ''}${h(y.name)}</h3><div class="tvg">${shotsOf(p, y.id).map((s, i) => `<button class="tv${s.done ? ' ok' : ''}${s.id === x.id ? ' cur' : ''}" data-act="thumb" data-look="${y.id}" data-i="${i}">${s.img ? `<img data-img="${s.img}"${isrc(s.img)} alt="">` : `<span class="noimg sm">${h(s.title || 'Кадр')}</span>`}<span class="tl">${h([s.title, s.note.split(' · ')[0]].filter(Boolean).join(' · ') || 'Кадр')}</span></button>`).join('')}</div>`).join('')}
  <button class="btn ghost mt" data-act="reset-done" data-confirm>Сбросить все отметки «Снято»</button>
</div></section>`;
}

// 5. После
function afterHTML(p) {
  return `<div class="band"><div class="wrap narrow">
    ${checklist(p, 'after', 'После съёмки', '')}
    <section class="card mt">
      <h2>Сохранить или передать</h2>
      <p class="mut">Файл проекта: образы, кадры, отметки и картинки. Открывается на любом устройстве через «Импорт файла» на главной.</p>
      <div class="btns"><button class="btn" data-act="export" data-id="${p.id}">Скачать файл</button>${canShare ? `<button class="btn" data-act="share" data-id="${p.id}">Отправить</button>` : ''}<button class="btn" data-act="dup" data-id="${p.id}">Копия под новую съёмку</button></div>
    </section>
  </div></div>`;
}

// ---------- действия ----------
const ent = (p, scope, id) => {
  if (scope === 'project') return p;
  if (scope === 'look') return p.looks.find(l => l.id === id);
  if (scope === 'item') { for (const l of p.looks) { const it = l.items.find(i => i.id === id); if (it) return it; } return null; }
  if (scope === 'shot') return p.shots.find(s => s.id === id);
  if (scope === 'prep' || scope === 'after') return p[scope].find(x => x.id === id);
  return null;
};
const lookOfItem = (p, id) => p.looks.find(l => l.items.some(i => i.id === id));
const mkItem = type => normItem({ type, color: '#151515', pattern: 'Однотонный' });

async function act(a, b) {
  const p = R.p, id = b.dataset.id;
  switch (a) {
    case 'add-look': {
      const l = { id: uid(), name: '', note: '', items: [] };
      p.looks.push(l);
      focusSel = `#look-${l.id} .lname`;
      break;
    }
    case 'dup-look': {
      const i = p.looks.findIndex(l => l.id === id), src = p.looks[i];
      const l = { ...JSON.parse(JSON.stringify(src)), id: uid() };
      l.items.forEach(it => { it.id = uid(); it.ok = false; });
      l.name = src.name ? src.name + ' (копия)' : '';
      p.looks.splice(i + 1, 0, l);
      focusSel = `#look-${l.id} .lname`;
      break;
    }
    case 'del-look': p.looks = p.looks.filter(l => l.id !== id); break;
    case 'up-look': case 'down-look': move(p.looks, p.looks.findIndex(l => l.id === id), a === 'up-look' ? -1 : 1); break;
    case 'combo': {
      const l = p.looks.find(x => x.id === id), c = COMBOS[+b.dataset.k];
      c.forEach((t, k) => { const it = mkItem(t); if (k) it.color = PALETTE[(l.items.length + k) % PALETTE.length]; l.items.push(it); });
      break;
    }
    case 'up-item': case 'down-item': { const l = lookOfItem(p, id); move(l.items, l.items.findIndex(i => i.id === id), a === 'up-item' ? -1 : 1); break; }
    case 'del-item': p.looks.forEach(l => { l.items = l.items.filter(i => i.id !== id); }); break;
    case 'add-shot': { const s = newShot(b.dataset.look); p.shots.push(s); focusSel = `#shot-${s.id} .stitle`; break; }
    case 'add-set': {
      const k = $(`[data-setsel="${b.dataset.look}"]`).value;
      SETS[k].shots.forEach(t => p.shots.push(newShot(b.dataset.look, { title: t, src: 'pose' })));
      toast(`Добавлено кадров: ${SETS[k].shots.length}`);
      break;
    }
    case 'del-shot': { const s = p.shots.find(x => x.id === id); if (s?.img) imgDel(s.img); p.shots = p.shots.filter(x => x.id !== id); break; }
    case 'up-shot': case 'down-shot': moveShot(p, id, a === 'up-shot' ? -1 : 1); break;
    case 'clear-img': { const s = p.shots.find(x => x.id === id); if (s?.img) imgDel(s.img); s.img = ''; break; }
    case 'add-check': { const x = { id: uid(), text: '', ok: false }; p[b.dataset.scope].push(x); focusSel = `textarea[data-id="${x.id}"]`; break; }
    case 'del-check': p[b.dataset.scope] = p[b.dataset.scope].filter(x => x.id !== id); break;
    case 'uncheck': p[b.dataset.scope].forEach(x => { x.ok = false; }); break;
    case 'pill': {
      p.pos.look = b.dataset.look;
      const n = shotsOf(p, p.pos.look).findIndex(s => !s.done);
      p.pos.i = n < 0 ? 0 : n;
      break;
    }
    case 'prev': case 'next': { const n = shotsOf(p, p.pos.look).length; p.pos.i = (p.pos.i + (a === 'next' ? 1 : -1) + n) % n; break; }
    case 'done': {
      const l = shotsOf(p, p.pos.look), s = l[p.pos.i];
      s.done = !s.done;
      if (s.done) for (let k = 1; k <= l.length; k++) { const c = (p.pos.i + k) % l.length; if (!l[c].done) { p.pos.i = c; break; } }
      break;
    }
    case 'thumb':
      p.pos.look = b.dataset.look; p.pos.i = +b.dataset.i;
      touch(p); save(); render();
      $('#stage')?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      return;
    case 'reset-done': p.shots.forEach(s => { s.done = false; }); p.pos.i = 0; break;
    case 'export': case 'share': return exportProject(projects.find(x => x.id === id), a === 'share');
    case 'dup': {
      const c = await duplicate(projects.find(x => x.id === id));
      projects.push(c); save(true);
      toast('Копия создана, отметки сброшены');
      if (R.view === 'project') location.hash = `#/p/${c.id}/looks`; else render();
      return;
    }
    case 'del-project': {
      const x = projects.find(y => y.id === id);
      x.shots.forEach(s => s.img && !projects.some(o => o !== x && o.shots.some(t => t.img === s.img)) && imgDel(s.img));
      projects = projects.filter(y => y.id !== id);
      save(true); render();
      return;
    }
    case 'add-seed': await addSeed(seeds.find(s => s.file === b.dataset.file), true); return;
    default: return;
  }
  touch(p); save(); render();
}

document.addEventListener('click', ev => {
  const b = ev.target.closest('button[data-act]');
  if (!b || b.disabled) return;
  if (b.hasAttribute('data-confirm') && !b.classList.contains('arm')) {
    const t = b.textContent;
    b.classList.add('arm'); b.textContent = 'Точно? Нажми ещё раз';
    setTimeout(() => { if (b.isConnected) { b.classList.remove('arm'); b.textContent = t; } }, 4000);
    return;
  }
  act(b.dataset.act, b);
});
function setField(el) {
  const p = R.p, e = p && ent(p, el.dataset.scope, el.dataset.id);
  if (!e) return false;
  const f = el.dataset.f;
  e[f] = el.type === 'checkbox' ? el.checked : f === 'color' ? hex(el.value) : el.value;
  touch(p); save();
  return true;
}
document.addEventListener('input', ev => {
  const el = ev.target;
  if (el.tagName === 'TEXTAREA') autosize(el);
  if (!el.dataset.f || el.type === 'checkbox' || el.tagName === 'SELECT' || el.type === 'color' || R.view !== 'project') return;
  setField(el);
  if (el.dataset.scope === 'project' && el.dataset.f === 'title') $('.proj h1').textContent = el.value || 'Без названия';
});
document.addEventListener('change', ev => {
  const el = ev.target;
  if (el.type === 'file') { onFile(el); return; }
  if (el.name === 'tpl') { $('#tplhint').textContent = TPL[el.value].hint; return; }
  if (el.dataset.actSel === 'add-type') {
    if (!el.value) return;
    const l = R.p.looks.find(x => x.id === el.dataset.id);
    l.items.push(mkItem(el.value));
    touch(R.p); save(); render();
    return;
  }
  if (!el.dataset.f || R.view !== 'project') return;
  if (el.type === 'checkbox' || el.tagName === 'SELECT' || el.type === 'color') {
    const y = scrollY;
    setField(el); render(); scrollTo(0, y);
  }
});
document.addEventListener('submit', ev => {
  if (ev.target.id !== 'new') return;
  ev.preventDefault();
  const p = fromTemplate(...(f => [f.tpl, f])(Object.fromEntries(new FormData(ev.target))));
  projects.push(p); save(true);
  location.hash = `#/p/${p.id}/looks`;
});
document.addEventListener('keydown', ev => {
  if (R.tab !== 'shoot' || ev.target.closest('input,textarea,select')) return;
  if (ev.key === 'ArrowLeft') act('prev', document.body);
  if (ev.key === 'ArrowRight') act('next', document.body);
});

async function onFile(el) {
  const files = [...el.files];
  el.value = '';
  if (!files.length) return;
  if (el.dataset.act === 'import') { for (const f of files) await importFile(f); return; }
  const p = R.p;
  navigator.storage?.persist?.().catch(() => {});
  toast(files.length > 1 ? `Загружаю ${files.length} картинок…` : 'Загружаю картинку…');
  try {
    if (el.dataset.act === 'upload') {
      for (const f of files) {
        const id = uid();
        await imgPut(id, await shrink(f));
        const base = f.name.replace(/\.[^.]+$/, '');
        p.shots.push(newShot(el.dataset.look, { img: id, src: el.dataset.src || 'draft', note: /^(img|dsc|pxl|photo|screenshot|снимок|image)[\s_-]?\d/i.test(base) ? '' : base }));
      }
    } else if (el.dataset.act === 'shot-img') {
      const s = p.shots.find(x => x.id === el.dataset.id), id = uid();
      await imgPut(id, await shrink(files[0]));
      if (s.img) imgDel(s.img);
      s.img = id;
    }
    toast('Готово');
  } catch (e) { console.error(e); toast('Не получилось загрузить картинку'); }
  touch(p); save(); render();
}

// ---------- экспорт, импорт, копии, готовые проекты ----------
async function packProject(p) {
  const images = {};
  for (const s of p.shots) if (s.img && !images[s.img]) { const b = await imgGet(s.img).catch(() => null); if (b) images[s.img] = await blobToURL(b); }
  return { app: 'shoot-planner', v: 1, exported: new Date().toISOString(), project: p, images };
}
async function exportProject(p, share) {
  toast('Готовлю файл…');
  const name = (p.title || 'project').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) + '.shoot.json';
  const file = new File([JSON.stringify(await packProject(p))], name, { type: 'application/json' });
  const download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file); a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    toast('Файл скачан');
  };
  const doShare = async () => {
    try { await navigator.share({ files: [file], title: p.title }); }
    catch (e) { if (e.name === 'NotAllowedError') toast('Файл готов', { label: 'Отправить', run: doShare }); else if (e.name !== 'AbortError') download(); }
  };
  if (share && navigator.canShare?.({ files: [file] })) return doShare();
  download();
}
async function storeImages(images, map = {}) {
  for (const [id, u] of Object.entries(images || {})) if (typeof u === 'string' && u.startsWith('data:image/')) await imgPut(map[id] || id, await urlToBlob(u));
}
async function importFile(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { toast('Это не файл проекта'); return; }
  if (!data || data.app !== 'shoot-planner' || !data.project) { toast('Это не файл проекта «Съёмка»'); return; }
  let p = normalize(data.project), map = {};
  const old = projects.find(x => x.id === p.id);
  const replace = !!old && confirm(`Проект «${old.title}» уже есть на этом устройстве.\n\nОК — заменить его файлом.\nОтмена — добавить файл отдельной копией.`);
  if (old && !replace) { const c = cloneIds(p); p = c.p; map = c.map; p.title += ' (импорт)'; }
  try { await storeImages(data.images, map); } catch (e) { console.error(e); toast('Картинки не поместились в память браузера'); }
  if (replace) {
    old.shots.forEach(s => s.img && !p.shots.some(n => n.img === s.img) && imgDel(s.img));
    projects = projects.map(x => x.id === p.id ? p : x);
  } else projects.push(p);
  save(true);
  toast(`Импортирован: ${p.title}`);
  location.hash = `#/p/${p.id}`;
  render();
}
async function duplicate(src) {
  const { p, map } = cloneIds(src);
  for (const [o, n] of Object.entries(map)) { const b = await imgGet(o).catch(() => null); if (b) await imgPut(n, b); }
  p.title = src.title + ' (копия)';
  p.shots.forEach(s => { s.done = false; });
  p.looks.forEach(l => l.items.forEach(i => { i.ok = false; }));
  p.prep.forEach(x => { x.ok = false; });
  p.after.forEach(x => { x.ok = false; });
  return p;
}
async function addSeed(s, open) {
  if (!s) return;
  try {
    const data = await (await fetch('data/' + s.file, { cache: 'no-cache' })).json();
    const p = normalize({ ...data.project, seed: s.file });
    if (projects.some(x => x.id === p.id)) { const c = cloneIds(p); c.p.seed = s.file; await storeImages(data.images, c.map); projects.push(c.p); }
    else { await storeImages(data.images); projects.push(p); }
    save(true);
    if (open) location.hash = `#/p/${projects[projects.length - 1].id}`;
    render();
  } catch (e) { console.error(e); toast('Не получилось загрузить готовый проект'); }
}
async function loadSeeds() {
  try { seeds = await (await fetch('data/index.json', { cache: 'no-cache' })).json(); } catch { seeds = []; }
  if (!Array.isArray(seeds)) seeds = [];
  let done = [];
  try { done = JSON.parse(localStorage.getItem(SEEDED) || '[]'); } catch {}
  const fresh = seeds.filter(s => s.auto && !done.includes(s.file));
  for (const s of fresh) { if (!projects.some(p => p.seed === s.file)) await addSeed(s, false); done.push(s.file); }
  try { localStorage.setItem(SEEDED, JSON.stringify(done)); } catch {}
  if (R.view === 'home') render();
}

// ---------- мелочи ----------
let toastT;
function toast(msg, action) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.innerHTML = `<span>${h(msg)}</span>`;
  if (action) { const b = document.createElement('button'); b.textContent = action.label; b.onclick = () => { t.classList.remove('on'); action.run(); }; t.append(b); }
  t.classList.add('on');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('on'), action ? 8000 : 2600);
}
let lock = null, wantLock = false;
async function wake(on) {
  wantLock = on;
  if (!('wakeLock' in navigator)) return;
  if (on && !lock) { try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } catch {} }
  if (!on && lock) { lock.release().catch(() => {}); lock = null; }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && wantLock) wake(true); });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

render();
loadSeeds();
})();
