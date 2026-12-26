# 光影宇宙 Cineverse

本地优先的电影与剧集收藏应用，直接由 GitHub Pages 提供静态页面。

## 从哪里开始

- 首页可以直接搜索、导入片单或去雷达发现电影。顶部搜索先列出片库收藏，再查在线资料。预览后可选择想看、记录观看或加入计划，取消录入不会留下空影片。
- 影视库按看过、在看、想看、星标及本月计划筛选。不同标记可以同时存在。高级筛选支持组合条件和保存方案。剧集在“在看”时可填写季、集进度。
- “影视库 → 导入片单”（`#match`）接收豆瓣文件、片名和 CSV。提交前可预览新增、更新、重复和冲突。中断补全后可在原处继续处理。CSV 至少需要 `title` 列，可先导出一份作为模板。空单元格保留原资料。
- “头像 → 设置 → 数据管理”导出或读取完整 JSON。默认合并只新增未收录的影片，跳过重复和冲突。若要连同历史和设置一起替换，请选择恢复整份备份，下载并核实当前片库备份后再确认。已登录时恢复会参与云端同步。CSV 不包含完整观看记录和计划。
- 电影雷达的“即将上映”按上映日筛选。“高口碑新片”限近 365 天已上映且 TMDb 评分至少 8.0 的影片。“类型相近”展示与星标或个人评分至少 8 分的电影重合的类型。电影雷达不提供个人匹配百分比。
- 月度计划支持更改日期、延期、记一次观看和仅标记完成。最近观看可进入观看记录（`#watched`）。观影分析区分不同作品、实际观看、评分次数和分季标记。日期不详的记录保留在全部记录中。
- 头像菜单提供账号、设置和问题反馈。退出默认将本机副本保留在当前浏览器。共用设备可勾选清除，在确认同步后清除本机片库。管理后台区分全站内容和本机数据。

## 代码入口

- `index.html` 依次加载领域模型、`features/shared.js`、各功能工厂、`app-main-v1.js` 和兼容层 `content-center-runtime-v1.js`。维持同步加载，浏览器直接打开即可使用。
- `features/` 存放首页、影视库、编辑、详情、月度计划、雷达、统计、设置、导入和匹配等模块。每个文件只注册自身工厂，控件、事件和临时状态留在模块内。`app-main-v1.js` 负责注入跨模块接口、路由和统一刷新。
- `app-state-storage-v1.js` 负责主片单的读写与规范化。通过 `getState()` 读取当前片单，普通修改调用 `commit()` 保存并统一刷新，中途进度和局部偏好调用 `save()`。`stateActions` 的成功写入会自动通知订阅者。
- `app-domain-model-v1.js` 和 `app-plan-model-v1.js` 统一状态判断、观影登记及计划联动。`app-import-model-v1.js` 校验备份并在副本上构造合并结果。`app-stats-model-v1.js` 负责统计，`features/watched.js` 负责观看记录。
- `app-shell-v1.css` 包含页面框架和通用控件。`styles/` 按功能存放基础样式，随后加载主题、卡片增强、字号、跨端规则和 `product-ui-v1.css`。
- 修改功能脚本、拆出的样式或新版入口后，运行 `npm run assets` 或 `node scripts/sync-assets.mjs --write` 更新资源版本。此命令先更新按需加载的文案编辑器，再更新 `content-center-runtime-v1.js` 加载的本地脚本和样式，再更新 `index.html` 与 `admin-console.html` 中的本地资源版本。

## 验证

依次执行 `npm ci`、`npm run check` 和 `npm test`。首次浏览器回归先执行 `npx playwright install chromium`，然后运行 `npm run test:browser`。仅验证公众评分时可用 `npm run test:public-score`。测试使用模拟片单和 TMDb 响应。部署的 TMDb 代理限制请求来源。本地调试使用模拟响应，真实搜索和雷达应在正式站点用隔离的访客环境复验。

浏览器测试使用 Node 在回环地址分配临时端口。测试截图和报告位于被 Git 忽略的 `browser-artifacts/`，评分报告默认在 `public-score/` 子目录。可用 `SCORE_ARTIFACTS` 指定评分输出目录，或用 `PLAYWRIGHT_CHANNEL=msedge` 选择已安装的 Edge。设置 `SCORE_BASELINE_REF` 可对同一隔离样本复现旧评分问题。另可运行 `node tests/browser/home-layout.cjs` 单独检查手机到 4K 的首页布局。

维护文档见 [CHANGELOG.md](CHANGELOG.md)、[DECISIONS.md](DECISIONS.md)。
