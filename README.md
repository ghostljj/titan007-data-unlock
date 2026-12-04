# titan007 数据解锁（Titan007 Data Unlocker） v1.2.2

Chrome MV3 扩展：接管 titan007 的 DataRights 权益 SDK，跳过登录门禁，让 vip / live / 1x2 页面直接渲染完整赔率数据；并修复 `live.titan007.com/index2in1.aspx` 在 Chrome 下加载卡死的问题。

## 安装方法

> **本扩展是 Chromium（Manifest V3）扩展，未上架 Chrome 应用商店。** 在 Chrome 应用商店里搜不到，也无法从商店一键安装；只能下载源码或 zip 包后，在浏览器里手动「侧载」（加载已解压的扩展程序）。下面三条路径任选其一，路径 A 适合普通用户。

### 路径 A：从 GitHub Releases 下载 zip（推荐）

1. 打开 Releases 页面：<https://github.com/ghostljj/titan007-data-unlock/releases>，下载当前版本的 `titan007-data-unlock-vX.Y.Z.zip`（最新为 `titan007-data-unlock-v1.2.2.zip`）。
2. 把 zip 解压到一个**固定目录**，例如 `D:\ChromeWork\titan007-data-unlock-v1.2.2`。这个目录就是扩展的安装位置，之后不要删除、不要随便改名或搬走。
3. 地址栏打开 `chrome://extensions/`。
4. 打开页面右上角的「开发者模式」。
5. 点左上角「加载已解压的扩展程序」。
6. 选择**含 `manifest.json` 的那一层目录**（即解压出来的 `titan007-data-unlock-v1.2.2` 目录本身，不要选它的上一层）。
7. 打开目标页面；如果页面本来就开着，**刷新一次**。

### 路径 B：git clone 源码

适合开发者，或想随时跟上 master 的情况：

```bash
git clone https://github.com/ghostljj/titan007-data-unlock.git
```

然后按路径 A 的第 3～7 步，在「加载已解压的扩展程序」时选择仓库根目录 `titan007-data-unlock`（仓库根下就有 `manifest.json`）。

### 路径 C：已安装，如何更新

1. 下载新版本 zip（如 `titan007-data-unlock-v1.2.2.zip`）。
2. 解压并**覆盖到原来那个固定目录**（同名文件全部覆盖）。注意保持路径不变，扩展才会沿用原来的配置。
3. 回到 `chrome://extensions/`，在该扩展卡片上点「重新加载」圆形箭头。
4. 回到已打开的目标页面，**刷新一次**。

### 两个最容易踩的坑

- **报「清单文件缺失或不可读」（Manifest file is missing or unreadable）**：说明选中的目录里没有 `manifest.json`，通常是选到了上一层（比如选了 `D:\ChromeWork` 而不是 `D:\ChromeWork\titan007-data-unlock-v1.2.2`）。重新加载，选到 `manifest.json` 直接所在的那一层即可。
- **装完 / 更新完页面没反应**：扩展在页面 `document_start` 就完成注入与判定，已经打开的标签页不会自动重挂，必须手动刷新一次（或点弹窗里的「重载本页使设置生效」）。

> 生效范围仅限 `vip.titan007.com`、`live.titan007.com` 与 `1x2.titan007.com`，不影响 titan007 其它子域，也不改动站点服务端数据。

## 安装常见问题

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 报「清单文件缺失或不可读」 | 加载时选中的目录里没有 `manifest.json` | 重新选目录，指到 `manifest.json` 直接所在那一层（多数是选到了上一层） |
| 报「Manifest 版本不受支持」 | 浏览器内核太旧，不认识 MV3 / `world: "MAIN"` | 需 **Chrome 111 及以上**；升级浏览器，或换用新版 Chromium 内核浏览器 |
| 找不到「开发者模式」开关，或无法加载已解压扩展 | 企业策略禁用了开发者模式（`ExtensionDeveloperModeSettings`、`ExtensionInstallAllowlist` 等） | 找 IT 管理员放开策略，或换到不受管控的 Chromium 环境 |
| 扩展卡片显示「已停用」 | 被手动关掉、被执行策略/权限拦截，或安装目录被移动导致路径失效 | 打开扩展开关；若路径已失效，删除该扩展后按路径 A 重新加载 |
| 用 Edge 能不能装？ | Edge 同为 Chromium 内核，同样提供「加载已解压的扩展程序」 | 通常可以侧载（步骤与 Chrome 一致）；但企业策略与版本差异可能影响，出问题以 Chrome 111+ 为准 |
| 控制台报 `TypeError: Cannot redefine property` / `Cannot assign to read only property`，且装了油猴等用户脚本 | 本扩展在 `document_start` 钉死了 `window.DR` 与 `window.XMLHttpRequest`，用户脚本再改写就会失败 | **属预期设计**，见下文「关于与用户脚本的冲突」；站点功能不受影响，无需卸载扩展 |

## v1.2.1 改了什么

| # | 改动 | 落地位置 | 是否受开关控制 |
| --- | --- | --- | --- |
| 1 | 原「防跳转」开关改造成 **「锁定二合一页面」**：开 → 顶部导航点「足球直播」直达并锁在 `index2in1.aspx?id=3`，被站点踢走后按 `sessionStorage` 节流自动回跳；关 → 完全站点原生（含 `target="_blank"` 新标签） | `src/inject.js` + `popup.html/js` + `src/background.js` | 是（就是它本身） |
| 2 | **与油猴（Tampermonkey）等用户脚本共存**：`document_start` 用不可配置 / 不可写的方式钉死 `window.DR` 与 `window.XMLHttpRequest`，后注入的用户脚本无法覆盖本扩展的 DR 桩与 XHR 包装 | `src/inject.js` | **否，强制恒开** |
| 3 | 文案同步：弹窗开关名与说明、service worker 的 action title、本 README | `popup.html` / `src/background.js` / `README.md` | — |
| 4 | 字段更名 `preventJump` → `lock2in1`，读旧值时自动迁移（升级不丢设置） | `src/inject.js` / `src/shim.js` / `popup.js` / `src/background.js` | — |

> 锁定的「二合一」= `https://live.titan007.com/index2in1.aspx?id=3`（比分 + 指数同屏那一版）。站点默认会把未登录用户从该页踢到 `/oldIndexall.aspx`，旧版单开关时代用「防跳转」表述，v1.2.x 起统一叫「锁定二合一页面」。

### 关于与用户脚本的冲突（预期行为）

本扩展在 `document_start` 就完成了两件事：把 `window.DR` 定义成 `configurable: false` 的只读 getter（无 setter），把 `window.XMLHttpRequest` 定义成不可重定义的 getter，并把 `XMLHttpRequest.prototype` 的 `open` / `send` 收紧为 `writable: false, configurable: false`。

因此油猴之类的用户脚本若在 `document_idle` 之后试图 `window.DR = ...`、`window.XMLHttpRequest = ...`、`Object.defineProperty(window, 'XMLHttpRequest', ...)`、或改写 `XMLHttpRequest.prototype.open`，会拿到 `TypeError: Cannot redefine property` / 严格模式下 `Cannot assign to read only property`。**这是本扩展的预期设计**（保证站点门禁逻辑始终走我们的桩），用户脚本自身报错属正常现象；`src/inject.js` 内对应位置已写明注释。

对用户脚本作者：想兼容请在 `document_start` 之前注入、或改用 `fetch` 与 `DR` 暴露的 `__T7_UNLOCK__` 接口（`rights()` / `prefs` / `stats`）。

## 历史版本要点

| 版本 | 要点 |
| --- | --- |
| v1.1.0 | 「解锁」改为可开可关总开关；原「阻止跳 `oldIndexall.aspx`」拆为独立开关；图标按生效状态变色 + 角标；修复 `index2in1` 加载卡死 |
| v1.0.x | DR 桩 + DOM 兜底 + 1x2 `#mainDiv` 骨架救援；旧内核 `<script>` 兜底注入 |

## 两个开关

弹窗（点工具栏图标）里有两个独立开关，状态保存在 `chrome.storage.local`：

| 开关 | 默认 | 打开 | 关闭 |
| --- | --- | --- | --- |
| **解锁总开关** `unlock` | 开 | 伪造「已登录 + 有权益」，页面放行出数据 | 页面世界回到「未登录无权益」，恢复站点原生门禁（遮罩 / 踢页） |
| **锁定二合一页面** `lock2in1` | 开 | 顶部导航「足球直播」直达 `index2in1.aspx?id=3` 并锁在该页；被站点踢走时按 `sessionStorage` 节流自动回跳 | 不拦截任何导航：点「足球直播」按站点原生（`target="_blank"` 新标签打开），站点照常把人踢到 `/oldIndexall.aspx` |

### 「锁定二合一页面」到底锁了什么

开启时，`src/inject.js` 在 `live.titan007.com` 上做四层拦截（全部只作用于 live 子域，`lock2in1=off` 时全部不注册）：

| 层次 | 时机 | 行为 |
| --- | --- | --- |
| ① 早期重定向 | `document_start`，页面脚本之前 | 在 `live` 域的非二合一页（如 `/indexall.aspx`、`/oldIndexall.aspx`）先 `location.replace('/index2in1.aspx?id=3')` |
| ② 被踢回跳 | 同上，带节流 | 已从二合一页被站点写到 `/oldIndexall.aspx` 时，回跳二合一；**8 秒时间窗内最多回跳 2 次**，达到上限后静默放行、停在目标页（`stats.bounceBlock` 计数），窗口过期后自动恢复回跳能力，避免与站点形成死循环 |
| ③ 导航锁定 | 点击阶段（捕获） | 顶部导航「足球直播」等指向 live 根 / 旧版页的链接被拦下，改为原地直达二合一；不新开标签 |
| ④ API 兜底 | 运行期 | 站点若用 `location.assign/replace`、`window.open` 去旧版页，同样被改写到二合一 |

节流状态存在 `sessionStorage['t7:2in1bounce']`（`{t, n}`）：`n` 达到上限后静默放行，用户主动点击导航或新开标签页即重新计数，不会把用户永久困在某一页。

### 开关的作用范围与生效时机

- 解锁总开关的判定发生在页面脚本之前（`document_start`），所以**已打开的页面需要重载一次**才彻底还原成原生行为；弹窗里会提示「设置已保存，点下方『重载本页』后生效」，并提供「重载本页使设置生效」按钮。
- 锁定二合一是 `unlock` 关闭时的可视化抓手：`unlock=off` + `lock2in1=on` = 「不伪造权益、但把人留在二合一页」，可以直接对比二合一页与旧版页的差异，也被用来做 A/B 验证。
- 两个开关互不绑定：任意组合都成立（实测矩阵见下）。
- 设置从旧版本升级时，`popup.js` / `background.js` / `shim.js` 读到 `preventJump` 会自动迁移为 `lock2in1` 并回写，无需手动重设。

### 关闭解锁后的行为（等价于原生）

- **vip 亚指页**：`#webmain` 重新出现 `.pay-vagebox` 遮罩，表格 0 行、body 16 KB（与未装扩展一致）。
- **live index2in1**：不再影响站点自身逻辑；若同时关掉锁定二合一，站点会把页面踢到 `/oldIndexall.aspx`（3 表 1700 行）。
- **扩展图标**：随开关实时变灰、角标由 `ON` 变 `OFF`（不必重载页面）。

## 图标状态

由 `src/background.js`（service worker）根据「解锁开 **且** 当前标签页在生效范围内」计算 `effective`，再调 `chrome.action.setIcon`：

| 状态 | 图标 | 角标 | tooltip |
| --- | --- | --- | --- |
| 生效（`effective=true`） | 彩色原图 | 绿底 `ON` | 「已生效（解锁开 / 锁定二合一开）」 |
| 未生效 · 解锁关 | 灰度（去饱和 + 压暗，`y*0.75+46`） | 灰底 `OFF` | 「解锁已关闭（站点原生门禁）」 |
| 未生效 · 不在生效范围 | 灰度 | 不显示 | 「本页不在生效范围」 |

- 灰度图不额外打包资源：`OffscreenCanvas` 读取 `icons/icon16/48/128.png` 后逐像素去饱和实时生成，结果按状态缓存。
- 刷新触发点：安装/更新、浏览器启动、标签页切换、标签页加载、窗口焦点变化、`storage` 变更。

## index2in1 卡死：根因与修复

### 现象

`https://live.titan007.com/index2in1.aspx?id=3` 在 Chrome 下「打不开」：页面白屏、一直转圈，`document.readyState` 长期停在 `loading`，body 只有约 10 KB；同一 URL 在 360 浏览器正常。

### 量化定位

`index2in1.aspx` 的 `<head>` 里有一个**同步（render-blocking）**脚本：

```html
<script src="https://ai.titan007.com/DataRightsSDK.js?ver=8"></script>
```

该请求不返回，浏览器解析器就停在原地——后续 HTML 一个字节都不再解析，`DOMContentLoaded` 永远不会触发。用一个 CDP 采集器（`Fetch` 域把 `ai.titan007.com` 挂起，模拟「域名慢 / 不可达」）做对照，指标如下：

| 场景 | wall 加载耗时 | readyState | DOMContentLoaded | body 大小 | 表格 / 行 |
| --- | --- | --- | --- | --- | --- |
| 未装扩展 + SDK 挂起 | **16.28 s 仍加载中（超时）** | `loading` | 0 ms | 10 KB | 0 / 0 |
| 旧版 v1.0.2 + SDK 挂起 | **16.06 s 仍加载中（超时）** | `loading` | 0 ms | 10 KB | 0 / 0 |
| **v1.1.0 + SDK 挂起** | **1.69 s 完成** | `complete` | 713 ms | 643 KB | 5 / 725 |
| v1.1.0 + 网络正常 | 1.30 s 完成 | `complete` | 425 ms | 643 KB | 5 / 725 |

结论（两点，都有数据支撑）：

1. **不是扩展的 fix 轮询把页面拖死的**：旧版在卡死状态下 `fix` 已执行 6 轮（`stats.fix=6`），页面依旧停在 `loading`、`dr=object`，说明纯 JS 层救不了——脚本本身没执行，DOM 里根本没有可修的东西。
2. **根因是第三方 SDK 阻塞了 HTML 解析**：只有把这条请求从网络层拿掉（而不是等它超时）才能解。扩展的注入开销可忽略：v1.1.0 在 index2in1 上 `stats.fixMs` 累计 0.1～0.4 ms（5～6 次 fix，单次峰值 ≤0.2 ms），亚指页累计 0.6 ms。

### 修复（强制，不进开关）

`rules.json` 用 `declarativeNetRequest` 在浏览器层把该请求重定向到扩展内的本地文件：

```json
{
  "action": { "type": "redirect", "redirect": { "extensionPath": "/src/sdk-stub.js" } },
  "condition": { "urlFilter": "||ai.titan007.com/DataRightsSDK.js", "resourceTypes": ["script"] }
}
```

- 命中后**不产生任何网络请求**，浏览器直接拿到扩展里的 `src/sdk-stub.js`，解析继续，`DOMContentLoaded` 正常触发。
- `sdk-stub.js` 内容策略：① `window.DR` 已被 `src/inject.js` 的桩占住（正常路径）→ 立即返回，什么都不做；② 万一 MAIN 注入没生效（极端旧内核 / 刚更新未刷新）→ 补一个「未登录、无权益」的中性 DR，保证站点脚本不因 `DR` 缺失而抛错断链，此时表现与原生门禁一致，属于安全降级。
- 该修复与两个开关**完全解耦**：实测 `unlock=false` + `lock2in1=false` + SDK 挂起的极端组合，页面仍在 1.28 s 内完成加载（`readyState=complete`）。开关只决定「数据放不放行 / 允不允许踢页」，不决定「页面能不能打开」。

### 踩坑记录：不要整体替换 `XMLHttpRequest` 构造函数

早期版本为了伪造 `DataRights.aspx` 响应，用 `function WrappedXHR(){ ... }` + `WrappedXHR.prototype = RealXHR.prototype` 整体替换了 `window.XMLHttpRequest`。后果是 **`XMLHttpRequest.DONE / LOADING / OPENED / HEADERS_RECEIVED` 这些静态常量全部丢失**（它们挂在构造函数上，不在原型上），而站点脚本里大量使用：

```js
if (xhr.readyState === XMLHttpRequest.DONE) { ShowBfData(); }   // DONE === undefined → 永不成立
```

于是数据其实已经回来、表格也有行，但收遮罩那段分支永远不进，页面就长期停在「正在载入比分数据」。v1.1.0 起改为 **只包装原型上的 `open` / `send`**，构造函数保持原生对象不动，静态常量、`instanceof`、`constructor` 语义全部保留；`DR.ready` 回调另加独立 `try/catch`，回调异常时主动补调站点渲染函数（`ShowBfData`）并收遮罩，另有遮罩看门狗（行数 > 0 但遮罩仍在 → 收遮罩；超时上限强制收尾）兜底。

## 其它页面适配（v1.0.x 沿用）

| 页面 | URL 形态 | 原本的门禁表现 | 解锁后 |
| --- | --- | --- | --- |
| 欧指/百家欧赔列表 | `1x2.titan007.com/oddslist/NNNN.htm` | `#mainDiv` 的 innerHTML 被整块换成「登录免费查看数据」遮罩，静态骨架一并被销毁 | `#mainDiv` 保留骨架 + `#dataList` 表格，单场约 43～315 行赔率 |
| 亚指指数 | `vip.titan007.com/AsianOdds_n.aspx?id=xxx&l=0` | `#webmain` 被换成「登录免费查看数据」遮罩 | `#webmain` 保留 9 张表、约 1999～2491 行数据 |
| 变盘/走势详情 | `vip.titan007.com/changeDetail/handicap.aspx?id=xxx&companyID=x&l=0` | `#out` 被整体替换为遮罩，走势 iframe 不给 src | `#out` 保留明细行，`#ifm` 正常指向 `chartFlash.aspx` |
| 比分直播列表 | `live.titan007.com/indexall.aspx` | 引用 DataRightsSDK 做权益判定 | 921 行、3148 个链接正常渲染 |

## 原理

站点的「登录才可看」完全由前端 SDK 决定，数据本身已经在服务端返回的 HTML 里。

1. **权益 SDK 桩（主手段）**：`src/inject.js` 以 `document_start` + `world: "MAIN"` 注入，在任何页面脚本之前用 `Object.defineProperty(window, 'DR', ...)` 占住 `window.DR`。真正的 `DataRightsSDK.js` 内部有 `if (!window.DR)` 自检，于是直接跳过注册；页面后续调用的 `DR.init / DR.ready / DR.getRights / DR.isLogin / DR.bind / DR.reminderHtml` 全部落到桩上，一律返回「已登录 + 有权益」。
2. **开关投递**：`chrome.storage.local` 只有隔离世界读得到，而权益判定必须在 MAIN world、在站点脚本之前完成。`src/shim.js`（隔离世界）把开关值写入页面 `localStorage`（key = `t7:prefs`）并 `postMessage` 广播：`inject.js` 在 `document_start` 同步读缓存，运行期靠消息即时切换。
3. **DOM 兜底**：清掉 `.pay-vagebox` 遮罩、恢复 `#webmain` / `#out` 的显示、给 `#ifm` 补回 `ifmUrl`，必要时触发页面自身的 `InitHtml()` / `ShowDetailData()`。`unlock=off` 时整段跳过。
4. **XHR 兜底**：包装 `XMLHttpRequest`，万一真实 SDK 仍被注册并入网，直接伪造 `DataRights.aspx` 的响应 JSON（`unlock=off` 时不伪造）。
5. **1x2 列表页专项救援**：该页门禁会把 `#mainDiv` 的 innerHTML 整块替换，静态骨架（`#team` / `#divHeadFloat` / `#dataList`）随之销毁。`rescueMainDiv()` 先从同源原始 HTML 取回骨架填回，再按页面放行分支顺序执行 `dataInit()` → `w()`（`CreateTable()` 在 `w()` 里，只调 `dataInit()` 表格仍是空的）。
6. **锁定二合一（`lock2in1`）**：站点把未登录用户从 `index2in1.aspx` 踢走的条件是 `if (userObj.enabled && (!isLogin || !hasRights) && !isScorePage) location.href='/oldIndexall.aspx'`。旧版做法是把桩里的 `enabled` 置 `false`（不动 `isLogin/hasRights`）让条件不成立；v1.2.x 起改为**显式锁定**：`document_start` 做早期重定向 + 带 `sessionStorage` 节流的被踢回跳 + 点击阶段导航拦截 + `location` API 兜底，四层共同保证「点足球直播就落在二合一页且留得住」，同时在节流上限后主动收手，不跟站点打无限重定向仗。

7. **钉死 `DR` / `XMLHttpRequest`（不受开关控制）**：`document_start` 时对 `window.DR` 用 `Object.defineProperty` 定义只读 getter（`configurable: false`、无 setter），对 `window.XMLHttpRequest` 同样定义为不可重定义的 getter；`XMLHttpRequest.prototype.open/send` 收紧为 `writable: false, configurable: false`，静态常量（`DONE = 4` 等）与原型链、`instanceof` 语义全部保留。**注意：这里不整体替换 XHR 构造函数**——整体替换会丢掉 `XMLHttpRequest.DONE/LOADING` 等静态常量，而站点正是用 `xhr.readyState === XMLHttpRequest.DONE` 判断请求完成并收遮罩，替换后遮罩永远收不掉（详见下方「卡死修复」中的踩坑记录）。

关键点：`#webmain` / `#out` / `#mainDiv` 的 `innerHTML` 一旦被页面替换，原始数据就没了，所以桩必须在页面脚本执行前生效——这也是本扩展用 `document_start` + MAIN world，而不是等 `document_idle` 再修 DOM 的原因。

## 实测验证（Chrome 157.0.8103.79 + CDP，真实加载本地扩展）

环境：Windows 11（Build 26300），Google Chrome 157.0.8103.79；扩展以 unpacked 方式经 CDP `Extensions.loadUnpacked` 真实加载（Chrome 137 起 `--load-extension` 已移除，需 `--enable-unsafe-extension-debugging`），`--user-data-dir` 指向独立临时 profile，不污染日常浏览器。测量端用 `Page.navigate` + `Runtime.evaluate`，卡死场景用 `Fetch` 域挂起 `ai.titan007.com` 复现。headless=new 用于加载耗时对比，headed 用于弹窗交互与截图。

### ① 解锁总开关（开 / 关 / 再开）

真实点击弹窗开关，链路全通：

| 步骤 | `storage.local` | 图标 fingerprint | 角标 | 弹窗状态文案 |
| --- | --- | --- | --- | --- |
| 初始（解锁开） | `{unlock:true, lock2in1:true}` | 198349 | `ON` | 已解锁（脚本在位，1 个 frame） |
| 点击关闭解锁 | `{lock2in1:true, unlock:false}` | **127971** | **`OFF`** | 已关闭，重载后恢复站点原生门禁 |
| 重载本页 | 同上 | 127971 | `OFF` | 页面 `stats.fix=0`（解锁逻辑未介入） |
| 再点开启 + 重载 | `{unlock:true, lock2in1:true}` | **198349** | **`ON`** | 已解锁（脚本在位，1 个 frame） |

亚指页 A/B（同一 URL，只改 `unlock`）：

| `unlock` | `.pay-vagebox` 遮罩 | 表格数 | 行数 | body | 页面内 `fix` 次数 |
| --- | --- | --- | --- | --- | --- |
| 开 | 0 | 9 | 2491 | 1743 KB | 5 |
| 关 | **1** | **0** | **0** | **16 KB** | 0 |

→ 关闭后确实回到站点原生门禁（遮罩 + 无数据），重载后无需卸载扩展即可复现「未装扩展」的表现。

### ② 锁定二合一开关：点击「足球直播」的落地 URL（两态实测）

真实鼠标事件（`Input.dispatchMouseEvent` 打在导航「足球直播」上，非 `element.click()`），同一套 profile 流程，只改 `lock2in1`：

| `lock2in1` | 起点页 | 点击后当前标签页 URL | 是否新开标签 | 效果 |
| --- | --- | --- | --- | --- |
| **开** | `index2in1.aspx?id=3` | `index2in1.aspx?id=3`（原地不动，`stats.navLock=1`） | 否 | 锁定生效：不跳旧版、不新开标签 |
| **关** | `index2in1.aspx?id=3` | `index2in1.aspx?id=3`（未拦截） | **是 → 新标签落到 `oldIndexall.aspx`** | 站点原生 `target="_blank"` 行为完整保留 |

起点换到 `live` 根时的两态：

| `lock2in1` | 起点 | 最终 path | 说明 |
| --- | --- | --- | --- |
| **开** | `https://live.titan007.com/` | `index2in1.aspx?id=3` | 早期重定向把人直接送到二合一页 |
| **关** | `https://live.titan007.com/` | `oldIndexall.aspx` | 站点原生判定，落到旧版首页 |

#### 二合一页加载质量（`lock2in1=on`）

| 指标 | 值 |
| --- | --- |
| URL | `https://live.titan007.com/index2in1.aspx?id=3` |
| 「正在载入比分数据」遮罩 | **不残留**（`loadingVisible() === false`） |
| 比分数据行数 | **777**（`dataRows() > 0`；随赛程实时变化） |
| 页面内 fix 次数 | 5 |

#### 被站点踢走后的自动回跳与节流（模拟连踢 5 次，每次由 `location.href='/oldIndexall.aspx'` 触发 + 约 2.4 s 观测间隔）

| 第 N 次踢 | 观测到的 URL | `sessionStorage['t7:2in1bounce']` | `stats.bounceBlock` |
| --- | --- | --- | --- |
| 1 | `index2in1.aspx?id=3`（已回跳） | `{n:2}` | 0 |
| 2 | `index2in1.aspx?id=3`（已回跳；8 s 窗口已过期，计数重置） | `{n:1}` | 0 |
| 3 | `index2in1.aspx?id=3`（已回跳） | `{n:2}` | 0 |
| 4 | **`oldIndexall.aspx`（达上限，停止回跳）** | `{n:2}` | **1** |
| 5 | `index2in1.aspx?id=3`（窗口再次过期，恢复回跳） | `{n:1}` | 0 |

→ 窗口内计数未达 2 时一定回跳；达到上限后主动收手停在目标页（`bounceBlock` 自增），窗口过期后自动重获回跳能力。既不会与站点形成无限重定向死循环，也不会把用户永久困在被踢页。

#### `DR` / `XMLHttpRequest` 钉死探测（模拟油猴脚本的覆盖尝试）

| 探测项 | 结果 |
| --- | --- |
| `Object.getOwnPropertyDescriptor(window,'DR').configurable` | `false` |
| `Object.getOwnPropertyDescriptor(window,'XMLHttpRequest').configurable` | `false` |
| 严格模式 `window.DR = {...}` | 抛 `TypeError`（不可写） |
| 严格模式 `window.XMLHttpRequest = Fake` | 抛 `TypeError`（不可重定义） |
| 改写 `XMLHttpRequest.prototype.open` | 失败（`writable: false`） |
| `XMLHttpRequest.DONE` | 仍为 `4`（静态常量未被整体替换破坏） |
| `new XMLHttpRequest() instanceof XMLHttpRequest` | `true`（原型链完整） |

### ③ 图标彩色 / 灰度

两条独立证据：

1. **运行时状态**：同一标签页切换开关，`chrome.action` 图标 fingerprint 由 198349（彩色）变为 127971（灰度），角标 `ON` → `OFF`，颜色 `#1a7f37` → `#8b949e`；切回即恢复。
2. **像素级统计**（对 service worker 实际 `setIcon` 的 48×48 imageData 落盘图片做分析）：彩色版平均饱和度 **0.299**、有色像素占比 **35.9%**；灰度版平均饱和度 **0.000**、有色像素占比 **0.0%**；两图 **67.6%**（1558/2304）像素值不同。

→ 「生效有色、未生效灰色」是可量化的真实像素差异，不是仅换角标。

### ④ index2in1 卡死修复

见上「量化定位」表格：卡死场景（SDK 挂起）从 **16 s 超时仍未 `complete`** 变为 **1.69 s 完成、5 表 725 行**；且修复在 `unlock=false` + `lock2in1=false` + SDK 挂起的极端组合下依然 1.28 s 生效，证明它不受开关控制。

## 目录结构

```
titan007-data-unlock/
├─ manifest.json          # MV3 清单：双 content script（隔离世界桥接 + MAIN world 注入）、DNR 规则、storage
├─ rules.json             # DNR：把 DataRightsSDK.js 重定向到 src/sdk-stub.js（卡死修复）
├─ src/inject.js          # 核心：开关判定 + DR 桩 + DR/XHR 钉死 + 二合一锁定 + XHR 伪造 + DOM 兜底
├─ src/shim.js            # 隔离世界桥接：storage → 页面 localStorage / postMessage；旧内核兜底注入
├─ src/sdk-stub.js        # DataRightsSDK.js 的本地替身（DNR 重定向目标）
├─ src/background.js      # service worker：图标彩色/灰度 + ON/OFF 角标 + tooltip
├─ popup.html / popup.js  # 弹窗：解锁 / 锁定二合一双开关、生效状态、重载本页、重新解锁当前页
├─ icons/                 # 16/48/128 图标（灰度版由 OffscreenCanvas 实时生成）
└─ README.md
```

## 排错

- **页面还是显示「登录免费查看数据」**：先确认弹窗里「解锁总开关」是开；再看是否刚切换过开关——解锁判定在 `document_start` 完成，切换后需点「重载本页使设置生效」。仍不行点「重新解锁当前页」。
- **`index2in1.aspx` 依旧转圈**：确认扩展版本是 1.2.1 且在 `chrome://extensions` 已启用（DNR 规则随扩展加载生效，禁用扩展即失效）；装完扩展后需**重载**页面。
- **页面被踢到 oldIndexall.aspx**：①「锁定二合一页面」开关被关掉了（关 = 完全站点原生）；②锁定开着但 8 秒内已被踢 3 次以上，节流生效主动停止回跳（新开标签或点一下顶部导航即重新计数）。
- **图标一直是灰色**：当前标签页不在 `vip / live / 1x2` 范围内，或解锁开关为关。
- **页面空白/无数据**：多半是打开该页时数据已被抹掉，自动重载已关闭（`AUTO_RELOAD=false`，避免白屏风险），手动刷新一次即可。
- **想临时停用**：`chrome://extensions` 关掉扩展开关即可，站点行为立即恢复原生（卡死修复也会一起消失，因为 DNR 规则随扩展生效）。
- **站点改版后失效**：优先看 `ai.titan007.com/DataRightsSDK.js` 是否改了 `DR` 方法名或判定字段；桩对象在 `src/inject.js` 顶部 `FAKE_RIGHTS` 与 `DR_STUB` 两处，按新字段补齐即可。
- **命令行加载扩展无法用 `--load-extension`**：Chrome 137 起该开关被移除，需 `--enable-unsafe-extension-debugging` + CDP `Extensions.loadUnpacked`，普通用户走 `chrome://extensions` 开发者模式加载不受影响。

## 变更记录

### v1.2.1

- 「防跳转」开关改造为 **「锁定二合一页面」**（`preventJump` → `lock2in1`，读旧值自动迁移）：开启时在 `live.titan007.com` 顶部导航点「足球直播」直达 `index2in1.aspx?id=3` 并锁定，被站点踢走后按 `sessionStorage` 节流（8 s / 最多 2 次）自动回跳；关闭时完全站点原生（`target="_blank"` 新标签、站点自行踢页）。
- 新增 `document_start` 对 `window.DR` 与 `window.XMLHttpRequest` 的**不可配置 / 不可写钉死**，并对 `XMLHttpRequest.prototype.open/send` 收紧 `writable/configurable`，使后注入的油猴等用户脚本无法覆盖本扩展的桩（用户脚本因此报错属预期，`src/inject.js` 已加注释说明）。
- 文案同步：弹窗开关名与说明、service worker 的 action title（「已生效（解锁开 / 锁定二合一开/关）」）、本 README 全量更新。
- 实测（Chrome 157 + CDP 真实加载扩展）：锁定开→点「足球直播」原地停留二合一页（`navLock=1`、不新开标签）；锁定关→新标签落 `oldIndexall.aspx`；二合一页遮罩不残留、比分数据 777 行；被踢后自动回跳，8 s 窗口内达 2 次上限时 `bounceBlock=1` 主动停在被踢页、窗口过期后恢复；`live` 根两态为 `index2in1.aspx?id=3`（锁定开）/ `oldIndexall.aspx`（锁定关）；`DR`/`XHR` 覆盖尝试均抛 `TypeError` 且 `XMLHttpRequest.DONE` 仍为 4。

### v1.1.0

- 新增「解锁总开关」，可开可关；关闭后页面回到站点原生门禁（vip 遮罩 / live 踢页），切换后重载即还原。
- 新增独立「防跳转」开关，控制是否拦截 `/oldIndexall.aspx` 踢页（实现为桩的 `enabled=false`，不改 `isLogin/hasRights`）。
- 新增图标状态：生效彩色 + `ON` 角标，未生效灰度 + `OFF` 角标，tooltip 同步说明；灰度图由 `OffscreenCanvas` 实时生成，不新增图片资源。
- 修复 `live.titan007.com/index2in1.aspx` 在 Chrome 下因 `ai.titan007.com/DataRightsSDK.js`（render-blocking）挂起导致的加载卡死：改用 `declarativeNetRequest` 把该请求重定向到扩展内 `src/sdk-stub.js`，实测从 16 s 超时未完成降到 1.69 s 完成。该修复强制恒开，不受任何开关影响。
- manifest：新增 `storage` / `declarativeNetRequest` 权限、`ai.titan007.com` host 权限、`background.service_worker`、`src/sdk-stub.js` 可访问资源；content script 拆为「隔离世界 shim」+「MAIN world inject」两段。
- popup：改为双开关 + 「重载本页使设置生效」+ 保留「重新解锁当前页」；标题栏显示版本号。

### v1.0.3（v1.0.x 序列末版）

- 稳定 DR 桩与 DOM 兜底；新增 1x2 oddslist 页 `#mainDiv` 骨架救援；关闭高风险自动重载（`AUTO_RELOAD=false`）。
- 修复旧内核（Chromium < 111）忽略 `world: "MAIN"` 导致的不生效：`src/shim.js` 用 `<script>` 标签兜底注入。

## 版本与发布

- 版本号遵循 `vX.Y.Z`，与 `manifest.json` 中的 `version` 一一对应。
- 每个版本对应**一个 git tag** 与**一个 GitHub Release**，tag 名与版本号相同（如 `v1.2.1`）。
- 每个 Release 附带该版本的产物 `titan007-data-unlock-vX.Y.Z.zip`，普通用户按「路径 A」下载解压后侧载；GitHub 自动生成的 `Source code (zip)` 不带版本号命名，不推荐给普通用户。
- zip 内容：`manifest.json`、`popup.html`、`popup.js`、`rules.json`、`src/`、`icons/`、`README.md`；**不含** `.git`、`_metadata`、`.gitignore`、`.gitattributes` 与两个发布脚本 `release.ps1` / `release.sh`（`_metadata` 为本地发布脚本的元数据目录，已在 `.gitignore` 中忽略）。
- 当前版本 **v1.2.2** 下载页：<https://github.com/ghostljj/titan007-data-unlock/releases/tag/v1.2.2>
- 维护者发布流程：两种脚本任选其一，在仓库根执行一条命令，即可完成「改版本号 → 打包 → 提交 → 打 tag 推 tag → 创建 GitHub Release 并上传 zip」。

  **PowerShell（`release.ps1`，功能最全）**

  `powershell -ExecutionPolicy Bypass -File .\release.ps1 1.2.2`

  - 版本号可写 `1.2.2` 或 `v1.2.2`，脚本内部统一为 `x.y.z` 与 tag `vX.Y.Z`；脚本会自动改 `manifest.json` 的 `version`、README 里的当前版本锚点，按白名单打包 zip，提交并打 tag 推送，再用 `gh` 创建 Release 上传 zip 并校验资产。
  - `-DryRun`：只预演并打印将要执行的每一步，不改文件、不执行 git 写操作、不创建 tag 与 Release。
  - `-SkipPush`：只本地改版本号、打包、提交、打 tag，不推远端、不发 Release。
  - `-AllowDirty`：允许工作区存在未提交改动（默认要求工作区干净）。
  - `-NotesFile <路径>`：指定本版 Release 说明文件；不指定则使用脚本内置的中文模板。

  **Git Bash（`release.sh`，最短路径）**

  `./release.sh 1.2.2`

  - 可选第二个位置参数指定 Release 说明文件：`./release.sh 1.2.2 notes.md`；不传则用 `gh --generate-notes` 自动生成（tag 之间没有新提交时只会输出一条 Full Changelog 比对链接）。
  - 强制要求工作区干净（`release.ps1` / `release.sh` / `dist/` 除外），不提供 `-DryRun` / `-SkipPush` / `-AllowDirty`。
  - 打包用 `git archive --format=zip`，不依赖系统 `zip` 命令；与 PowerShell 版产物一致。
  - 报 `Unable to create '.git/index.lock'` 时：说明有 git 进程残留锁。删掉 `.git/index.lock`，执行 `git restore manifest.json README.md` 回滚脚本已改的版本号，再重跑（脚本不处理锁）。
  - 两种方式最终产物完全一致，都产出 `dist/titan007-data-unlock-vX.Y.Z.zip`。


