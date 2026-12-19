/* ============================================================
   i18n.js — E-LAB 全站語言機制（雙語第一階段，2026-12）
   語言狀態存在 <html data-lang="en|zh">，由各頁 <head> 的內嵌程式在
   畫面繪製前決定；本檔負責切換、網址、站內連結、搜尋引擎標記。

   判斷順序：網址 ?lang= → 訪客上次的選擇 →（第二階段啟用）瀏覽器語言 → 英文

   給各頁程式用的介面：
     ELAB.lang                目前語言 'en' | 'zh'
     ELAB.t(en, zh)           依目前語言回傳其中一個
     ELAB.set('zh') / ELAB.toggle()
     ELAB.onChange(fn)        語言改變時呼叫 fn(lang)（重繪由程式產生的內容）
     ELAB.url(lang)           本頁在該語言的正式網址
     ELAB.syncMeta()          重寫 canonical / hreflang（頁面自己改過網址參數後呼叫）
   標記：
     <button data-lang-toggle>         切換鈕
     <button data-lang-set="zh">       指定語言鈕
     data-zh-aria-label / data-zh-placeholder / data-zh-title / data-zh-alt
                                       中文模式下替換的屬性值（英文值照常寫在原屬性）
   ============================================================ */
(function () {
  'use strict';
  var KEY = 'elab-lang';
  var ORIGIN = 'https://lab.entrepreneurship-lab.com';
  var KEEP_PARAMS = ['m'];                 // 屬於「不同頁面」的參數（SR 個人頁）
  var ATTRS = ['aria-label', 'placeholder', 'title', 'alt'];
  var root = document.documentElement;
  var listeners = [];

  function cur() { return root.getAttribute('data-lang') === 'zh' ? 'zh' : 'en'; }
  function store(l) { try { localStorage.setItem(KEY, l); } catch (e) {} }

  /* 本頁在指定語言下的正式網址（canonical / hreflang 用） */
  function pageUrl(lang) {
    var path = location.pathname.replace(/\/index\.html$/, '/');
    var sp = new URLSearchParams(location.search), keep = new URLSearchParams();
    KEEP_PARAMS.forEach(function (k) { var v = sp.get(k); if (v) keep.set(k, v); });
    if (lang === 'zh') keep.set('lang', 'zh');
    var q = keep.toString();
    return ORIGIN + path + (q ? '?' + q : '');
  }

  /* 站內連結帶上語言：中文加 ?lang=zh，英文拿掉 */
  function rewriteLink(a, lang) {
    var raw = a.getAttribute('href');
    if (!raw || raw.charAt(0) === '#' || /^(mailto:|tel:|javascript:)/i.test(raw)) return;
    var u;
    try { u = new URL(raw, location.href); } catch (e) { return; }
    if (u.origin !== location.origin) return;
    if (!/(\.html|\/)$/.test(u.pathname)) return;
    var had = u.searchParams.get('lang');
    if (lang === 'zh') { if (had === 'zh') return; u.searchParams.set('lang', 'zh'); }
    else { if (had === null) return; u.searchParams.delete('lang'); }
    var here = location.pathname.substring(0, location.pathname.lastIndexOf('/') + 1);
    var there = u.pathname.substring(0, u.pathname.lastIndexOf('/') + 1);
    var file = u.pathname.substring(u.pathname.lastIndexOf('/') + 1);
    a.setAttribute('href', here === there ? (file || './') + u.search + u.hash : u.pathname + u.search + u.hash);
  }
  function rewriteLinks(scope) {
    var lang = cur();
    var list = (scope.querySelectorAll ? scope.querySelectorAll('a[href]') : []);
    for (var i = 0; i < list.length; i++) rewriteLink(list[i], lang);
    if (scope.matches && scope.matches('a[href]')) rewriteLink(scope, lang);
  }

  /* 中文模式下替換的屬性（無障礙標示、輸入提示、替代文字） */
  function applyAttrs(scope) {
    var zh = cur() === 'zh';
    ATTRS.forEach(function (a) {
      var list = scope.querySelectorAll ? scope.querySelectorAll('[data-zh-' + a + ']') : [];
      for (var i = 0; i < list.length; i++) {
        var el = list[i];
        if (!el.hasAttribute('data-en-' + a)) el.setAttribute('data-en-' + a, el.getAttribute(a) || '');
        el.setAttribute(a, zh ? el.getAttribute('data-zh-' + a) : el.getAttribute('data-en-' + a));
      }
    });
  }

  function updateToggles() {
    var zh = cur() === 'zh', i, list;
    list = document.querySelectorAll('[data-lang-toggle]');
    for (i = 0; i < list.length; i++) {
      list[i].setAttribute('aria-label', zh ? '切換為英文（English）' : 'Switch to Chinese（中文）');
      list[i].removeAttribute('aria-pressed');
    }
    list = document.querySelectorAll('[data-lang-set]');
    for (i = 0; i < list.length; i++) {
      list[i].setAttribute('aria-pressed', String(list[i].getAttribute('data-lang-set') === cur()));
    }
  }

  function noindex() {
    var m = document.querySelector('meta[name="robots"]');
    return !!(m && /noindex/i.test(m.getAttribute('content') || ''));
  }

  /* canonical 與 hreflang：中文頁指向自己的 ?lang=zh 網址，否則會被視為英文頁的重複頁 */
  function syncMeta() {
    var lang = cur();
    root.lang = lang === 'zh' ? 'zh-Hant' : 'en';
    if (!noindex()) {
      var c = document.querySelector('link[rel="canonical"]');
      if (!c) { c = document.createElement('link'); c.rel = 'canonical'; document.head.appendChild(c); }
      c.href = pageUrl(lang);
    }
    var alts = document.querySelectorAll('link[rel="alternate"][hreflang]');
    for (var i = 0; i < alts.length; i++) {
      alts[i].href = pageUrl(alts[i].getAttribute('hreflang') === 'zh-Hant' ? 'zh' : 'en');
    }
    var og = document.querySelector('meta[property="og:url"]');
    if (og) og.setAttribute('content', pageUrl(lang));
    var ol = document.querySelector('meta[property="og:locale"]');
    if (ol) ol.setAttribute('content', lang === 'zh' ? 'zh_TW' : 'en_US');
  }

  function syncUrl() {
    try {
      var u = new URL(location.href);
      if (cur() === 'zh') u.searchParams.set('lang', 'zh'); else u.searchParams.delete('lang');
      var next = u.pathname + u.search + u.hash;
      if (next !== location.pathname + location.search + location.hash) history.replaceState(history.state, '', next);
    } catch (e) {}
  }

  /* 切換前記住畫面最上方的段落，切換後捲回同一段（中英文頁面長度不同） */
  function anchor() {
    if (window.scrollY < 8) return null;
    var nav = document.querySelector('.nav');
    var y = Math.min((nav ? nav.getBoundingClientRect().bottom : 0) + 24, window.innerHeight - 1);
    var el = document.elementFromPoint(Math.round(window.innerWidth / 2), y);
    if (!el) return null;
    var l = el.closest('.en,.zh,.enonly,.zhonly');
    if (l) el = l.parentElement;
    if (!el || el === document.body || el === root) return null;
    if (el.closest('.nav,.mobile-menu')) return null;
    return { el: el, top: el.getBoundingClientRect().top };
  }
  function restore(a) {
    if (!a || !a.el.isConnected) return;
    var d = a.el.getBoundingClientRect().top - a.top;
    if (Math.abs(d) > 1) window.scrollBy({ top: d, left: 0, behavior: 'instant' });
  }

  function set(lang, opts) {
    opts = opts || {};
    if (lang !== 'zh' && lang !== 'en') return;
    var changed = lang !== cur();
    var a = changed ? anchor() : null;
    root.setAttribute('data-lang', lang);
    if (opts.store !== false) store(lang);
    syncUrl(); syncMeta(); applyAttrs(document); rewriteLinks(document); updateToggles();
    if (!changed) return;
    for (var i = 0; i < listeners.length; i++) { try { listeners[i](lang); } catch (e) { if (window.console) console.error(e); } }
    document.dispatchEvent(new CustomEvent('elab:langchange', { detail: { lang: lang } }));
    restore(a);
    requestAnimationFrame(function () { restore(a); });
    if (!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) {
      root.classList.remove('lang-switching');
      void root.offsetWidth;
      root.classList.add('lang-switching');
      setTimeout(function () { root.classList.remove('lang-switching'); }, 260);
    }
  }

  window.ELAB = {
    get lang() { return cur(); },
    t: function (en, zh) { return cur() === 'zh' && zh != null ? zh : en; },
    set: set,
    toggle: function () { set(cur() === 'zh' ? 'en' : 'zh'); },
    onChange: function (fn) { listeners.push(fn); },
    url: pageUrl,
    syncMeta: syncMeta
  };

  document.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('[data-lang-toggle],[data-lang-set]') : null;
    if (!t) return;
    e.preventDefault();
    if (t.hasAttribute('data-lang-set')) set(t.getAttribute('data-lang-set')); else window.ELAB.toggle();
  });

  function init() {
    syncUrl(); syncMeta(); applyAttrs(document); rewriteLinks(document); updateToggles();
    /* 之後由程式產生的內容（成員卡片、論文列）也要帶語言與屬性 */
    if (window.MutationObserver) {
      var pending = false;
      new MutationObserver(function () {
        if (pending) return;
        pending = true;
        requestAnimationFrame(function () { pending = false; rewriteLinks(document); applyAttrs(document); updateToggles(); });
      }).observe(document.body, { childList: true, subtree: true });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
