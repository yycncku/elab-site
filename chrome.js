/* ============================================================
   chrome.js — E-LAB 全站共用：導覽列與手機選單的行為
   九頁共用同一份（原本每頁各有一份、行為不一致）。以 defer 載入。
   - 手機選單：開關、Esc 關閉、開啟時頁面其餘部分不可操作、轉成桌機寬度時自動關閉
   - 捲動後字標收小；首頁導覽列捲動後出現底色
   - 「跳到主要內容」連結、頁尾年份
   ============================================================ */
(function () {
  'use strict';
  var nav = document.querySelector('.nav');
  var toggle = document.getElementById('navToggle');
  var menu = document.getElementById('mobileMenu');
  var zh = function () { return document.documentElement.getAttribute('data-lang') === 'zh'; };

  /* ---------- 手機選單 ---------- */
  function others() {
    return Array.prototype.filter.call(document.body.children, function (el) {
      return el !== nav && el !== menu && !/^(SCRIPT|STYLE|LINK)$/.test(el.tagName) && !el.classList.contains('elab-live');
    });
  }
  function label() {
    if (!toggle) return;
    var open = toggle.getAttribute('aria-expanded') === 'true';
    toggle.setAttribute('aria-label', open ? (zh() ? '關閉選單' : 'Close menu') : (zh() ? '開啟選單' : 'Open menu'));
  }
  function setOpen(open, refocus) {
    if (!toggle || !menu) return;
    menu.classList.toggle('open', open);
    toggle.classList.toggle('open', open);
    if (nav) nav.classList.toggle('menu-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    document.body.style.overflow = open ? 'hidden' : '';
    others().forEach(function (el) { if (open) el.setAttribute('inert', ''); else el.removeAttribute('inert'); });
    label();
    if (!open && refocus) toggle.focus();
  }
  if (toggle && menu) {
    toggle.addEventListener('click', function () { setOpen(!menu.classList.contains('open')); });
    menu.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('a')) setOpen(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && menu.classList.contains('open')) setOpen(false, true);
    });
    /* 轉向或拉寬到桌機版面（漢堡鈕消失）時關閉，避免選單卡在畫面上 */
    window.addEventListener('resize', function () {
      if (menu.classList.contains('open') && getComputedStyle(toggle).display === 'none') setOpen(false);
    });
    /* 離開頁面時復原，從頁面快取回來才不會是開著的狀態 */
    window.addEventListener('pagehide', function () { setOpen(false); });
    label();
    document.addEventListener('elab:langchange', function () {
      label();
      if (menu.classList.contains('open') && getComputedStyle(toggle).display === 'none') setOpen(false);
    });
  }

  /* ---------- 放不下就改用漢堡選單 ----------
     寬度門檻寫在 chrome.css；這裡處理門檻算不到的情況（瀏覽器最小字級、文字放大、網頁字體沒載到）。 */
  var right = nav && nav.querySelector('.nav__right'), brand = nav && nav.querySelector('.nav__brand');
  function fit() {
    if (!nav || !right || !brand) return;
    var html = document.documentElement;
    html.classList.remove('nav-collapse');
    var links = nav.querySelector('.nav__links');
    if (!links || getComputedStyle(links).display === 'none') return;
    /* .nav__right 可以被壓縮（min-width:0），放不下時是「裡面的東西凸出去」而不是它自己變寬，
       所以量內容：內容比框寬、最右邊的項目超出導覽列、或左邊頂到標誌，都算放不下 */
    var pad = parseFloat(getComputedStyle(nav).paddingRight) || 0;
    var limit = nav.getBoundingClientRect().left + nav.clientWidth - pad + 1;
    var r = right.getBoundingClientRect(), maxRight = r.right, kids = right.children, i, k;
    for (i = 0; i < kids.length; i++) {
      k = kids[i].getBoundingClientRect();
      if (k.width && k.right > maxRight) maxRight = k.right;
    }
    if (right.scrollWidth > right.clientWidth + 1 || links.scrollWidth > links.clientWidth + 1 || maxRight > limit ||
        r.left < brand.getBoundingClientRect().right + 16) html.classList.add('nav-collapse');
  }
  fit();
  window.addEventListener('resize', fit);
  window.addEventListener('load', fit);
  document.addEventListener('elab:langchange', fit);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);

  /* ---------- 捲動狀態 ---------- */
  if (nav) {
    var onScroll = function () {
      var s = window.scrollY > 40;
      nav.classList.toggle('brand-compact', s);
      nav.classList.toggle('scrolled', s);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  /* ---------- 跳到主要內容 ---------- */
  var skip = document.querySelector('.skip');
  if (skip) {
    skip.addEventListener('click', function (e) {
      var target = document.getElementById('content') || (menu && menu.nextElementSibling) || document.querySelector('main');
      while (target && /^(SCRIPT|STYLE)$/.test(target.tagName)) target = target.nextElementSibling;
      if (!target) return;
      e.preventDefault();
      if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
      target.style.outline = 'none';
      target.focus({ preventScroll: true });
      var y = target.getBoundingClientRect().top + window.scrollY - (nav ? nav.getBoundingClientRect().height : 0) - 8;
      try { window.scrollTo({ top: Math.max(0, y), behavior: 'instant' }); } catch (err) { window.scrollTo(0, Math.max(0, y)); }
    });
  }

  /* ---------- 頁尾年份 ---------- */
  var yrs = document.querySelectorAll('.js-yr');
  for (var i = 0; i < yrs.length; i++) yrs[i].textContent = new Date().getFullYear();
})();
