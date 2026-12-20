/* ============================================================
   i18n.js — E-LAB 全站語言機制（雙語第一階段，2026-12）
   語言狀態存在 <html data-lang="en|zh">，由各頁 <head> 的內嵌程式在
   畫面繪製前決定；本檔負責切換、網址、站內連結、搜尋引擎標記。

   判斷順序：網址 ?lang= → 訪客上次按切換鈕的選擇 →（第二階段啟用）瀏覽器語言 → 英文
   （按瀏覽器「上一頁／下一頁」回來時，以訪客最後的選擇為準）

   <html> 上由 scripts/site_chrome.py 寫入的設定：
     data-page="/pi.html"   本頁的正式路徑（canonical 用，不看實際網址怎麼打）
     data-zh="1"            本頁內文已有中文版 → 中文網址可獨立被搜尋引擎收錄

   給各頁程式用的介面（window.ELabLang；注意 window.ELab 是成員卡片的另一支程式）：
     ELabLang.lang              目前語言 'en' | 'zh'
     ELabLang.t(en, zh)         依目前語言回傳其中一個（用在 alert、屬性值等只能放純文字的地方）
     ELabLang.bi(enHTML, zhHTML)  回傳兩種語言並排的 HTML（程式產生的畫面用這個，切換語言時不必重畫）
     ELabLang.term(kind, en)    詞彙表：職稱 role／學程 program／國籍 nation／畢業標示 grad 的中文；查不到回傳 ''
     ELabLang.biTerm(kind, en)  同上，直接回傳並排的 HTML（已轉義）；查不到就只輸出英文原文
     ELabLang.set('zh') / ELabLang.toggle()
     ELabLang.onChange(fn)      語言改變時呼叫 fn(lang)（重繪由程式產生的內容）
     ELabLang.href('people.html')  程式要換頁時用：回傳帶著目前語言的網址
     ELabLang.url(lang)         本頁在該語言的正式網址
     ELabLang.syncMeta({m:id})  重寫 canonical / hreflang（researcher.html 解析出成員後呼叫）
   標記：
     <button data-lang-toggle>         切換鈕（顯示另一個語言）
     <button data-lang-set="zh">       指定語言鈕
     data-zh-aria-label / data-zh-placeholder / data-zh-title / data-zh-alt
                                       中文模式下替換的屬性值（英文值照常寫在原屬性）
     <option data-zh="碩士生">Master Student</option>   下拉選項的中文（送出的值不變）
     <title data-zh="…">               中文模式的分頁標題（英文值就是標籤本身的內容）
     <meta name="description" content="…" data-zh-content="…">   中文模式的摘要（og:title、og:description 同）
   ============================================================ */
(function () {
  'use strict';
  var KEY = 'elab-lang';
  var ORIGIN = 'https://lab.entrepreneurship-lab.com';
  var ATTRS = ['aria-label', 'placeholder', 'title', 'alt'];
  var root = document.documentElement;
  var listeners = [];
  var memberId = null;                     // researcher.html 的 ?m=（只在那一頁保留）
  var live = null;

  function cur() { return root.getAttribute('data-lang') === 'zh' ? 'zh' : 'en'; }
  function stored() { try { var s = localStorage.getItem(KEY); return s === 'zh' || s === 'en' ? s : null; } catch (e) { return null; } }
  function store(l) { try { localStorage.setItem(KEY, l); } catch (e) {} }
  /* 這個分頁最後看到的語言：按上一頁／下一頁回來時以它為準（head 的內嵌程式也讀這個值） */
  function tabLang() { try { var s = sessionStorage.getItem('elab-lang-tab'); return s === 'zh' || s === 'en' ? s : null; } catch (e) { return null; } }
  function setTab(l) { try { sessionStorage.setItem('elab-lang-tab', l); } catch (e) {} }
  function reduced() { return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); }

  /* 不帶 ?lang 的網址，這位訪客會看到哪個語言 */
  function plain() {
    var s = stored();
    if (s) return s;
    return (window.__elabAuto && /^zh/i.test(navigator.language || '')) ? 'zh' : 'en';
  }
  /* 網址與站內連結要帶的 lang 值：中文一律帶 zh（中文版的正式網址）；
     英文只有在「不帶就會變中文」時才帶 en，讓別人給的英文連結一路維持英文 */
  function param(lang) { return lang === 'zh' ? 'zh' : (plain() === 'zh' ? 'en' : null); }

  function pagePath() { return root.getAttribute('data-page') || location.pathname.replace(/\/index\.html$/, '/'); }
  function zhReady() { return root.getAttribute('data-zh') === '1'; }
  function noindex() {
    var m = document.querySelector('meta[name="robots"]');
    return !!(m && /noindex/i.test(m.getAttribute('content') || ''));
  }

  /* 本頁在指定語言下的正式網址（canonical / hreflang 用）。
     內文還沒有中文版的頁面，中文模式的正式網址仍是英文那一個。 */
  function pageUrl(lang) {
    var q = [];
    if (memberId) q.push('m=' + encodeURIComponent(memberId));
    if (lang === 'zh' && zhReady()) q.push('lang=zh');
    return ORIGIN + pagePath() + (q.length ? '?' + q.join('&') : '');
  }

  function withLang(u, lang) {
    var want = param(lang), had = u.searchParams.get('lang');
    if ((had || null) === want) return false;
    if (want) u.searchParams.set('lang', want); else u.searchParams.delete('lang');
    return true;
  }

  /* 站內連結帶上語言 */
  function rewriteLink(a, lang) {
    var raw = a.getAttribute('href');
    if (!raw || raw.charAt(0) === '#' || /^(mailto:|tel:|javascript:)/i.test(raw)) return;
    var u;
    try { u = new URL(raw, location.href); } catch (e) { return; }
    if (u.origin !== location.origin) return;
    if (!/(\.html|\/)$/.test(u.pathname)) return;
    if (!withLang(u, lang)) return;
    var here = location.pathname.substring(0, location.pathname.lastIndexOf('/') + 1);
    var there = u.pathname.substring(0, u.pathname.lastIndexOf('/') + 1);
    var file = u.pathname.substring(u.pathname.lastIndexOf('/') + 1);
    var rootAbs = raw.charAt(0) === '/';
    a.setAttribute('href', (!rootAbs && here === there) ? (file || './') + u.search + u.hash : u.pathname + u.search + u.hash);
  }
  function rewriteLinks(scope) {
    var lang = cur();
    var list = scope.querySelectorAll ? scope.querySelectorAll('a[href]') : [];
    for (var i = 0; i < list.length; i++) rewriteLink(list[i], lang);
  }
  function href(raw) {
    try {
      var u = new URL(raw, location.href);
      withLang(u, cur());
      return u.origin === location.origin ? u.pathname + u.search + u.hash : u.href;
    } catch (e) { return raw; }
  }

  /* 中文模式下替換的屬性（無障礙標示、輸入提示、替代文字）與下拉選項文字 */
  function applyAttrs(scope) {
    var zh = cur() === 'zh', i, list, el;
    if (!scope.querySelectorAll) return;
    ATTRS.forEach(function (a) {
      list = scope.querySelectorAll('[data-zh-' + a + ']');
      for (i = 0; i < list.length; i++) {
        el = list[i];
        if (!el.hasAttribute('data-en-' + a)) el.setAttribute('data-en-' + a, el.getAttribute(a) || '');
        var v = zh ? el.getAttribute('data-zh-' + a) : el.getAttribute('data-en-' + a);
        if (el.getAttribute(a) !== v) el.setAttribute(a, v);
      }
    });
    list = scope.querySelectorAll('option[data-zh]');
    for (i = 0; i < list.length; i++) {
      el = list[i];
      if (!el.hasAttribute('data-en')) el.setAttribute('data-en', el.textContent);
      if (!el.hasAttribute('value')) el.setAttribute('value', el.getAttribute('data-en'));   // 送出的值維持英文
      var t = zh ? el.getAttribute('data-zh') : el.getAttribute('data-en');
      if (el.textContent !== t) el.textContent = t;
    }
  }

  function updateToggles() {
    var zh = cur() === 'zh', i, list;
    list = document.querySelectorAll('[data-lang-toggle]');
    for (i = 0; i < list.length; i++) {
      list[i].setAttribute('aria-label', zh ? 'EN · 切換為英文' : '中文 · Switch to Chinese');
    }
    list = document.querySelectorAll('[data-lang-set]');
    for (i = 0; i < list.length; i++) {
      list[i].setAttribute('aria-pressed', String(list[i].getAttribute('data-lang-set') === cur()));
    }
  }

  /* canonical 與 hreflang：有中文內文的頁面，中文頁指向自己的 ?lang=zh 網址 */
  function syncMeta(opts) {
    if (opts && Object.prototype.hasOwnProperty.call(opts, 'm')) {
      memberId = /^MEM-\d{3}$/.test(String(opts.m || '')) ? String(opts.m) : null;
    }
    var lang = cur(), zh = lang === 'zh', i;
    root.lang = zh ? 'zh-Hant' : 'en';
    /* 分頁標題與摘要：有寫中文版（data-zh／data-zh-content）的才替換，英文值取自原本的內容 */
    var t = document.querySelector('title');
    if (t && t.getAttribute('data-zh')) {
      if (!t.getAttribute('data-en')) t.setAttribute('data-en', document.title);
      document.title = t.getAttribute('data-' + lang);
    }
    var metas = document.querySelectorAll('meta[data-zh-content]');
    for (i = 0; i < metas.length; i++) {
      if (!metas[i].hasAttribute('data-en-content')) metas[i].setAttribute('data-en-content', metas[i].getAttribute('content') || '');
      metas[i].setAttribute('content', metas[i].getAttribute(zh ? 'data-zh-content' : 'data-en-content'));
    }
    if (noindex()) return;
    var c = document.querySelector('link[rel="canonical"]');
    if (!c) { c = document.createElement('link'); c.rel = 'canonical'; document.head.appendChild(c); }
    c.href = pageUrl(lang);
    var alts = document.querySelectorAll('link[rel="alternate"][hreflang]');
    if (zhReady()) {
      if (!alts.length) {
        ['en', 'zh-Hant', 'x-default'].forEach(function (h) {
          var l = document.createElement('link'); l.rel = 'alternate'; l.hreflang = h; document.head.appendChild(l);
        });
        alts = document.querySelectorAll('link[rel="alternate"][hreflang]');
      }
      for (i = 0; i < alts.length; i++) alts[i].href = pageUrl(alts[i].getAttribute('hreflang') === 'zh-Hant' ? 'zh' : 'en');
    }
    var real = zh && zhReady();
    var og = document.querySelector('meta[property="og:url"]');
    if (!og) { og = document.createElement('meta'); og.setAttribute('property', 'og:url'); document.head.appendChild(og); }
    og.setAttribute('content', pageUrl(lang));
    var ol = document.querySelector('meta[property="og:locale"]');
    if (ol) ol.setAttribute('content', real ? 'zh_TW' : 'en_US');
    var oa = document.querySelector('meta[property="og:locale:alternate"]');
    if (oa) oa.setAttribute('content', real ? 'en_US' : 'zh_TW');
  }

  function syncUrl() {
    try {
      var u = new URL(location.href);
      if (!withLang(u, cur())) return;
      history.replaceState(history.state, '', u.pathname + u.search + u.hash);
    } catch (e) {}
  }

  /* ---------- 切換時停在同一段 ----------
     中英文頁面長度不同。切換前記住導覽列下方正在讀的那一塊，切換後捲回去。
     略過固定在畫面上的元素（導覽列、篩選工具列、手機選單）；
     清單被程式重畫時，用「最近的 id ＋ 第幾個子元素」重新找到同一塊。 */
  function pinned(el) {
    for (; el && el !== document.body && el.nodeType === 1; el = el.parentElement) {
      var p = getComputedStyle(el).position;
      if (p === 'fixed' || p === 'sticky') return true;
    }
    return false;
  }
  function keyOf(el) {
    var path = [], n = el;
    while (n && n !== document.body && !n.id) {
      var p = n.parentElement;
      if (!p) return null;
      path.unshift(Array.prototype.indexOf.call(p.children, n));
      n = p;
    }
    return { id: (n && n !== document.body) ? n.id : null, path: path };
  }
  function resolve(k) {
    if (!k) return null;
    var n = k.id ? document.getElementById(k.id) : document.body;
    for (var i = 0; n && i < k.path.length; i++) n = n.children[k.path[i]];
    return n || null;
  }
  function probe() {
    if (window.scrollY < 8) return null;
    var nav = document.querySelector('.nav');
    var top = nav ? nav.getBoundingClientRect().bottom : 0;
    var vh = window.innerHeight, w = window.innerWidth, tall = null;
    /* 多欄卡片版面的正中央常常落在欄與欄的間距上（會錨到整個格線，切換語言後位置偏掉）：每個高度多試幾個橫向位置 */
    var xs = [0.5, 0.35, 0.65, 0.2, 0.8].map(function (f) { return Math.round(w * f); });
    for (var y = top + 24; y < vh * 0.8; y += 28) for (var k = 0; k < xs.length; k++) {
      var x = xs[k];
      var stack = document.elementsFromPoint ? document.elementsFromPoint(x, y) : [document.elementFromPoint(x, y)];
      for (var i = 0; i < stack.length; i++) {
        var el = stack[i];
        if (!el || el === document.body || el === root) break;
        if (el.closest('.nav,.mobile-menu') || pinned(el)) break;      // 這個高度被導覽列或黏住的篩選列蓋住，往下找
        if (el.getBoundingClientRect().height > vh * 1.2 && !el.closest('.en,.zh')) { if (!tall) tall = { el: el, y: y }; break; }
        return { el: el, y: y };
      }
    }
    return tall;
  }
  function langKids(parent, cls) {
    return Array.prototype.filter.call(parent.children, function (c) { return c.classList.contains(cls); });
  }
  function anchor() {
    var p = probe();
    if (!p) return null;
    var L = p.el.closest('.en,.zh');
    if (L) {
      /* 正在讀的是一段雙語文字：記住讀到這段的幾成，切換後對到另一個語言那段的同一比例 */
      var P = L.parentElement;
      if (!P || P === document.body) return null;
      var cls = L.classList.contains('en') ? 'en' : 'zh';
      var r = L.getBoundingClientRect();
      return { el: P, key: keyOf(P), top: P.getBoundingClientRect().top, y: p.y, cls: cls,
               idx: langKids(P, cls).indexOf(L), frac: r.height ? Math.min(1, Math.max(0, (p.y - r.top) / r.height)) : 0 };
    }
    return { el: p.el, key: keyOf(p.el), top: p.el.getBoundingClientRect().top, y: p.y };
  }
  function restore(a) {
    if (!a) return;
    var el = a.el.isConnected ? a.el : resolve(a.key);
    if (!el) return;
    var d = null;
    if (a.cls && a.idx >= 0) {
      var sib = langKids(el, a.cls === 'en' ? 'zh' : 'en')[a.idx];
      if (sib && sib.getClientRects().length) {
        var r = sib.getBoundingClientRect();
        d = r.top + a.frac * r.height - a.y;
      }
    }
    if (d === null) d = el.getBoundingClientRect().top - a.top;
    if (Math.abs(d) > 1) jump(d);
    /* 黏在頂端的篩選列在兩種語言高度不同：切換後如果蓋住正在讀的那一段，往下讓出來 */
    var t = a.y;      // 切換前訪客正在看的高度（當時沒有被蓋住）
    if (t == null) return;
    var over = document.elementFromPoint(Math.round(window.innerWidth / 2), Math.max(1, Math.min(window.innerHeight - 1, t)));
    for (; over && over !== document.body && over.nodeType === 1; over = over.parentElement) {
      var pos = getComputedStyle(over).position;
      if (pos === 'sticky' || pos === 'fixed') {
        if (over.closest('.mobile-menu')) break;
        var cover = over.getBoundingClientRect().bottom - t;
        if (cover > 0 && cover < window.innerHeight * 0.5) jump(-(cover + 8));
        break;
      }
    }
  }
  function jump(d) {
    try { window.scrollBy({ top: d, left: 0, behavior: 'instant' }); } catch (e) { window.scrollBy(0, d); }
  }

  function announce(lang) {
    if (!live) {
      live = document.createElement('div');
      live.className = 'elab-live';
      live.setAttribute('aria-live', 'polite');
      live.setAttribute('role', 'status');
      document.body.appendChild(live);
    }
    live.textContent = '';
    setTimeout(function () { live.textContent = lang === 'zh' ? '已切換為中文' : 'Language: English'; }, 60);
  }

  function refresh() { syncUrl(); syncMeta(); applyAttrs(document); rewriteLinks(document); updateToggles(); }

  function set(lang, opts) {
    opts = opts || {};
    if (lang !== 'zh' && lang !== 'en') return;
    var changed = lang !== cur();
    var a = changed ? anchor() : null;
    root.setAttribute('data-lang', lang);
    setTab(lang);
    if (opts.store !== false) store(lang);
    refresh();
    if (!changed) return;
    for (var i = 0; i < listeners.length; i++) { try { listeners[i](lang); } catch (e) { if (window.console) console.error(e); } }
    document.dispatchEvent(new CustomEvent('elab:langchange', { detail: { lang: lang } }));
    restore(a);
    requestAnimationFrame(function () { restore(a); });
    setTimeout(function () { restore(a); }, 140);          // 有些頁面切換後會延後重排（跑馬燈、時間軸）
    if (opts.quiet) return;
    announce(lang);
    if (!reduced()) {
      root.classList.remove('lang-switching');
      void root.offsetWidth;
      root.classList.add('lang-switching');
      setTimeout(function () { root.classList.remove('lang-switching'); }, 260);
    }
  }

  /* ---------- 詞彙表（單一來源）----------
     成員資料（Wix CMS）與各頁程式裡的固定用語 → 中文。查不到時維持英文原文，不硬翻。
     規則（Alex 2026-12）：人名、來源學校名稱維持英文；有通用中文名的國家翻成中文。
     完整對照與待確認項目：wix-automation/BILINGUAL_GLOSSARY.xlsx */
  var TERMS = {
    role: {
      'Senior Researcher': '資深研究員', 'Lab Manager': '實驗室經理', 'Postdoc Researcher': '博士後研究員',
      'PhD Candidate': '博士候選人', 'DBA Candidate': 'DBA 博士候選人', 'PhD Student': '博士生',
      'Master Student': '碩士生', 'Research Assistant': '研究助理', 'Visiting Scholar': '訪問學者',
      'Researcher': '研究員', 'Alumni': '校友'
    },
    program: {
      'IMBA PhD': 'IMBA 博士班', 'Creative Industries Design': '創意產業設計研究所',
      'Dept. of Business Administration': '企業管理學系', 'Statistics': '統計學系',
      'STUST': '南臺科大',
      'STUST–JKU Dual Degree': '南臺科大、奧地利 Johannes Kepler University Linz 雙聯學位',
      'STUST–UPEC Dual Degree': '南臺科大、巴黎第十二大學雙聯學位'
    },
    nation: {
      'Taiwan': '臺灣', 'Thailand': '泰國', 'Indonesia': '印尼', 'Vietnam': '越南', 'India': '印度',
      'Nepal': '尼泊爾', 'Mongolia': '蒙古', 'Germany': '德國', 'France': '法國', 'Austria': '奧地利',
      'Hungary': '匈牙利', 'United States': '美國', 'USA': '美國', 'United Kingdom': '英國', 'UK': '英國',
      'Japan': '日本', 'South Korea': '韓國', 'Korea': '韓國', 'China': '中國', 'Hong Kong': '香港',
      'Malaysia': '馬來西亞', 'Singapore': '新加坡', 'Philippines': '菲律賓', 'Myanmar': '緬甸',
      'Cambodia': '柬埔寨', 'Laos': '寮國', 'Bangladesh': '孟加拉', 'Pakistan': '巴基斯坦',
      'Sri Lanka': '斯里蘭卡', 'Russia': '俄羅斯', 'Poland': '波蘭', 'Czech Republic': '捷克',
      'Netherlands': '荷蘭', 'Spain': '西班牙', 'Italy': '義大利', 'Turkey': '土耳其',
      'Canada': '加拿大', 'Mexico': '墨西哥', 'Brazil': '巴西', 'Australia': '澳洲'
    }
  };
  function term(kind, en) {
    var k = String(en == null ? '' : en).trim(), g = TERMS[kind];
    if (g && Object.prototype.hasOwnProperty.call(g, k)) return g[k];
    if (kind === 'grad') { var m = /^Class of (\d{4})$/.exec(k); return m ? m[1] + ' 年畢業' : ''; }
    return '';
  }
  function escHtml(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function bi(en, zh) {
    return zh && zh !== en ? '<span class="en">' + en + '</span><span class="zh">' + zh + '</span>' : String(en);
  }
  function biTerm(kind, en) { var z = term(kind, en); return bi(escHtml(en), z ? escHtml(z) : ''); }
  /* 中文內文（資料庫來的純文字）→ 安全的 HTML，並處理兩個斷行問題：
     · 段落最後一行只剩一兩個字：把結尾幾個字包成不拆開的片段（text-wrap:pretty 把每個中文字都當成可斷點，擋不住；Firefox 也不支援）
     · 「E-LAB」在連字號被拆成兩行 */
  function zhText(v) {
    var s = String(v == null ? '' : v), n = s.length, W = /[A-Za-z0-9\-]/;
    function head(t) { return escHtml(t).replace(/E-LAB/g, '<span class="nb">E-LAB</span>'); }
    if (n < 14) return head(s);
    var cut = n - 5;
    while (cut > 0 && W.test(s.charAt(cut - 1)) && W.test(s.charAt(cut))) cut--;     // 不從英文單字中間切
    if (n - cut > 24) return head(s);
    return head(s.slice(0, cut)) + '<span class="nb">' + escHtml(s.slice(cut)) + '</span>';
  }

  window.ELabLang = {
    get lang() { return cur(); },
    bi: bi, term: term, biTerm: biTerm, zhText: zhText,
    t: function (en, zh) { return cur() === 'zh' && zh != null ? zh : en; },
    set: set,
    toggle: function () { set(cur() === 'zh' ? 'en' : 'zh'); },
    onChange: function (fn) { listeners.push(fn); },
    href: href,
    url: pageUrl,
    syncMeta: syncMeta
  };

  document.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('[data-lang-toggle],[data-lang-set]') : null;
    if (!t) return;
    e.preventDefault();
    if (t.hasAttribute('data-lang-set')) set(t.getAttribute('data-lang-set')); else window.ELabLang.toggle();
  });

  /* 從瀏覽器的頁面快取回來（上一頁／下一頁）：畫面是離開時的樣子，改以訪客最後的選擇為準 */
  window.addEventListener('pageshow', function (e) {
    if (!e.persisted) return;
    var s = tabLang() || stored();
    if (s && s !== cur()) set(s, { store: false, quiet: true }); else refresh();
  });

  function init() {
    if (pagePath() === '/researcher.html') {
      var m = null;
      try { m = new URLSearchParams(location.search).get('m'); } catch (e) {}
      if (/^MEM-\d{3}$/.test(m || '')) memberId = m;
    }
    refresh();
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
