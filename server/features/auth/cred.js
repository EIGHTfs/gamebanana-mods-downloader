// ============================================================
// GameBanana - 路由：凭证（GameBanana 登录态检测 / cred 明文回传）
// P1 从 app.js 拆分。bug#6：读时 cleanCookie 清洗脏值。
// ============================================================
"use strict";
const { apiPath } = require("../../config/prefix.ts");

const { createRoute, sendJson, cleanCookie } = require("../../shared/infra/index.js");
const cfg = require("../../config");
const GameBananaApi = require("../games/GameBananaApi");

// 凭证明细（只算元数据，不回传明文）：字符数/项数/各字段有无
function GameBananaCookieCred(raw) {
  const s0 = String(raw || "").trim();
  if (!s0) return { cookieChars: 0, cookieItems: 0, hasSess: false, hasRmc: false };
  const items = s0.split(";").map((x) => x.trim()).filter(Boolean);
  return {
    cookieChars: s0.length,
    cookieItems: items.length,
    hasSess: items.some((x) => /^sess=/i.test(x)),
    hasRmc: items.some((x) => /^rmc=/i.test(x))
  };
}

module.exports = createRoute({


  // GET /api/GameBanana-login-status
  // 2026-09-01 改用官方前端真实会话端点 apiv13（从官方前端 JS 反编译确认）：
  //   GET /apiv13/Member/UiConfig?_sUrl=%2F  →  _bIsLoggedIn、_idMemberRow
  //   GET /apiv13/Member/{id}/ProfilePage    →  _sName、_sProfileUrl
  ["GET " + apiPath("login-status")]: async (req, res) => {
    const cfgNow = cfg.readConfig();
    const cookie = cleanCookie(cfgNow.GameBananaCookie); // bug#6 读时清洗
    if (!cookie) {
      return sendJson(res, { ok: true, configured: false, loggedIn: false, cookieSet: false, warnLevel: "err", cred: GameBananaCookieCred(""), detail: "未配置 GameBananaCookie" }, 200);
    }
    try {
      // 2026-09-01 用带响应头的 fetch：解析 Set-Cookie 里 rmc 的 Expires 算剩余天数
      // 2026-10-12：不再直接解构（fetchJsonHeaders 出错会抛；万一返回空值也要给出可读原因，
      //   而不是面板上那句 "Cannot destructure property 'json' …"）
      const r = await GameBananaApi.fetchJsonHeaders("https://gamebanana.com/apiv13/Member/UiConfig?_sUrl=%2F", {}, 1);
      if (!r || !r.json) throw new Error("登录检测接口无有效响应（可能超时或被限流，请稍后重试）");
      const uicfg = r.json;
      const setCookies = r.setCookies || [];
      const loggedIn = !!(uicfg && uicfg._bIsLoggedIn);
      // rmc = remember-me cookie，服务端每次请求会刷新并带 Expires；sess 是会话 cookie 无固定到期
      let expiresAt = 0;
      let remainingDays = null;
      for (const sc of setCookies || []) {
        const m = /^rmc=/i.test(String(sc)) ? sc.match(/Expires=([^;]+)/i) : null;
        if (m) {
          const t = Date.parse(m[1]);
          if (!isNaN(t)) { expiresAt = t; remainingDays = Math.ceil((t - Date.now()) / 86400000); }
        }
      }
      if (!loggedIn) {
        return sendJson(res, { ok: true, configured: true, loggedIn: false, cookieSet: true,
          expiresAt, remainingDays, warnLevel: remainingDays !== null && remainingDays < 0 ? "expired" : "err",
          cred: GameBananaCookieCred(cookie),
          detail: "未登录（会话失效或 Cookie 不完整；GameBanana 会话含 HttpOnly cookie，需用浏览器 DevTools 或油猴 GM_cookie 复制完整 Cookie）" }, 200);
      }
      const idRow = uicfg._idMemberRow || 0;
      let username = "";
      let profileUrl = "";
      if (idRow) {
        try {
          const prof = await GameBananaApi.fetchJson(`https://gamebanana.com/apiv13/Member/${idRow}/ProfilePage`, {}, 1);
          username = (prof && prof._sName) || "";
          profileUrl = (prof && prof._sProfileUrl) || "";
        } catch (_) {}
      }
      // warnLevel：剩 ≤7 天 → warn；已过期 → expired；否则 ok
      const warnLevel = remainingDays !== null && remainingDays < 0 ? "expired" : (remainingDays !== null && remainingDays <= 7 ? "warn" : "ok");
      const dayTxt = remainingDays !== null ? `，剩 ${remainingDays} 天` : "";
      return sendJson(res, { ok: true, configured: true, loggedIn: true, cookieSet: true,
        username, idRow, profileUrl, expiresAt, remainingDays, warnLevel,
        cred: GameBananaCookieCred(cookie),
        detail: username ? `已登录：${username}${dayTxt}` : `已登录（用户 id ${idRow}）` }, 200);
    } catch (e) {
      return sendJson(res, { ok: true, configured: true, loggedIn: false, cookieSet: true, warnLevel: "err", cred: GameBananaCookieCred(cookie), detail: "检测失败: " + (e.message || String(e)) }, 200);
    }
  },

  // GET /api/cred（明文回传，油猴「🔄 注入登录态到浏览器」用；明文直传，需登录会话）
  "GET /api/cred": (req, res) => {
    const cfgNow = cfg.readConfig();
    return sendJson(res, {
      ok: true,
      cookie: cleanCookie(cfgNow.GameBananaCookie), // bug#6 读时清洗
      userAgent: String(cfgNow.GameBananaUserAgent || "")
    }, 200);
  },
});
