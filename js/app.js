(() => {
  'use strict';
  const tg = window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initData ? window.Telegram.WebApp : null;
  const ver = (v) => { try { return !!tg && tg.isVersionAtLeast(v); } catch (e) { return false; } };
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const shuffle = (a, r = Math.random) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const dayKey = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return dayKey(d); };
  const dayIndex = () => Math.floor(new Date(dayKey()).getTime() / 864e5);
  const rng = (seed) => () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const HAN = /[\u3400-\u9fff]/;
  const TEACHER_API = window.TEACHER_API || '/api/teacher';

  const ICON_PLAY = '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4zm12.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z"/></svg>';
  const ICON_SEND = '<svg viewBox="0 0 24 24"><path d="M3 20.5 21 12 3 3.5 3 10l12 2-12 2z"/></svg>';

  // ---------- Реестр ----------
  const ITEMS = {}; const SENTS = [];
  LEVELS.forEach((lv) => lv.units.forEach((u, ui) => {
    u.words.forEach((w, wi) => { const id = `${lv.id}-${ui}-${wi}`; ITEMS[id] = { id, zh: w[0], py: w[1], ru: w[2], lvl: lv.id }; });
    (u.sentences || []).forEach((s, si) => SENTS.push({ id: `p-${lv.id}-${ui}-${si}`, toks: s[0].split('|'), py: s[1], ru: s[2], lvl: lv.id, unit: ui }));
  }));
  TOPICS.forEach((t) => t.items.forEach((w, i) => { const id = `t-${t.id}-${i}`; ITEMS[id] = { id, zh: w[0], py: w[1], ru: w[2] }; }));
  SLANG.forEach((w, i) => { const id = `s-${i}`; ITEMS[id] = { id, zh: w[0], py: w[1], ru: w[2] }; });
  const unitItems = (l, u) => LEVELS[l].units[u].words.map((_, i) => ITEMS[`${l}-${u}-${i}`]);
  const levelItems = (l) => LEVELS[l].units.flatMap((_, u) => unitItems(l, u));
  const topicItems = (tid) => TOPICS.find((t) => t.id === tid).items.map((_, i) => ITEMS[`t-${tid}-${i}`]);
  const slangItems = () => SLANG.map((_, i) => ITEMS[`s-${i}`]);
  const cityOf = (l) => CITIES[LEVELS[l].city];

  function toneOf(py) {
    for (const ch of py) {
      if ('āēīōūǖ'.includes(ch)) return 1; if ('áéíóúǘ'.includes(ch)) return 2;
      if ('ǎěǐǒǔǚ'.includes(ch)) return 3; if ('àèìòùǜ'.includes(ch)) return 4;
    }
    return 0;
  }
  const TONE_ITEMS = Object.values(ITEMS).filter((x) => /^\d/.test(x.id) && x.zh.length === 1 && !/\s/.test(x.py) && toneOf(x.py) > 0);

  // ---------- Состояние ----------
  const KEY = 'hanyu_v2';
  const DEFAULT = { xp: 0, streak: 0, lastDay: null, daily: {}, units: {}, boss: {}, learned: {}, mistakes: {}, written: {},
    city: 'air', goal: 30, examDate: '', hskTarget: 3, hskBest: 0, lessons: 0, ach: [], onboarded: false, level: 0,
    slangDone: false, hw: {}, games: { played: [], pairsBest: 0, blitzBest: 0 } };
  const fresh = () => JSON.parse(JSON.stringify(DEFAULT));
  let S = load();
  function load() {
    try { const s = { ...fresh(), ...JSON.parse(localStorage.getItem(KEY) || '{}') }; s.games = { ...DEFAULT.games, ...(s.games || {}) }; return s; }
    catch (e) { return fresh(); }
  }
  function save() {
    const keys = Object.keys(S.daily).sort(); while (keys.length > 30) delete S.daily[keys.shift()];
    const hk = Object.keys(S.hw).sort(); while (hk.length > 14) delete S.hw[hk.shift()];
    const s = JSON.stringify(S);
    try { localStorage.setItem(KEY, s); } catch (e) {}
    if (ver('6.9') && s.length < 4000) { try { tg.CloudStorage.setItem(KEY, s, () => {}); } catch (e) {} }
  }
  function syncFromCloud() {
    if (!ver('6.9')) return;
    try {
      tg.CloudStorage.getItem(KEY, (err, val) => {
        if (err || !val) return;
        try { const c = JSON.parse(val); if ((c.xp || 0) > S.xp) { S = { ...fresh(), ...c }; save(); applyCity(); render(); } } catch (e) {}
      });
    } catch (e) {}
  }

  const streakNow = () => (S.lastDay === dayKey() || S.lastDay === addDays(-1) ? S.streak : 0);
  const todayXP = () => S.daily[dayKey()] || 0;
  const learnedCount = () => Object.keys(S.learned).length;
  const rank = () => { let r = RANKS[0]; RANKS.forEach((x) => { if (S.xp >= x.xp) r = x; }); return r; };
  const nextRank = () => RANKS.find((x) => x.xp > S.xp);
  function addXP(n) {
    const d = dayKey();
    if (S.lastDay !== d) { S.streak = S.lastDay === addDays(-1) ? S.streak + 1 : 1; S.lastDay = d; }
    S.xp += n; S.daily[d] = (S.daily[d] || 0) + n;
  }

  // ---------- Открытие уровней ----------
  function maxOpenLevel() {
    let m = S.level || 0;
    LEVELS.forEach((lv) => { if (S.boss[lv.id]) m = Math.max(m, lv.id + 1); });
    return Math.min(m, LEVELS.length - 1);
  }
  const unitOpen = (l, u) => l <= maxOpenLevel() && (u === 0 || !!S.units[`${l}-${u - 1}`] || !!S.boss[l]);
  const bossOpen = (l) => l <= maxOpenLevel() && LEVELS[l].units.every((_, u) => S.units[`${l}-${u}`]);
  const openItems = () => { const out = []; for (let l = 0; l <= maxOpenLevel(); l++) out.push(...levelItems(l)); return out; };

  function nextStep() {
    for (let l = 0; l <= maxOpenLevel(); l++) {
      for (let u = 0; u < LEVELS[l].units.length; u++) if (!S.units[`${l}-${u}`] && unitOpen(l, u)) return { l, u };
      if (!S.boss[l] && bossOpen(l)) return { l, boss: true };
    }
    return null;
  }

  // ---------- Слова дня и домашнее задание ----------
  let dwCache = null;
  function dailyWords() {
    const key = dayKey() + ':' + maxOpenLevel();
    if (dwCache && dwCache.key === key) return dwCache.list;
    const r = rng(dayIndex() * 7919);
    const cur = maxOpenLevel();
    const notLearned = shuffle(levelItems(cur).filter((x) => !S.learned[x.id]), r);
    const base = notLearned.length >= 3 ? notLearned : shuffle(levelItems(cur), r);
    // Постепенно подтягиваем сложность: две единицы с уровня выше
    const harder = cur < LEVELS.length - 1 ? shuffle(levelItems(cur + 1), r) : shuffle(levelItems(cur), rng(dayIndex()));
    const out = []; const seen = new Set();
    [...base.slice(0, 3), ...harder].forEach((x) => { if (out.length < 5 && !seen.has(x.zh)) { seen.add(x.zh); out.push(x); } });
    dwCache = { key, list: out };
    return out;
  }
  function phraseOfDay() {
    const cur = maxOpenLevel();
    const pool = SENTS.filter((s) => s.lvl === Math.min(cur + 1, LEVELS.length - 1));
    return pool[dayIndex() % pool.length];
  }
  function hwToday() {
    const d = dayKey();
    if (!S.hw[d]) S.hw[d] = { lesson: 0, write: 0, words: false, game: false, chat: false, claimed: false };
    return S.hw[d];
  }
  function hwTasks() {
    const h = hwToday(); const w = dailyWords()[0];
    return [
      { id: 'lesson', done: h.lesson >= 1, text: T('Пройти один урок на Пути'), act: 'tab', tab: 'path' },
      { id: 'words', done: h.words, text: T('Выучить 5 слов дня'), act: 'daily' },
      { id: 'write', done: h.write >= 3, text: T('Прописать 3 иероглифа ({n}/3)', { n: Math.min(h.write, 3) }), act: 'practice', p: 'write' },
      { id: 'game', done: h.game, text: T('Сыграть в любую мини-игру'), act: 'practice', p: 'games' },
      { id: 'chat', done: h.chat, text: T('Написать учителю предложение со словом {w}', { w: w.zh }), act: 'focus-chat' },
    ];
  }
  const hwDone = () => hwTasks().filter((t) => t.done).length;

  function checkAch() {
    const got = new Set(S.ach); const added = [];
    const give = (id, cond) => { if (cond && !got.has(id)) { S.ach.push(id); added.push(id); } };
    give('first', S.lessons >= 1);
    give('streak3', S.streak >= 3); give('streak7', S.streak >= 7);
    give('words50', learnedCount() >= 50); give('words100', learnedCount() >= 100);
    give('slang', S.slangDone);
    give('landed', !!S.boss[0]);
    give('writer', Object.keys(S.written).length >= 20);
    give('homework', Object.values(S.hw).some((h) => h.claimed));
    give('gamer', ['pairs', 'blitz', 'build', 'tones'].every((g) => S.games.played.includes(g)));
    give('cities', [1, 2, 3, 4].every((l) => S.boss[l]));
    give('hsk80', S.hskBest >= 80);
    give('perfect', Object.values(S.units).some((v) => v === 3));
    if (added.length) { const a = ACHIEVEMENTS.find((x) => x.id === added[0]); setTimeout(() => toast(T('Достижение: {a}', { a: a.name })), 500); }
  }

  // ---------- Telegram ----------
  const haptic = {
    tap() { try { ver('6.1') && tg.HapticFeedback.selectionChanged(); } catch (e) {} },
    ok() { try { ver('6.1') && tg.HapticFeedback.notificationOccurred('success'); } catch (e) {} },
    bad() { try { ver('6.1') && tg.HapticFeedback.notificationOccurred('error'); } catch (e) {} },
    heavy() { try { ver('6.1') && tg.HapticFeedback.impactOccurred('heavy'); } catch (e) {} },
  };
  const user = (tg && tg.initDataUnsafe && tg.initDataUnsafe.user) || null;
  const userName = user ? user.first_name : T('студент');
  const cssVar = (n) => getComputedStyle(document.body).getPropertyValue(n).trim();

  function applyCity() {
    document.body.dataset.city = S.city;
    const bg = cssVar('--bg');
    $('meta[name=theme-color]').setAttribute('content', bg);
    if (ver('6.1')) { try { tg.setHeaderColor(bg); tg.setBackgroundColor(bg); } catch (e) {} }
  }

  // ---------- Озвучка ----------
  let zhVoice = null;
  function pickVoice() {
    if (!('speechSynthesis' in window)) return;
    const vs = speechSynthesis.getVoices();
    zhVoice = vs.find((v) => /zh[-_]CN/i.test(v.lang)) || vs.find((v) => /^zh/i.test(v.lang)) || null;
  }
  if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
  function speak(text) {
    if (!('speechSynthesis' in window)) { toast(T('Озвучка не поддерживается на этом устройстве')); return; }
    const clean = String(text).replace(/YYDS/g, '永远的神').replace(/[…—]/g, '，');
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(clean);
    u.lang = 'zh-CN'; u.rate = 0.8; if (zhVoice) u.voice = zhVoice;
    speechSynthesis.speak(u);
  }

  // ---------- Силуэты ----------
  const SKY = {
    air: '<path d="M0 120v-18q18-16 42-8 14-18 40-8 22-10 36 8 16-4 24 8v18z"/><path d="M230 120v-14q14-14 34-6 14-16 36-6 20-8 30 8 14-2 30 6v12z"/><path d="M150 46l46 6 20-16h9l-9 19 34 4q10 3 0 6l-34 4 9 19h-9l-20-16-46 6 6-16z"/><circle cx="70" cy="30" r="10" opacity=".6"/>',
    bj: '<path d="M0 120V102h40v-6h26v6h22V90h-8l14-8h-6l22-12h-6l30-16 30 16h-6l22 12h-6l14 8h-8v12h22v-6h26v6h40V92l12-6h44l12 6v10h30v18z"/><rect x="152" y="40" width="4" height="12"/>',
    sh: '<rect x="8" y="78" width="22" height="42"/><rect x="34" y="62" width="16" height="58"/><rect x="54" y="84" width="20" height="36"/><rect x="96" y="12" width="4" height="108"/><circle cx="98" cy="84" r="12"/><circle cx="98" cy="48" r="8"/><circle cx="98" cy="24" r="3"/><rect x="128" y="72" width="18" height="48"/><path d="M160 120V40l7-18 7 18v80z"/><path d="M190 120V34q8-22 18-26v112z"/><path d="M222 120V26h20v94zM226 34h12v10h-12z"/><rect x="254" y="58" width="22" height="62"/><rect x="282" y="80" width="18" height="40"/><rect x="306" y="66" width="20" height="54"/><rect x="330" y="88" width="30" height="32"/>',
    gz: '<rect x="6" y="82" width="26" height="38"/><rect x="38" y="66" width="18" height="54"/><rect x="62" y="90" width="22" height="30"/><rect x="92" y="56" width="20" height="64"/><path d="M164 120l-10-74 10-26h10l10 26-10 74z"/><rect x="166" y="2" width="4" height="20"/><rect x="204" y="44" width="24" height="76"/><path d="M236 120V60l14-10 14 10v60z"/><rect x="272" y="78" width="20" height="42"/><rect x="298" y="64" width="18" height="56"/><rect x="322" y="86" width="38" height="34"/>',
    xj: '<path d="M0 120V100q40-26 90-8t90 2q30-10 60-6V120z"/><path d="M196 120V74q0-26 26-34 26 8 26 34v46z"/><rect x="180" y="40" width="10" height="80"/><rect x="254" y="40" width="10" height="80"/><path d="M180 40l5-10 5 10zM254 40l5-10 5 10z"/><path d="M264 120V96q50-18 96-6v30z"/>',
  };
  const sky = (c) => `<svg viewBox="0 0 360 120" preserveAspectRatio="xMidYMax slice" fill="currentColor" aria-hidden="true">${SKY[c]}</svg>`;

  // ---------- Рендер ----------
  let tab = 'home';
  let pathLevel = Math.min(S.level || 0, maxOpenLevel());
  let mediaTab = 'video';
  let practiceTab = 'games';
  let writeLevel = Math.min(S.level || 0, maxOpenLevel()); let writeChar = null;

  function render() {
    $$('.tabbar button').forEach((b) => { if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    const av = $('.top .avatar');
    if (user && user.photo_url) { av.style.backgroundImage = `url("${user.photo_url}")`; av.textContent = ''; }
    else av.textContent = userName.slice(0, 1).toUpperCase();
    $('#view').innerHTML = ({ home: viewHome, path: viewPath, teacher: viewTeacher, practice: viewPractice, media: viewMedia, profile: viewProfile })[tab]();
    if (tab === 'teacher') window.scrollTo({ top: document.body.scrollHeight });
    else window.scrollTo({ top: 0 });
    if (tab === 'practice' && practiceTab === 'write') mountWriter();
  }

  function plural(n, a, b, c) { if (LANG !== 'ru') return Math.abs(n) === 1 ? a : c; n = Math.abs(n) % 100; const n1 = n % 10; if (n > 10 && n < 20) return c; if (n1 > 1 && n1 < 5) return b; if (n1 === 1) return a; return c; }
  const stars = (n) => `<span class="stars">${[1, 2, 3].map((i) => (i <= n ? '★' : '<span class="off">★</span>')).join('')}</span>`;

  function weekBars() {
    const days = T('вс пн вт ср чт пт сб').split(' ');
    const arr = []; for (let i = 6; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); arr.push({ k: dayKey(d), n: days[d.getDay()], today: i === 0 }); }
    const max = Math.max(S.goal, ...arr.map((a) => S.daily[a.k] || 0));
    return `<div class="bars">${arr.map((a) => { const x = S.daily[a.k] || 0;
      return `<div class="bar ${x >= S.goal ? 'hit' : ''} ${a.today ? 'today' : ''}" title="${x} XP"><i style="height:${Math.max(6, (x / max) * 100)}%"></i><span>${a.n}</span></div>`; }).join('')}</div>`;
  }

  // ----- Дом -----
  function viewHome() {
    const c = CITIES[S.city];
    const p = Math.min(100, Math.round((todayXP() / S.goal) * 100));
    const ns = nextStep();
    const mist = Object.keys(S.mistakes).length;
    const days = S.examDate ? Math.ceil((new Date(S.examDate) - new Date(dayKey())) / 864e5) : null;
    const st = streakNow();
    const dw = dailyWords(); const pod = phraseOfDay(); const hd = hwDone(); const h = hwToday();
    let cont = `<div class="w w-wide"><h3>${T('Все печати собраны')}</h3><div class="sub">${T('Повторяйте ошибки, играйте и готовьтесь к HSK.')}</div></div>`;
    if (ns) {
      const lv = LEVELS[ns.l]; const cc = cityOf(ns.l);
      cont = ns.boss
        ? `<button class="w w-wide continue" data-act="boss" data-l="${ns.l}"><div class="seal empty hz">${cc.char}</div>
          <div style="flex:1"><div class="w-label">${T('Испытание города')} · ${lv.hsk}</div><h3 style="margin-top:3px">${T('{c}: финальный бой', { c: cc.name })}</h3>
          <div class="sub">${T('15 заданий · 3 жизни · большая печать')}</div></div><span class="btn" style="padding:10px 14px">${T('В бой')}</span></button>`
        : `<button class="w w-wide continue" data-act="unit" data-l="${ns.l}" data-u="${ns.u}"><div class="seal empty hz">${lv.units[ns.u].char}</div>
          <div style="flex:1"><div class="w-label">${cc.name} · ${lv.hsk}</div><h3 style="margin-top:3px">${lv.units[ns.u].title}</h3>
          <div class="sub">${T('8 слов, фраза, пары · 3 жизни')}</div></div><span class="btn" style="padding:10px 14px">${T('Играть')}</span></button>`;
    }
    return `
    <section class="hero">
      <div class="hero-char" aria-hidden="true">${c.char}</div>
      <div class="hero-sky">${sky(S.city)}</div>
      <div class="hello">你好，${esc(userName)}</div>
      <div class="hello-ru">${c.zh} · ${c.name}. ${c.note}.</div>
      <div class="cities" role="group" aria-label="${T('Оформление')}">
        ${Object.values(CITIES).map((x) => `<button class="city-chip" data-act="city" data-city="${x.id}" aria-pressed="${x.id === S.city}"><b>${x.char}</b>${x.name}</button>`).join('')}
      </div>
    </section>

    <div class="bento">
      ${cont}
      <button class="w w-wide hw-widget" data-act="tab" data-tab="teacher">
        <div class="seal ${h.claimed ? '' : 'empty'}">${TEACHER.char}</div>
        <div style="flex:1"><div class="w-label">${T('Домашнее задание от {t}', { t: TEACHER.name })}</div>
        <div class="progress" style="margin-top:8px"><i style="width:${hd * 20}%"></i></div>
        <div class="sub" style="margin-top:6px">${h.claimed ? T('Сдано, учитель доволен') : T('{n} из 5 выполнено', { n: hd })}</div></div></button>

      <div class="w w-wide">
        <div class="row" style="justify-content:space-between"><div class="w-label">${T('Слова дня')}</div><span class="pill">${h.words ? T('выучены') : T('новые каждый день')}</span></div>
        <div class="chips">${dw.map((w) => `<button class="chip" data-act="say" data-zh="${esc(w.zh)}"><span class="hz">${esc(w.zh)}</span> <small>${esc(w.py)} — ${esc(w.ru)}</small></button>`).join('')}</div>
        <button class="btn block" style="margin-top:12px" data-act="daily">${h.words ? T('Повторить слова дня') : T('Учить слова дня')}</button>
      </div>

      <div class="w"><div class="w-label">${T('Серия')}</div><div class="w-big">${st} <small>${plural(st, T('день'), T('дня'), T('дней'))}</small></div>
        <div class="sub" style="margin-top:6px">${S.lastDay === dayKey() ? T('Сегодня уже занимались') : T('Пройдите урок, чтобы продлить')}</div></div>
      <div class="w row"><div class="ring" style="--p:${p}"><span>${p}%</span></div>
        <div><div class="w-label">${T('Цель дня')}</div><div style="font-weight:800;font-size:18px">${todayXP()}/${S.goal}</div><div class="sub">XP</div></div></div>

      <button class="w w-wide" data-act="say" data-zh="${esc(pod.toks.join(''))}">
        <div class="w-label">${T('Фраза дня из города «{c}»', { c: esc(cityOf(pod.lvl).name) })}</div>
        <div class="phrase-zh" style="font-size:24px;margin-top:6px">${esc(pod.toks.join(''))}</div>
        <div class="wotd-py">${esc(pod.py)}</div><div class="sub">${esc(pod.ru)}</div></button>

      <button class="w" data-act="practice" data-p="hsk"><div class="w-label">HSK ${S.hskTarget}</div>
        <div class="w-big">${days !== null && days >= 0 ? days : '—'} <small>${days !== null && days >= 0 ? plural(days, T('день'), T('дня'), T('дней')) : ''}</small></div>
        <div class="sub">${days !== null && days >= 0 ? T('до экзамена') : T('Укажите дату экзамена')}</div></button>
      <button class="w" data-act="review"><div class="w-label">${T('Работа над ошибками')}</div>
        <div class="w-big">${mist}</div><div class="sub">${mist ? T('слов на повтор') : T('Ошибок нет')}</div></button>

      <div class="w w-wide"><div class="row" style="justify-content:space-between"><div class="w-label">${T('Неделя, XP')}</div><div class="sub">${rank().name} · ${S.xp} XP</div></div>${weekBars()}</div>
    </div>`;
  }

  // ----- Путь: карта города -----
  function viewPath() {
    const lv = LEVELS[pathLevel]; const c = cityOf(pathLevel);
    const open = pathLevel <= maxOpenLevel();
    const done = lv.units.filter((_, i) => S.units[`${lv.id}-${i}`]).length + (S.boss[lv.id] ? 1 : 0);
    const offsets = [0, 64, 0, -64, 0];
    const ns = nextStep();
    const nodes = lv.units.map((u, i) => {
      const s = S.units[`${lv.id}-${i}`] || 0; const o = unitOpen(lv.id, i);
      const cur = ns && !ns.boss && ns.l === lv.id && ns.u === i;
      return `<div class="node-row" style="--x:${offsets[i]}px"><button class="node ${s ? 'done' : ''} ${cur ? 'current' : ''} ${o ? '' : 'locked'}" data-act="unit" data-l="${lv.id}" data-u="${i}" aria-label="${esc(u.title)}">
        <span class="hz">${u.char}</span></button><div class="node-cap"><b>${esc(u.title)}</b>${s ? stars(s) : `<span class="sub">${o ? T('8 слов') : T('закрыто')}</span>`}</div></div>`;
    });
    const bs = S.boss[lv.id]; const bo = bossOpen(lv.id); const bcur = ns && ns.boss && ns.l === lv.id;
    nodes.push(`<div class="node-row" style="--x:0px"><button class="node boss ${bs ? 'done' : ''} ${bcur ? 'current' : ''} ${bo || bs ? '' : 'locked'}" data-act="boss" data-l="${lv.id}" aria-label="${T('Испытание города')}">
      <span class="hz">${c.char}</span></button><div class="node-cap"><b>${T('Испытание: {c}', { c: c.name })}</b>${bs ? stars(bs) : `<span class="sub">${bo ? T('15 заданий, 3 жизни') : T('после 4 уроков')}</span>`}</div></div>`);
    return `
    <div class="section-head"><h2>${T('Путь по Китаю')}</h2><span class="sub">${Object.keys(S.boss).length}/5 ${T('городов')}</span></div>
    <div class="levels" role="group" aria-label="${T('Город')}">
      ${LEVELS.map((l) => { const cc = cityOf(l.id); const op = l.id <= maxOpenLevel();
        return `<button class="lvl-chip ${S.boss[l.id] ? 'won' : ''} ${op ? '' : 'locked'}" data-act="level" data-l="${l.id}" aria-pressed="${l.id === pathLevel}"><span class="hz">${cc.char}</span><small>${l.id}</small>${cc.name}</button>`; }).join('')}
    </div>
    <div class="level-card city-card">
      <div class="hero-char" aria-hidden="true">${c.char}</div>
      <div class="row" style="justify-content:space-between;position:relative"><h3>${T('Уровень')} ${lv.id} · ${c.name}</h3><span class="pill">${lv.hsk}</span></div>
      <p class="sub" style="margin:6px 0 0;max-width:34ch;position:relative">${lv.about}</p>
      <div class="progress"><i style="width:${done * 20}%"></i></div>
      <div class="sub" style="margin-top:6px">${open ? T('{n} из 5 этапов', { n: done }) : T('Откроется после испытания предыдущего города')}</div>
    </div>
    <div class="map ${open ? '' : 'closed'}">${nodes.join('')}</div>
    <div class="section">
      <div class="section-head"><h2>${T('Словарь: {c}', { c: c.name })}</h2><span class="sub">${T('нажмите, чтобы услышать')}</span></div>
      <div class="list">${levelItems(lv.id).map(phraseRow).join('')}</div>
      <div class="section-head" style="margin-top:18px"><h2>${T('Фразы города')}</h2></div>
      <div class="list">${SENTS.filter((s) => s.lvl === lv.id).map((s) => phraseRow({ id: s.id, zh: s.toks.join(''), py: s.py, ru: s.ru })).join('')}</div>
    </div>`;
  }

  function phraseRow(it) {
    return `<div class="phrase ${S.learned[it.id] ? 'learned' : ''}"><div class="grow"><div class="phrase-zh">${esc(it.zh)}</div>
      <div class="phrase-py">${esc(it.py)}</div><div class="phrase-ru">${esc(it.ru)}</div></div>
      <button class="icon-btn" data-act="say" data-zh="${esc(it.zh)}" aria-label="${T('Послушать')}">${ICON_PLAY}</button></div>`;
  }

  // ----- Учитель -----
  const CHAT_KEY = 'hanyu_chat';
  let CHAT = (() => { try { return JSON.parse(localStorage.getItem(CHAT_KEY) || '[]'); } catch (e) { return []; } })();
  let teacherBusy = false;
  const saveChat = () => { CHAT = CHAT.slice(-40); try { localStorage.setItem(CHAT_KEY, JSON.stringify(CHAT)); } catch (e) {} };
  function ensureGreeting() {
    if (CHAT.length) return;
    CHAT.push({ role: 'assistant', text: T('你好，{name}！Я {t}, 王老师. Учу китайскому уже {y} года, и ни один мой студент не начинал «с таланта» — все начинали с 你好.\n\nСпрашивайте что угодно: как сказать фразу, почему здесь 了, как запомнить иероглиф. Пишите мне и по-китайски, я поправлю ошибки.\n\nДомашнее задание на сегодня — над этим сообщением. 加油！', { name: userName, t: TEACHER.name, y: TEACHER.years }) });
    saveChat();
  }
  const fmt = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');
  function viewTeacher() {
    ensureGreeting();
    const tasks = hwTasks(); const h = hwToday(); const all = tasks.every((t) => t.done);
    const quick = [T('Объясни тоны'), T('Дай мне задание'), T('Как сказать «я учу китайский»?'), T('Чем 的, 得 и 地 отличаются?'), T('Расскажи историю иероглифа 好')];
    return `
    <div class="teacher-head">
      <div class="seal lg-mini">${TEACHER.char}</div>
      <div style="flex:1"><h2>${TEACHER.zh} · ${TEACHER.name}</h2><div class="sub">${T('{y} года у доски.', { y: TEACHER.years })} ${TEACHER.bio}</div></div>
    </div>
    <details class="hw" ${h.claimed ? '' : 'open'}>
      <summary><b>${T('Домашнее задание на сегодня')}</b><span class="sub">${hwDone()}/5</span></summary>
      <div class="hw-list">${tasks.map((t) => `<button class="hw-item ${t.done ? 'done' : ''}" data-act="${t.act}" ${t.tab ? `data-tab="${t.tab}"` : ''} ${t.p ? `data-p="${t.p}"` : ''}>
        <span class="check">${t.done ? '✓' : ''}</span><span>${esc(t.text)}</span></button>`).join('')}</div>
      ${h.claimed ? `<div class="sub" style="margin-top:10px">${T('Задание сдано. Завтра будет новое.')}</div>`
        : `<button class="btn block" style="margin-top:12px" data-act="hw-claim" ${all ? '' : 'disabled'}>${all ? T('Сдать учителю (+50 XP)') : T('Сдать можно, когда всё готово')}</button>`}
    </details>
    <div class="tchat" id="chat-log" aria-live="polite">
      ${CHAT.map((m, i) => `<div class="tmsg ${m.role === 'user' ? 'me' : 'them'}">${fmt(m.text)}${m.role !== 'user' && HAN.test(m.text) ? `<button class="tsay" data-act="say-msg" data-i="${i}" aria-label="${T('Послушать китайский')}">${ICON_PLAY}</button>` : ''}${m.offline ? `<div class="offline">${T('ответ без сервера')}</div>` : ''}</div>`).join('')}
      ${teacherBusy ? `<div class="tmsg them typing" aria-label="${T('Учитель пишет')}"><i></i><i></i><i></i></div>` : ''}
    </div>
    <div class="quick">${quick.map((q) => `<button class="chip" data-act="ask" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
    <form class="composer" id="composer">
      <input id="msg" autocomplete="off" placeholder="${T('Спросите учителя или напишите по-китайски')}" maxlength="800" aria-label="${T('Сообщение учителю')}" />
      <button class="icon-btn send" type="submit" aria-label="${T('Отправить')}" ${teacherBusy ? 'disabled' : ''}>${ICON_SEND}</button>
    </form>`;
  }

  async function sendToTeacher(text) {
    text = text.trim(); if (!text || teacherBusy) return;
    const h = hwToday(); const word = dailyWords()[0].zh;
    if (HAN.test(text) && text.includes(word) && !h.chat) { h.chat = true; addXP(10); save(); }
    CHAT.push({ role: 'user', text }); saveChat();
    teacherBusy = true; render();
    const lv = maxOpenLevel();
    const ctx = {
      name: userName, level: T('{c} (уровень {n}, {h})', { c: cityOf(lv).name, n: lv, h: LEVELS[lv].hsk }), lang: LANG,
      learned: learnedCount(), streak: streakNow(), dailyWords: dailyWords().map((w) => `${w.zh} (${w.py}) — ${w.ru}`),
      homeworkWord: word, mistakes: Object.keys(S.mistakes).slice(0, 8).map((id) => ITEMS[id] && ITEMS[id].zh).filter(Boolean),
    };
    let reply = null; let offline = false; let sys = false;
    try {
      const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 90000);
      const res = await fetch(TEACHER_API, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl.signal,
        body: JSON.stringify({ initData: tg ? tg.initData : '', ctx, messages: CHAT.filter((m) => !m.offline && !m.sys).slice(-16).map((m) => ({ role: m.role, content: m.text })) }),
      });
      clearTimeout(tm);
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.reply) reply = data.reply;
      else if (data.error) { reply = data.error; sys = true; }
    } catch (e) { /* сервера нет — отвечаем по словарю */ }
    if (!reply) { reply = offlineReply(text); offline = true; }
    CHAT.push({ role: 'assistant', text: reply, offline, sys }); saveChat();
    teacherBusy = false; checkAch(); haptic.tap();
    if (tab === 'teacher') render();
  }

  function offlineReply(text) {
    const lower = text.toLowerCase();
    if (/тон|tone|tono/.test(lower)) return T('В путунхуа четыре тона и нейтральный:\n**1** mā — ровный и высокий, как гудок\n**2** má — вверх, как удивлённое «да?»\n**3** mǎ — вниз и вверх, как сомневающееся «ну-у?»\n**4** mà — резко вниз, как команда «стоп!»\n\nПослушайте 妈 麻 马 骂 в уроке «Четыре тона» и повторяйте вслух. Потом сыграйте в «Угадай тон».');
    const found = Object.values(ITEMS).filter((x) => text.includes(x.zh)).sort((a, b) => b.zh.length - a.zh.length).slice(0, 3);
    if (found.length) return T('Разберём слова из вашего сообщения:\n') + found.map((x) => `**${x.zh}** ${x.py} — ${x.ru}`).join('\n') +
      (HAN.test(text) ? T('\n\nХорошо, что пишете по-китайски! Полную проверку грамматики сделаю, когда буду на связи.') : '');
    if (/привет|здравств|hello|hola|你好/.test(lower)) return T('你好！Рад вас видеть. Начнём с урока или со слов дня?');
    if (/задани|домашк|homework|task|tarea|deber/.test(lower)) return T('Задание на сегодня над чатом: урок, слова дня, пропись, мини-игра и одно предложение для меня. Начните с самого лёгкого — так проще втянуться.');
    const tips = [['冰冻三尺，非一日之寒', T('Лёд толщиной в три чи намерзает не за один день. Язык тоже учится понемногу, но каждый день.')],
      ['温故而知新', T('Повторяя старое, узнаёшь новое. Загляните в «Работу над ошибками».')], ['熟能生巧', T('Мастерство рождается из практики. Пропишите сегодня три иероглифа.')]];
    const t = tips[dayIndex() % tips.length];
    return T('Сейчас я без связи с сервером и отвечаю только по словарю приложения.\n\nА пока совет: **{z}** — {r}', { z: t[0], r: t[1] });
  }

  // ----- Практика -----
  function viewPractice() {
    const tabs = [['games', '戏', T('Игры')], ['write', '笔', T('Пропись')], ['topics', '境', T('Ситуации')], ['hsk', '考', 'HSK']];
    const body = { games: practiceGames, write: practiceWrite, topics: practiceTopics, hsk: practiceHSK }[practiceTab]();
    return `<div class="section-head"><h2>${T('Практика')}</h2></div>
      <div class="seg" role="group" aria-label="${T('Раздел')}">${tabs.map((t) => `<button data-act="practice" data-p="${t[0]}" aria-pressed="${t[0] === practiceTab}"><span class="hz">${t[1]}</span>${T(t[2])}</button>`).join('')}</div>
      <div style="margin-top:14px">${body}</div>`;
  }
  function practiceGames() {
    const g = S.games; const played = (k) => g.played.includes(k);
    const card = (id, zh, title, desc, stat) => `<button class="game-card" data-act="game" data-g="${id}"><span class="hz">${zh}</span>
      <h3>${title}</h3><div class="sub">${desc}</div><div class="game-stat">${stat || (played(id) ? T('сыграно') : T('новая'))}</div></button>`;
    return `<div class="topic-grid">
      ${card('pairs', '对', T('Пары на время'), T('Соедините иероглиф и перевод'), g.pairsBest ? T('рекорд {n} с', { n: g.pairsBest }) : '')}
      ${card('blitz', '快', T('Блиц 60 секунд'), T('Сколько слов успеете?'), g.blitzBest ? T('рекорд {n}', { n: g.blitzBest }) : '')}
      ${card('build', '句', T('Собери фразу'), T('Расставьте слова по порядку'))}
      ${card('tones', '声', T('Угадай тон'), T('Слушайте и выбирайте тон'))}
    </div>
    <p class="sub" style="margin-top:12px">${T('В играх слова из открытых городов. Чем дальше вы продвинулись, тем длиннее фразы.')}</p>`;
  }
  function practiceTopics() {
    return `<div class="topic-grid">${TOPICS.map((t) => { const items = topicItems(t.id); const n = items.filter((x) => S.learned[x.id]).length;
      return `<button class="topic" data-act="topic" data-id="${t.id}"><span class="hz">${t.zh}</span><h3>${t.name}</h3><div class="sub">${t.hint}</div>
      <div class="mini"><i style="width:${(n / items.length) * 100}%"></i></div></button>`; }).join('')}</div>`;
  }
  function practiceHSK() {
    const tIdx = Math.min(S.hskTarget, 7) - 1;
    const max = HSK_LADDER[HSK_LADDER.length - 1].words;
    const days = S.examDate ? Math.ceil((new Date(S.examDate) - new Date(dayKey())) / 864e5) : null;
    const need = HSK_LADDER[tIdx].words;
    const perDay = days && days > 0 ? Math.ceil(Math.max(0, need - learnedCount()) / days) : null;
    return `
    <div class="level-card" style="margin-top:0">
      <div class="row" style="justify-content:space-between"><h3>${T('Лестница HSK 3.0')}</h3><span class="sub">${T('слов в сумме')}</span></div>
      <div class="ladder">${HSK_LADDER.map((h, i) => `<div class="step ${i < tIdx ? 'done' : ''} ${i === tIdx ? 'target' : ''}">
        <small>${h.words >= 1000 ? (h.words / 1000).toFixed(1).replace('.0', '') + 'k' : h.words}</small>
        <i style="height:${Math.max(10, Math.sqrt(h.words / max) * 100)}%"></i><b>${h.lv}</b></div>`).join('')}</div>
      <div class="field" style="margin-top:14px"><span>${T('Цель')}</span>
        <div class="stepper"><button data-act="hsk-target" data-d="-1" aria-label="${T('Ниже')}">−</button><b>HSK ${HSK_LADDER[tIdx].lv}</b><button data-act="hsk-target" data-d="1" aria-label="${T('Выше')}">+</button></div></div>
      <div class="field"><label for="exam">${T('Дата экзамена')}</label><input id="exam" type="date" value="${S.examDate}" data-act="exam-date" /></div>
      <div class="field"><span>${T('Ваш словарь в приложении')}</span><b>${learnedCount()} / ${need}</b></div>
      ${perDay !== null ? `<div class="field"><span>${T('Темп до экзамена')}</span><b>${perDay} ${plural(perDay, T('слово'), T('слова'), T('слов'))} ${T('в день')}</b></div>` : ''}
    </div>
    <div class="level-card">
      <div class="row" style="justify-content:space-between"><h3>${T('Пробный тест')}</h3><span class="sub">${T('лучший: {n}%', { n: S.hskBest })}</span></div>
      <p class="sub" style="margin:6px 0 14px">${T('15 заданий: аудирование, грамматика, лексика. Порог сдачи HSK — 60%.')}</p>
      <button class="btn block" data-act="hsktest">${T('Начать тест')}</button>
    </div>`;
  }

  // ----- Пропись -----
  function writeChars(l) {
    const set = []; levelItems(l).forEach((x) => { for (const ch of x.zh) if (HAN.test(ch) && !set.includes(ch)) set.push(ch); });
    return set;
  }
  function charInfo(ch) {
    const all = Object.values(ITEMS).filter((x) => /^\d/.test(x.id));
    return all.find((x) => x.zh === ch) || all.find((x) => x.zh.includes(ch));
  }
  function practiceWrite() {
    const chars = writeChars(writeLevel);
    if (!writeChar || !chars.includes(writeChar)) writeChar = chars.find((c) => !S.written[c]) || chars[0];
    const info = charInfo(writeChar);
    return `
    <div class="levels small" role="group" aria-label="${T('Город для прописи')}">${LEVELS.map((l) => `<button class="lvl-chip" data-act="w-level" data-l="${l.id}" aria-pressed="${l.id === writeLevel}"><span class="hz">${cityOf(l.id).char}</span>${cityOf(l.id).name}</button>`).join('')}</div>
    <div class="write-stage">
      <div class="tianzige" id="writer" aria-label="${T('Поле для прописи')}"></div>
      <div class="write-info"><div class="phrase-zh" style="font-size:30px">${esc(writeChar)}</div>
        ${info ? `<div class="phrase-py">${esc(info.zh === writeChar ? info.py : info.zh + ' · ' + info.py)}</div><div class="phrase-ru">${esc(info.ru)}</div>` : ''}
        <div class="sub" style="margin-top:6px">${T('Прописано: {n}', { n: S.written[writeChar] || 0 })}</div>
        <button class="icon-btn" style="margin-top:8px" data-act="say" data-zh="${esc(writeChar)}" aria-label="${T('Послушать')}">${ICON_PLAY}</button></div>
    </div>
    <div class="write-btns">
      <button class="btn ghost" data-act="w-anim">${T('Порядок черт')}</button>
      <button class="btn" data-act="w-trace">${T('Обвести')}</button>
      <button class="btn ghost" data-act="w-memory">${T('По памяти')}</button>
    </div>
    <div class="feedback" id="wfb"></div>
    <div class="char-grid">${chars.map((c) => `<button class="char hz ${c === writeChar ? 'sel' : ''} ${S.written[c] ? 'ok' : ''}" data-act="w-char" data-c="${c}">${c}</button>`).join('')}</div>`;
  }
  let writer = null; let fallbackCanvas = null;
  function mountWriter() {
    const el = $('#writer'); if (!el) return;
    writer = null; fallbackCanvas = null;
    const size = Math.round(el.clientWidth || 240);
    if (window.HanziWriter) {
      try {
        writer = HanziWriter.create(el, writeChar, {
          width: size, height: size, padding: 14, showOutline: true, showCharacter: true,
          strokeColor: cssVar('--ink'), outlineColor: cssVar('--line'), drawingColor: cssVar('--accent'),
          highlightColor: cssVar('--accent'), radicalColor: null, drawingWidth: 24, strokeAnimationSpeed: 1.1, delayBetweenStrokes: 220,
          onLoadCharDataError: () => { writer = null; el.innerHTML = ''; mountFallback(el, size); },
        });
        return;
      } catch (e) { writer = null; }
    }
    mountFallback(el, size);
  }
  function mountFallback(el, size) {
    el.innerHTML = `<div class="ghost-char hz">${writeChar}</div><canvas width="${size * 2}" height="${size * 2}" style="width:${size}px;height:${size}px"></canvas>`;
    const cv = el.querySelector('canvas'); const ctx = cv.getContext('2d');
    ctx.lineWidth = 18; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = cssVar('--accent');
    let drawing = false; let strokes = 0;
    const pos = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * 2, (e.clientY - r.top) * 2]; };
    cv.addEventListener('pointerdown', (e) => { drawing = true; cv.setPointerCapture(e.pointerId); const [x, y] = pos(e); ctx.beginPath(); ctx.moveTo(x, y); });
    cv.addEventListener('pointermove', (e) => { if (!drawing) return; const [x, y] = pos(e); ctx.lineTo(x, y); ctx.stroke(); });
    cv.addEventListener('pointerup', () => { if (drawing) strokes++; drawing = false; });
    fallbackCanvas = { clear: () => { ctx.clearRect(0, 0, cv.width, cv.height); strokes = 0; }, strokes: () => strokes };
    const fb = $('#wfb'); if (fb) fb.textContent = T('Обведите знак пальцем и нажмите «Обвести». Проверка черт и анимация работают при подключении к интернету.');
  }
  function writeDone(mistakes) {
    S.written[writeChar] = (S.written[writeChar] || 0) + 1;
    hwToday().write++;
    addXP(mistakes ? 3 : 6); haptic.ok(); checkAch(); save();
    const fb = $('#wfb'); if (fb) { fb.className = 'feedback good'; fb.textContent = mistakes ? T('Готово! Ошибок в чертах: {n}. Ещё раз, и будет чисто.', { n: mistakes }) : T('好！Ни одной ошибки.'); }
    $$('.char').forEach((b) => { if (b.dataset.c === writeChar) b.classList.add('ok'); });
    speak(writeChar);
  }
  function startQuiz(withOutline) {
    const fb = $('#wfb');
    if (writer) {
      if (withOutline) writer.showOutline(); else writer.hideOutline();
      writer.hideCharacter();
      if (fb) { fb.className = 'feedback'; fb.textContent = withOutline ? T('Пишите черты по порядку поверх контура') : T('Напишите знак по памяти. После 3 ошибок появится подсказка'); }
      writer.quiz({ showHintAfterMisses: withOutline ? 2 : 3, leniency: 1.2,
        onMistake: () => haptic.bad(), onCorrectStroke: () => haptic.tap(),
        onComplete: (sum) => { writer.showOutline(); writeDone(sum.totalMistakes); } });
    } else if (fallbackCanvas) {
      if (fallbackCanvas.strokes() > 0) { writeDone(0); fallbackCanvas.clear(); }
      else if (fb) fb.textContent = T('Сначала нарисуйте знак, потом нажмите ещё раз.');
    }
  }

  // ----- Медиа -----
  function viewMedia() {
    const tabs = [['video', '影', T('Видео')], ['chat', '聊', T('Чаты')], ['slang', '潮', T('Сленг')]];
    let body = '';
    if (mediaTab === 'video') {
      body = VIDEOS.map((v, i) => `<article class="video">
        <div class="video-top"><div class="poster ${v.kind === 'meme' ? 'meme' : ''}">${v.zh.slice(0, 1)}</div>
        <div style="flex:1;min-width:0"><h3>${esc(v.title)}</h3><div class="hz sub">${esc(v.zh)} · ${v.year}</div>
        <div class="tags"><span class="pill">${T({ film: T('Фильм'), series: T('Сериал'), meme: T('Мем') }[v.kind])}</span></div>
        <p class="sub" style="margin:8px 0 0">${esc(v.scene)}</p></div></div>
        <div class="chips">${v.lines.map((l) => `<button class="chip" data-act="say" data-zh="${esc(l[0])}"><span class="hz">${esc(l[0])}</span> <small>${esc(l[1])} — ${esc(l[2])}</small></button>`).join('')}</div>
        <div class="video-actions">
          <button class="btn" data-act="video-quiz" data-i="${i}">${T('Выучить фразы')}</button>
          <button class="btn ghost" data-act="open" data-url="https://search.bilibili.com/all?keyword=${encodeURIComponent(v.q)}">Bilibili</button>
          <button class="btn ghost" data-act="open" data-url="https://www.youtube.com/results?search_query=${encodeURIComponent(v.q)}">YouTube</button>
        </div></article>`).join('');
    } else if (mediaTab === 'chat') {
      body = `<p class="sub" style="margin:0 0 12px">${T('Нажмите на сообщение, чтобы увидеть пиньинь и перевод. Нажмите ещё раз, чтобы услышать.')}</p>` +
        CHATS.map((c) => `<div class="chat"><div class="chat-head"><b>${esc(c.title)}</b><span class="sub hz">${esc(c.with)}</span></div>
        <div class="chat-body">${c.msgs.map((m) => `<button class="msg ${m[0]}" data-act="msg" data-zh="${esc(m[1])}"><div class="hz">${esc(m[1])}</div>
        <div class="tr">${esc(m[2])}<br>${esc(m[3])}</div></button>`).join('')}</div></div>`).join('');
    } else {
      body = `<button class="btn block" data-act="slang-quiz" style="margin-bottom:12px">${T('Тренировка: 10 слов сленга')}</button>
        <div class="slang">${SLANG.map((s) => `<div class="slang-item"><div class="row" style="justify-content:space-between;align-items:flex-start">
        <div><div class="top-line"><span class="phrase-zh">${esc(s[0])}</span><span class="phrase-py">${esc(s[1])}</span></div>
        <div style="font-weight:600;margin-top:2px">${esc(s[2])}</div><div class="note">${esc(s[3])}</div></div>
        <button class="icon-btn" data-act="say" data-zh="${esc(s[0])}" aria-label="${T('Послушать')}">${ICON_PLAY}</button></div></div>`).join('')}</div>`;
    }
    return `<div class="section-head"><h2>${T('Кино, мемы, чаты')}</h2></div>
      <div class="seg" role="group" aria-label="${T('Раздел')}">${tabs.map((t) => `<button data-act="media" data-m="${t[0]}" aria-pressed="${t[0] === mediaTab}"><span class="hz">${t[1]}</span>${T(t[2])}</button>`).join('')}</div>
      <div style="margin-top:14px">${body}</div>`;
  }

  // ----- Профиль -----
  function viewProfile() {
    const r = rank(); const nr = nextRank();
    const pct = nr ? Math.round(((S.xp - r.xp) / (nr.xp - r.xp)) * 100) : 100;
    return `<div class="me-card"><div class="avatar" style="${user && user.photo_url ? `background-image:url('${esc(user.photo_url)}')` : ''}">${user && user.photo_url ? '' : esc(userName.slice(0, 1).toUpperCase())}</div>
      <div style="flex:1"><h2>${esc(user ? [user.first_name, user.last_name].filter(Boolean).join(' ') : T('Студент'))}</h2>
      <div class="sub"><span class="hz">${r.zh}</span> · ${r.name} · ${T('сейчас в городе {c}', { c: cityOf(maxOpenLevel()).name })}</div>
      <div class="progress"><i style="width:${pct}%"></i></div>
      <div class="sub" style="margin-top:4px">${nr ? T('{n} XP до звания «{r}»', { n: nr.xp - S.xp, r: nr.name }) : T('Максимальное звание')}</div></div></div>
      <div class="stats">
        <div class="stat"><b>${S.xp}</b><span>XP</span></div><div class="stat"><b>${streakNow()}</b><span>${T('серия')}</span></div>
        <div class="stat"><b>${learnedCount()}</b><span>${T('слов')}</span></div><div class="stat"><b>${Object.keys(S.written).length}</b><span>${T('прописано')}</span></div>
      </div>
      <div class="section"><div class="section-head"><h2>${T('Паспорт')}</h2><span class="sub">${T('печати уроков и городов')}</span></div>
      ${LEVELS.map((lv) => { const cc = cityOf(lv.id); return `<div class="pass-row"><div class="seal lg-mini ${S.boss[lv.id] ? '' : 'empty'}">${cc.char}</div>
        <div style="flex:1"><div class="sub" style="margin-bottom:6px">${T('Уровень')} ${lv.id} · ${cc.name} · ${lv.hsk}</div>
        <div class="row" style="gap:8px">${lv.units.map((u, i) => `<div class="seal mini ${S.units[`${lv.id}-${i}`] ? '' : 'empty'}" title="${esc(u.title)}">${u.char}</div>`).join('')}</div></div></div>`; }).join('')}</div>
      <div class="section"><div class="section-head"><h2>${T('Достижения')}</h2><span class="sub">${S.ach.length}/${ACHIEVEMENTS.length}</span></div>
      <div class="ach">${ACHIEVEMENTS.map((a) => `<div class="ach-item ${S.ach.includes(a.id) ? 'got' : ''}"><div class="seal ${S.ach.includes(a.id) ? '' : 'empty'}">${a.zh}</div><div><b>${a.name}</b><span>${a.desc}</span></div></div>`).join('')}</div></div>
      <div class="section"><div class="section-head"><h2>${T('Настройки')}</h2></div>
        <div class="field"><span>${T('Язык обучения')}</span><div class="lang-pick">${langButtons()}</div></div>
        <div class="field"><span>${T('Цель на день')}</span><div class="stepper"><button data-act="goal" data-d="-10" aria-label="${T('Меньше')}">−</button><b>${S.goal} XP</b><button data-act="goal" data-d="10" aria-label="${T('Больше')}">+</button></div></div>
        <div class="field"><span>${T('Очистить чат с учителем')}</span><button class="btn ghost" style="padding:8px 14px" data-act="clear-chat">${T('Очистить')}</button></div>
        <div class="field"><span>${T('Сбросить весь прогресс')}</span><button class="btn ghost" style="padding:8px 14px" data-act="reset">${T('Сбросить')}</button></div>
      </div>`;
  }

  // ---------- Шторка ----------
  const sheet = $('#sheet');
  function openSheet(html) {
    $('#sheet-content').innerHTML = html; sheet.hidden = false; document.body.style.overflow = 'hidden';
    if (ver('6.1')) { try { tg.BackButton.show(); } catch (e) {} }
  }
  function closeSheet() {
    sheet.hidden = true; document.body.style.overflow = ''; L = null; H = null; stopGame();
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    if (ver('6.1')) { try { tg.BackButton.hide(); } catch (e) {} }
    render();
  }
  sheet.addEventListener('click', (e) => { if (e.target === sheet) closeSheet(); });

  // ---------- Урок-игра: жизни, комбо, разные задания ----------
  let L = null;
  const WORD_TYPES = ['zh2ru', 'ru2zh', 'audio', 'zh2py'];
  function wordQ(it, pool, type) {
    type = type || WORD_TYPES[Math.floor(Math.random() * WORD_TYPES.length)];
    const others = shuffle(pool.filter((p) => p.id !== it.id && p.zh !== it.zh && p.ru !== it.ru && p.py !== it.py)).slice(0, 3);
    return { type, it, opts: shuffle([it, ...others]) };
  }
  function buildQ(sent, lvl) {
    // На высоких уровнях добавляем лишние слова-ловушки
    const extra = lvl >= 2 ? shuffle(SENTS.filter((s) => s.id !== sent.id && s.lvl === lvl).flatMap((s) => s.toks).filter((t) => !sent.toks.includes(t))).slice(0, lvl >= 3 ? 2 : 1) : [];
    return { type: 'build', sent, tiles: shuffle(sent.toks.concat(extra).map((t) => ({ t }))), picked: [] };
  }
  const matchQ = (items) => ({ type: 'match', pairs: shuffle(items.filter((x) => x.zh.length <= 6)).slice(0, 4), done: [], sel: null, mist: false });

  function startLesson(o) {
    const pool = o.pool && o.pool.length >= 4 ? o.pool : openItems().length >= 4 ? openItems() : levelItems(0);
    let qs = o.qs;
    if (!qs) {
      qs = shuffle(o.items).slice(0, o.count || 10).map((it) => wordQ(it, pool));
      (o.sents || []).forEach((s) => qs.splice(1 + Math.floor(Math.random() * qs.length), 0, buildQ(s, o.level || 0)));
      if (o.match) { const mq = matchQ(o.items); if (mq.pairs.length >= 3) qs.push(mq); }
    }
    L = { ...o, qs, phase: o.learn ? 'learn' : 'quiz', i: 0, qi: 0, correct: 0, wrong: [], hearts: o.hearts == null ? null : o.hearts, combo: 0, maxCombo: 0, xp: 0, answered: false };
    openSheet(''); drawLesson();
  }
  function heartsHtml() {
    if (L.hearts == null) return '';
    const mx = L.maxHearts || 3;
    return `<span class="hearts" aria-label="${T('Жизни: {a} из {b}', { a: L.hearts, b: mx })}">${'<i class="on">♥</i>'.repeat(Math.max(0, L.hearts))}${'<i>♥</i>'.repeat(Math.max(0, mx - L.hearts))}</span>`;
  }
  function lessonTop() {
    return `<div class="lesson-top">${heartsHtml()}<div class="progress"><i style="width:${(L.qi / L.qs.length) * 100}%"></i></div>
      ${L.combo >= 2 ? `<span class="combo">×${L.combo}</span>` : `<span class="sub">${L.qi + 1}/${L.qs.length}</span>`}</div>`;
  }
  function drawLesson() {
    const c = $('#sheet-content');
    if (L.phase === 'learn') {
      const it = L.items[L.i];
      c.innerHTML = `<div class="lesson-top"><span class="sub">${esc(L.title)} · ${T('карточка')} ${L.i + 1}/${L.items.length}</span></div>
        <div class="progress"><i style="width:${((L.i + 1) / L.items.length) * 100}%"></i></div>
        <div class="card"><div class="card-zh ${it.zh.length > 4 ? 'long' : ''}">${esc(it.zh)}</div><div class="card-py">${esc(it.py)}</div><div class="card-ru">${esc(it.ru)}</div>
        <button class="listen" data-act="say" data-zh="${esc(it.zh)}" aria-label="${T('Послушать')}" style="width:64px;height:64px;margin-top:20px">${ICON_PLAY}</button></div>
        <div class="nav"><button class="btn ghost" data-act="l-prev" ${L.i === 0 ? 'disabled' : ''}>${T('Назад')}</button>
        <button class="btn" data-act="l-next">${L.i === L.items.length - 1 ? T('К заданиям') : T('Дальше')}</button></div>
        <button class="btn ghost block" style="margin-top:10px" data-act="l-skip">${T('Сразу к заданиям')}</button>`;
      speak(it.zh); return;
    }
    if (L.phase === 'fail') return drawFail();
    if (L.phase === 'done') return drawResult();
    const q = L.qs[L.qi]; L.answered = false;
    let prompt = ''; let body = '';
    const longCls = (z) => (z.length > 4 ? 'long' : '');
    if (WORD_TYPES.includes(q.type)) {
      let optHz = false;
      if (q.type === 'zh2ru') prompt = `<div class="q-label">${T('Что это значит?')}</div><div class="q hz ${longCls(q.it.zh)}">${esc(q.it.zh)}</div><div class="phrase-py">${esc(q.it.py)}</div>`;
      if (q.type === 'ru2zh') { prompt = `<div class="q-label">${T('Как сказать по-китайски?')}</div><div class="q">${esc(q.it.ru)}</div>`; optHz = true; }
      if (q.type === 'audio') { prompt = `<div class="q-label">${T('Послушайте и выберите')}</div><button class="listen" data-act="say" data-zh="${esc(q.it.zh)}" aria-label="${T('Послушать ещё раз')}">${ICON_PLAY}</button>`; optHz = true; }
      if (q.type === 'zh2py') prompt = `<div class="q-label">${T('Выберите правильный пиньинь')}</div><div class="q hz ${longCls(q.it.zh)}">${esc(q.it.zh)}</div>`;
      const label = (o) => (q.type === 'zh2ru' ? o.ru : q.type === 'zh2py' ? o.py : o.zh);
      body = `<div class="options">${q.opts.map((o, k) => `<button class="opt ${optHz ? 'hz' : ''}" data-act="answer" data-k="${k}">${esc(label(o))}</button>`).join('')}</div>`;
      if (q.type === 'audio') setTimeout(() => speak(q.it.zh), 250);
    } else if (q.type === 'tone') {
      prompt = `<div class="q-label">${T('Какой тон?')}</div><div class="q hz">${esc(q.it.zh)}</div><button class="listen" data-act="say" data-zh="${esc(q.it.zh)}" aria-label="${T('Послушать')}">${ICON_PLAY}</button>`;
      const marks = [['ā', T('1 · ровный')], ['á', T('2 · вверх')], ['ǎ', T('3 · вниз-вверх')], ['à', T('4 · вниз')]];
      body = `<div class="options tone-grid">${marks.map((m, k) => `<button class="opt tone" data-act="answer" data-k="${k}"><b>${m[0]}</b><span>${T(m[1])}</span></button>`).join('')}</div>`;
      setTimeout(() => speak(q.it.zh), 250);
    } else if (q.type === 'build') {
      prompt = `<div class="q-label">${T('Соберите фразу')}</div><div class="q">${esc(q.sent.ru)}</div>`;
      body = `<div class="build-answer" id="b-ans">${q.picked.map((ti) => `<button class="tile hz" data-act="b-back" data-i="${ti}">${esc(q.tiles[ti].t)}</button>`).join('') || `<span class="sub">${T('Нажимайте на слова ниже')}</span>`}</div>
        <div class="build-bank">${q.tiles.map((t, ti) => `<button class="tile hz" data-act="b-pick" data-i="${ti}" ${q.picked.includes(ti) ? 'disabled' : ''}>${esc(t.t)}</button>`).join('')}</div>
        <button class="btn block" style="margin-top:16px" data-act="b-check" ${q.picked.length ? '' : 'disabled'}>${T('Проверить')}</button>`;
    } else if (q.type === 'match') {
      prompt = `<div class="q-label">${T('Соедините пары')}</div>`;
      if (!q.right) q.right = shuffle(q.pairs.map((p) => p.id));
      const ru = (id) => q.pairs.find((p) => p.id === id).ru;
      body = `<div class="match"><div>${q.pairs.map((p) => `<button class="opt hz m ${q.done.includes(p.id) ? 'right' : ''} ${q.sel === p.id ? 'sel' : ''}" data-act="m-left" data-id="${p.id}" ${q.done.includes(p.id) ? 'disabled' : ''}>${esc(p.zh)}</button>`).join('')}</div>
        <div>${q.right.map((id) => `<button class="opt m ${q.done.includes(id) ? 'right' : ''}" data-act="m-right" data-id="${id}" ${q.done.includes(id) ? 'disabled' : ''}>${esc(ru(id))}</button>`).join('')}</div></div>`;
    }
    c.innerHTML = `${lessonTop()}<div class="prompt">${prompt}</div>${body}<div class="feedback" id="fb"></div><div id="cont"></div>`;
  }

  function right(item, sayText) {
    L.correct++; L.combo++; L.maxCombo = Math.max(L.maxCombo, L.combo);
    const gain = 10 + Math.min(L.combo - 1, 5) * 2; L.xp += gain;
    haptic.ok();
    const fb = $('#fb'); if (fb) { fb.className = 'feedback good'; fb.textContent = L.combo >= 2 ? T('Верно! Комбо ×{c}, +{g} XP', { c: L.combo, g: gain }) : T('Верно! +{g} XP', { g: gain }); }
    if (item && ITEMS[item.id]) { S.learned[item.id] = 1; if (S.mistakes[item.id]) { S.mistakes[item.id]--; if (S.mistakes[item.id] <= 0) delete S.mistakes[item.id]; } }
    if (sayText) speak(sayText);
    setTimeout(nextQ, 1000);
  }
  function wrong(item, correctHtml, sayText) {
    L.combo = 0; haptic.bad();
    if (L.hearts != null) L.hearts--;
    if (item) { L.wrong.push(item); if (ITEMS[item.id]) S.mistakes[item.id] = (S.mistakes[item.id] || 0) + 1; }
    const fb = $('#fb'); if (fb) { fb.className = 'feedback bad'; fb.innerHTML = correctHtml; }
    if (sayText) speak(sayText);
    const hs = $('.hearts'); if (hs) { hs.outerHTML = heartsHtml(); $('.hearts').classList.add('shake'); }
    $('#cont').innerHTML = `<button class="btn block" style="margin-top:12px" data-act="next-q">${L.hearts === 0 ? T('Жизни закончились') : T('Дальше')}</button>`;
  }
  function answer(k) {
    if (!L || L.answered) return; L.answered = true;
    const q = L.qs[L.qi]; const btns = $$('.opt');
    btns.forEach((b) => { b.disabled = true; });
    if (q.type === 'tone') {
      const t = toneOf(q.it.py) - 1; btns[t].classList.add('right');
      if (k === t) right(q.it, null);
      else { btns[k].classList.add('wrong'); wrong(q.it, `${T('Это {n}-й тон:', { n: t + 1 })} <span class="hz">${esc(q.it.zh)}</span> ${esc(q.it.py)} — ${esc(q.it.ru)}`, q.it.zh); }
      return;
    }
    const ok = q.opts[k].id === q.it.id;
    btns.forEach((b, i) => { if (q.opts[i].id === q.it.id) b.classList.add('right'); });
    if (ok) right(q.it, q.type !== 'audio' ? q.it.zh : null);
    else { btns[k].classList.add('wrong'); wrong(q.it, `${T('Правильно:')} <span class="hz">${esc(q.it.zh)}</span> — ${esc(q.it.py)} — ${esc(q.it.ru)}`, q.it.zh); }
  }
  function nextQ() {
    if (!L || L.phase !== 'quiz') return;
    if (L.hearts === 0) { L.phase = 'fail'; drawLesson(); return; }
    L.qi++; if (L.qi >= L.qs.length) L.phase = 'done'; drawLesson();
  }

  function finishCommon() {
    const h = hwToday();
    if (L.kind === 'unit' || L.kind === 'boss') h.lesson++;
    if (L.kind === 'daily') h.words = true;
    if (L.game) markGame(L.game);
    if (L.kind === 'slang') S.slangDone = true;
  }
  function drawFail() {
    const xp = Math.round(L.xp / 2); addXP(xp); finishCommon(); checkAch(); save();
    const ch = L.kind === 'boss' ? cityOf(L.level).char : L.kind === 'unit' ? LEVELS[L.level].units[L.unit].char : '再';
    $('#sheet-content').innerHTML = `<div class="result"><h2>${T('Жизни закончились')}</h2>
      <div class="seal lg empty">${ch}</div>
      <p class="sub">${T('Уходим на второй круг. Ошибки сохранены в «Работе над ошибками», а за старание вы получили +{xp} XP.', { xp })}</p>
      <div class="nav"><button class="btn ghost" data-act="close">${T('Выйти')}</button><button class="btn" data-act="retry">${T('Ещё раз')}</button></div></div>`;
  }
  function drawResult() {
    const total = L.qs.length; const acc = Math.round((L.correct / total) * 100);
    const st = acc >= 90 ? 3 : acc >= 70 ? 2 : 1;
    const xp = L.xp + (st === 3 ? 20 : 0) + (L.kind === 'boss' && acc >= 60 ? 50 : 0);
    addXP(xp); S.lessons++; finishCommon();
    let stampHtml = ''; let title = acc >= 90 ? T('太棒了！Отлично!') : acc >= 70 ? T('不错！Хорошо!') : T('加油！Можно лучше');
    if ((L.kind === 'unit' || L.kind === 'boss') && acc < 60) {
      stampHtml = `<div class="seal lg empty">${L.kind === 'boss' ? cityOf(L.level).char : LEVELS[L.level].units[L.unit].char}</div><div class="sub">${T('Наберите 60% и больше, чтобы получить печать')}</div>`;
    } else if (L.kind === 'unit') {
      const key = `${L.level}-${L.unit}`; const first = !S.units[key];
      S.units[key] = Math.max(S.units[key] || 0, st);
      stampHtml = `<div class="seal lg ${first ? 'stamp-in' : ''}">${LEVELS[L.level].units[L.unit].char}</div><div class="sub">${first ? T('Печать урока в паспорте') : T('Печать уже в паспорте')}</div>`;
      if (first) setTimeout(haptic.heavy, 300);
    } else if (L.kind === 'boss') {
      const first = !S.boss[L.level]; S.boss[L.level] = Math.max(S.boss[L.level] || 0, st);
      const cc = cityOf(L.level); const next = LEVELS[L.level + 1];
      if (first) title = T('{c} пройден!', { c: cc.name });
      stampHtml = `<div class="seal lg boss-big ${first ? 'stamp-in' : ''}">${cc.char}</div><div class="sub">${first && next ? T('Открыт новый город: {c}', { c: cityOf(next.id).name }) : first ? T('Вы прошли весь Китай!') : T('Город уже пройден')}</div>`;
      if (first) { setTimeout(haptic.heavy, 300); if (next) { pathLevel = next.id; writeLevel = next.id; S.city = next.city; applyCity(); } }
    }
    checkAch(); save();
    $('#sheet-content').innerHTML = `<div class="result">
      <h2>${title}</h2>${stampHtml}
      <div class="big-stars">${[1, 2, 3].map((i) => (i <= st ? '★' : '<span class="off">★</span>')).join('')}</div>
      <div class="stats" style="grid-template-columns:repeat(3,1fr)">
        <div class="stat"><b>+${xp}</b><span>XP</span></div><div class="stat"><b>${acc}%</b><span>${T('точность')}</span></div><div class="stat"><b>×${L.maxCombo}</b><span>${T('лучшее комбо')}</span></div></div>
      <div class="nav">${L.wrong.some((x) => ITEMS[x.id]) ? `<button class="btn ghost" data-act="retry-wrong">${T('Повторить ошибки')}</button>` : ''}<button class="btn" data-act="close">${T('Готово')}</button></div></div>`;
  }

  function startUnit(l, u) {
    const un = LEVELS[l].units[u];
    startLesson({ title: un.title, kind: 'unit', level: l, unit: u, items: unitItems(l, u), pool: levelItems(l), learn: !S.units[`${l}-${u}`],
      sents: SENTS.filter((s) => s.lvl === l && s.unit === u).slice(0, l >= 3 ? 2 : 1), match: true, count: 8, hearts: 3, maxHearts: 3 });
  }
  function startBoss(l) {
    const items = levelItems(l);
    startLesson({ title: T('Испытание: {c}', { c: cityOf(l).name }), kind: 'boss', level: l, items, pool: items,
      sents: shuffle(SENTS.filter((s) => s.lvl === l)).slice(0, 2), match: true, count: 12, hearts: 3, maxHearts: 3 });
  }

  // ---------- Мини-игры ----------
  let G = null; let gTimer = null;
  function stopGame() { clearInterval(gTimer); gTimer = null; G = null; }
  function markGame(id) { hwToday().game = true; if (!S.games.played.includes(id)) S.games.played.push(id); }
  function startGame(g) {
    stopGame();
    if (g === 'pairs') startPairs();
    else if (g === 'blitz') startBlitz();
    else if (g === 'build') {
      const pool = SENTS.filter((s) => s.lvl <= maxOpenLevel());
      startLesson({ title: T('Собери фразу'), kind: 'game', game: 'build', items: [], qs: shuffle(pool).slice(0, 5).map((s) => buildQ(s, s.lvl)), hearts: 3, maxHearts: 3 });
    } else if (g === 'tones') {
      const pool = TONE_ITEMS.filter((x) => x.lvl <= Math.max(1, maxOpenLevel()));
      startLesson({ title: T('Угадай тон'), kind: 'game', game: 'tones', items: [], qs: shuffle(pool).slice(0, 10).map((it) => ({ type: 'tone', it })), hearts: 3, maxHearts: 3 });
    }
  }
  function startPairs() {
    const items = shuffle(openItems().filter((x) => x.zh.length <= 4)).slice(0, 6);
    const cards = shuffle(items.flatMap((it) => [{ id: it.id, side: 'zh', text: it.zh }, { id: it.id, side: 'ru', text: it.ru }]));
    G = { kind: 'pairs', cards, done: [], sel: null, t0: Date.now(), penalty: 0 };
    openSheet(''); drawPairs();
    gTimer = setInterval(() => { const t = $('#g-time'); if (t && G) t.textContent = Math.round((Date.now() - G.t0) / 1000 + G.penalty) + ' ' + T('с'); }, 250);
  }
  function drawPairs() {
    $('#sheet-content').innerHTML = `<div class="lesson-top"><h3 style="flex:1">${T('Пары на время')}</h3><span class="combo" id="g-time">${Math.round((Date.now() - G.t0) / 1000 + G.penalty)} ${T('с')}</span></div>
      <p class="sub">${T('Найдите пары: иероглиф и перевод. Ошибка — плюс 3 секунды.')}</p>
      <div class="pairs">${G.cards.map((c, i) => `<button class="pcard ${c.side === 'zh' ? 'hz' : ''} ${G.done.includes(c.id) ? 'gone' : ''} ${G.sel === i ? 'sel' : ''}" data-act="pair" data-i="${i}" ${G.done.includes(c.id) ? 'disabled' : ''}>${esc(c.text)}</button>`).join('')}</div>`;
  }
  function pairClick(i) {
    if (!G || G.kind !== 'pairs') return;
    const c = G.cards[i];
    if (G.sel === null) { G.sel = i; haptic.tap(); if (c.side === 'zh') speak(c.text); drawPairs(); return; }
    if (G.sel === i) { G.sel = null; drawPairs(); return; }
    const a = G.cards[G.sel];
    if (a.id === c.id && a.side !== c.side) {
      G.done.push(c.id); G.sel = null; haptic.ok(); S.learned[c.id] = 1;
      if (G.done.length === G.cards.length / 2) {
        const sec = Math.round((Date.now() - G.t0) / 1000 + G.penalty);
        const best = !S.games.pairsBest || sec < S.games.pairsBest; if (best) S.games.pairsBest = sec;
        markGame('pairs'); addXP(30); checkAch(); save(); clearInterval(gTimer);
        $('#sheet-content').innerHTML = `<div class="result"><h2>${best ? T('Новый рекорд!') : T('Все пары найдены')}</h2><div class="seal lg stamp-in">对</div>
          <div class="stats" style="grid-template-columns:repeat(2,1fr)"><div class="stat"><b>${sec} ${T('с')}</b><span>${T('время')}</span></div><div class="stat"><b>+30</b><span>XP</span></div></div>
          <div class="nav"><button class="btn ghost" data-act="close">${T('Готово')}</button><button class="btn" data-act="game" data-g="pairs">${T('Ещё раз')}</button></div></div>`;
        return;
      }
      drawPairs();
    } else {
      G.penalty += 3; G.sel = null; haptic.bad();
      const el = $$('.pcard')[i]; if (el) el.classList.add('shake', 'wrong');
      setTimeout(() => G && drawPairs(), 350);
    }
  }
  function startBlitz() {
    G = { kind: 'blitz', end: Date.now() + 60000, score: 0, pool: openItems(), q: null, lock: false };
    openSheet(''); nextBlitz();
    gTimer = setInterval(() => {
      if (!G) return; const left = Math.max(0, Math.ceil((G.end - Date.now()) / 1000));
      const t = $('#g-time'); if (t) t.textContent = left + ' ' + T('с');
      if (left <= 0) endBlitz();
    }, 200);
  }
  function nextBlitz() {
    const it = G.pool[Math.floor(Math.random() * G.pool.length)]; G.q = wordQ(it, G.pool, 'zh2ru'); G.lock = false;
    $('#sheet-content').innerHTML = `<div class="lesson-top"><span class="combo" id="g-time">${Math.max(0, Math.ceil((G.end - Date.now()) / 1000))} ${T('с')}</span><div style="flex:1"></div><b>${T('Очки: {n}', { n: G.score })}</b></div>
      <div class="prompt"><div class="q hz ${it.zh.length > 4 ? 'long' : ''}">${esc(it.zh)}</div><div class="phrase-py">${esc(it.py)}</div></div>
      <div class="options">${G.q.opts.map((o, k) => `<button class="opt" data-act="blitz" data-k="${k}">${esc(o.ru)}</button>`).join('')}</div>
      <p class="sub" style="text-align:center;margin-top:12px">${T('Ошибка отнимает 3 секунды')}</p>`;
  }
  function blitzAnswer(k) {
    if (!G || G.kind !== 'blitz' || G.lock) return;
    if (G.q.opts[k].id === G.q.it.id) { G.score++; haptic.ok(); S.learned[G.q.it.id] = 1; nextBlitz(); }
    else { G.lock = true; haptic.bad(); G.end -= 3000; const b = $$('.opt')[k]; if (b) b.classList.add('wrong', 'shake'); setTimeout(() => G && nextBlitz(), 350); }
  }
  function endBlitz() {
    clearInterval(gTimer); const sc = G.score; const best = sc > S.games.blitzBest; if (best) S.games.blitzBest = sc;
    markGame('blitz'); addXP(sc * 3); checkAch(); save(); G = null;
    $('#sheet-content').innerHTML = `<div class="result"><h2>${best && sc ? T('Новый рекорд!') : T('Время вышло')}</h2><div class="seal lg stamp-in">快</div>
      <div class="stats" style="grid-template-columns:repeat(2,1fr)"><div class="stat"><b>${sc}</b><span>${T('слов')}</span></div><div class="stat"><b>+${sc * 3}</b><span>XP</span></div></div>
      <div class="nav"><button class="btn ghost" data-act="close">${T('Готово')}</button><button class="btn" data-act="game" data-g="blitz">${T('Ещё раз')}</button></div></div>`;
  }

  // ---------- Пробный HSK ----------
  let H = null;
  function startHSK() { H = { i: 0, correct: 0, answered: false, t0: Date.now() }; openSheet(''); drawHSK(); }
  function drawHSK() {
    const c = $('#sheet-content');
    if (H.i >= HSK_TEST.length) {
      const pct = Math.round((H.correct / HSK_TEST.length) * 100);
      const mins = Math.max(1, Math.round((Date.now() - H.t0) / 60000));
      S.hskBest = Math.max(S.hskBest, pct); addXP(H.correct * 5); S.lessons++; checkAch(); save();
      c.innerHTML = `<div class="result"><h2>${T('Результат пробного HSK')}</h2>
        <div class="seal lg stamp-in ${pct >= 60 ? '' : 'empty'}">${pct >= 60 ? '合' : '再'}</div>
        <div class="sub">${pct >= 60 ? T('Порог 60% пройден') : T('Пока ниже порога 60%')}</div>
        <div class="stats" style="grid-template-columns:repeat(3,1fr)"><div class="stat"><b>${pct}%</b><span>${T('результат')}</span></div>
        <div class="stat"><b>${H.correct}/${HSK_TEST.length}</b><span>${T('верно')}</span></div><div class="stat"><b>${mins}</b><span>${T('мин')}</span></div></div>
        <div class="nav"><button class="btn ghost" data-act="hsktest">${T('Пройти снова')}</button><button class="btn" data-act="close">${T('Готово')}</button></div></div>`;
      if (pct >= 60) haptic.heavy();
      return;
    }
    const q = HSK_TEST[H.i]; H.answered = false;
    const isHz = q.o.every((x) => HAN.test(x)); const gap = HAN.test(q.q) && q.q.includes('___');
    c.innerHTML = `<div class="lesson-top"><div class="progress"><i style="width:${(H.i / HSK_TEST.length) * 100}%"></i></div><span class="sub">${H.i + 1}/${HSK_TEST.length}</span></div>
      <div class="prompt"><div class="q-label">${q.say ? T('Аудирование') : gap ? T('Вставьте пропущенное слово') : T('Лексика')}</div>
      ${q.say ? `<button class="listen" data-act="say" data-zh="${esc(q.say)}" aria-label="${T('Послушать')}">${ICON_PLAY}</button><div class="sub" style="margin-top:8px">${esc(q.q)}</div>`
        : `<div class="q ${gap ? 'hz long' : ''}">${esc(q.q)}</div>`}</div>
      <div class="options">${q.o.map((o, k) => `<button class="opt ${isHz ? 'hz' : ''}" data-act="h-answer" data-k="${k}">${esc(o)}</button>`).join('')}</div>
      <div class="feedback" id="fb"></div><div id="cont"></div>`;
    if (q.say) setTimeout(() => speak(q.say), 250);
  }
  function hAnswer(k) {
    if (!H || H.answered) return; H.answered = true;
    const q = HSK_TEST[H.i]; const btns = $$('.opt');
    btns.forEach((b, i) => { b.disabled = true; if (i === q.a) b.classList.add('right'); });
    if (k === q.a) { H.correct++; haptic.ok(); setTimeout(() => { if (H) { H.i++; drawHSK(); } }, 700); }
    else { btns[k].classList.add('wrong'); haptic.bad(); $('#cont').innerHTML = `<button class="btn block" style="margin-top:12px" data-act="h-next">${T('Дальше')}</button>`; }
  }

  // ---------- Онбординг ----------
  function langButtons() {
    return Object.entries(LANGS).map(([k, v]) => `<button class="chip" data-act="lang" data-lang="${k}" aria-pressed="${k === LANG}">${v}</button>`).join('');
  }
  function onboarding() {
    openSheet(`<div class="onboard"><div class="seal lg stamp-in">飞</div>
      <h2>${T('Рейс в Китай')}</h2>
      <div class="lang-pick" role="group" aria-label="${T('Язык обучения')}">${langButtons()}</div>
      <p class="sub">${T('Пять уровней — пять остановок: Самолёт, Пекин, Шанхай, Гуанчжоу и Синьцзян. В каждом городе 4 урока и испытание. Весь путь с вами учитель {t}.', { t: TEACHER.zh })}</p>
      <div class="choice">
        <button data-act="ob" data-l="0"><b>飞 ${T('Самолёт: с нуля')}</b><span class="sub">${T('Тоны, цифры, первые иероглифы')}</span></button>
        <button data-act="ob" data-l="1"><b>京 ${T('Пекин: знаю пару слов')}</b><span class="sub">HSK 1–2</span></button>
        <button data-act="ob" data-l="2"><b>沪 ${T('Шанхай: уже говорю')}</b><span class="sub">HSK 3–4</span></button>
        <button data-act="ob" data-l="3"><b>穗 ${T('Гуанчжоу: продвинутый')}</b><span class="sub">${T('HSK 5 и выше')}</span></button>
      </div></div>`);
  }

  // ---------- Утилиты ----------
  let tt;
  function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => el.classList.remove('show'), 2400); }
  function openLink(url) { if (ver('6.1') && tg.openLink) tg.openLink(url); else window.open(url, '_blank', 'noopener'); }
  function confirmBox(text, cb) { if (ver('6.2')) { try { tg.showConfirm(text, cb); return; } catch (e) {} } cb(window.confirm(text)); }

  // ---------- События ----------
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]'); if (!el || el.disabled) return;
    const a = el.dataset.act; const d = el.dataset;
    switch (a) {
      case 'tab': haptic.tap(); tab = d.tab; render(); break;
      case 'practice': haptic.tap(); if (!sheet.hidden) closeSheet(); tab = 'practice'; practiceTab = d.p; render(); break;
      case 'focus-chat': { const i = $('#msg'); if (i) { i.focus(); i.placeholder = T('Предложение со словом {w}', { w: dailyWords()[0].zh }); } break; }
      case 'city': haptic.tap(); S.city = d.city; save(); applyCity(); render(); break;
      case 'level': haptic.tap(); pathLevel = +d.l; render(); break;
      case 'media': haptic.tap(); mediaTab = d.m; render(); break;
      case 'say': speak(d.zh); break;
      case 'say-msg': { const m = CHAT[+d.i]; const t = m && m.text.match(/[\u3400-\u9fff，。？！、]+/g); if (t) speak(t.join('，')); break; }
      case 'msg': if (el.classList.contains('open')) speak(d.zh); else el.classList.add('open'); haptic.tap(); break;
      case 'open': openLink(d.url); break;
      case 'unit': {
        const l = +d.l, u = +d.u;
        if (!unitOpen(l, u) && !S.units[`${l}-${u}`]) { haptic.bad(); toast(l > maxOpenLevel() ? T('Сначала пройдите испытание предыдущего города') : T('Сначала пройдите предыдущий урок')); break; }
        startUnit(l, u); break;
      }
      case 'boss': {
        const l = +d.l;
        if (!bossOpen(l) && !S.boss[l]) { haptic.bad(); toast(T('Испытание откроется после всех 4 уроков города')); break; }
        startBoss(l); break;
      }
      case 'daily': startLesson({ title: T('Слова дня'), kind: 'daily', items: dailyWords(), learn: true, hearts: 3, maxHearts: 3 }); break;
      case 'topic': {
        const t = TOPICS.find((x) => x.id === d.id);
        openSheet(`<h2 style="padding-right:44px"><span class="hz" style="color:var(--accent)">${t.zh}</span> ${t.name}</h2><p class="sub">${t.hint}</p>
          <button class="btn block" data-act="topic-quiz" data-id="${t.id}" style="margin:6px 0 14px">${T('Тренировать фразы')}</button>
          <div class="list">${topicItems(t.id).map(phraseRow).join('')}</div>`); break;
      }
      case 'topic-quiz': { const t = TOPICS.find((x) => x.id === d.id); startLesson({ title: t.name, kind: 'topic', items: topicItems(t.id), pool: topicItems(t.id), match: true, count: 8, hearts: 3, maxHearts: 3 }); break; }
      case 'slang-quiz': startLesson({ title: T('Сленг'), kind: 'slang', items: shuffle(slangItems()).slice(0, 10), pool: slangItems(), hearts: 3, maxHearts: 3 }); break;
      case 'video-quiz': {
        const vi = +d.i; const v = VIDEOS[vi];
        const items = v.lines.map((l, i) => ({ id: `v-${vi}-${i}`, zh: l[0], py: l[1], ru: l[2] }));
        const pool = items.concat(VIDEOS.flatMap((vv, j) => (j === vi ? [] : vv.lines.map((l, i) => ({ id: `v-${j}-${i}`, zh: l[0], py: l[1], ru: l[2] })))));
        startLesson({ title: v.title, kind: 'video', items, pool, learn: true }); break;
      }
      case 'review': {
        const ids = Object.keys(S.mistakes).filter((id) => ITEMS[id]);
        if (!ids.length) { toast(T('Ошибок для повтора нет')); break; }
        startLesson({ title: T('Работа над ошибками'), kind: 'review', items: shuffle(ids.map((id) => ITEMS[id])).slice(0, 10) }); break;
      }
      case 'game': startGame(d.g); break;
      case 'pair': pairClick(+d.i); break;
      case 'blitz': blitzAnswer(+d.k); break;
      case 'l-next': haptic.tap(); if (L.i < L.items.length - 1) L.i++; else L.phase = 'quiz'; drawLesson(); break;
      case 'l-prev': haptic.tap(); if (L.i > 0) { L.i--; drawLesson(); } break;
      case 'l-skip': L.phase = 'quiz'; drawLesson(); break;
      case 'answer': answer(+d.k); break;
      case 'next-q': nextQ(); break;
      case 'b-pick': { if (L.answered) break; const q = L.qs[L.qi]; q.picked.push(+d.i); haptic.tap(); speak(q.tiles[+d.i].t); drawLesson(); break; }
      case 'b-back': { if (L.answered) break; const q = L.qs[L.qi]; q.picked = q.picked.filter((x) => x !== +d.i); haptic.tap(); drawLesson(); break; }
      case 'b-check': {
        if (L.answered) break; L.answered = true;
        const q = L.qs[L.qi]; const built = q.picked.map((i) => q.tiles[i].t).join('');
        const target = q.sent.toks.join('');
        $$('.tile').forEach((b) => { b.disabled = true; }); el.disabled = true;
        if (built === target) { $('#b-ans').classList.add('ok'); right(null, target); }
        else { $('#b-ans').classList.add('bad'); wrong({ id: q.sent.id, zh: target, py: q.sent.py, ru: q.sent.ru }, `${T('Правильно:')} <span class="hz">${esc(q.sent.toks.join(' '))}</span><br>${esc(q.sent.py)}`, target); }
        break;
      }
      case 'm-left': { if (L.answered) break; const q = L.qs[L.qi]; q.sel = d.id; haptic.tap(); speak(q.pairs.find((p) => p.id === d.id).zh); drawLesson(); break; }
      case 'm-right': {
        if (L.answered) break;
        const q = L.qs[L.qi]; if (!q.sel) { toast(T('Сначала выберите иероглиф слева')); break; }
        if (q.sel === d.id) {
          q.done.push(d.id); q.sel = null; haptic.ok(); if (ITEMS[d.id]) S.learned[d.id] = 1;
          drawLesson();
          if (q.done.length === q.pairs.length) {
            L.answered = true;
            if (!q.mist) right(null, null);
            else { L.combo = 0; const fb = $('#fb'); fb.className = 'feedback'; fb.textContent = T('Все пары найдены'); setTimeout(nextQ, 900); }
          }
        } else {
          q.mist = true; q.sel = null; L.combo = 0; haptic.bad();
          if (L.hearts != null) L.hearts--;
          drawLesson();
          const fb = $('#fb'); fb.className = 'feedback bad'; fb.textContent = L.hearts === 0 ? T('Жизни закончились') : T('Это не пара. Минус жизнь');
          if (L.hearts === 0) { L.answered = true; setTimeout(() => { if (L) { L.phase = 'fail'; drawLesson(); } }, 800); }
        }
        break;
      }
      case 'retry': {
        const o = L;
        if (o.kind === 'unit') startUnit(o.level, o.unit);
        else if (o.kind === 'boss') startBoss(o.level);
        else if (o.game) startGame(o.game);
        else startLesson({ title: o.title, kind: o.kind, items: o.items, pool: o.pool, hearts: o.maxHearts || 3, maxHearts: o.maxHearts || 3, match: o.match, count: o.count });
        break;
      }
      case 'retry-wrong': { const w = L.wrong.filter((x) => ITEMS[x.id]); startLesson({ title: L.title + T(': ошибки'), kind: 'review', items: w }); break; }
      case 'hsktest': startHSK(); break;
      case 'h-answer': hAnswer(+d.k); break;
      case 'h-next': H.i++; drawHSK(); break;
      case 'hsk-target': S.hskTarget = Math.min(7, Math.max(1, S.hskTarget + +d.d)); save(); render(); break;
      case 'goal': S.goal = Math.min(200, Math.max(10, S.goal + +d.d)); save(); render(); break;
      case 'w-level': writeLevel = +d.l; writeChar = null; render(); break;
      case 'w-char': writeChar = d.c; render(); break;
      case 'w-anim': if (writer) { writer.showCharacter(); writer.animateCharacter(); } else toast(T('Анимация доступна при подключении к интернету')); break;
      case 'w-trace': startQuiz(true); break;
      case 'w-memory': startQuiz(false); break;
      case 'ask': sendToTeacher(d.q); break;
      case 'hw-claim': {
        const h = hwToday(); if (h.claimed || !hwTasks().every((t) => t.done)) break;
        h.claimed = true; addXP(50); haptic.heavy();
        CHAT.push({ role: 'assistant', text: T('Задание проверил, всё сделано. 很好！Сегодня вы прошли урок, выучили слова дня, писали иероглифы своей рукой и говорили со мной по-китайски. За {y} года я понял одно: побеждают не самые способные, а те, кто приходит каждый день. До завтра, {name}. +50 XP', { y: TEACHER.years, name: userName }) });
        saveChat(); checkAch(); save(); render(); break;
      }
      case 'clear-chat': confirmBox(T('Очистить переписку с учителем?'), (ok) => { if (ok) { CHAT = []; saveChat(); toast(T('Переписка очищена')); } }); break;
      case 'reset': confirmBox(T('Сбросить весь прогресс? Это нельзя отменить.'), (ok) => { if (ok) { const city = S.city; S = { ...fresh(), city }; dwCache = null; save(); pathLevel = 0; writeLevel = 0; tab = 'home'; render(); setTimeout(onboarding, 200); } }); break;
      case 'ob': S.level = +d.l; S.city = LEVELS[S.level].city; pathLevel = S.level; writeLevel = S.level; S.onboarded = true; dwCache = null; save(); applyCity(); closeSheet(); break;
      case 'lang': {
        if (d.lang === LANG) break;
        setLang(d.lang);
        if (CHAT.length <= 1) { CHAT = []; saveChat(); }
        location.reload(); break;
      }
      case 'close': closeSheet(); break;
    }
  });
  document.addEventListener('submit', (e) => {
    if (e.target.id === 'composer') { e.preventDefault(); const i = $('#msg'); const v = i.value; i.value = ''; sendToTeacher(v); }
  });
  document.addEventListener('change', (e) => {
    if (e.target.dataset.act === 'exam-date') { S.examDate = e.target.value; save(); render(); }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) closeSheet(); });

  // ---------- Старт ----------
  if (tg) {
    try { tg.ready(); tg.expand(); if (ver('7.7')) tg.disableVerticalSwipes(); if (ver('6.1')) tg.BackButton.onClick(() => closeSheet()); } catch (e) {}
  }
  applyCity(); render(); syncFromCloud();
  if (!S.onboarded) setTimeout(onboarding, 300);
})();
