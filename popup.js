/* popup：双开关 + 当前页生效状态  v1.2.1 */
(function () {
  'use strict';

  var TARGET_RE = /^https:\/\/(vip|live|1x2)\.titan007\.com\//i;
  var DEFAULTS = { unlock: true, lock2in1: true };

  var statusEl = document.getElementById('status');
  var statusText = document.getElementById('statusText');
  var swUnlock = document.getElementById('swUnlock');
  var swLock = document.getElementById('swLock2in1');
  var dirtyEl = document.getElementById('dirty');
  var reloadBtn = document.getElementById('reload');
  var fixBtn = document.getElementById('fix');
  var resultEl = document.getElementById('result');
  var logoSrc = document.getElementById('logo');

  var currentTab = null;
  var dirty = false;

  function setStatus(cls, text) {
    statusEl.className = 'status' + (cls ? ' ' + cls : '');
    statusText.textContent = text;
  }

  function markDirty(on) {
    dirty = !!on;
    dirtyEl.className = 'dirty' + (dirty ? ' show' : '');
  }

  /* 读取设置：兼容 v1.1.0 的 preventJump 字段，读到旧值自动迁移成 lock2in1 */
  function loadPrefs() {
    chrome.storage.local.get(null, function (v) {
      v = v || {};
      var lock = (typeof v.lock2in1 === 'boolean')
        ? v.lock2in1
        : (typeof v.preventJump === 'boolean' ? v.preventJump : DEFAULTS.lock2in1);
      swUnlock.checked = v.unlock !== false;
      swLock.checked = lock !== false;
      if (typeof v.lock2in1 !== 'boolean') {
        chrome.storage.local.set({ lock2in1: lock, preventJump: lock });
      }
      syncLogo();
    });
  }

  /* 注意：这里不在 storage 回调里清空 resultEl。
     回调是异步的，会晚于 change 监听里设置的提示文案把刚写的文字清掉。 */
  function savePrefs() {
    var p = { unlock: swUnlock.checked, lock2in1: swLock.checked };
    chrome.storage.local.set(p, function () {
      markDirty(true);
      syncLogo();
    });
  }

  function syncLogo() {
    logoSrc.style.filter = swUnlock.checked ? 'none' : 'grayscale(1) opacity(.7)';
  }

  /* 探测页面世界里解锁脚本是否在位（world: MAIN 才拿得到 __T7_UNLOCK__） */
  function probe(tabId) {
    return chrome.scripting.executeScript({
      target: { tabId: tabId, allFrames: true },
      world: 'MAIN',
      func: function () {
        if (window.__T7_UNLOCK__ && typeof window.__T7_UNLOCK__.fix === 'function') {
          return {
            ok: true,
            version: window.__T7_UNLOCK__.version || '',
            prefs: window.__T7_UNLOCK__.prefs || null,
            loadingVisible: (typeof window.__T7_UNLOCK__.loadingVisible === 'function')
              ? window.__T7_UNLOCK__.loadingVisible() : null,
            rows: (typeof window.__T7_UNLOCK__.dataRows === 'function')
              ? window.__T7_UNLOCK__.dataRows() : null
          };
        }
        return { ok: false };
      }
    });
  }

  function runFix(tabId) {
    return chrome.scripting.executeScript({
      target: { tabId: tabId, allFrames: true },
      world: 'MAIN',
      func: function () {
        if (window.__T7_UNLOCK__ && typeof window.__T7_UNLOCK__.fix === 'function') {
          return window.__T7_UNLOCK__.fix() === true;
        }
        return false;
      }
    });
  }

  function hits(frames) {
    return (frames || []).filter(function (f) { return f && f.result && f.result.ok === true; }).length;
  }

  chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
    currentTab = tabs && tabs[0];
    var url = (currentTab && currentTab.url) || '';
    loadPrefs();

    if (!currentTab || !currentTab.id) {
      setStatus('', '未获取到当前标签页');
      return;
    }

    var inScope = TARGET_RE.test(url);
    reloadBtn.disabled = false;

    if (!inScope) {
      setStatus('off', '当前页不在生效范围');
      fixBtn.disabled = true;
      return;
    }

    probe(currentTab.id).then(function (frames) {
      var n = hits(frames);
      if (n > 0) {
        setStatus(swUnlock.checked ? 'on' : 'off',
          swUnlock.checked ? '已解锁（脚本在位，' + n + ' 个 frame）' : '解锁已关闭（站点原生门禁）');
        fixBtn.disabled = false;
      } else {
        setStatus('warn', '脚本未注入，请刷新页面后重试');
        fixBtn.disabled = true;
      }
    }).catch(function () {
      setStatus('warn', '注入检测失败，请刷新页面后重试');
      fixBtn.disabled = true;
    });
  });

  swUnlock.addEventListener('change', function () {
    resultEl.textContent = '';
    savePrefs();
    if (currentTab && TARGET_RE.test((currentTab && currentTab.url) || '')) {
      setStatus(swUnlock.checked ? 'on' : 'off',
        swUnlock.checked ? '已开启，重载后恢复解锁' : '已关闭，重载后恢复站点原生门禁');
    }
  });

  swLock.addEventListener('change', function () {
    savePrefs();
    resultEl.textContent = swLock.checked
      ? '已锁定：点「足球直播」将直达 index2in1.aspx?id=3'
      : '已关闭：走站点原生跳转（可能落到 indexall.aspx）';
  });

  reloadBtn.addEventListener('click', function () {
    if (!currentTab || !currentTab.id) { return; }
    markDirty(false);
    reloadBtn.disabled = true;
    chrome.tabs.reload(currentTab.id, {}, function () { window.close(); });
  });

  fixBtn.addEventListener('click', function () {
    if (!currentTab || !currentTab.id) { return; }
    resultEl.textContent = '';
    fixBtn.disabled = true;
    runFix(currentTab.id).then(function (frames) {
      var n = (frames || []).filter(function (f) { return f && f.result === true; }).length;
      resultEl.textContent = n > 0 ? '已重新解锁 ' + n + ' 个 frame' : '未找到解锁脚本，请重载页面';
      fixBtn.disabled = false;
    }).catch(function (err) {
      resultEl.textContent = '执行失败：' + (err && err.message ? err.message : err);
      fixBtn.disabled = false;
    });
  });
})();
