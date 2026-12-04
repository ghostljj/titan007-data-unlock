/* titan007 数据解锁 —— 后台 service worker  v1.2.1
 *
 * 职责：让工具栏图标反映「当前标签页是否真的在生效」。
 *   - 生效（解锁开 + 当前页在 vip/live/1x2 范围内）：彩色图标 + 绿色 ON 角标；
 *   - 未生效（解锁关，或在范围外的页面）：灰色图标，范围内显示灰色 OFF 角标。
 * 灰色图标用 OffscreenCanvas 对彩色图标做去饱和后实时生成，不额外打包图片资源。
 */
'use strict';

const SCOPE_RE = /^https:\/\/(vip|live|1x2)\.titan007\.com\//i;
const SIZES = [16, 48, 128];
const SRC = { 16: 'icons/icon16.png', 48: 'icons/icon48.png', 128: 'icons/icon128.png' };
const DEFAULTS = { unlock: true, lock2in1: true };

let iconCache = { color: null, gray: null };

function getPrefs() {
  return new Promise((resolve) => {
    try {
      // 不带默认值读取，才能区分「字段缺失」（v1.1.0 的 preventJump）与「真实取值」
      chrome.storage.local.get(null, (v) => {
        v = v || {};
        const lock = (typeof v.lock2in1 === 'boolean')
          ? v.lock2in1
          : (typeof v.preventJump === 'boolean' ? v.preventJump : DEFAULTS.lock2in1);
        resolve({ unlock: v.unlock !== false, lock2in1: lock });
      });
    } catch (e) {
      resolve({ ...DEFAULTS });
    }
  });
}

async function buildIcons(gray) {
  const key = gray ? 'gray' : 'color';
  if (iconCache[key]) { return iconCache[key]; }
  const out = {};
  for (const size of SIZES) {
    const blob = await (await fetch(chrome.runtime.getURL(SRC[size]))).blob();
    const bmp = await createImageBitmap(blob);
    const canvas = new OffscreenCanvas(bmp.width, bmp.height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bmp, 0, 0);
    if (gray) {
      const img = ctx.getImageData(0, 0, bmp.width, bmp.height);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        // 去饱和 + 压暗，视觉上与「未生效」一致，同时保留原图透明度
        const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        const v = Math.round(y * 0.75 + 46);
        d[i] = v; d[i + 1] = v; d[i + 2] = v;
      }
      ctx.putImageData(img, 0, 0);
    }
    out[size] = ctx.getImageData(0, 0, bmp.width, bmp.height);
  }
  iconCache[key] = out;
  return out;
}

async function activeTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs && tabs[0];
}

async function refresh() {
  const prefs = await getPrefs();
  const tab = await activeTab();
  const url = (tab && tab.url) || '';
  const inScope = SCOPE_RE.test(url);
  const effective = prefs.unlock && inScope;

  // 图标：生效彩色 / 未生效灰色
  let iconFp = null;
  try {
    const icons = effective ? await buildIcons(false) : await buildIcons(true);
    await chrome.action.setIcon({ imageData: icons });
    // 指纹仅用于自检：同名状态下应与另一状态不同（彩色 vs 灰色确实换了像素）
    const px = icons[16].data;
    let sum = 0;
    for (let i = 0; i < 64; i += 1) { sum = (sum * 31 + px[i * 4]) % 1000003; }
    iconFp = sum;
  } catch (e) {
    try { await chrome.action.setIcon({ path: SRC }); } catch (e2) {}
  }

  // 角标：范围内 ON/OFF，范围外不显示
  let text = '';
  if (inScope) { text = prefs.unlock ? 'ON' : 'OFF'; }
  try {
    await chrome.action.setBadgeText({ text });
    await chrome.action.setBadgeBackgroundColor({ color: prefs.unlock ? '#1a7f37' : '#8b949e' });
    if (chrome.action.setBadgeTextColor) {
      await chrome.action.setBadgeTextColor({ color: '#ffffff' });
    }
  } catch (e) {}

  const title = effective
    ? 'titan007 数据解锁：已生效（解锁开 / 锁定二合一' + (prefs.lock2in1 ? '开' : '关') + '）'
    : (prefs.unlock
        ? 'titan007 数据解锁：本页不在生效范围'
        : 'titan007 数据解锁：解锁已关闭（站点原生门禁）');
  try { await chrome.action.setTitle({ title }); } catch (e) {}

  // 自检钩子（只读，供自动化验证读取当前图标/角标状态）
  globalThis.__t7LastIconState = {
    effective,
    inScope,
    unlock: prefs.unlock,
    lock2in1: prefs.lock2in1,
    badge: text,
    iconFingerprint: iconFp,
    at: Date.now()
  };
}

function refreshSafe() {
  refresh().catch(() => {});
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(null, (v) => {
    v = v || {};
    const lock = (typeof v.lock2in1 === 'boolean')
      ? v.lock2in1
      : (typeof v.preventJump === 'boolean' ? v.preventJump : DEFAULTS.lock2in1);
    chrome.storage.local.set({
      unlock: v.unlock !== false,
      lock2in1: lock
    }, refreshSafe);
  });
});

chrome.runtime.onStartup.addListener(refreshSafe);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.unlock || changes.lock2in1 || changes.preventJump)) { refreshSafe(); }
});
chrome.tabs.onActivated.addListener(refreshSafe);
chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (!tab || !tab.active) { return; }
  if (info.status === 'loading' || typeof info.url !== 'undefined') { refreshSafe(); }
});
chrome.windows.onFocusChanged.addListener(refreshSafe);

refreshSafe();
