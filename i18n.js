// เปลี่ยนภาษาหน้าจอ ไทย / English / 中文
// แปลข้อความบนหน้าเว็บตอนแสดงผลด้วยพจนานุกรมใน i18n-dict.js โดยไม่แก้ข้อมูลหรือโค้ดของหน้า
// ครอบคลุม: ข้อความใน DOM (รวมที่สร้างทีหลัง), title / placeholder, ข้อความบนกราฟ (canvas), alert / confirm / prompt
(function () {
    'use strict';
    var STORAGE_KEY = 'appLanguage';
    var LANGS = [
        { code: 'th', label: 'ไทย' },
        { code: 'en', label: 'English' },
        { code: 'zh', label: '中文' }
    ];
    var LANG_INDEX = { en: 0, zh: 1 };
    var THAI = /[ก-๛]/;
    var SKIP_TAGS = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, NOSCRIPT: 1, CODE: 1, PRE: 1 };
    var ATTRS = ['title', 'placeholder', 'aria-label', 'alt'];

    function readLang() {
        try {
            var v = localStorage.getItem(STORAGE_KEY);
            if (v === 'en' || v === 'zh' || v === 'th') return v;
        } catch (e) { /* ใช้ค่าเริ่มต้น */ }
        return 'th';
    }
    var lang = readLang();

    // ---------- พจนานุกรม ----------
    var normalize = function (s) { return String(s).replace(/\s+/g, ' ').trim(); };
    var dict = Object.create(null);
    var src = window.I18N_DICT || {};
    Object.keys(src).forEach(function (k) {
        var key = normalize(k);
        if (key && Array.isArray(src[k])) dict[key] = src[k];
    });
    var escapeRe = function (s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); };
    var keys = Object.keys(dict).sort(function (a, b) { return b.length - a.length; });
    // จับวลีที่ยาวที่สุดก่อน และต้องไม่อยู่กลางคำไทย (ตัวก่อน/หลังไม่ใช่อักษรไทย)
    var phraseRe = keys.length
        ? new RegExp('(?<![\\u0E01-\\u0E5B])(' + keys.map(function (k) { return escapeRe(k).replace(/ /g, '\\s+'); }).join('|') + ')(?![\\u0E01-\\u0E5B])', 'g')
        : null;
    var cache = { en: new Map(), zh: new Map() };

    // ข้อความที่โค้ดต่อกันโดยไม่มีตัวคั่น (เช่น "ยังไม่มี...ใน" + "วันที่เลือก") จะไม่ตรงวลีใดทั้งก้อน
    // จึงลองตัดเป็นวลีในพจนานุกรมให้ครบทั้งก้อน ถ้าตัดไม่ครบจะคงข้อความเดิมไว้
    var THAI_RUN = /[\u0E01-\u0E5B]+(?:\s+[\u0E01-\u0E5B]+)*/g;
    var segKeys = Object.create(null);
    keys.forEach(function (k) {
        if (!/^[\u0E01-\u0E5B ]+$/.test(k)) return;
        var c = k.charAt(0);
        (segKeys[c] || (segKeys[c] = [])).push(k);
    });
    function segment(run, idx) {
        var text = normalize(run);
        var n = text.length;
        var best = new Array(n + 1);
        best[n] = [];
        for (var i = n - 1; i >= 0; i--) {
            if (text.charAt(i) === ' ') { if (best[i + 1]) best[i] = best[i + 1]; continue; }
            var cands = segKeys[text.charAt(i)] || [];
            for (var j = 0; j < cands.length; j++) {
                var k = cands[j];
                if (text.substr(i, k.length) !== k) continue;
                var rest = best[i + k.length];
                if (rest && (!best[i] || rest.length + 1 < best[i].length)) best[i] = [k].concat(rest);
            }
        }
        if (!best[0] || !best[0].length) return null;
        var parts = best[0].map(function (k) { return dict[k][idx]; });
        return idx === 1 ? parts.join('') : parts.join(' ').replace(/\s+/g, ' ');
    }

    function translate(text, toLang) {
        var l = toLang || lang;
        if (l === 'th' || text == null) return text;
        var s = String(text);
        if (!phraseRe || !THAI.test(s)) return s;
        var c = cache[l];
        if (c.has(s)) return c.get(s);
        var idx = LANG_INDEX[l];
        var out = s.replace(phraseRe, function (m) {
            var entry = dict[normalize(m)];
            return entry ? entry[idx] : m;
        });
        if (THAI.test(out)) out = out.replace(THAI_RUN, function (run) { return segment(run, idx) || run; });
        if (c.size > 20000) c.clear();
        c.set(s, out);
        return out;
    }

    // ---------- DOM ----------
    var textOrig = new WeakMap();
    var textLast = new WeakMap();
    var attrOrig = new WeakMap();
    var attrLast = new WeakMap();

    function skipped(el) {
        for (var n = el; n && n.nodeType === 1; n = n.parentNode) {
            if (SKIP_TAGS[n.tagName] || (n.hasAttribute && n.hasAttribute('data-no-i18n')) || n.isContentEditable) return true;
        }
        return false;
    }

    function processText(node) {
        var cur = node.data;
        var orig = textLast.get(node) === cur && textOrig.has(node) ? textOrig.get(node) : cur;
        textOrig.set(node, orig);
        var out = translate(orig);
        if (out !== cur) node.data = out;
        textLast.set(node, out);
    }

    function processAttrs(el) {
        var o = attrOrig.get(el);
        var last = attrLast.get(el);
        for (var i = 0; i < ATTRS.length; i++) {
            var a = ATTRS[i];
            if (!el.hasAttribute(a)) continue;
            var cur = el.getAttribute(a);
            if (!o) { o = {}; attrOrig.set(el, o); }
            if (!last) { last = {}; attrLast.set(el, last); }
            var orig = last[a] === cur && a in o ? o[a] : cur;
            o[a] = orig;
            var out = translate(orig);
            if (out !== cur) el.setAttribute(a, out);
            last[a] = out;
        }
        if (el.tagName === 'INPUT' && (el.type === 'button' || el.type === 'submit') && el.value) {
            var ov = el.__i18nValue;
            var orv = ov && ov.last === el.value ? ov.orig : el.value;
            var outv = translate(orv);
            if (outv !== el.value) el.value = outv;
            el.__i18nValue = { orig: orv, last: outv };
        }
    }

    function walk(root) {
        if (!root) return;
        if (root.nodeType === 3) {
            if (root.parentNode && !skipped(root.parentNode)) processText(root);
            return;
        }
        if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
        if (root.nodeType === 1 && skipped(root)) return;
        if (root.nodeType === 1) processAttrs(root);
        var tw = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
            acceptNode: function (n) {
                if (n.nodeType === 1) return SKIP_TAGS[n.tagName] || n.hasAttribute('data-no-i18n') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
                return NodeFilter.FILTER_ACCEPT;
            }
        });
        var n;
        while ((n = tw.nextNode())) {
            if (n.nodeType === 3) processText(n);
            else processAttrs(n);
        }
    }

    var observer = new MutationObserver(function (records) {
        for (var i = 0; i < records.length; i++) {
            var r = records[i];
            if (r.type === 'childList') {
                for (var j = 0; j < r.addedNodes.length; j++) walk(r.addedNodes[j]);
            } else if (r.type === 'characterData') {
                if (r.target.parentNode && !skipped(r.target.parentNode)) processText(r.target);
            } else if (r.type === 'attributes') {
                if (!skipped(r.target)) processAttrs(r.target);
            }
        }
    });
    observer.observe(document.documentElement, {
        childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS
    });

    // ข้อความเดิมภาษาไทยของ element (เช่น option ที่เลือก) ใช้ตอนบันทึกข้อมูลเพื่อไม่ให้ภาษาที่แสดงปนลงชีต
    function originalText(el) {
        if (!el) return '';
        if (el.nodeType === 3) return textOrig.has(el) ? textOrig.get(el) : el.data;
        var out = '';
        var tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        var n;
        while ((n = tw.nextNode())) out += textOrig.has(n) && textLast.get(n) === n.data ? textOrig.get(n) : n.data;
        return out;
    }

    // ---------- กราฟ (canvas) ----------
    if (window.CanvasRenderingContext2D) {
        var proto = CanvasRenderingContext2D.prototype;
        ['fillText', 'strokeText', 'measureText'].forEach(function (name) {
            var orig = proto[name];
            if (typeof orig !== 'function') return;
            proto[name] = function (text) {
                if (lang !== 'th' && typeof text === 'string' && THAI.test(text)) {
                    var args = Array.prototype.slice.call(arguments);
                    args[0] = translate(text);
                    return orig.apply(this, args);
                }
                return orig.apply(this, arguments);
            };
        });
    }

    // ---------- กล่องข้อความของเบราว์เซอร์ ----------
    ['alert', 'confirm', 'prompt'].forEach(function (name) {
        var orig = window[name];
        if (typeof orig !== 'function') return;
        window[name] = function (msg) {
            var args = Array.prototype.slice.call(arguments);
            if (typeof msg === 'string') args[0] = translate(msg);
            return orig.apply(window, args);
        };
    });

    function redrawCharts() {
        var C = window.Chart;
        if (!C || !C.instances) return;
        var list = Array.isArray(C.instances) ? C.instances : Object.keys(C.instances).map(function (k) { return C.instances[k]; });
        list.forEach(function (ch) { try { ch.update('none'); } catch (e) { /* กราฟถูกทำลายไปแล้ว */ } });
    }

    function syncSelects() {
        var sels = document.querySelectorAll('select[data-i18n-lang]');
        for (var i = 0; i < sels.length; i++) sels[i].value = lang;
    }

    function setLang(next) {
        if (next !== 'th' && next !== 'en' && next !== 'zh') return;
        lang = next;
        try { localStorage.setItem(STORAGE_KEY, next); } catch (e) { /* เก็บไม่ได้ก็ใช้เฉพาะหน้านี้ */ }
        document.documentElement.setAttribute('lang', next === 'zh' ? 'zh-CN' : next);
        walk(document.documentElement);
        syncSelects();
        redrawCharts();
        try { window.dispatchEvent(new CustomEvent('languagechange-app', { detail: { lang: next } })); } catch (e) { /* เบราว์เซอร์เก่า */ }
    }

    // ---------- เมนูเลือกภาษา ----------
    function createSelect() {
        var sel = document.createElement('select');
        sel.setAttribute('data-i18n-lang', '');
        sel.setAttribute('data-no-i18n', '');
        sel.setAttribute('aria-label', 'Language / ภาษา / 语言');
        sel.title = 'Language / ภาษา / 语言';
        sel.className = 'text-xs font-semibold rounded-lg px-2 py-1.5 border border-white/30 bg-white/15 text-white hover:bg-white/25 cursor-pointer focus:outline-none';
        LANGS.forEach(function (l) {
            var o = document.createElement('option');
            o.value = l.code;
            o.textContent = '🌐 ' + l.label;
            o.style.color = '#1e293b';
            sel.appendChild(o);
        });
        sel.value = lang;
        sel.addEventListener('change', function () { setLang(sel.value); });
        return sel;
    }

    function mountSelect() {
        if (document.querySelector('select[data-i18n-lang]')) return;
        var slot = document.querySelector('[data-i18n-slot]');
        if (!slot) {
            var header = document.querySelector('header');
            var row = header && header.querySelector(':scope > div');
            if (row) slot = row.children.length > 1 ? row.lastElementChild : row;
        }
        var sel = createSelect();
        if (slot) {
            slot.appendChild(sel);
        } else {
            sel.style.cssText = 'position:fixed;top:8px;right:8px;z-index:9999;background:#4f46e5;';
            document.body.appendChild(sel);
        }
    }

    function init() {
        document.documentElement.setAttribute('lang', lang === 'zh' ? 'zh-CN' : lang);
        mountSelect();
        walk(document.documentElement);
        if (lang !== 'th') redrawCharts();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();

    window.I18N = {
        t: translate,
        lang: function () { return lang; },
        setLang: setLang,
        originalText: originalText,
        languages: LANGS.slice()
    };
})();
