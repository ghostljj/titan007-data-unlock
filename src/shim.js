/* titan007 数据解锁 —— 隔离世界桥接脚本（document_start，all_frames）  v1.2.1
 *
 * 两个职责：
 *  1) 开关投递：chrome.storage.local 只有隔离世界读得到，而权益判定必须在页面世界
 *     （MAIN world）里、在站点脚本之前完成。做法是把值写进页面 localStorage 缓存
 *     （key = t7:prefs，供 src/inject.js 在 document_start 同步读取）并同时 postMessage
 *     通知已经跑起来的页面世界脚本立即生效。
 *  2) 旧内核兜底：content_scripts 的 "world": "MAIN" 是 Chromium 111 才支持的字段，
 *     旧内核会静默忽略并把 MAIN 脚本丢进隔离世界执行，页面根本看不到 window.DR。
 *     这里在 MAIN 脚本没有留下 data-t7-rt 标记时，用 <script> 标签补一次注入。
 *
 * v1.2.0：开关字段 preventJump 更名为 lock2in1（锁定二合一页面），读取时兼容旧字段。
 */
(function () {
  'use strict';

  var CACHE_KEY = 't7:prefs';
  var DEFAULTS = { unlock: true, lock2in1: true };

  function publish(unlock, lock2in1, fresh) {
    var p = { unlock: !!unlock, lock2in1: !!lock2in1 };
    /* 只有 chrome.storage 读回来的值才允许写缓存；预发布沿用缓存本身，避免用旧值反复覆盖 */
    if (fresh) {
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(p)); } catch (e) {}
    }
    try {
      window.postMessage({ __t7prefs: 1, unlock: p.unlock, lock2in1: p.lock2in1, fresh: fresh ? 1 : 0 }, '*');
    } catch (e) {}
  }

  function pickLock(v) {
    if (!v || typeof v !== 'object') { return DEFAULTS.lock2in1; }
    if (typeof v.lock2in1 === 'boolean') { return v.lock2in1; }
    if (typeof v.preventJump === 'boolean') { return v.preventJump; }   // v1.1.0 兼容
    return DEFAULTS.lock2in1;
  }

  /* 1) 先按上一次的缓存兜底，避免存储读取的异步间隙里开关状态错档。
        fresh=0：只供权益判定用，不触发首屏跳转（缓存可能是旧值） */
  try {
    var cached = localStorage.getItem(CACHE_KEY);
    if (cached) {
      var o = JSON.parse(cached);
      publish(o && typeof o.unlock === 'boolean' ? o.unlock : DEFAULTS.unlock, pickLock(o), false);
    }
  } catch (e) {}

  /* 2) 读真实设置并投递（fresh=1：真值，可据此决定是否锁定跳转） */
  function sync() {
    chrome.storage.local.get(null, function (v) {
      if (chrome.runtime && chrome.runtime.lastError) { return; }
      v = v || {};
      publish(v.unlock !== false, pickLock(v), true);
    });
  }

  try {
    if (chrome && chrome.storage && chrome.storage.local) {
      sync();
      chrome.storage.onChanged.addListener(function (changes, area) {
        if (area !== 'local') { return; }
        if (!changes.unlock && !changes.lock2in1 && !changes.preventJump) { return; }
        sync();
      });
    }
  } catch (e) {}

  /* 3) 旧内核兜底注入（MAIN world 生效时 data-t7-rt 已存在，这里空跑） */
  var TRIED = 0;
  function fallbackInject() {
    var root = document.documentElement;
    if (!root) {
      if (TRIED < 100) { TRIED += 1; setTimeout(fallbackInject, 20); }
      return;
    }
    if (root.getAttribute('data-t7-rt') === '1') { return; }
    if (root.getAttribute('data-t7-shim') === '1') { return; }
    try { root.setAttribute('data-t7-shim', '1'); } catch (e) {}
    try {
      var s = document.createElement('script');
      s.src = chrome.runtime.getURL('src/inject.js');
      s.async = false;
      s.onload = function () { try { s.remove(); } catch (e) {} };
      (document.head || root).appendChild(s);
    } catch (e) {}
  }
  /* 给 MAIN world 的脚本一点时间先跑（它同步执行，微任务级别就完成），再判定是否需要兜底 */
  setTimeout(fallbackInject, 60);
})();
