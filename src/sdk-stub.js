/* titan007 数据解锁 —— DataRightsSDK.js 的本地替身  v1.1.0
 *
 * 本文件由 rules.json（declarativeNetRequest）在浏览器层直接顶替
 *   https://ai.titan007.com/DataRightsSDK.js?ver=8
 * 也就是：站点请求这个 render-blocking 脚本时，浏览器根本不会发网络请求，
 * 直接由扩展返回本文件。这样即使 ai.titan007.com 缓慢或不可达，页面解析也不会
 * 被阻塞（实测该域名冷连接 4.9s，挂起时页面 readyState 长期停在 loading、0 行数据）。
 *
 * 内容策略：
 *   1) 若 src/inject.js 已经把 window.DR 桩装好（正常情况，document_start 早于本脚本），
 *      这里立即返回，什么都不做；
 *   2) 万一 MAIN world 注入没有生效（极端旧内核 / 扩展刚更新未刷新），这里补一个
 *      「未登录、无权益」的中性 DR，保证站点脚本不会因为 DR 缺失而抛错断链——
 *      此时页面表现与未装扩展的原生门禁一致，属于安全降级。
 */
(function () {
  'use strict';

  var W = window;
  if (W.DR && W.DR.__t7stub) { return; }   // 正常路径：注入脚本的桩已就位
  if (W.DR) { return; }                    // 已有其它 DR 实现，不覆盖

  var NEUTRAL = {
    code: 0,
    msg: 'stub',
    userId: 0,
    isLogin: false,
    enabled: true,
    hasRights: false,
    expireTime: '',
    expireDate: '',
    daysLeft: 0,
    needExpireRemind: false
  };

  var queue = [];
  var fired = false;

  function payload() {
    return {
      code: NEUTRAL.code,
      msg: NEUTRAL.msg,
      userId: NEUTRAL.userId,
      isLogin: NEUTRAL.isLogin,
      enabled: NEUTRAL.enabled,
      hasRights: NEUTRAL.hasRights,
      expireTime: NEUTRAL.expireTime,
      expireDate: NEUTRAL.expireDate,
      daysLeft: NEUTRAL.daysLeft,
      needExpireRemind: false
    };
  }

  function flush() {
    fired = true;
    var list = queue.slice();
    queue.length = 0;
    for (var i = 0; i < list.length; i++) {
      try { list[i](payload()); } catch (e) {}
    }
  }

  try {
    W.DR = {
      __t7stub: true,
      __t7neutral: true,
      init: function () { return W.DR; },
      ready: function (cb) {
        if (typeof cb === 'function') {
          if (fired) { setTimeout(function () { try { cb(payload()); } catch (e) {} }, 0); }
          else { queue.push(cb); }
        }
        return W.DR;
      },
      getRights: function () { return Promise.resolve(payload()); },
      isLogin: function () { return Promise.resolve(false); },
      refresh: function () { return Promise.resolve(payload()); },
      openPopup: function () { return W.DR; },
      closePopup: function () { return W.DR; },
      openSign: function () { return W.DR; },
      gate: function (scene, cb) {
        if (typeof cb === 'function') { setTimeout(function () { try { cb(payload()); } catch (e) {} }, 0); }
        return Promise.resolve(false);
      },
      bind: function (el) { return W.DR; },
      reminderHtml: function () { return ''; },
      onLogin: null,
      onRecharge: null
    };
    setTimeout(flush, 0);
  } catch (e) {}
})();
