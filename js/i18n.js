// Язык обучения: русский (исходный), английский, испанский.
// Подключается после data.js и словарей, до app.js. Переводит учебные данные на месте
// и даёт функцию T(text, vars) для строк интерфейса.
(() => {
  const LANGS = { ru: 'Русский', en: 'English', es: 'Español' };
  const KEY = 'hanyu_lang';
  const RU_LIKE = ['ru', 'uk', 'be', 'kk', 'uz', 'ky', 'tg', 'az', 'hy', 'ka', 'tk'];

  function detect() {
    try { const saved = localStorage.getItem(KEY); if (LANGS[saved]) return saved; } catch (e) {}
    const tgUser = window.Telegram && Telegram.WebApp && Telegram.WebApp.initDataUnsafe && Telegram.WebApp.initDataUnsafe.user;
    const code = String((tgUser && tgUser.language_code) || navigator.language || 'ru').toLowerCase().slice(0, 2);
    if (code === 'en' || code === 'es') return code;
    return RU_LIKE.includes(code) ? 'ru' : 'en';
  }

  const LANG = detect();
  const DICT = window.I18N_DICT || {};
  const col = LANG === 'en' ? 0 : 1;

  function T(s, vars) {
    let out = s;
    if (LANG !== 'ru' && typeof s === 'string' && DICT[s]) out = DICT[s][col];
    if (vars && typeof out === 'string') out = out.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));
    return out;
  }

  function translate(o) {
    if (!o || typeof o !== 'object') return;
    for (const k of Object.keys(o)) {
      const v = o[k];
      if (typeof v === 'string') { if (DICT[v]) o[k] = DICT[v][col]; }
      else translate(v);
    }
  }

  if (LANG !== 'ru') {
    ['CITIES', 'LEVELS', 'TEACHER', 'TOPICS', 'SLANG', 'CHATS', 'VIDEOS', 'HSK_TEST', 'RANKS', 'ACHIEVEMENTS'].forEach((n) => translate(window[n]));
    document.documentElement.lang = LANG;
    document.title = T(document.title);
    document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = T(el.textContent.trim()); });
    document.querySelectorAll('[data-i18n-label]').forEach((el) => { el.setAttribute('aria-label', T(el.getAttribute('aria-label'))); });
  }

  window.LANGS = LANGS;
  window.LANG = LANG;
  window.T = T;
  window.setLang = (l) => { try { localStorage.setItem(KEY, l); } catch (e) {} };
})();
