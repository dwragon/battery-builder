/* Локализация интерфейса.
   Язык: сохранённый выбор (localStorage 'bblang': ru|en) → иначе язык браузера/системы (ru/be/uk/kk → русский, остальное → английский).
   Исходные тексты в коде русские; t('текст') и t`текст ${x}` на английском берут перевод из словаря I18N_EN (i18n_en.js).
   Статичная разметка переводится обходом DOM (apply). Смена языка = запись в localStorage + перезагрузка. */
(function (G) {
  if (typeof G.I18N_EN === 'undefined') { try { require('./i18n_en.js'); } catch (e) { G.I18N_EN = {}; } }
  const EN = G.I18N_EN;
  let pref = 'auto';
  try { const v = G.localStorage && G.localStorage.getItem('bblang'); if (v === 'ru' || v === 'en') pref = v; } catch (e) { }
  const sys = () => { if (!G.document) return 'ru'; try { const nl = (G.navigator && (G.navigator.languages && G.navigator.languages[0] || G.navigator.language)) || 'en'; return /^(ru|be|uk|kk)/i.test(nl) ? 'ru' : 'en'; } catch (e) { return 'en'; } };
  const lang = pref === 'auto' ? sys() : pref;
  const missing = new Set();
  const norm = s => s.replace(/\s+/g, ' ').trim();
  function tr(s) {
    if (lang === 'ru' || typeof s !== 'string') return s;
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s), core = norm(m[2]);
    if (!core) return s;
    const v = EN[core];
    if (v == null) { if (/[А-Яа-яЁё]/.test(core)) missing.add(core); return s; }
    return m[1] + v + m[3];
  }
  function t(a, ...v) {
    if (typeof a === 'string') return tr(a);
    let ru = a[0]; for (let i = 0; i < v.length; i++) ru += '{}' + a[i + 1];
    const out = lang === 'ru' ? ru : tr(ru);
    if (out === ru && lang === 'ru') { let r = a[0]; for (let i = 0; i < v.length; i++) r += v[i] + a[i + 1]; return r; }
    const parts = out.split('{}'); let r = parts[0];
    for (let i = 0; i < v.length; i++) r += v[i] + (parts[i + 1] != null ? parts[i + 1] : '');
    return r;
  }
  /* перевод статичной разметки (текст и подсказки); оригиналы русские сохраняем в data-ru-* */
  function apply(root) {
    if (lang === 'ru' || !G.document) return;
    const doc = G.document;
    doc.documentElement.lang = lang;
    const walk = n => {
      if (n.nodeType === 3) { if (/[А-Яа-яЁё]/.test(n.nodeValue)) n.nodeValue = tr(n.nodeValue); return; }
      if (n.nodeType !== 1) return;
      const tag = n.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE') return;
      for (const a of ['title', 'placeholder', 'aria-label']) { const v = n.getAttribute(a); if (v && /[А-Яа-яЁё]/.test(v)) n.setAttribute(a, tr(v)); }
      for (const c of n.childNodes) walk(c);
    };
    walk(root || doc.documentElement);
    doc.title = tr(doc.title);
  }
  G.t = t;
  G.I18N = { lang, pref, tr, apply, missing, set(v) { try { if (v === 'ru' || v === 'en') G.localStorage.setItem('bblang', v); else G.localStorage.removeItem('bblang'); } catch (e) { } } };
  if (G.document && lang !== 'ru') { if (G.document.readyState === 'loading') G.document.addEventListener('DOMContentLoaded', () => apply()); else apply(); }
})(typeof globalThis !== 'undefined' ? globalThis : window);
