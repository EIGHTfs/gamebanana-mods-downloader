// test/p1-routes.test.cjs —— P1 路由拆分回归：
//   1) 10 个路由文件（server/features/*/）的注册清单与拆分前 app.js 完全一致（防丢路由/改路径）
//   2) bug#6 cleanCookie / bug#2 isBrowsableDir / bug#3 readBody 单测
const { makeLog, loggedTest } = require("./helpers/test-log.cjs");
const assert = require("node:assert/strict");
const log = makeLog("p1-routes");

// 收集某路由文件注册的 (method path) 串
// 2026-10-11 改：模板化后路由表由 createRoute 的闭包持有，外部无从核对；
//   工厂现已把解析后的表挂到返回值上（routeHandler.routes，只读），因此直接读表即可——
//   不再需要伪造 api 对象去拦截 route/routePublic 调用（旧写法在表式范式下收集到 0 条）。
// 路由文件已随目录重组迁入 server/features/<feature>/，按功能名映射到新位置
const ROUTE_FILES = {
  settings: "../server/features/settings/settings.js",
  cred: "../server/features/auth/cred.js",
  games: "../server/features/games/games.js",
  search: "../server/features/search/search-route.js",
  download: "../server/features/download/download.js",
  hashindex: "../server/features/hashindex/hashindex.js",
  browse: "../server/features/browse/browse.js",
  data: "../server/features/backup/data.js",
  merge: "../server/features/merge/merge.js",
  "auto-update": "../server/features/update/auto-update.js"
};
function collect(file) {
  const mod = require(ROUTE_FILES[file]);
  const pick = (h) => (h && Array.isArray(h.routes) ? h.routes.map((e) => e.method + " " + e.pattern) : []);
  const authed = pick(mod);              // module.exports = createRoute({...})
  const pub = pick(mod && mod.public);   // module.exports.public = createRoute({...})
  return { authed, pub };
}

// 路由清单（2026-10-11 按实际注册表更新；核对过：拆分前的路由一条未丢，新增项为后续功能）
const EXPECT = {
  settings: { pub: [], authed: ["GET /api/settings", "POST /api/settings", "GET /api/io"] },
  cred: { pub: [], authed: ["GET /api/GameBanana-login-status", "GET /api/cred"] },
  games: { pub: [], authed: ["GET /api/games", "POST /api/games", "GET /api/mapping", "POST /api/mapping/add-role", "GET /api/GameBanana-characters", "GET /api/GameBanana-search-games", "GET /api/GameBanana-game-info", "GET /api/GameBanana-warehouses"] },
  search: { pub: [], authed: ["GET /api/keyword-search", "GET /api/role-mods", "POST /api/search", "GET /api/search-status", "POST /api/search/stop", "GET /api/search/cache", "POST /api/search/clear", "POST /api/search/import", "POST /api/search/save", "GET /api/search/export"] },
  download: { pub: [], authed: ["POST /api/download", "POST /api/receive", "POST /api/download-selected", "GET /api/task", "POST /api/task/pause", "POST /api/task/resume", "POST /api/task/stop", "POST /api/task/retry-failed", "POST /api/task/concurrency", "POST /api/task/restore-mode", "GET /api/task/restore-mode", "GET /api/task/export", "POST /api/task/import", "POST /api/skip", "POST /api/skip-all-failed", "POST /api/scan-incomplete", "POST /api/scan-incomplete/download", "GET /api/task/items", "GET /api/task/done"] },
  hashindex: { pub: [], authed: ["GET /api/hash-query", "GET /api/hash-index-status", "POST /api/hash-rebuild", "GET /api/hash-index-search"] },
  browse: { pub: [], authed: ["GET /api/browse", "GET /api/image"] },
  data: { pub: [], authed: ["GET /api/data/export", "POST /api/data/import"] },
  merge: { pub: [], authed: ["POST /api/merge-roles", "POST /api/cleanup-empty-dirs"] },
  "auto-update": { pub: [], authed: ["GET /api/auto-update/status", "POST /api/auto-update/config", "POST /api/auto-update/check", "POST /api/auto-update/apply", "POST /api/auto-update/restart"] }
};

// 认证路由（登录/登出/状态/改密）自 2026-12-21 起统一走框架层 shared/framework/routes-auth.js（经 auth-framework 适配，
//   与 iwara 同一份实现）；原先散在 routes/auth.js 与 settings.js 的重复实现已删。
function collectAuthFramework() {
  const core = require("../server/shared/infra/index.js");
  const cfg = require("../server/config");
  const { buildAuthRegistry } = require("../server/features/auth/auth-framework.js");
  const registry = buildAuthRegistry({ sendJson: core.sendJson, readBody: core.readBody, cfg, auth: core.auth });
  const keys = [];
  for (const e of registry.routes || []) keys.push(e.method + " " + (e.pattern || e.path));
  for (const e of registry.publicRoutes || []) {
    const p = e.pattern || e.path;
    if (e.method === "*") { keys.push("GET " + p); keys.push("POST " + p); }   // 通配按契约口径展开
    else keys.push(e.method + " " + p);
  }
  return keys;
}

loggedTest(log, "路由注册清单与拆分前一致（共 62 条）", async () => {
  let total = 0;
  for (const [file, exp] of Object.entries(EXPECT)) {
    const got = collect(file);
    assert.deepEqual(got.pub.slice().sort(), exp.pub.slice().sort(), file + " public 路由不一致");
    assert.deepEqual(got.authed.slice().sort(), exp.authed.slice().sort(), file + " authed 路由不一致");
    total += got.pub.length + got.authed.length;
  }
  const frameworkKeys = collectAuthFramework();
  assert.deepEqual(
    frameworkKeys.slice().sort(),
    ["POST /api/login", "POST /api/logout", "GET /api/status", "POST /api/status", "POST /api/change-password"].sort(),
    "框架层认证路由不一致"
  );
  total += frameworkKeys.length;
  assert.equal(total, 62);
  log.info("共 " + total + " 条路由注册（拆分前 51 条一条未丢；新增含 /api/io 与 /api/task/items|done 分页）");
});

// ---------- bug#6 ----------
// 2026-10-11 修：utils/http → http/http-utils（模板化改造后模块归位）
const { cleanCookie, readBody } = require("../server/shared/infra/http-utils");
loggedTest(log, "bug#6 cleanCookie 清洗三种脏形态", () => {
  assert.equal(cleanCookie("sess=abc; rmc=def"), "sess=abc; rmc=def");   // 纯串原样
  assert.equal(cleanCookie('{"cookie":"sess=abc"}'), "sess=abc");         // JSON 脏值 unwrap
  assert.equal(cleanCookie("Cookie=sess=abc\nrmc=def"), "sess=abc");      // 组合文本
  assert.equal(cleanCookie(""), "");                                      // 空
  assert.equal(cleanCookie(null), "");                                    // null
});

// ---------- bug#2 ----------
// 2026-10-11 修：utils/path-safe → http/path-safe
const { isBrowsableDir, isBlocked } = require("../server/shared/infra/path-safe");
loggedTest(log, "bug#2 isBrowsableDir 黑名单（系统目录拉黑，其余放行）", () => {
  // 系统目录 → 拉黑
  assert.equal(isBrowsableDir("/etc"), false);
  assert.equal(isBrowsableDir("/etc/passwd"), false);
  assert.equal(isBrowsableDir("/proc"), false);
  assert.equal(isBrowsableDir("/sys"), false);
  assert.equal(isBrowsableDir("/root"), false);
  // 非系统目录 → 放行（局域网自用，无需白名单收敛）
  assert.equal(isBrowsableDir("/vol/Mods/Genshin"), true);
  assert.equal(isBrowsableDir("/vol/Mods/Genshin/Char"), true);
  assert.equal(isBrowsableDir("/vol"), true);
  assert.equal(isBrowsableDir("/vol/Other"), true);  // 兄弟目录也放行
  assert.equal(isBrowsableDir("/"), true);
  // isBlocked 直接判断
  assert.equal(isBlocked("/etc"), true);
  assert.equal(isBlocked("/vol/Mods"), false);
});

// ---------- bug#3 ----------
const { EventEmitter } = require("node:events");
function fakeReq(body) {
  const ee = new EventEmitter();
  ee.destroy = () => {};
  ee.pause = () => {};
  ee.resume = () => {};
  queueMicrotask(() => { ee.emit("data", Buffer.from(body)); ee.emit("end"); });
  return ee;
}
loggedTest(log, "bug#3 readBody 流式读体并解析 JSON", async () => {
  const body = await readBody(fakeReq('{"a":1}'), 1024);
  assert.deepEqual(body, { a: 1 });
  const empty = await readBody(fakeReq(""), 1024);
  assert.deepEqual(empty, {});
});
