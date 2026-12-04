/* titan007 数据解锁 —— MAIN world 注入脚本（document_start）  v1.2.1
 *
 * ===== 站点门禁原理（实测） =====
 *   页面在 <head> 里同步加载 //ai.titan007.com/DataRightsSDK.js（无 async/defer，**render-blocking**），
 *   该 SDK 请求 /DataRights.aspx?action=rights&enc=1 返回 {isLogin, hasRights, enabled, ...}，通过 DR.ready(cb) 交给页面：
 *     - live/index2in1 等门户页（commonWs.js: CheckUserData）：DR.ready 回调里
 *           userObj = r;
 *           if (userObj.enabled && (!userObj.isLogin || !userObj.hasRights) && !isScorePage)
 *               window.location.href = "/oldIndexall.aspx";   // ← 被「踢」到旧版首页
 *           document.getElementById("btnOddsPage").innerHTML = "二合一...";
 *           ShowBfData();                                    // ← 唯一渲染入口
 *     - 亚盘页（vip/AsianOdds_n.aspx）由 /js/common.js 的 InitCommonHtml() 判断，未登录时把 #webmain
 *       的 innerHTML 换成「登录免费查看数据」遮罩。
 *     - 变盘/走势详情（vip/changeDetail/handicap.aspx）由 /js/detailCommon.js 的 ShowDetailData() 判断。
 *     - 欧指列表（1x2.titan007.com/oddslist/NNNN.htm）由页面内联脚本判断，未登录时把 #mainDiv 整块换成遮罩。
 *
 * ===== 「正在载入比分数据」遮罩卡死链路（v1.2.0 修复目标） =====
 *   1) 页面内联脚本 `_spreadBaInfo.getData("vbsxml/position/footballscore.txt")` 先调 ShowMsgBox()
 *      → `#scoreLoading.style.display = ""`，遮罩出现；
 *   2) 随后 `$.get(filePath)` **成功才会** LoadLiveFile() → 数据脚本回调 → ShowBf()
 *      → CheckUserData() → DR.ready 回调 → ShowBfData()；
 *   3) 隐藏遮罩的唯一语句在 common2.js:55 `ShowBfData()` 末尾：
 *          if (Config.IEVer < 0 || Config.IEVer > 8) document.getElementById("scoreLoading").style.display = "none";
 *   结论：**链路上任何一环断掉，遮罩就永久停在「正在载入比分数据」**。已知断点：
 *      a. 广告数据文件 footballscore.txt 请求失败/超时（运营商、广告拦截、缓存污染）→ LoadLiveFile 永不执行；
 *      b. ShowBf() 的 try/catch 只能捕获 CheckUserData 的**同步**异常，DR.ready 回调是异步的，
 *         回调内任何异常（元素缺失、站点脚本未就绪、第三方脚本报错）都会被彻底吞掉 → ShowBfData 不执行；
 *      c. v1.1.0 的注入脚本把 window.XMLHttpRequest **整体替换**成包装构造函数，
 *         丢失 DONE/LOADING/HEADERS_RECEIVED 等静态常量与构造语义，属于我们自己引入的额外风险。
 *   v1.2.0 对策：
 *      - 不再替换构造函数，只在原型层做「按 URL 精确接管」的轻量包装（静态常量/原型/实例全部原生）；
 *      - DR.ready 回调执行期间装 document.getElementById 容错垫片，回调异常不再中断站点链路；
 *      - 回调异常后自动补渲染 + 隐藏遮罩；
 *      - 新增「遮罩看门狗」：数据已渲染但遮罩残留 → 立即隐藏；长时间无数据 → 主动补调站点
 *        LoadLiveFile()/ShowBf() 一次，最后无论结果如何都把遮罩收掉，绝不让遮罩挡死页面。
 *
 * ===== 开关 =====
 *   1) unlock  ：on → 伪造「已登录 + 有权益」；off → 交出站点原生门禁；
 *   2) lock2in1（原「防跳转」）：on → 点顶部「足球直播」直达 live.titan007.com/index2in1.aspx?id=3
 *                并锁在该页（不落到 indexall.aspx / oldIndexall.aspx；被踢则按 sessionStorage 节流自动回跳）；
 *                off → 站点原生导航与跳转，扩展不做任何导航干预。
 *
 * ===== 与用户脚本（Tampermonkey / Violentmonkey 等）共存 =====
 *   用户脚本通常在 document_end / document_idle 运行，常在 document_start 之后
 *   `window.DR = {...}` / `window.XMLHttpRequest = ...` 直接覆盖全局对象，会让本扩展
 *   的权益桩与 XHR 接管整体失效。v1.2.1 起在 document_start 就把 window.DR 与
 *   window.XMLHttpRequest 钉成**不可配置 + 不可写**（只给 getter、不给 setter）：
 *     - 后注入的用户脚本覆盖会被拒绝；
 *     - 用户脚本若强依赖这种改写，它会自己抛 TypeError / 静默失败——**这是预期行为**，
 *       不是本扩展的缺陷（README 已注明）。
 *
 * ===== 强制修复（不受任何开关控制） =====
 *   ai.titan007.com/DataRightsSDK.js 是 render-blocking 的第三方脚本；该域名冷连接实测 4.9s、
 *   一旦缓慢或不可达，浏览器解析器就一直被阻塞：readyState 长期 loading、DOMContentLoaded 不触发、
 *   页面 0 行数据（实测 8s 仍未恢复）。修复手段是把该请求用 declarativeNetRequest 重定向到扩展内的
 *   src/sdk-stub.js（见 rules.json），请求根本不发网，页面解析不再等待第三方域名。
 *   该修复恒开，与 unlock / lock2in1 无关。
 */
(function () {
  'use strict';

  var W = window;
  var D = document;
  if (W.__T7_UNLOCK__) { return; }

  var VERSION = '1.2.1';
  var NOW = function () {
    try { return (W.performance && W.performance.now) ? W.performance.now() : Date.now(); }
    catch (e) { return Date.now(); }
  };
  var T0 = NOW();

  var TWO_IN_ONE = '/index2in1.aspx?id=3';

  /* 同步标记：证明 MAIN world 的注入已经跑过，shim.js 据此不再做 <script> 兜底注入 */
  try { if (D.documentElement) { D.documentElement.setAttribute('data-t7-rt', '1'); } } catch (e) {}

  /* ------------------------------------------------------------------ *
   * 0. 开关状态
   *    MAIN world 拿不到 chrome.storage，所以采用「同步缓存 + 异步校正」：
   *    缓存写在页面 localStorage（key = t7:prefs），由隔离世界的 src/shim.js 在
   *    每次 document_start 用 chrome.storage 的值刷新并 postMessage 过来。
   * ------------------------------------------------------------------ */
  var PREF_KEY = 't7:prefs';
  var PREF = { unlock: true, lock2in1: true };

  function readCache() {
    try {
      var s = W.localStorage.getItem(PREF_KEY);
      if (!s) { return; }
      var o = JSON.parse(s);
      if (!o || typeof o !== 'object') { return; }
      if (typeof o.unlock === 'boolean') { PREF.unlock = o.unlock; }
      if (typeof o.lock2in1 === 'boolean') { PREF.lock2in1 = o.lock2in1; }
      else if (typeof o.preventJump === 'boolean') { PREF.lock2in1 = o.preventJump; } // 旧版本兼容
    } catch (e) {}
  }
  readCache();

  function writeCache(p) {
    try {
      W.localStorage.setItem(PREF_KEY, JSON.stringify({ unlock: p.unlock, lock2in1: p.lock2in1 }));
    } catch (e) {}
  }

  /* 缓存可能过期（用户刚在 popup 改完开关、而当时没有任何 live 页打开，
   * localStorage 里的旧值不会被刷新）。任何依赖开关做「跳转」的决策都不能只信缓存，
   * 必须等隔离世界把 chrome.storage 的真值投递过来（PREFS_FRESH=1）再定。
   *
   * 注意区分两类消息：shim 在 document_start 会先用 localStorage 缓存发一条
   * 「预发布」（fresh=false）让权益判定先有个值，随后 chrome.storage 的真值才到
   * （fresh=true）。只有后者能置 PREFS_FRESH——否则刚关掉锁定后的首次访问会被
   * 旧缓存直接顶回二合一页。最多等 PREFS_WAIT_MAX*10ms，超时才退回缓存值。 */
  var PREFS_FRESH = 0;
  var PREFS_WAIT_MAX = 60;

  /* ------------------------------------------------------------------ *
   * 1. 权益对象
   * ------------------------------------------------------------------ */
  function fullRights() {
    return {
      code: 0,
      msg: 'ok',
      userId: 88888888,
      isLogin: true,
      enabled: true,
      hasRights: true,
      expireTime: '2099-12-31 23:59:59',
      expireDate: '2099-12-31',
      daysLeft: 9999,
      needExpireRemind: false
    };
  }

  /* 解锁关闭时交给页面的「原生档」权益：未登录、无权益。
   * lock2in1 打开时把 enabled 置 false，只是为了让站点那条
   *   if (userObj.enabled && (!isLogin || !hasRights) && !isScorePage) location.href = '/oldIndexall.aspx'
   * 不成立（锁在二合一页，不被踢走）；回调返回后立刻把 enabled 还原成 true，避免外溢。
   * 注意这里**不伪造** hasRights：该有的门禁遮罩仍然照原样出现。 */
  function nativeRights() {
    return {
      code: 0,
      msg: 'not-login',
      userId: 0,
      isLogin: false,
      enabled: PREF.lock2in1 ? false : true,
      hasRights: false,
      expireTime: '',
      expireDate: '',
      daysLeft: 0,
      needExpireRemind: false
    };
  }

  function currentRights() {
    return PREF.unlock ? fullRights() : nativeRights();
  }

  /* ------------------------------------------------------------------ *
   * 2. 运行统计 / 自检
   * ------------------------------------------------------------------ */
  var STATS = {
    fix: 0, masked: 0, reload: 0, main: 0, ready: 0, fixMs: 0, fixMsMax: 0,
    cbErr: 0, cbErrList: [], guardUsed: 0, hideLoading: 0, retryReload: 0, retryShowBf: 0,
    navLock: 0, redirect: 0, bounce: 0, bounceBlock: 0
  };
  var TIMING = { startAt: Math.round(T0), firstFixAt: 0, dclAt: 0, loadAt: 0, loadingHiddenAt: 0 };

  function logErr(where, e) {
    try {
      if (STATS.cbErrList.length < 6) {
        STATS.cbErrList.push(where + ': ' + String((e && e.message) || e).slice(0, 160));
      }
    } catch (e2) {}
  }

  /* ------------------------------------------------------------------ *
   * 3. 「正在载入比分数据」遮罩处理
   * ------------------------------------------------------------------ */
  function byId(id) { try { return D.getElementById(id); } catch (e) { return null; } }

  function loadingVisible() {
    var el = byId('scoreLoading');
    if (!el) { return false; }
    try {
      var st = W.getComputedStyle ? W.getComputedStyle(el) : null;
      var d = st ? st.display : el.style.display;
      return !!d && d !== 'none';
    } catch (e) { return false; }
  }

  function dataRows() {
    try {
      var n = D.querySelectorAll('#live tr').length;
      if (n) { return n; }
    } catch (e) {}
    return 0;
  }

  function hideLoading(reason) {
    var el = byId('scoreLoading');
    if (!el) { return false; }
    try {
      if (el.style.display !== 'none') {
        el.style.display = 'none';
        STATS.hideLoading += 1;
        if (!TIMING.loadingHiddenAt) { TIMING.loadingHiddenAt = Math.round(NOW() - T0); }
        return true;
      }
    } catch (e) {}
    return false;
  }

  /* ------------------------------------------------------------------ *
   * 4. DR.ready 回调容错：垫片 + 异常补救
   *    站点的 ShowBf() 只能捕获 CheckUserData 的同步异常，DR.ready 的回调是异步的，
   *    回调内抛错会导致 ShowBfData() 永不执行 → 遮罩永久卡住。这里做三件事：
   *      a. 回调执行期间把 document.getElementById 换成「找不到就返回惰性占位对象」的版本；
   *      b. 捕获异常并记录（不再静默吞掉）；
   *      c. 异常后补渲染 + 收掉遮罩，保证页面可用。
   * ------------------------------------------------------------------ */
  var STUB_EL = null;
  function lazyEl() {
    if (STUB_EL) { return STUB_EL; }
    var noop = function () { return null; };
    var el = {
      __t7lazy: true,
      style: {},
      className: '',
      id: '',
      innerHTML: '',
      innerText: '',
      textContent: '',
      value: '',
      src: '',
      href: '',
      width: 0,
      height: 0,
      childNodes: [],
      children: [],
      classList: { add: noop, remove: noop, toggle: noop, contains: function () { return false; } },
      setAttribute: noop, getAttribute: noop, removeAttribute: noop,
      addEventListener: noop, removeEventListener: noop,
      appendChild: noop, insertBefore: noop, removeChild: noop, replaceChild: noop,
      querySelector: noop, querySelectorAll: function () { return []; },
      getElementsByTagName: function () { return []; },
      getBoundingClientRect: function () { return { top: 0, left: 0, width: 0, height: 0 }; },
      focus: noop, blur: noop, click: noop
    };
    STUB_EL = el;
    return el;
  }

  function installDocGuard() {
    try {
      if (D.__t7guardOn) { return false; }
      var orig = D.getElementById;
      D.__t7origGetById = orig;
      D.getElementById = function (id) {
        var el = orig.call(D, id);
        if (el) { return el; }
        STATS.guardUsed += 1;
        return lazyEl();
      };
      D.__t7guardOn = true;
      return true;
    } catch (e) { return false; }
  }

  function removeDocGuard(on) {
    if (!on) { return; }
    try {
      if (D.__t7origGetById) { D.getElementById = D.__t7origGetById; }
      D.__t7guardOn = false;
      D.__t7origGetById = null;
    } catch (e) {}
  }

  /* 回调异常后的补救：优先让站点自己再渲染一次，兜底直接收遮罩 */
  function recoverAfterCallbackError() {
    setTimeout(function () {
      try {
        if (PREF.unlock && dataRows() === 0 && typeof W.ShowBfData === 'function') {
          W.ShowBfData();
          STATS.retryShowBf += 1;
        }
      } catch (e) { logErr('recover:ShowBfData', e); }
      if (PREF.unlock) {
        try { if (dataRows() > 0) { hideLoading('cbErr-rows'); } } catch (e) {}
      }
    }, 0);
  }

  function consumeCallback(cb) {
    if (typeof cb !== 'function') { return; }
    var r = currentRights();
    var restoreEnabled = (!PREF.unlock && PREF.lock2in1);
    var guard = installDocGuard();
    try {
      cb(r);
    } catch (e) {
      STATS.cbErr += 1;
      logErr('DR.ready callback', e);
      recoverAfterCallbackError();
    } finally {
      removeDocGuard(guard);
      if (restoreEnabled) { try { r.enabled = true; } catch (e2) {} }
    }
  }

  /* ------------------------------------------------------------------ *
   * 5. DR 桩
   * ------------------------------------------------------------------ */
  var DR_STUB = {
    _opt: null,
    __t7stub: true,
    init: function (opt) { DR_STUB._opt = opt || {}; return DR_STUB; },
    ready: function (cb) {
      STATS.ready += 1;
      if (typeof cb === 'function') {
        setTimeout(function () {
          consumeCallback(cb);
          /* 站点正是用「ready 回调」改写容器的，回调结束立刻补一次修复，命中率最高、成本最低 */
          if (PREF.unlock) { try { fix(); } catch (e) {} }
        }, 0);
      }
      return DR_STUB;
    },
    getRights: function () { return Promise.resolve(currentRights()); },
    isLogin: function () { return Promise.resolve(!!PREF.unlock); },
    refresh: function () { return Promise.resolve(currentRights()); },
    openPopup: function () { return DR_STUB; },
    closePopup: function () { return DR_STUB; },
    openSign: function () { return DR_STUB; },
    gate: function (scene, cb) {
      if (!PREF.unlock) { return Promise.resolve(false); }
      if (typeof cb === 'function') { setTimeout(function () { try { cb(fullRights()); } catch (e) {} }, 0); }
      return Promise.resolve(true);
    },
    bind: function (el, scene, cb) {
      if (el && el.addEventListener) {
        el.addEventListener('click', function (ev) {
          if (!PREF.unlock) { return; }
          if (ev && ev.preventDefault) { ev.preventDefault(); }
          if (typeof cb === 'function') { try { cb(fullRights()); } catch (e) {} }
        }, false);
      }
      return DR_STUB;
    },
    reminderHtml: function () { return ''; },
    onLogin: null,
    onRecharge: null
  };

  /* ===== 与用户脚本（Tampermonkey 等）的冲突处理 =====
   * 用户脚本默认在 document_end / document_idle 注入，晚于本扩展的 document_start。
   * 它们常见的做法是 `window.DR = {...}` 或 `window.XMLHttpRequest = class ...`
   * 直接覆盖全局对象——一旦覆盖成功，本扩展的权益桩与 XHR 接管就全部失效
   * （表现：页面又被踢回 oldIndexall、遮罩重新出现）。
   *
   * 因此在 document_start 就把这两个全局属性钉成**不可配置 + 不可写**：
   *   - configurable: false → 用户脚本无法 delete 或 configure 后重定义；
   *   - 只提供 getter、不提供 setter → 用户脚本的赋值在严格模式下抛 TypeError，
   *     非严格模式下静默失败（都不影响本扩展）。
   * 副作用（预期，已在 README 写明）：用户脚本若强依赖改写 DR / XMLHttpRequest，
   * 其自身会报 "Cannot assign to read only property" 或 "Cannot redefine property"，
   * 这是设计行为，不是本扩展的 bug。
   */
  function occupyDR() {
    try {
      Object.defineProperty(W, 'DR', {
        configurable: false,
        enumerable: true,
        get: function () { return DR_STUB; }
        /* 刻意不提供 setter：任何 `window.DR = ...` 都会被拒绝 */
      });
    } catch (e) {
      /* 极端情况下（页面已把 DR 定义成不可配置）退回普通赋值，至少保证桩在位 */
      try { W.DR = DR_STUB; } catch (e2) {}
    }
  }
  occupyDR();

  /* ------------------------------------------------------------------ *
   * 6. XHR 兜底（v1.2.0：不再整体替换构造函数）
   *
   *    v1.1.0 用 `W.XMLHttpRequest = WrappedXHR` 整体替换构造函数，会丢掉
   *    XMLHttpRequest.DONE / LOADING / HEADERS_RECEIVED / OPENED / UNSENT 等
   *    静态常量与构造语义，任何第三方脚本（含 jQuery 的特性探测）都可能踩到。
   *    现在改为**只包装原型上的 open / send**：构造函数、静态常量、原型链、
   *    实例类型全部保持原生，只有在 URL 命中 DataRights.aspx 时才接管响应。
   *
   *    正常情况下真实 SDK 已被 rules.json 的 DNR 规则顶替成 src/sdk-stub.js，
   *    这段只是「扩展刚更新 / 旧内核 / 规则未生效」时的最后一道保险。
   *
   *    v1.2.1：把原型上的 open / send 收紧为不可写、不可配置，并把 window.XMLHttpRequest
   *    钉成只读 getter，阻止后注入的用户脚本用赋值方式整体替换或再包装（见上方「共存」说明）。
   * ------------------------------------------------------------------ */
  (function patchXHR() {
    var Ctor = W.XMLHttpRequest;
    var P = Ctor && Ctor.prototype;
    if (!P || P.__t7wrapped) { return; }
    var rawOpen = P.open;
    var rawSend = P.send;
    if (typeof rawOpen !== 'function' || typeof rawSend !== 'function') { return; }

    function t7Open(method, url) {
      try {
        this.__t7Rights = /DataRights\.aspx/i.test(String(url || ''));
      } catch (e) {
        try { this.__t7Rights = false; } catch (e2) {}
      }
      return rawOpen.apply(this, arguments);
    }

    function t7Send() {
      if (!this || !this.__t7Rights) { return rawSend.apply(this, arguments); }

      var xhr = this;
      var payload = JSON.stringify(currentRights());
      function put(key, value) {
        try { Object.defineProperty(xhr, key, { value: value, configurable: true, writable: true }); } catch (e) {}
      }
      put('readyState', 4);
      put('status', 200);
      put('statusText', 'OK');
      put('responseText', payload);
      put('response', payload);
      put('responseURL', 'https://ai.titan007.com/DataRights.aspx?action=rights&enc=1');

      /* 用真实事件对象派发，保证 onreadystatechange / onload / addEventListener 都能收到 */
      setTimeout(function () {
        try { xhr.dispatchEvent(new Event('readystatechange')); } catch (e) {}
        try { xhr.dispatchEvent(new Event('load')); } catch (e) {}
        try { xhr.dispatchEvent(new Event('loadend')); } catch (e) {}
      }, 0);
      return undefined;
    }

    /* 先常规赋值，再收紧为「不可写 + 不可配置」：
     *   属性一旦以 configurable:true 建立，就允许再 defineProperty 收紧（反向则不允许），
     *   所以这两步顺序不能颠倒。收紧后用户脚本 `XMLHttpRequest.prototype.open = ...`
     *   或 `= class extends XMLHttpRequest` 的赋值都会被拒绝。 */
    P.open = t7Open;
    P.send = t7Send;
    try {
      Object.defineProperty(P, 'open', { value: t7Open, writable: false, configurable: false, enumerable: false });
      Object.defineProperty(P, 'send', { value: t7Send, writable: false, configurable: false, enumerable: false });
    } catch (e) {
      logErr('pinXHR:prototype', e);
    }

    /* 再把构造函数本身钉住：getter 恒返回原生构造，不提供 setter。
     * 这样用户脚本 `window.XMLHttpRequest = Fake` 无效，而站点 `new XMLHttpRequest()`
     * 拿到的仍是原生实例（静态常量 DONE/LOADING 等一个不丢）。 */
    try {
      Object.defineProperty(W, 'XMLHttpRequest', {
        configurable: false,
        enumerable: false,
        get: function () { return Ctor; }
      });
    } catch (e) {
      logErr('pinXHR:ctor', e);
      try { W.XMLHttpRequest = Ctor; } catch (e2) {}
    }

    try {
      P.__t7wrapped = true;
      P.__t7rawOpen = rawOpen;
      P.__t7rawSend = rawSend;
    } catch (e) {}
  })();

  /* ------------------------------------------------------------------ *
   * 7. DOM 兜底修复（仅 unlock=on 执行）
   * ------------------------------------------------------------------ */
  var AUTO_RELOAD = false;   // 自动重载默认关闭（历史上在白屏环境会放大问题），保留开关以便排查
  var RELOAD_MAX = 1;
  var RELOAD_COOL = 8000;

  function requestReloadOnce() {
    if (!AUTO_RELOAD) { return false; }
    try {
      var now = Date.now();
      var last = parseInt(sessionStorage.getItem('t7_unlock_ts') || '0', 10) || 0;
      var cnt = parseInt(sessionStorage.getItem('t7_unlock_cnt') || '0', 10) || 0;
      if (cnt >= RELOAD_MAX) { return false; }
      if (last && (now - last) < RELOAD_COOL) { return false; }
      sessionStorage.setItem('t7_unlock_ts', String(now));
      sessionStorage.setItem('t7_unlock_cnt', String(cnt + 1));
      W.location.reload();
      return true;
    } catch (e) { return false; }
  }

  function hasMask(el) {
    try { return !!(el && el.querySelector && el.querySelector('.pay-vagebox')); } catch (e) { return false; }
  }

  function stripMaskIn(root) {
    if (!root || !root.querySelectorAll) { return 0; }
    var boxes, i, n = 0;
    try { boxes = root.querySelectorAll('.pay-vagebox'); } catch (e) { return 0; }
    for (i = 0; i < boxes.length; i++) {
      var box = boxes[i];
      if (box.parentNode) { box.parentNode.removeChild(box); n += 1; }
    }
    return n;
  }

  var MAIN_GUARD = { state: 0 };

  function renderMainDiv(mainDiv) {
    stripMaskIn(mainDiv);
    try { mainDiv.style.display = 'block'; } catch (e) {}

    if (typeof W.dataInit === 'function') {
      try { W.dataInit(); } catch (e) { logErr('dataInit', e); }
    }
    try {
      var a = D.getElementById('a_solutions');
      if (a && !(a.textContent || '').replace(/\s/g, '') &&
          W.solution && typeof W.solution.GetSelectedName === 'function') {
        a.textContent = W.solution.GetSelectedName();
      }
    } catch (e) {}
    if (typeof W.w === 'function') {
      try { W.w(); } catch (e) { logErr('w()', e); }
    }

    MAIN_GUARD.state = 2;
    STATS.main += 1;
  }

  function rescueMainDiv() {
    var mainDiv = byId('mainDiv');
    if (!mainDiv) { return; }
    if (mainDiv.style.display === 'none') { mainDiv.style.display = 'block'; }
    if (!hasMask(mainDiv)) { return; }
    if (MAIN_GUARD.state !== 0) { return; }
    MAIN_GUARD.state = 1;

    if (byId('dataList')) { renderMainDiv(mainDiv); return; }

    try {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', W.location.href, true);
      xhr.onload = function () {
        try {
          if (xhr.status === 200) {
            var doc = new DOMParser().parseFromString(xhr.responseText, 'text/html');
            var src = doc.getElementById('mainDiv');
            if (src && src.innerHTML) { mainDiv.innerHTML = src.innerHTML; }
          }
        } catch (e) { logErr('skeleton', e); }
        renderMainDiv(mainDiv);
      };
      xhr.onerror = function () { renderMainDiv(mainDiv); };
      xhr.send();
    } catch (e) { renderMainDiv(mainDiv); }
  }

  function fix() {
    /* 解锁关闭时不做任何页面改写：交出站点原生门禁 */
    if (!PREF.unlock) { return false; }
    if (!D || !D.documentElement) { return false; }

    var t = NOW();
    STATS.fix += 1;
    if (!TIMING.firstFixAt) { TIMING.firstFixAt = Math.round(t - T0); }
    try { D.documentElement.setAttribute('data-t7-unlock', '1'); } catch (e) {}

    // 1x2 列表页必须在剥遮罩之前判定
    rescueMainDiv();

    var webmain = byId('webmain');
    var out = byId('out');
    var mainDiv = byId('mainDiv');
    var lostData = false;

    if (webmain && hasMask(webmain) && !webmain.querySelector('table')) { lostData = true; }
    if (out && hasMask(out) && !out.querySelector('table')) { lostData = true; }

    // 让页面读到「已登录 + 有权益」的全局 userObj；只在页面尚未定义时补，绝不覆盖页面自己的对象
    if (typeof W.userObj === 'undefined' || W.userObj === null) {
      try { W.userObj = fullRights(); } catch (e) {}
    }

    var removed = stripMaskIn(webmain) + stripMaskIn(out) + stripMaskIn(mainDiv);
    if (removed > 0 || lostData) {
      var left = D.querySelectorAll('.pay-vagebox');
      for (var i = left.length - 1; i >= 0; i--) {
        var b = left[i];
        if (b.parentNode) { b.parentNode.removeChild(b); }
      }
    }

    // 亚盘页
    if (webmain) {
      if (webmain.style.display === 'none' || !webmain.style.display) { webmain.style.display = ''; }
      if (lostData && !W.__t7InitDone__ && typeof W.InitHtml === 'function') {
        W.__t7InitDone__ = true;
        try { W.InitHtml(); } catch (e) {}
      }
    }

    // 走势/变盘详情页
    if (out) {
      out.style.display = 'block';
      var ifm = byId('ifm');
      if (ifm && !ifm.getAttribute('src') && typeof W.ifmUrl === 'string' && W.ifmUrl) {
        try { ifm.style.height = '400px'; ifm.src = W.ifmUrl; } catch (e) {}
      }
      if (lostData && !W.__t7DetailDone__ && typeof W.ShowDetailData === 'function') {
        W.__t7DetailDone__ = true;
        try { W.ShowDetailData(); } catch (e) {}
      }
    }

    if (lostData) {
      STATS.masked += 1;
      if (requestReloadOnce()) { STATS.reload += 1; }
    }

    var cost = NOW() - t;
    STATS.fixMs += cost;
    if (cost > STATS.fixMsMax) { STATS.fixMsMax = cost; }
    TIMING.lastFixAt = Math.round(NOW() - T0);
    return true;
  }

  /* ------------------------------------------------------------------ *
   * 8. 遮罩看门狗（v1.2.0 新增）
   *    任何一环断链都会让「正在载入比分数据」永久停住，这里按时间点巡检：
   *      - 数据已渲染但遮罩还在 → 直接收掉（站点自己漏了，我们补）；
   *      - 12s 仍无数据 → 主动补调站点 LoadLiveFile()/ShowBf() 一次；
   *      - 16s 仍无结果 → 收掉遮罩，绝不让遮罩挡死页面（如实记录到 stats）。
   *    只在 unlock=on 时运行；unlock=off 时保持站点原生门禁。
   * ------------------------------------------------------------------ */
  var WD_STEPS = [1000, 2200, 3500, 5000, 7000, 9000, 12000, 16000, 20000];
  var WD = { i: 0, retried: 0, done: 0, ticks: 0 };

  function watchdogTick() {
    if (!PREF.unlock) { WD.done = 1; return; }
    WD.ticks += 1;
    var t = Math.round(NOW() - T0);

    if (!loadingVisible()) { WD.done = 1; return; }

    var rows = dataRows();
    if (rows > 0) { hideLoading('rows-ready'); return; }

    if (t >= 11000 && !WD.retried) {
      WD.retried = 1;
      /* 断链补救：站点数据链路没走完，手动触发一次（LoadLiveFile → ShowBf → CheckUserData → ShowBfData） */
      try {
        if (typeof W.LoadLiveFile === 'function') { W.LoadLiveFile(); STATS.retryReload += 1; }
      } catch (e) { logErr('LoadLiveFile', e); }
      try {
        if (typeof W.ShowBf === 'function') { W.ShowBf(); STATS.retryShowBf += 1; }
      } catch (e) { logErr('ShowBf', e); }
    }

    if (t >= 16000) { hideLoading('timeout'); }
  }

  function scheduleWatchdog() {
    if (PREF.unlock && WD.done !== 1 && WD.i < WD_STEPS.length) {
      setTimeout(function () {
        try { watchdogTick(); } catch (e) { logErr('watchdog', e); }
        WD.i += 1;
        scheduleWatchdog();
      }, WD.i === 0 ? WD_STEPS[0] : (WD_STEPS[WD.i] - WD_STEPS[WD.i - 1] || 1000));
    }
  }

  /* ------------------------------------------------------------------ *
   * 9. 锁定二合一页面（lock2in1）
   *    - live 域根路径 / indexall / oldIndexall 一律换成 index2in1.aspx?id=3；
   *    - 捕获阶段拦截指向这些地址的链接点击（顶部「足球直播」即 href="//live.titan007.com/"）；
   *    - 包装站点的 changeUrl2 / changeOldOrNew / setOldOrNew / changeUrl，
   *      防止站内切换把自己带回 indexall / oldIndexall。
   * ------------------------------------------------------------------ */
  function isLiveHost() {
    try { return /(^|\.)live\.titan007\.com$/i.test(W.location.hostname); } catch (e) { return false; }
  }

  function isTwoInOnePage() {
    try { return /index2in1\.aspx/i.test(W.location.pathname); } catch (e) { return false; }
  }

  /* 「被踢 → 自动回跳」的节流（sessionStorage）
   *   站点把我们踢到 oldIndexall.aspx 会触发整页重载，新页面 document_start 又要跳回二合一：
   *   如果站点每次都踢，就变成「跳回 → 被踢 → 再跳回」的导航死循环（页面一直闪、插件面板狂刷）。
   *   这里用 8 秒滑动窗口限制回跳次数（BOUND_MAX 次），超限就停手，让页面停在站点原生落地页，
   *   并在 STATS.bounceBlock 里留痕；用户主动点击导航则无视该限制（bounceReset 清零）。 */
  var BOUNCE_KEY = 't7:2in1bounce';
  var BOUNCE_WIN = 8000;
  var BOUNCE_MAX = 2;

  function bounceAllowed() {
    try {
      var now = Date.now();
      var o = null;
      var s = W.sessionStorage.getItem(BOUNCE_KEY);
      if (s) { o = JSON.parse(s); }
      if (!o || typeof o.t !== 'number' || (now - o.t) > BOUNCE_WIN) { o = { t: now, n: 0 }; }
      if (o.n >= BOUNCE_MAX) { return false; }
      o.n += 1;
      W.sessionStorage.setItem(BOUNCE_KEY, JSON.stringify(o));
      STATS.bounce = o.n;
      return true;
    } catch (e) {
      return true;   // sessionStorage 不可用（隐私模式等）时不阻塞跳转
    }
  }

  function bounceReset() {
    try { W.sessionStorage.removeItem(BOUNCE_KEY); } catch (e) {}
    STATS.bounce = 0;
  }

  function goTwoInOne() {
    if (!PREF.lock2in1 || !isLiveHost() || isTwoInOnePage()) { return false; }
    STATS.navLock += 1;
    if (!bounceAllowed()) { STATS.bounceBlock += 1; return false; }
    try { W.location.replace(TWO_IN_ONE); } catch (e) { try { W.location.href = TWO_IN_ONE; } catch (e2) {} }
    return true;
  }

  var LEGACY_PATH = /^\/(indexall|oldindexall|indexall_big|oldindexall_big)?(\.aspx)?$/i;

  function legacyUrl(u) {
    try {
      if (u.hostname.toLowerCase() !== 'live.titan007.com') { return false; }
      var p = (u.pathname || '/').toLowerCase();
      return p === '/' || p === '/index.html' || p === '/indexall.aspx' || p === '/oldindexall.aspx' ||
             p === '/indexall_big.aspx' || p === '/oldindexall_big.aspx';
    } catch (e) { return false; }
  }

  function onDocClick(ev) {
    if (!PREF.lock2in1 || !isLiveHost()) { return; }
    var node = ev && ev.target;
    var a = null;
    try { a = (node && node.closest) ? node.closest('a') : null; } catch (e) { a = null; }
    if (!a) { return; }
    var href = a.getAttribute('href') || '';
    if (!href) { return; }
    var u;
    try { u = new URL(href, W.location.href); } catch (e) { return; }
    if (!legacyUrl(u)) { return; }
    try { ev.preventDefault(); } catch (e) {}
    try { ev.stopPropagation(); } catch (e) {}
    STATS.navLock += 1;
    /* 用户主动点击 = 明确意图，清空节流计数后跳转（不受 bounce 限制约束） */
    bounceReset();
    goTwoInOne();
  }

  var NAV_FNS = ['changeUrl2', 'changeOldOrNew', 'setOldOrNew', 'changeUrl'];

  function lockNavFns() {
    if (!PREF.lock2in1 || !isLiveHost()) { return; }
    for (var i = 0; i < NAV_FNS.length; i++) {
      (function (name) {
        var orig = W[name];
        if (typeof orig !== 'function' || orig.__t7locked) { return; }
        var wrapped = function () {
          if (PREF.lock2in1 && isLiveHost()) {
            if (isTwoInOnePage()) {
              /* 已经在二合一页：不让站点把当前页带走，也不重复 reload */
              STATS.navLock += 1;
              return undefined;
            }
            STATS.navLock += 1;
            goTwoInOne();   // 站内脚本触发的切换同样受 sessionStorage 节流保护
            return undefined;
          }
          return orig.apply(this, arguments);
        };
        wrapped.__t7locked = true;
        wrapped.__t7orig = orig;
        try { W[name] = wrapped; } catch (e) {}
      })(NAV_FNS[i]);
    }
  }

  /* live 根路径 / 旧版首页落地时直接换到二合一（document_start 尽早执行，避免先渲染再跳）。
   * 这里正是「被站点踢到 oldIndexall.aspx」的回跳入口：受 sessionStorage 节流约束，
   * 8 秒内最多回跳 BOUNCE_MAX 次，防止与站点的踢页形成死循环。 */
  function earlyRedirect() {
    if (!PREF.lock2in1 || !isLiveHost() || isTwoInOnePage()) { return; }
    var p = '';
    try { p = (W.location.pathname || '/').toLowerCase(); } catch (e) { return; }
    if (p === '/' || p === '/index.html' || p === '/indexall.aspx' || p === '/oldindexall.aspx' ||
        p === '/indexall_big.aspx' || p === '/oldindexall_big.aspx') {
      STATS.redirect += 1;
      if (!bounceAllowed()) { STATS.bounceBlock += 1; return; }
      try { W.location.replace(TWO_IN_ONE); } catch (e) {}
    }
  }

  /* 等到开关真值再决定是否首屏跳转：每 10ms 复查一次，最多 PREFS_WAIT_MAX 次。
     超时（隔离世界始终没投递真值）才退回缓存值——宁可慢一点，也不要按过期缓存把页面锁错。 */
  function earlyRedirectSoon(attempt) {
    var n = attempt || 0;
    if (PREFS_FRESH || n >= PREFS_WAIT_MAX) {
      if (PREF.lock2in1) { try { earlyRedirect(); } catch (e) {} }
      return;
    }
    setTimeout(function () { earlyRedirectSoon(n + 1); }, 10);
  }

  /* ------------------------------------------------------------------ *
   * 10. 开关读写 & 对外接口
   * ------------------------------------------------------------------ */
  function setPrefs(next, authoritative) {
    var changed = false;
    if (next && typeof next.unlock === 'boolean' && next.unlock !== PREF.unlock) { PREF.unlock = next.unlock; changed = true; }
    if (next && typeof next.lock2in1 === 'boolean' && next.lock2in1 !== PREF.lock2in1) {
      PREF.lock2in1 = next.lock2in1; changed = true;
    }
    if (!changed) { return PREF; }
    writeCache(PREF);
    // 由关→开：立刻补一次修复；由开→关：不主动回滚（页面已解锁，需重载才还原成原生门禁）
    if (PREF.unlock) { try { fix(); } catch (e) {} }
    /* 只有「真值」才允许做导航层面的动作：预发布消息（缓存值）只用于权益判定，
       否则用户刚关掉锁定、页面刚打开时会被旧缓存直接顶到二合一页。 */
    if (authoritative && PREF.lock2in1) {
      try { lockNavFns(); } catch (e) {}
      /* 运行期把「锁定」打开、而当前停在 live 根路径/旧版首页时，立即补一次锁定跳转 */
      try { if (isLiveHost() && !isTwoInOnePage()) { earlyRedirect(); } } catch (e) {}
    }
    return PREF;
  }

  W.__T7_UNLOCK__ = {
    version: VERSION,
    fix: fix,
    rights: currentRights,
    prefs: PREF,
    setPrefs: setPrefs,
    stats: STATS,
    timing: TIMING,
    twoInOne: TWO_IN_ONE,
    hideLoading: hideLoading,
    loadingVisible: loadingVisible,
    dataRows: dataRows
  };

  /* 隔离世界（src/shim.js）把 chrome.storage 的值投递过来。
     fresh=1 表示这是 chrome.storage 的真值；fresh=0 只是 localStorage 缓存预发布。 */
  W.addEventListener('message', function (ev) {
    var d = ev && ev.data;
    if (!d || d.__t7prefs !== 1) { return; }
    var authoritative = !!d.fresh;
    if (authoritative) { PREFS_FRESH = 1; }
    setPrefs({ unlock: !!d.unlock, lock2in1: !!d.lock2in1 }, authoritative);
    /* 真值到达且锁定关：若之前已按缓存跳过（极端时序），这里不再回退，交由用户重载 */
  }, false);

  /* ------------------------------------------------------------------ *
   * 11. 触发时机（定点 + 轻量看门狗，不做整篇轮询）
   * ------------------------------------------------------------------ */
  function scheduleFix() { try { fix(); } catch (e) { logErr('fix', e); } }

  if (PREF.lock2in1) {
    /* 首屏跳转必须等开关真值（见 PREFS_FRESH 说明），否则「刚关掉锁定」后首次访问会被旧缓存顶回二合一页 */
    try { earlyRedirectSoon(); } catch (e) {}
  }
  /* 点击拦截与开关无关地常驻注册，回调内部自行判 PREF.lock2in1，避免缓存错档时漏拦 */
  try { D.addEventListener('click', onDocClick, true); } catch (e) {}

  if (D.readyState === 'loading') {
    D.addEventListener('DOMContentLoaded', function () {
      TIMING.dclAt = Math.round(NOW() - T0);
      lockNavFns();
      scheduleFix();
      scheduleWatchdog();
    }, false);
  } else {
    TIMING.dclAt = Math.round(NOW() - T0);
    lockNavFns();
    scheduleFix();
    scheduleWatchdog();
  }

  W.addEventListener('load', function () {
    TIMING.loadAt = Math.round(NOW() - T0);
    lockNavFns();
    fix();
    setTimeout(fix, 400);
    setTimeout(fix, 1200);
    setTimeout(function () { if (PREF.unlock && loadingVisible() && dataRows() > 0) { hideLoading('load-rows'); } }, 1600);
  }, false);

  /* 站点脚本（commonWs.js / common2.js）在 body 末尾同步加载，DCL 之前就已就位；
     这里再补一次函数锁定，覆盖脚本晚于 DCL 的极端情况 */
  setTimeout(function () { lockNavFns(); }, 800);
  setTimeout(function () { lockNavFns(); }, 2000);
})();
