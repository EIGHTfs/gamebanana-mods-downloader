// ============================================================
// GameBanana v3 - HTTP 入口（零依赖，模板化装配）
// 装配顺序：framework 提供 HTTP 服务/鉴权门/静态文件/路由工厂，
//           本文件只做：配置/鉴权初始化 + 业务路由挂载 + 启动钩子。
// 保留：搜索（关键词/按时间）、下载（四步流程）、设置（读 gamebanana.com.json
//       设置游戏下载路径）、文件夹合并、网页界面框架、GameBananaCookie + 登录状态检测、
//       油猴脚本分发、资源版本注入、API 日志过滤
// ============================================================
"use strict";
const { cookieName } = require("./config/prefix.ts");

const path = require("path");
const fs = require("fs");

const { createServer, appLog, sendJson, readBody, createRoute, auth: GameBananaAuth } = require("./shared/infra/index.js");
// 2026-10-11：IO 监测（读/写速率 + 归因），见 features/browse/io-monitor.js
const ioMonitor = require("./features/browse/io-monitor");
const cfg = require("./config");
const downloader = require("./features/download/downloader");
const search = require("./features/search/search");
const hashIndex = require("./features/hashindex/hash-index");
const autoUpdate = require("./shared/update");
const { readAutoUpdateConfig } = require("./shared/update/auto-update-config.js");

appLog.install();

// 前端静态根：2026-12-21 响应式搬家 —— server/public/ 整体迁到项目根 web/
// （Phase 1/2：前后端分离；服务端不再拼装 HTML 片段，直接托管 web/ 的成品页面）
const PUBLIC_DIR = path.join(__dirname, "..", "web");
const PROJECT_ROOT = path.join(__dirname, "..");

// ---------- 命令行：设置密码 ----------
if (process.argv.includes("--set-password")) {
  const idx = process.argv.indexOf("--set-password");
  const pwd = process.argv[idx + 1];
  if (!pwd) { console.error('用法: node app.js --set-password "你的密码"'); process.exit(1); }
  cfg.setPassword(pwd);
  console.log("密码已设置（scrypt 哈希存入 server/config.json）");
  process.exit(0);
}

// ---------- 静态 HTML 资源版本注入 ----------
// 升级页面版本号（mtime）而不要求用户强刷网页；/vendor/ 与外部 URL 跳过。
function injectAssetVersion(html, publicDir) {
  return String(html).replace(
    /(<(?:link|script)\b[^>]*(?:href|src)=["'])([^"']+\.(?:css|js))(\?[^"']*)?(["'][^>]*>)/gi,
    function (_, pre, url, query, post) {
      if (/^(https?:)?\/\//i.test(url) || url.indexOf("/vendor/") >= 0) return pre + url + (query || "") + post;
      const rel = url.replace(/^\//, "");
      const file = path.join(publicDir, rel);
      let v = "";
      try {
        // mtimeMs 是 13 位毫秒时间戳，不能用 |0（32 位会溢出成负数），取整即可
        if (fs.existsSync(file)) v = String(Math.floor(fs.statSync(file).mtimeMs));
      } catch (_) { /* 文件不存在则不追加版本号 */ }
      if (!v) return pre + url + (query || "") + post;
      let q = String(query || "");
      if (/[?&]v=/.test(q)) q = q.replace(/([?&])v=[^&]*/, "$1v=" + v);
      else q = (q ? q + "&" : "?") + "v=" + v;
      return pre + url + q + post;
    }
  );
}

// ---------- 油猴脚本分发 ----------
// 顶部「📥 油猴脚本」入口：inline 让 Tampermonkey/Violentmonkey 自动弹安装/更新
const USERSCRIPT_NAMES = ["/userscript.user.js", "/gamebanana-cookie-userscript.user.js"];
const userscriptRoute = createRoute({
  "GET /userscript.user.js": serveUserscript,
  "GET /gamebanana-cookie-userscript.user.js": serveUserscript,
});

function serveUserscript(req, res) {
  const scriptPath = path.join(PROJECT_ROOT, "scripts", "gamebanana-cookie-userscript.user.js");
  fs.readFile(scriptPath, (err, data) => {
    if (err) return sendJson(res, { ok: false, error: "油猴脚本不存在" }, 404);
    res.writeHead(200, {
      "Content-Type": "text/javascript; charset=utf-8",
      "Content-Disposition": "inline; filename=gamebanana-cookie-userscript.user.js",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "no-store",
    });
    res.end(data);
  });
  return true;
}

// ---------- 组装 ----------
async function main() {
  // 业务路由（需鉴权）：每个模块导出 createRoute 表
  const modules = [
    "./features/settings/settings", "./features/auth/cred", "./features/games/games",
    "./features/search/search-route", "./features/download/download", "./features/hashindex/hashindex", "./features/browse/browse",
    "./features/backup/data", "./features/merge/merge", "./features/update/auto-update",
  ];
  const authFramework = require("./features/auth/auth-framework.js");
  const routes = [
    { prefix: "", handler: userscriptRoute },   // 油猴脚本（公开）
    // 认证路由（登录/登出/状态/改密）走框架层唯一实现 shared/framework/routes-auth.js（经 auth-framework 适配）
    { prefix: "", handler: authFramework.createAuthHandler({ sendJson, readBody, cfg, auth: GameBananaAuth }) },
  ];
  // 认证前放行的路径；未设密码时 framework 会整体放行（首次初始化阶段）
  const publicRoutes = [
    "/userscript.user.js",
    "/gamebanana-cookie-userscript.user.js",
    "/api/status",
    "/api/login",
    "/api/logout",
  ];


  for (const m of modules) {
    const mod = require(m);
    if (typeof mod === "function") routes.push({ prefix: "", handler: mod });
  }

  const server = createServer({
    config: cfg,
    auth: GameBananaAuth,
    publicDir: PUBLIC_DIR,
    routes: routes,
    publicRoutes: publicRoutes,
    loginPath: "/login.html",
    setupPath: "/setup.html",
    // 未设密码时把首页导向首次设置页
    needsSetup: () => !cfg.readConfig().passwordHash,
    // HTML 资源版本注入
    transformHtml: (html) => injectAssetVersion(html, PUBLIC_DIR),
    onReady: async (port) => {
      downloader.restorePendingTask();
      search.restorePendingQuery();
      try {
        const r = hashIndex.load();
        // 2026-10-11：启动 IO 监测采样（每 10s 一次；读或写 ≥2MB/s 时打 [io] 日志，含归因表）
        try {
          const st = ioMonitor.start({ intervalMs: 10000, logThresholdMBps: 2 });
          appLog && appLog("[io] 监测已启动: " + JSON.stringify(st));
        } catch (_) { /* 监测失败不影响启动 */ }
        console.log(`[hash-index] 已加载: GameBanana 表 ${r.GameBanana} 条, 本地表 ${r.local} 条`);
      } catch (e) {
        console.log("[hash-index] 加载失败: " + (e && e.message));
      }
      // 自动更新：监控代码变更 → 防抖重启（watch/git/github 三模式，配置在独立 auto-update-config.json）
      autoUpdate.start(readAutoUpdateConfig(), async () => {
        console.log("[auto-update] 重启回调：任务状态已保存");
      }, () => { /* auto-update 内部已打印 */ });

      console.log("==============================================");
      console.log("GameBanana v3 server 已启动");
      console.log(`  本机访问: http://127.0.0.1:${port}`);
      console.log(`  局域网访问: http://<本机IP>:${port}`);
      if (!cfg.hasPassword()) {
        console.log('  ⚠️  尚未设置密码！首次使用请先设置：node app.js --set-password "你的密码"');
      }
      console.log("==============================================");
    },
  });

  // 优雅关停：自动更新重启前排空在途响应，避免浏览器收到截断的 CSS/HTML。
  if (typeof autoUpdate.setShutdownHook === "function") {
    autoUpdate.setShutdownHook(() => (typeof server.drain === "function" ? server.drain() : Promise.resolve()));
  }

  return server;
}

// 会话清理：每小时清过期 session（auth 由 framework 提供）
//runtime-manifest.json file json/sessions.json watch=skip desc=会话持久化（登录态，运行期频繁写）
// 会话统一放运行态目录 json/（与 iwara 一致）；原先落在 server/ 下，重启/更新时易被当代码处理
GameBananaAuth.init({ sessionFile: require("./shared/store/json-dir.js").jsonFile("sessions.json"), cookieName: cookieName("session") });
GameBananaAuth.startCleanup();

main().catch((e) => {
  console.error("[启动失败] " + (e && e.message));
  process.exit(1);
});
