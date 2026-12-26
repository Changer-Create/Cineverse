# movie-collection

本地优先的电影与剧集收藏应用，直接由 GitHub Pages 提供静态页面。

## 代码入口

- `index.html` 依次加载领域模型、`features/shared.js`、各功能工厂、`app-main-v1.js` 和兼容层 `content-center-runtime-v1.js`。维持同步加载，浏览器直接打开即可使用。
- `features/` 存放首页、影视库、编辑、详情、月度计划、雷达、统计、设置、导入和匹配等模块。每个文件只注册自身工厂，控件、事件和临时状态留在模块内。`app-main-v1.js` 负责注入跨模块接口、路由和统一刷新。
- `app-state-storage-v1.js` 负责主片单的读写与规范化。通过 `getState()` 读取当前片单，普通修改调用 `commit()` 保存并统一刷新，中途进度和局部偏好调用 `save()`。`stateActions` 的成功写入会自动通知订阅者。
- `app-shell-v1.css` 包含页面框架和通用控件。`styles/` 按功能存放基础样式，随后仍会加载主题、卡片增强、字号和跨端规则。
- 修改功能脚本、拆出的样式或新版入口后，运行 `npm run assets` 或 `node scripts/sync-assets.mjs --write` 更新资源版本。此命令只更新受管理的入口引用。根目录其余兼容资源仍采用原有版本标记。

## 验证

依次执行 `npm ci`、`npm run check` 和 `npm test`。首次浏览器回归先执行 `npx playwright install chromium`，然后运行 `npm run test:browser`。仅验证公众评分时可用 `npm run test:public-score`。测试使用模拟片单和 TMDb 响应。

浏览器测试使用 Node 在回环地址分配临时端口。测试截图和报告位于被 Git 忽略的 `browser-artifacts/`，评分报告默认在 `public-score/` 子目录。可用 `SCORE_ARTIFACTS` 指定评分输出目录，或用 `PLAYWRIGHT_CHANNEL=msedge` 选择已安装的 Edge。设置 `SCORE_BASELINE_REF` 可对同一隔离样本复现旧评分问题。另可运行 `node tests/browser/home-layout.cjs` 单独检查手机到 4K 的首页布局。

维护文档见 [CHANGELOG.md](CHANGELOG.md)、[DECISIONS.md](DECISIONS.md)。
