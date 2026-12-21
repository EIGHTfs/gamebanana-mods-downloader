// ============================================================
// GameBanana - 路由：设置（config.json：GameBananaCookie/并发/会话时长/端口/默认下载路径/开关）
// 模板化：createRoute 表式导出（"METHOD /path": handler）
// ============================================================
"use strict";

const { createRoute, sendJson, readBody, cleanCookie } = require("../core/index.js");
const cfg = require("../config");
// 2026-10-11：IO 监测（真实读写速率 + 按来源归因），见 lib/io-monitor.js
const ioMonitor = require("../lib/io-monitor");

// 脱敏：不回传密码哈希/盐与 GameBananaCookie 明文，用 hasGameBananaCookie 表示是否已配置
function publicSettings(c) {
  const { passwordHash, passwordSalt, GameBananaCookie, ...safe } = c;
  return Object.assign({}, safe, {
    hasGameBananaCookie: !!(GameBananaCookie && String(GameBananaCookie).trim())
  });
}

module.exports = createRoute({
  // GET /api/settings（脱敏后的当前配置）
  "GET /api/settings": (req, res) => {
    return sendJson(res, { ok: true, settings: publicSettings(cfg.readConfig()) }, 200);
  },

  // POST /api/settings
  // 设置接口脱敏（不回传 GameBananaCookie 明文）、敏感字段空串跳过不覆盖（留空 = 不改）、
  // 支持油猴/手填的「Cookie=...」组合文本。
  "POST /api/settings": async (req, res) => {
    const body = await readBody(req);
    const cfgNow = cfg.readConfig();
    // 写时清洗：兼容油猴组合文本「Cookie=...」+ JSON 脏值 '{"cookie":"..."}'
    // 2026-11-26 bugfix：非空还不够，必须含登录票据 sess 才允许写。
    //   原因：sess 是 HttpOnly，只有 GM_cookie API 能读到；Chromium 系 Tampermonkey 不提供
    //   该 API，脚本回退 document.cookie 后只能拿到 _ga/rmc/_clck 等非 HttpOnly 项。
    //   这份残缺串一旦写入，会把原本完整的凭证静默覆盖，此后平台恒判未登录
    //   （实测：339 字符 / 6 项 / 无 sess 打会话接口 _bIsLoggedIn=false，换真实浏览器 UA 仍 false）。
    //   故缺 sess 的写入一律拒绝，避免好凭证被坏凭证顶掉且无法回滚。
    if (typeof body.GameBananaCookie === "string") {
      const cleaned = cleanCookie(body.GameBananaCookie);
      if (cleaned) {
        // 按分号切分逐项比对名称，且要求取到非空值——`sess=`（空值）等同于没有票据，
        // 同时避免把 sessXXX=bad 这类同名前缀项误判成 sess
        const hasUsableSess = (cookieText) =>
          String(cookieText || "")
            .split(";")
            .some((pair) => {
              const eq = String(pair).indexOf("=");
              if (eq < 0) return false;
              return pair.slice(0, eq).trim() === "sess" && pair.slice(eq + 1).trim() !== "";
            });
        if (!hasUsableSess(cleaned)) {
          const currentHasSess = hasUsableSess(cfgNow.GameBananaCookie);
          return sendJson(
            res,
            {
              ok: false,
              error: currentHasSess
                ? "拒绝覆盖：提交的 Cookie 不含 sess（GameBanana 登录票据，属 HttpOnly，普通脚本读不到），而已存凭证是完整的。用当前浏览器 document.cookie 的内容覆盖会导致永久未登录。"
                : "提交的 Cookie 不含 sess（GameBanana 登录票据，属 HttpOnly）。请改用 Violentmonkey 或 Firefox 版 Tampermonkey 采集，或手动粘贴含 sess 的完整 Cookie。",
              hasSess: false,
            },
            400
          );
        }
        body.GameBananaCookie = cleaned;
      }
    }
    // 2026-09-11 bugfix：GameBanana 会话绑定登录浏览器完整 UA（OS+版本号全部一致），
    // GameBananaUserAgent 必须允许前端写入，否则 UA 不匹配时 /api/GameBanana-login-status 始终返回未登录
    // 2026-09-13：sessionRememberHours=记住设备会话时长（默认720h），允许设置页调整
    const allowed = ["GameBananaCookie", "GameBananaUserAgent", "downloadConcurrency", "sessionHours", "sessionRememberHours", "port", "defaultDownloadPath", "downloadToggles", "taskListRemoval"];
    for (const k of allowed) {
      if (body[k] === undefined) continue;
      // 敏感字段（GameBananaCookie）为空串时跳过不覆盖：留空 = 不改
      if (k === "GameBananaCookie" && String(body[k]).trim() === "") continue;
      // 2026-11-26 bugfix：GameBananaUserAgent 与 GameBananaCookie 必须成对。GameBanana 会话绑定登录时的完整 UA，
      //   UA 一变 Cookie 即失效。油猴面板每次打开都会把当前设备 UA 同步上来，于是「PC 上采集的
      //   完整 Cookie」被「手机 UA」顶掉，表现为凭证完好却恒判未登录；用户据此以为会话过期，
      //   再在无 GM_cookie 的环境重新采集，就把凭证彻底写成了残缺串。
      //   但不能一刀切禁止单独改 UA——UA 被无头浏览器污染时需要能改回真实值（同日既有修复）。
      //   故只拦「跨设备类别」的覆盖：桌面 UA ↔ 移动 UA 互顶必然失效；同类别（仅版本号差异
      //   或污染修正）一律放行。
      if (k === "GameBananaUserAgent") {
        const looksMobile = (agentText) => /Mobile|Android|iPhone|iPad|iPod/i.test(String(agentText || ""));
        const incomingAgent = String(body[k] || "");
        const storedCookie = String(cfgNow.GameBananaCookie || "").trim();
        const storedAgent = String(cfgNow.GameBananaUserAgent || "");
        const cookieSubmitted = typeof body.GameBananaCookie === "string" && String(body.GameBananaCookie).trim() !== "";
        const crossesDeviceClass =
          storedCookie && !cookieSubmitted && looksMobile(incomingAgent) !== looksMobile(storedAgent);
        if (crossesDeviceClass) continue;
      }
      // 下载内容开关只存 files/images 两个布尔，其它字段丢掉
      if (k === "downloadToggles") {
        cfgNow[k] = cfg.normalizeDownloadToggles(body[k]);
        continue;
      }
      // 2026-10-12：进度列表移除方式只认 "group"/"file"（非法值回默认 "group"）
      if (k === "taskListRemoval") {
        cfgNow[k] = cfg.normalizeTaskListRemoval(body[k]);
        continue;
      }
      cfgNow[k] = body[k];
    }
    cfg.writeConfig(cfgNow);
    return sendJson(res, { ok: true, settings: publicSettings(cfg.readConfig()) });
  },
  // 2026-10-11 新增：IO 监测快照 —— 真实读写速率（/proc/self/io 采样）+ 按来源归因（各读写点自报）
  //   排查「谁在大量读写」用它，不必上外部 iotop/strace（NAS 上没有）
  "GET /api/io": (req, res) => {
    return sendJson(res, ioMonitor.snapshot(), 200);
  },
});

// 公开路由（未登录可访问）：由 app.js 组装到 publicRoutes 白名单
module.exports.public = createRoute({
  // GET /api/status（任意方法；框架按 method 匹配，故同时注册 GET/POST）
  "GET /api/status": (req, res) => {
    const cfgNow = cfg.readConfig();
    return sendJson(res, { ok: true, needsSetup: !cfgNow.passwordHash, needsAuth: !!cfgNow.passwordHash });
  },
  "POST /api/status": (req, res) => {
    const cfgNow = cfg.readConfig();
    return sendJson(res, { ok: true, needsSetup: !cfgNow.passwordHash, needsAuth: !!cfgNow.passwordHash });
  },
});
