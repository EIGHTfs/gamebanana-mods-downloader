// ============================================================
// GameBanana - 路由：游戏列表 / 映射 / 香蕉网游戏信息与角色列表
// P1 从 app.js 拆分。
// ============================================================
"use strict";
const { apiPath } = require("../../config/prefix.ts");

const { createRoute, sendJson, readBody } = require("../../shared/infra/index.js");
const cfg = require("../../config");
const GameBananaApi = require("./GameBananaApi");

module.exports = createRoute({


  // ---- 游戏列表（json/gamebanana.com.json：游戏名 + 香蕉网 id + 下载路径根目录）----
  "GET /api/games": (req, res) => {
    return sendJson(res, { ok: true, games: cfg.readGame() }, 200);
  },
  "POST /api/games": async (req, res) => {
    const body = await readBody(req);
    const games = (body.games && typeof body.games === "object") ? body.games : cfg.readGame();
    cfg.writeGame(games);
    return sendJson(res, { ok: true, games: cfg.readGame() }, 200);
  },

  // ---- 映射（mapping/<游戏名>.json）----
  "GET /api/mapping": (req, res) => {
    const out = {};
    const games = cfg.readGame();
    for (const game of Object.keys(games)) {
      out[game] = cfg.readGameMapping(game) || null;
    }
    return sendJson(res, { ok: true, mapping: out }, 200);
  },
  // ---- 手动添加角色映射（文件夹合并新增功能，2026-08-26）----
  // POST {game, warehouse, en, zh} → 写入 mapping/<游戏名>.json 的 roles + variants
  "POST /api/mapping/add-role": async (req, res) => {
    const body = await readBody(req);
    try {
      const r = cfg.addRoleMapping(body.game, body.en, body.zh);
      return sendJson(res, { ok: true, ...r }, 200);
    } catch (e) {
      return sendJson(res, { ok: false, error: e.message || String(e) }, 400);
    }
  },

  // ---- 香蕉网获取游戏角色列表（手动添加映射时英文名下拉选择，2026-08-26）----
  ["GET " + apiPath("characters")]: async (req, res, ctx) => {
    const game = String(ctx.query.game || "").trim();
    if (!game) return sendJson(res, { ok: false, error: "missing game" }, 400);
    const gameId = cfg.gameIdOf(game);
    if (!gameId) return sendJson(res, { ok: false, error: "unknown game: " + game }, 400);
    // 2026-08-27：角色列表持久化 JSON——默认读缓存，refresh=1 强制重新从香蕉网获取
    const forceRefresh = ctx.query.refresh === "1" || ctx.query.refresh === "true";
    try {
      const characters = await GameBananaApi.fetchGameCharacterList(gameId, game, forceRefresh);
      return sendJson(res, { ok: true, count: characters.length, characters, fromCache: !forceRefresh }, 200);
    } catch (e) {
      return sendJson(res, { ok: false, error: e.message || String(e) }, 400);
    }
  },

  // ---- 搜游戏（2026-10-08）：按游戏名搜香蕉网游戏，返回 id 候选（设置页「搜索游戏」用）----
  // 走 apiv11/Util/Search/Results?_sModelName=Game（实测返回 _idRow/_sName/_sProfileUrl/_sAbbreviation）
  ["GET " + apiPath("search-games")]: async (req, res, ctx) => {
    const q = String(ctx.query.q || "").trim();
    if (!q) return sendJson(res, { ok: false, error: "missing q" }, 400);
    const perpage = Math.min(parseInt(ctx.query.perpage, 10) || 10, 30);
    try {
      const candidates = await GameBananaApi.searchGames(q, perpage);
      return sendJson(res, { ok: true, count: candidates.length, candidates }, 200);
    } catch (e) {
      return sendJson(res, { ok: false, error: e.message || String(e) }, 400);
    }
  },

  // ---- 香蕉网游戏信息：按 id 取游戏名 + 根分类（仓库）（2026-08-26）----
  ["GET " + apiPath("game-info")]: async (req, res, ctx) => {
    const id = parseInt(ctx.query.id, 10);
    if (!id || id <= 0) return sendJson(res, { ok: false, error: "无效的香蕉网游戏 id" }, 400);
    try {
      const info = await GameBananaApi.fetchGameInfo(id);
      if (!info || !info.name) return sendJson(res, { ok: false, error: "未找到该游戏" }, 404);
      return sendJson(res, { ok: true, info }, 200);
    } catch (e) {
      return sendJson(res, { ok: false, error: e.message || String(e) }, 400);
    }
  },

  // GET /api/GameBanana-warehouses?game=<name> → 该游戏香蕉网根分类（仓库）列表
  ["GET " + apiPath("warehouses")]: async (req, res, ctx) => {
    const game = String(ctx.query.game || "").trim();
    const gameId = cfg.gameIdOf(game);
    if (!gameId) return sendJson(res, { ok: false, error: "unknown game: " + game }, 400);
    try {
      const info = await GameBananaApi.fetchGameInfo(gameId);
      // 附上本地 mapping 的仓库映射值（如 Skins → 角色）作提示
      const map = cfg.readGameMapping(game);
      const wm = (map && map.warehouses) || {};
      const roots = ((info && info.roots) || []).map((r) => ({
        id: r.id,
        name: r.name,
        itemCount: r.itemCount,
        local: wm[String(r.name).toLowerCase()] !== undefined ? wm[String(r.name).toLowerCase()] : null
      }));
      return sendJson(res, { ok: true, game: info && info.name, warehouses: roots }, 200);
    } catch (e) {
      return sendJson(res, { ok: false, error: e.message || String(e) }, 400);
    }
  },
});
