# web/ — 前端（纯消费 /api，不再由服务端拼装 HTML）

> 2026-12-21 起从 `server/public/` 迁出（见 `ai-work-archive/开发者文档/gbmd与iwara前后端分离与重构方案-20261221.md`）。
> 2026-12-25 整理：平铺文件归入 `assets/` `js/` `components/`。

## 目录

| 路径 | 作用 |
|---|---|
| `index.html` / `login.html` / `setup.html` | 三个入口页（URL 不变：`/`、`/login.html`、`/setup.html`） |
| `product/` | 产品层：`manifest.ts`（composition root：声明 tab / 设置分区 / 品牌）+ `main.ts`（入口，调 `boot(manifest)`） |
| `app.js` | 主业务包 —— **构建产物**（`web/src/*.ts` 经 esbuild 打包；**入库**，自动更新只搬文件、不跑构建） |
| `src/` | 产品专属模块（TS：state/api/utils/tabs/download/search/progress/lightbox/interactions/settings/login/merge/main） |
| `shared/` | **共享内核**（两项目逐字节相同，`test/web-shared-parity.test.cjs` 门禁）：`src/`（api/state/utils/tabs/theme/session）、`styles/`（16 个共享 css 含 themes）、`components/auto-update-settings.js`、`js/login.js` `js/setup-init.js` |
| `styles/` | 产品专属样式（gbmd：`row-thumb.css` `topbar-badge.css` `grid-map.css` `mod-group.css`） |
| `assets/` | 图标与 logo（`favicon.ico` `favicon.png` `logo.png`） |
| `js/` | 页面级旧式脚本（`theme-init.js` `login.js` `setup-init.js`） |
| `components/` | 可复用前端组件（`auto-update-settings.js` Web Component、`search-date-range.js`、`path-picker.js`） |

## 约定

- 前端只调 `/api/*`，不依赖服务端拼装的 HTML / `@frag` / `@brand`。
- server 继续托管 `web/`（同源，不做 CORS）。
- 类型检查：`tsc -p tsconfig.web.json`（`npm run typecheck` 会跑）。
- 改 `src/` 后要重建 `app.js`（`scripts/build-web.mjs`；`npm run build:web:check` 校验产物与源码一致）。
- 改 HTML 里的 `link/script/img` 引用后跑 `test/web-asset-refs.test.cjs`（静态引用必须都能找到文件）。
