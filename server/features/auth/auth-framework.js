// ============================================================
// 认证路由：直接注册框架层 route/routes-auth.js（登录/登出/状态/改密）
//   2026-12-21：GameBanana 项目原来自带 routes/auth.js（login/logout/change-password）与
//   routes/settings.js 的 /api/status，和框架层 routes-auth.js 同功能重复（iwara 已经
//   只走框架层）。现在统一走框架层唯一实现，本文件只做「注入方式」的适配：
//   GameBanana 的 core 是 createRoute 表式 { prefix, handler }；框架 routes-auth 是
//   register(api) 闭包式（route/routePublic）——用同一份 route-registry 收集再包 handler。
//   契约门禁（test/api-contract.test.cjs）与本模块共用 buildAuthRegistry，保证看见同一份路由。
// ============================================================
"use strict";

const { createRegistry } = require("../../shared/framework/route-registry.js");
const registerRoutesAuth = require("../../shared/framework/routes-auth.js");

// deps: { sendJson, readBody, cfg, auth }（auth 需带 setSessionCookie/clearSessionCookie）
function buildAuthRegistry(deps) {
  const registry = createRegistry();
  registerRoutesAuth({
    route: registry.route,
    routePublic: registry.routePublic,
    sendJson: deps.sendJson,
    readBody: deps.readBody,
    cfg: deps.cfg,
    auth: deps.auth,
    setSessionCookie: deps.auth.setSessionCookie,
    clearSessionCookie: deps.auth.clearSessionCookie,
  });
  return registry;
}

// handler 约定同 core：(req, res, subUrl, ctx) => Promise<boolean>（true = 已处理）
function createAuthHandler(deps) {
  const registry = buildAuthRegistry(deps);
  return async function authFrameworkHandler(req, res, url) {
    // 先公开后需鉴权（/api/change-password 是需鉴权路由；/api/status /api/login /api/logout 是公开）
    const hit = registry.matchPublic(req.method, url.pathname) || registry.match(req.method, url.pathname);
    if (!hit) return false;
    await hit(req, res, url);
    return true;
  };
}

module.exports = { buildAuthRegistry, createAuthHandler };
