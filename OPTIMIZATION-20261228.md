# 轻盯 1.14.1 小窗口审计 · 2026-12-28

## 改动前，按盯盘影响降序

1. **旧价容易误判。** App 用请求完成时间报更新，部分失败或旧资金只在展开后提示。合并字典还留着已删标的。榜单请求失败可能静默保留上次榜单。断网和空搜索结果难区分。
2. **缺少同时扫大盘和板块的路径。** 本分支仅在默认自选中放了上证，未见独立双指数区。板块榜只取资金前十，成分只留涨幅前二十且丢掉无涨幅项，不能当作自选板块目录。默认排序为手动，持仓优先可配置。
3. **小窗空间紧张。** 最小 360×420，分组、持仓、排序、列头等固定占高，双币持仓时风险更大。紧凑指标和排序仅 8px，长盈亏可挤掉名称。
4. **慢请求与恢复。** 直连和系统代理串行再等备用源，慢请求后可能立即重试。托盘恢复、断网恢复可能等满空闲周期。主进程截断 120 项。排行榜与大列表需要不同分页策略。
5. **窗口操作。** 始终置顶无法临时取消。贴边轮询 250ms 比保存位置的防抖更快，可能错过保存，快捷键唤回后鼠标仍在外面会马上缩回。锁定后拖动提示未变，切便签再回来会保留遮挡列表的面板。
6. **后台和启动开销。** 保存返回新数组重启轮询，隐藏时仍取详情，历史 K 线失败时每轮重取。每次报价反复构建时区格式器，手动排序重复 indexOf。默认启动为便签，应保持行情按需加载。
7. **键盘。** 点击卡片后焦点在 button 上，现有方向键和 Esc 被过滤，添加必须先点工具栏。

## 逐项改动与原因

1. 标题改用本批有效报价的最新时间。个股折叠时也提示延迟、备用、资金过期或行情不可用，详情失败提示重试，榜单失败清掉旧榜，个股搜索区分失败与无结果。板块失败清空对应数字，允许点击重试。避免将请求成功、旧价和实时行情混淆。
2. 增加固定上证 SH.000001、深证 SZ.399001 横条。指数与自选合并去重请求，不移除旧配置中可点开详情的指数。下方为自选板块，再下方是原分组、持仓、排序和个股。新配置默认持仓优先、涨幅降序，已有排序偏好不覆盖，手动模式仍可拖动。
3. 板块可整区折叠，列表限高 28vh，窗口高不超过 510px 时为 25vh，内部独立滚动。展开单个板块时标题吸顶，再点收起。给个股区保留 23vh，高度紧张时分组和汇总可滚动，隐藏冗余列头。放大紧凑指标与排序文字，盈亏可折行，修正亮色分组对比度。
4. 个股和指数每批 100 项，避免主进程截断。主源直连超时由 8 秒减至 3 秒，备用由 10 秒减至 3.5 秒，系统路由仍最多 2.5 秒。下一轮在前一轮完成后调度，至少间隔 500ms。按可见代码集合触发变更，恢复前台或联网后重新请求。报价成功后替换字典，清理非活动标的。超时不是刷新延迟保证。
5. 标题栏可临时切换置顶，重新启动默认置顶。锁定后禁用拖动区，解锁后可移动和边缘缩放。移动或缩放后留 600ms 保存位置，托盘与快捷键唤回后留 1.8 秒再贴边。回便签时关闭盯盘面板，保留原全局快捷键和锁定设置。
6. 默认便签启动，个股和图表拆为按需加载的 StockCard 包。隐藏或便签时停板块和详情，无启用提醒时停个股轮询，有提醒沿用 idleRefreshMs。历史 K 线为空时重试间隔 30 秒，正常 5 分钟。主进程保留计算样本，渲染层只保留展示的末 40 笔，隐藏或删除时清详情。复用数值与时区格式器，手动顺序用稳定排序，减少非设置保存触发的托盘更新。没有做 Windows 启动耗时、CPU 或内存对照测量。
7. 盯盘主界面 Ctrl+K 打开添加，F5 立即重取，卡片按钮聚焦时上下键同步焦点和滚动，Enter 展开或收起，Esc 关闭面板或收起个股。输入法组合输入和文本框不拦截。

## 自选板块与实测

- 2026-12-28 在 Linux 以 HTTPS GET 实测东方财富。请求带 quote.eastmoney.com Referer。以下为返回结果摘录，完整录制的概念第一页、两条批量行情及单板块成分见 electron/fixtures。它们只用于离线测试，不打包为应用数据。
- 目录与成分路径为 /api/qt/clist/get，参数 pn=1 起，pz=100、po=1、np=1、fltt=2、invt=2、fid=f3。fs 中使用实测的字面加号。fields=f12,f13,f14,f2,f3,f62,f104,f105,f128,f124。分别为代码、市场、名称、最新价、涨跌幅（百分数）、主力净额（元）、上涨数、下跌数、领涨股、行情时间（Unix 秒）。缺失值不转成零。

| 主机 | 参数 | 实测 HTTP 200 样本 |
| --- | --- | --- |
| push2.eastmoney.com | fs=m:90+t:2 | total=495，首批 100，BK1592 通信线缆及配套 |
| 80.push2.eastmoney.com | fs=m:90+t:3 | total=576，首批 100，BK1660 光纤概念 |
| 80.push2.eastmoney.com | fs=b:BK0477 | total=38，返回 38，涨幅首位 *ST尼雅 +2.24%，末位 -4.28% |
| push2.eastmoney.com | /api/qt/ulist.np/get?fltt=2&invt=2&secids=90.BK1592,90.BK0477 加上述 fields | 两条，BK0477 酿酒概念 -0.74%，主力 -58656624，8 涨 30 跌，领涨 *ST尼雅，f124=1798427484 |

- 实测中也出现 HTTP 502、连接关闭，随后用 Electron 直接复测遇到 net::ERR_EMPTY_RESPONSE。首批和单页字段已核对，多页全量链路由离线分页测试覆盖，未在该网络成功连续抓完两个在线目录。程序复用原系统代理与直连逻辑，加第二个东财主机重试。实时排名跨页可能变化，成分总数不符、缺页或重复导致数量不足时提示失败，避免误报完整。
- 添加 → 行业 / 概念板块，或点自选板块旁的“＋ 板块”。目录按需拉取，单类最多两页并发，完整目录内存缓存 30 分钟，按名称或 BK 代码本地过滤。目录不完整时标明并支持重试。只接受官方目录点选，按代码去重，数量不设上限。
- 卡片按 100 个代码分批，成分仅展开时按 total 分页重取，按涨跌幅全局降序，缺涨幅排最后，未复用榜单前 20 截断。当前沿用沪深行情市场号 0/1，无法解析的成员造成数量不符时整组报错。每行可直接加自选，隐藏项恢复并保留原持仓。持仓按钮添加或定位个股、聚焦原成本输入框，由用户填写并保存真实成本与手数。
- 交易时段使用 isTradingTime 的沪深分支。个股默认 1 秒，休市 60 秒。卡片和展开成分各自完成后等待 max(20 秒, 2 × 个股配置间隔)，休市 180 秒。暂停、隐藏、折叠整区、便签均停板块轮询。卡片和成分显示上海时区数据时间，超 120 秒注明已过期。卡片缺时间、缺涨跌幅或请求失败显示失败和重试，其他缺字段显示占位与重试。
- market-float-settings.json 的 boards 只保存 code、name、kind。沿用 store 正规化、写临时文件、备份、替换和设置导入导出，旧文件默认空数组。删除板块不影响自选股、持仓和分组。

## 验收记录

环境为 Linux x64，Node v22.23.3，Electron v44.2.0，使用隔离用户配置。未加依赖，未调整版本，未提交、推送或发布。npm install 成功，报告依赖树有 23 个漏洞（10 moderate、9 high、4 critical），未自动升级依赖或保留 npm 对锁文件的格式改写。

```text
npm install
added 370 packages, and audited 371 packages in 6s

npm run typecheck
> tsc --noEmit && tsc -p tsconfig.main.json --noEmit
exit 0

npm test
Test Files  9 passed (9)
Tests  69 passed (69)

npm run build
> tsc -p tsconfig.main.json && vite build
✓ 1861 modules transformed.
dist/assets/StockCard-CnnZmAft.js   24.18 kB │ gzip:  8.00 kB
dist/assets/index-ejSfxpAF.js      254.01 kB │ gzip: 80.34 kB
✓ built in 683ms
```

分别运行 node_modules/.bin/electron --no-sandbox scripts/下列脚本，打包后再加 --packaged 重跑。该参数用于 Linux 沙箱内的测试进程，应用本身仍保留 sandbox 和 contextIsolation。两轮各 7 + 5 + 20 项通过。原综合脚本第一次在关闭热门板块榜时失败，原选择器找不到嵌套在操作容器里的按钮，增加明确标题并按标题定位后重跑通过。日志中的 offline 和 simulated disk failure 是脚本注入的测试条件。综合脚本依赖盘中刷新，本次在沪深交易时段运行。

```text
groups-smoke exit 0
PASS board search, add, failure without fake values, retry and disk save
PASS all 38 members sorted and scrollable at 360x420
PASS add stock, focus position editor without duplicates, collapse
PASS pause, resume, Ctrl+K and decoy isolation
PASS reload and delete
boards-smoke exit 0
SMOKE PASSED: 20 checks
smoke exit 0
boards-smoke packaged exit 0
groups-smoke packaged exit 0
smoke packaged exit 0
```

- 单测覆盖录制 JSON 字段、行业及概念参数、跨页 138 条排序、空值、重复页、后续页失败、误传代码、同时请求合并、旧配置迁移、删除与重新加载磁盘。新增 UI 脚本走真实 IPC，替换行情请求，用录制数据验证排序和 360×420 滚动，截图保存在 outputs/qa/boards.png。持仓盈亏保存另由原综合脚本覆盖。
- 打包命令为 node_modules/.bin/electron-builder --win zip nsis --x64 --publish never。解压测试输出如下。

```text
No errors detected in compressed data of release/MarketFloat-Setup-1.14.1-x64.zip.
```

| 产物 | 大小 | SHA-256 |
| --- | --- | --- |
| release/MarketFloat-Setup-1.14.1-x64.zip | 142967835 字节，136.34 MiB | c6278c87ae2144122dfc76f3b3604cecfa4a6ee4e5e83b061eab217ccca0a7b0 |
| release/MarketFloat-Setup-1.14.1-x64.exe | 104538427 字节，99.70 MiB | 1d0c9de05499643824c3e4caff347cc3328682556e1ebd214cbdf2846121bb6d |

额外做了一次盘中计数检查，用板块 smoke 的录制数据和临时计时断言。展开后前 18 秒无追加请求，到 21.5 秒时摘要和成分各增加一次，进入便签后观察 21 秒无新增请求。

## Windows 验收余项

- 安装、重启读取配置和卸载保留数据，ZIP 解压后启动。打包冒烟使用 Linux Electron 加载产物内的 app.asar，未在 Windows 启动 EXE。
- 100% / 125% / 150% 缩放与多屏切换，核对 360×420、双币持仓、长名称、亮暗和紧凑模式的可读性及两区滚动。
- 检查置顶层级、锁定和解锁后拖动及边缘缩放、贴边露出和唤回、F7/F8/F9、托盘、便签切换时的画面。
- 在实际公司网络盘中搜行业及概念、展开超过一页的大板块、比较领涨股和涨跌家数，断网再恢复，确认代理可用、时间与重试提示。休市慢刷新按现有交易日历判断，未做跨休市时段长测。

## 工作树

运行 git status --short --untracked-files=all，构建和截图目录由原 .gitignore 忽略。

```text
 M electron/main.ts
 M electron/market.ts
 M electron/preload.ts
 M electron/store.test.ts
 M electron/store.ts
 M electron/types.ts
 M scripts/smoke.cjs
 M src/App.tsx
 M src/components/Panels.tsx
 M src/components/StockCard.tsx
 M src/components/TitleBar.tsx
 M src/data.ts
 M src/groups.test.ts
 M src/main.tsx
 M src/types.ts
 M src/utils.ts
?? OPTIMIZATION-20261228.md
?? electron/boards.test.ts
?? electron/boards.ts
?? electron/fixtures/boards.json
?? electron/fixtures/concepts.json
?? electron/fixtures/members.json
?? scripts/boards-smoke.cjs
?? src/boards.css
?? src/boards.test.ts
?? src/boards.ts
?? src/components/Boards.tsx
```
