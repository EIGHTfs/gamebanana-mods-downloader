// ============================================================
// GameBanana v3 - GameBanana API 封装（零依赖，Node 18+ 原生 fetch）
// 保留自旧项目：resolveMod（带 GameBananaCookie 才能拿到 NSFW/私密 mod 文件列表）、
// 关键词搜索（Results API）、按时间搜索（Index API）、NSFW 判定。
// 游戏 id 统一从 json/gamebanana.com.json 读取（config 模块）。
// ============================================================
"use strict";
const { envName } = require("../../config/prefix.ts");

const path = require("path");
const cfg = require("../../config");
const { cleanCookie } = require("../../shared/infra/http-utils.js");

const API_BASE = "https://gamebanana.com/apiv11/Mod";

// ---------- 请求限速（2026-12-17）----------
// 所有 GameBanana API 请求共用一个最小间隔门：相邻两次请求至少隔 MIN_INTERVAL_MS。
// 背景：关键词搜索是「变体 × 12 页」的紧循环（最多 36 次连发、零间隔），角色分类最多
//   10 页连发；按时间搜索虽有 1s 页间隔，但与其他入口并发时仍会叠加成高频请求。
//   高频请求既可能触发站点风控，也会让登录凭证更快失效。
// 用串行排队（gateChain）而非简单的时间戳判断：并发请求也要按顺序间隔发出，
//   否则多个任务同时启动时会一齐穿过门，等于没限。
// 间隔可用环境变量 GAMEBANANA_MIN_INTERVAL_MS 覆盖（毫秒，≥0；设 0 即关闭限速）。
const DEFAULT_MIN_INTERVAL_MS = 1000;
const MIN_INTERVAL_MS = (() => {
  const raw = Number(process.env[envName("MIN_INTERVAL_MS")]);
  return Number.isFinite(raw) && raw >= 0 ? raw : DEFAULT_MIN_INTERVAL_MS;
})();
let lastRequestAt = 0;
let gateChain = Promise.resolve();

async function waitForRequestGate() {
  if (MIN_INTERVAL_MS <= 0) return;
  // 先接住上一位的排队，再挂上自己这一位 —— 保证严格串行
  const previous = gateChain;
  let release;
  gateChain = new Promise((resolve) => { release = resolve; });
  await previous;
  try {
    const elapsed = Date.now() - lastRequestAt;
    if (elapsed < MIN_INTERVAL_MS) {
      await new Promise((resolve) => setTimeout(resolve, MIN_INTERVAL_MS - elapsed));
    }
    lastRequestAt = Date.now();
  } finally {
    // 无论成败都要放行，否则后续请求会永久卡在队列里
    release();
  }
}

// ---------- HTTP 工具 ----------
// GameBanana 登录 cookie（config.json 的 GameBananaCookie），附加到请求头
// bug#6 兜底：即使存的是脏值（组合文本/JSON 串）也 unwrap 成纯串
function configCookie() {
  return cleanCookie(cfg.readConfig().GameBananaCookie);
}

async function fetchJson(url, opts = {}, retries = 3) {
  const r = await fetchJsonHeaders(url, opts, retries);
  return r.json;
}

// 2026-09-01 带响应头的 fetch（解析 Set-Cookie 拿 rmc 过期时间等）。返回 { json, setCookies: [] }。
async function fetchJsonHeaders(url, opts = {}, retries = 3) {
  // 过限速门：一次调用只过一次；重试之间沿用下面自带的指数退避（本就 ≥1.2s）
  await waitForRequestGate();
  // 2026-09-01 UA 改为读 config 的 GameBananaUserAgent（默认 Edge）——GameBanana 会话绑定登录浏览器 UA，
  // 用普通 Chrome UA 会被判定为未登录；此 UA 同时用于登录检测与 NSFW 下载。
  const configUa = String(cfg.readConfig().GameBananaUserAgent || "").trim();
  const headers = Object.assign({
    Accept: "application/json",
    "User-Agent": configUa || "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
  }, opts.headers || {});
  const cookie = opts.cookie !== undefined ? opts.cookie : configCookie();
  if (cookie) headers.Cookie = cookie;
  let setCookies = [];
  // 2026-10-12 修复：网络错误时 maxAttempts 会被抬到 6，而循环上界是 retries（调用方常传 1）⇒
  //   循环可能**走完却不抛错**，函数返回 undefined，调用方解构 `{ json }` 直接崩
  //   （面板报 Cannot destructure property 'json' of '(intermediate value)' as it is undefined）。
  //   这里记录最后一次错误，循环结束后兜底抛出。
  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs || 30000);
    const extSignal = opts.signal;
    const onAbort = () => controller.abort();
    if (extSignal) {
      if (extSignal.aborted) controller.abort();
      else extSignal.addEventListener("abort", onAbort, { once: true });
    }
    try {
      const resp = await fetch(url, { headers, signal: controller.signal, redirect: "follow" });
      if (!resp.ok) throw new Error(`HTTP ${resp.status} for ${url}`);
      try { setCookies = resp.headers.getSetCookie ? resp.headers.getSetCookie() : []; } catch (_) { /* 旧 Node 版本无 getSetCookie，忽略 */ }
      return { json: await resp.json(), setCookies };
    } catch (e) {
      lastErr = e;
      if (e.name === "AbortError") throw e;
      const netErr = e instanceof TypeError || /Unexpected end of JSON|Unexpected token/i.test(String(e.message || "")) || /fetch failed|ECONNRESET|ETIMEDOUT|ENOTFOUND|EPIPE|socket hang up/i.test(String(e.message || ""));
      const maxAttempts = netErr ? Math.max(retries + 2, 6) : retries;
      if (attempt >= maxAttempts) throw e;
      const delay = netErr ? 1200 * Math.pow(2, attempt) : 800 * Math.pow(2, attempt);
      await new Promise((r) => setTimeout(r, delay));
      if (attempt >= maxAttempts) throw e;
    } finally {
      clearTimeout(timer);
      if (extSignal) extSignal.removeEventListener("abort", onAbort);
    }
  }
  // 走到这里 = 重试窗口内始终没成功 ⇒ 必须抛出，绝不返回 undefined（否则调用方解构崩溃且原因不明）
  throw lastErr || new Error(`请求失败（重试 ${retries} 次未成功）：${url}`);
}

// 支持完整链接（https://gamebanana.com/mods/704164）或纯数字（704164）
function extractModId(url) {
  const s = String(url || "").trim();
  const m = s.match(/mods\/(\d+)/i);
  if (m) return m[1];
  if (/^\d+$/.test(s)) return s;
  return null;
}

// ---------- 解析 mod ----------
function parseProfile(profile, modId) {
  const author = (profile._aSubmitter && profile._aSubmitter._sName) || "";
  const game = (profile._aGame && profile._aGame._sName) || "";
  const gameId = (profile._aGame && profile._aGame._idRow) || 0;
  const category = (profile._aCategory && profile._aCategory._sName) || "";
  const superCategory = (profile._aSuperCategory && profile._aSuperCategory._sName) || "";

  const images = [];
  const imgs = (profile._aPreviewMedia && profile._aPreviewMedia._aImages) || [];
  for (const img of imgs) {
    if (img._sBaseUrl && img._sFile) {
      images.push({
        type: img._sType || "screenshot",
        url: `${img._sBaseUrl}/${img._sFile}`,
        thumbUrl: img._sFile800
          ? `${img._sBaseUrl}/${img._sFile800}`
          : `${img._sBaseUrl}/${img._sFile}`,
        file: img._sFile
      });
    }
  }

  // 简介文本里的 gif 外链（下载并替换为本地引用）
  const gifs = [];
  const text = profile._sText || "";
  const gifRe = /https?:\/\/[^\s"'<>]+\.gif/gi;
  const gifMatches = text.match(gifRe) || [];
  for (const gifUrl of gifMatches) {
    const clean = gifUrl.replace(/[)"']+$/, "");
    let fname = "";
    try {
      const u = new URL(clean);
      fname = u.pathname.split("/").pop() || "";
    } catch (_) {}
    if (!fname) fname = `gif_${gifs.length + 1}.gif`;
    gifs.push({ url: clean, file: fname });
  }

  // 2026-08-26：旧归档版本也要全部下载——GameBanana ProfilePage 的 _aArchivedFiles
  //   记录被替换掉的旧版文件（如 weebovz_..._sfw_7e4c1.rar），下载器一并拉取，
  //   避免用户手里有归档文件却因为「文件名与当前版不同」被跳过/重复下载。
  //   归档文件标记 archived: true（HTML 记录、步骤流程与普通文件一致）。
  const files = (profile._aFiles || []).map((f) => ({
    id: f._idRow,
    file: f._sFile,
    size: f._nFilesize || 0,
    url: f._sDownloadUrl || `https://gamebanana.com/dl/${f._idRow}`,
    md5: f._sMd5Checksum || "",
    description: f._sDescription || "",
    archived: false
  }));
  for (const af of profile._aArchivedFiles || []) {
    // 归档文件可能与当前文件重名（不同版本同文件名）→ 跳过已存在的名字，避免重复
    if (files.some((f) => f.file === af._sFile)) continue;
    files.push({
      id: af._idRow,
      file: af._sFile,
      size: af._nFilesize || 0,
      url: af._sDownloadUrl || `https://gamebanana.com/dl/${af._idRow}`,
      md5: af._sMd5Checksum || "",
      description: af._sDescription || "",
      archived: true
    });
  }

  return {
    modId,
    name: profile._sName || "",
    author,
    game,
    gameId,
    category,
    superCategory,
    text,
    images,
    gifs,
    files,
    profileUrl: profile._sProfileUrl || `https://gamebanana.com/mods/${modId}`,
    dateAdded: profile._tsDateAdded,
    dateModified: profile._tsDateModified,
    version: profile._sVersion || "",
    tags: profile._aTags || [],
    license: profile._sLicense || "",
    credits: profile._aCredits || []
  };
}

async function resolveMod(url) {
  const modId = extractModId(url);
  if (!modId) throw new Error("无效的 Mod 链接：" + url);
  let profile = null;
  let profileErr = null;
  for (let pTry = 0; pTry < 3; pTry++) {
    try {
      profile = await fetchJson(`${API_BASE}/${modId}/ProfilePage`);
      if (profile && typeof profile === "object") { profileErr = null; break; }
      profileErr = new Error("GameBanana ProfilePage 返回异常(非对象): " + url);
    } catch (e) { profileErr = e; }
    await new Promise((r) => setTimeout(r, 600 * (pTry + 1)));
  }
  if (!profile || typeof profile !== "object") throw profileErr || new Error("GameBanana ProfilePage 返回异常: " + url);
  return parseProfile(profile, modId);
}

// ---------- NSFW 判定（保留旧项目实测结论）----------
// hide / warn 或 _bHasContentRatings / _aContentRatings 非空 = NSFW
function isNsfwRecord(rec) {
  if (rec._sInitialVisibility === "hide") return true;
  if (rec._sInitialVisibility === "warn") return true;
  if (rec._bHasContentRatings === true) return true;
  if (rec._aContentRatings && Object.keys(rec._aContentRatings).length > 0) return true;
  return false;
}

// ---------- 关键词归一（中文/变体 → 英文）----------
// 查 mapping/<游戏>.json 的 variants（变体→规范英文）+ roles 反向（中文→英文）
function normalizeKeyword(game, kw) {
  const k = String(kw || "").trim();
  if (!k) return k;
  try {
    const map = cfg.readGameMapping(game);
    if (!map) return k;
    const roles = (map.roles || {});
    const variants = (map.variants || {});
    // 取 variants 项为数组：新规范已是数组；旧规范字符串 → [字符串]
    const arrOf = (v) => (Array.isArray(v) ? v : [v]);
    const isZh = (s) => /[\u4e00-\u9fff]/.test(String(s || ""));
    // 规范中文 → 规范英文（roles 反查）
    const canonEnOf = (zh) => {
      for (const [en, zhv] of Object.entries(roles)) if (String(zhv) === zh) return en;
      return "";
    };
    // 1) variants：key 精确命中
    if (variants[k]) {
      const arr = arrOf(variants[k]);
      if (arr.length === 1 && !isZh(arr[0]) && isZh(k)) {
        // 旧规范：{ 中文: "英文" } → 直接取英文
        return String(arr[0]);
      }
      // 新规范：{ 规范中文: [中文简写..., 英文变体...] } → 返回规范英文
      const ce = canonEnOf(k);
      if (ce) return ce;
      const enHit = arr.find((x) => !isZh(x));
      if (enHit) return enHit;
      return k;
    }
    // 2) k 是某角色的变体（新规范数组内 或 旧规范值）
    for (const [vk, vv] of Object.entries(variants)) {
      const arr = arrOf(vv);
      if (arr.includes(k) || arr.some((x) => String(x).toLowerCase() === String(k).toLowerCase())) {
        if (!isZh(vk)) return vk; // 旧规范值命中：vk=英文 → 已是规范英文
        const ce = canonEnOf(vk);
        if (ce) return ce;
        const enHit = arr.find((x) => !isZh(x));
        return enHit || vk;
      }
    }
    // 3) roles 反向：中文 → 英文
    for (const [en, zh] of Object.entries(roles)) {
      if (String(zh) === k) return en;
    }
  } catch (_) { /* mapping 文件读取失败，返回原始关键词 */ }
  return k;
}

// keyword search on GameBanana (Results API), paginated
async function searchGameBananaMods(gameId, name, perpage = 50, page = 1) {
  const url =
    `https://gamebanana.com/apiv11/Util/Search/Results?_sSearchString=${encodeURIComponent(name)}` +
    `&_idGameRow=${gameId}&_nPage=${page}&_nPerpage=${perpage}`;
  const data = await fetchJson(url, {}, 2);
  const recs = (data && data._aRecords) || [];
  return recs
    .filter((r) => r._sModelName === "Mod")
    .map((r) => ({
      id: r._idRow,
      name: r._sName,
      profileUrl: r._sProfileUrl,
      author: (r._aSubmitter && r._aSubmitter._sName) || "",
      isNsfw: isNsfwRecord(r)
    }));
}

// ---------- 按时间搜索（Index API）----------
const PAGE_SIZE = 50;

function processPageRecords(records, startTs, endTs, contentFilter, gameName) {
  const out = [];
  let shouldStop = false;
  for (const rec of records) {
    const added = rec._tsDateAdded || 0;
    const modified = rec._tsDateModified || 0;
    const updated = rec._tsDateUpdated || 0;

    if (added < startTs && modified < startTs && updated < startTs) {
      shouldStop = true;
      break;
    }

    const nsfw = isNsfwRecord(rec);
    const wantNormal = contentFilter.includes("normal");
    const wantNsfw = contentFilter.includes("nsfw");
    if (wantNormal && wantNsfw) {
      // 都选：都接受
    } else if (wantNsfw && !nsfw) continue;
    else if (wantNormal && nsfw) continue;
    else if (!wantNormal && !wantNsfw) continue;

    const inRange =
      (added >= startTs && added <= endTs) ||
      (modified >= startTs && modified <= endTs) ||
      (updated >= startTs && updated <= endTs);

    if (inRange) {
      out.push({
        modId: rec._idRow,
        name: rec._sName || "",
        author: (rec._aSubmitter && rec._aSubmitter._sName) || "",
        game: (rec._aGame && rec._aGame._sName) || gameName,
        profileUrl: rec._sProfileUrl || `https://gamebanana.com/mods/${rec._idRow}`,
        dateAdded: added,
        dateModified: modified,
        dateUpdated: updated,
        isNsfw: nsfw
      });
    }
  }
  return { results: out, shouldStop };
}

async function fetchOnePage(gameId, page, signal) {
  const url =
    `${API_BASE}/Index?_nPage=${page}&_nPerpage=${PAGE_SIZE}` +
    `&_aFilters%5BGeneric_Game%5D=${gameId}` +
    `&_sSort=Generic_NewAndUpdated`;
  const data = await fetchJson(url, { signal });
  if (!data || typeof data !== "object") {
    throw new Error("GameBanana 返回异常（空响应）: " + url);
  }
  const records = Array.isArray(data._aRecords) ? data._aRecords : [];
  return { records, hasMore: records.length >= PAGE_SIZE };
}

// ---------- 按角色/分类浏览（2026-08-27）----------
// GameBanana Index API 支持 _aFilters[Generic_Category]=<catId> 过滤（catId 从
//   _aSubCategory._sProfileUrl 的 /mods/cats/<id> 提取）。关键词搜索只按标题匹配，
//   角色分类浏览能拉出该角色全部 mod（如 Jane Doe → cat 30580 → 144 个）。
async function fetchModsByCategory(gameId, catId, page, perpage = 50) {
  // 2026-10-08：香蕉网 Index 接口 _nPerpage 上限 50（给 100 会回 INPUT_ERRORS/HTTP 400），
  //   这里统一夹住，避免任何调用方触发 400；需要更多请翻页。
  const pp = Math.max(1, Math.min(Number(perpage) || 50, 50));
  const url =
    `${API_BASE}/Index?_nPage=${page}&_nPerpage=${pp}` +
    `&_aFilters%5BGeneric_Game%5D=${gameId}` +
    `&_aFilters%5BGeneric_Category%5D=${catId}` +
    `&_sSort=Generic_NewAndUpdated`;
  const data = await fetchJson(url, {}, 2);
  const records = Array.isArray(data._aRecords) ? data._aRecords : [];
  return {
    records: records.map((r) => ({
      id: r._idRow,
      name: r._sName || "",
      profileUrl: r._sProfileUrl || ("https://gamebanana.com/mods/" + r._idRow),
      author: (r._aSubmitter && r._aSubmitter._sName) || "",
      isNsfw: isNsfwRecord(r)
    })),
    hasMore: records.length >= pp,
    total: Number((data._aMetadata && data._aMetadata._nRecordCount) || 0)
  };
}

// 角色名 → cat ID：翻最新页收集 _aSubCategory（缓存 10 分钟）
const catIdCache = new Map(); // gameId -> { at, map: {roleName: catId} }
const CAT_CACHE_MS = 10 * 60 * 1000;

async function fetchRoleCatIds(gameId) {
  if (!gameId) return {};
  const now = Date.now();
  const hit = catIdCache.get(String(gameId));
  if (hit && now - hit.at < CAT_CACHE_MS) return hit.map;
  const map = {};
  for (let page = 1; page <= 8; page++) {
    try {
      const url =
        `${API_BASE}/Index?_nPage=${page}&_nPerpage=50` +
        `&_aFilters%5BGeneric_Game%5D=${gameId}&_sSort=Generic_NewAndUpdated`;
      const data = await fetchJson(url, {}, 1);
      for (const rec of data._aRecords || []) {
        const sub = rec._aSubCategory;
        if (sub && sub._sName && sub._sProfileUrl) {
          const id = String(sub._sProfileUrl).match(/\/mods\/cats\/(\d+)/);
          if (id && !(sub._sName in map)) map[sub._sName] = id[1];
        }
      }
      if ((data._aRecords || []).length < 50) break;
    } catch (_) { /* 网络请求失败，停止翻页 */ break; }
    await new Promise((r) => setTimeout(r, 350));
  }
  catIdCache.set(String(gameId), { at: now, map });
  return map;
}

// ---------- 游戏角色列表（GameBanana 获取，2026-08-26）----------
// 翻该游戏最新若干页 Mod/Index，收集 _aSubCategory（角色/具体项名，如 Sandrone/Odette）；
// 合并本地 mapping roles 的英文 key（补全无近期 mod 的角色）。内存缓存 10 分钟。
const charCache = new Map(); // gameId -> { at, chars: [string] }
const CHAR_PAGE_CAP = 10; // 最多翻 10 页（500 个最新 mod，足够覆盖近期活跃角色）
const CHAR_CACHE_MS = 10 * 60 * 1000;
// 2026-08-27：角色列表持久化到 json/role/ 文件夹，每个游戏一个 JSON 文件
//   （文件名 = 游戏名，如 json/role/Genshin Impact.json / json/role/Zenless Zone Zero.json）。
//   搜索页/设置页复用，默认读文件（不用每次翻 GameBanana 页），设置页按钮手动刷新（forceRefresh）。
// 本文件位于 server/features/games/：上三级才是项目根（json/ 在项目根下）
const CHAR_CACHE_DIR = path.join(__dirname, "..", "..", "..", "json", "role"); //userdata-manifest.json dir json/role .json 角色缓存
const LEGACY_CACHE_FILE = path.join(__dirname, "..", "..", "..", "json", "role-cache.json");

function roleCachePath(gameName) {
  return path.join(CHAR_CACHE_DIR, String(gameName || "unknown").replace(/[\\/:*?"<>|]/g, "_") + ".json");
}
// 角色条目归一化：新格式 [{name,url}]；旧格式 ["名字"] → 补 url:""（兼容历史缓存）。
// legacy=true 表示这批条目没有网址（需重新抓取补全）。
function normRoleEntries(list) {
  const entries = [];
  let legacy = false;
  for (const it of Array.isArray(list) ? list : []) {
    if (typeof it === "string") {
      const n = it.trim();
      if (n) { entries.push({ name: n, url: "" }); legacy = true; }
    } else if (it && it.name) {
      const n = String(it.name).trim();
      if (n) entries.push({ name: n, url: String(it.url || "") });
    }
  }
  return { entries, legacy };
}
function loadRoleCache(gameName) {
  try {
    const d = JSON.parse(require("fs").readFileSync(roleCachePath(gameName), "utf8"));
    if (d && Array.isArray(d.characters)) {
      const { entries, legacy } = normRoleEntries(d.characters);
      return { gameId: d.gameId, characters: entries, at: d.at, legacy };
    }
  } catch (_) { /* 文件不存在或解析失败，尝试旧版 */ }
  // 兼容旧版：单文件 role-cache.json 里的 gameId key / 游戏名 key
  try {
    const legacyFile = JSON.parse(require("fs").readFileSync(LEGACY_CACHE_FILE, "utf8"));
    const hit = legacyFile[gameName] || legacyFile[String(cfg.gameIdOf(gameName))] || null;
    if (!hit) return null;
    const { entries } = normRoleEntries(hit.characters);
    return { gameId: hit.gameId, characters: entries, at: hit.at, legacy: true };
  } catch (_) { /* 旧版缓存文件不存在或解析失败 */ }
  return null;
}
function saveRoleCache(gameName, obj) {
  try {
    require("fs").mkdirSync(CHAR_CACHE_DIR, { recursive: true });
    const { entries } = normRoleEntries(obj.characters);
    require("fs").writeFileSync(roleCachePath(gameName), JSON.stringify({ gameId: obj.gameId, characters: entries, at: obj.at }, null, 2));
  } catch (_) { /* 写入失败（权限/磁盘满），静默忽略 */ }
}

// 取某分类的子分类（香蕉网 apiv11/Mod/Categories；记录带 _idRow/_sName/_sUrl/_nCategoryCount）
async function fetchCategories(catId) {
  const url = `${API_BASE}/Categories?_idCategoryRow=${catId}&_sSort=a_to_z&_bShowEmpty=true`;
  const data = await fetchJson(url, {}, 2);
  return (data && data._aRecords) || (Array.isArray(data) ? data : []) || [];
}
// 容器分类名：这些是「分区」不是角色，需要再下探一层取真角色（如原神 Skins → Characters → 角色）
const ROLE_CONTAINER_RE = /^(characters?|skins?|weapons?|entities\/npcs|entities|npcs|other\/misc|ui|objects|misc)$/i;
// 从分类网址取 catId：https://gamebanana.com/mods/cats/19510 → 19510
function catIdFromUrl(url) {
  const m = String(url || "").match(/\/mods\/cats\/(\d+)/);
  return m ? Number(m[1]) : 0;
}

async function fetchGameCharacterList(gameId, gameName, forceRefresh) {
  if (!gameId) return [];
  const now = Date.now();
  const gameKey = String(gameName && gameName.trim() ? gameName : gameId);
  const roles = new Map(); // name -> 分类网址（来自香蕉网分类记录 _sUrl）
  const addRole = (name, url) => {
    const n = String(name || "").trim();
    if (n.length < 2 || ROLE_CONTAINER_RE.test(n)) return;
    if (!roles.has(n) || (!roles.get(n) && url)) roles.set(n, String(url || ""));
  };
  // 1) JSON 持久化缓存（默认）：有且未强制刷新 → 直接返回（含本地 mapping 补全）
  //    旧格式（只有名字、无网址）**不早退**：继续走 API 抓取补全网址后写回新格式
  const jc = loadRoleCache(gameKey);
  if (!forceRefresh && jc && jc.characters.length && !jc.legacy) {
    for (const e of jc.characters) addRole(e.name, e.url);
    try {
      const map = cfg.readGameMapping(gameName);
      for (const en of Object.keys((map && map.roles) || {})) addRole(en, "");
    } catch (_) { /* mapping 读取失败：忽略 */ }
    const list = [...roles.entries()].map(([name, url]) => ({ name, url })).sort((a, b) => a.name.localeCompare(b.name, "en"));
    charCache.set(gameKey, { at: now, chars: list });
    return list;
  }
  // 2) 内存缓存（10 分钟）——避免短时间重复翻页（旧格式缓存不适用，需抓取补网址）
  const hit = charCache.get(gameKey);
  if (!forceRefresh && hit && now - hit.at < CHAR_CACHE_MS && !(jc && jc.legacy)) return hit.chars;
  // 3) 香蕉网官方分类接口：根分类 →（容器分区再下探一层）→ 角色 + 分类网址
  //    2026-08-30 起用 Mod/Categories 取官方原名；2026-10-08 改为**两层下探**并保存 _sUrl：
  //    像原神这种 Skins(17510) → Characters(18140) → 各角色的两层结构，
  //    只下探一层会把容器名过滤掉、一个角色都取不到。
  try {
    const info = await fetchGameInfo(gameId);
    const roleRoots = ((info && info.roots) || []).filter((r) => /character|skin/i.test(r.name || ""));
    for (const root of roleRoots) {
      try {
        const subs = await fetchCategories(root.id);
        for (const c of subs) {
          const nm = String((c && c._sName) || "").trim();
          if (!nm) continue;
          const kids = Number((c && c._nCategoryCount) || 0);
          if (kids > 0 && ROLE_CONTAINER_RE.test(nm)) {
            const inner = await fetchCategories(c._idRow); // 容器分区：子分类才是角色
            for (const k of inner) addRole((k && k._sName) || "", (k && k._sUrl) || "");
            await new Promise((r) => setTimeout(r, 350));
          } else {
            addRole(nm, (c && c._sUrl) || "");
          }
        }
      } catch (_) { /* 单个分类请求失败，继续处理其他分类 */ }
      await new Promise((r) => setTimeout(r, 350));
    }
  } catch (_) { /* fetchGameInfo 失败，跳过 API 获取 */ }
  // 4) 本地 mapping roles 英文 key 补全（无网址 → url 留空，搜索时回退关键词）
  try {
    const map = cfg.readGameMapping(gameName);
    for (const en of Object.keys((map && map.roles) || {})) addRole(en, "");
  } catch (_) { /* mapping 文件读取失败，跳过本地补全 */ }
  const list = [...roles.entries()].map(([name, url]) => ({ name, url })).sort((a, b) => a.name.localeCompare(b.name, "en"));
  charCache.set(gameKey, { at: now, chars: list });
  saveRoleCache(gameKey, { gameId, characters: list, at: now });
  return list;
}

// ---------- 游戏信息 + 根分类（仓库）（2026-08-26）----------
// Game/<id>/ProfilePage 的 _aModRootCategories = 香蕉网根分类（仓库），如 Skins/UI/Objects…
// 缓存 10 分钟
const gameInfoCache = new Map(); // gameId -> { at, info }
const GAME_INFO_CACHE_MS = 10 * 60 * 1000;

async function fetchGameInfo(gameId) {
  if (!gameId) return null;
  const now = Date.now();
  const hit = gameInfoCache.get(String(gameId));
  if (hit && now - hit.at < GAME_INFO_CACHE_MS) return hit.info;
  const data = await fetchJson(`https://gamebanana.com/apiv11/Game/${gameId}/ProfilePage`, {}, 1);
  const info = {
    id: gameId,
    name: (data && data._sName) || "",
    roots: ((data && data._aModRootCategories) || []).map((r) => ({
      id: r._idRow,
      name: r._sName || "",
      itemCount: r._nItemCount || 0,
      categoryCount: r._nCategoryCount || 0
    }))
  };
  gameInfoCache.set(String(gameId), { at: now, info });
  return info;
}

// ---------- 搜游戏（2026-10-08）----------
// 按游戏名搜香蕉网游戏，返回 id 候选（设置页「搜索游戏」用）。
// 端点实测：apiv11/Util/Search/Results?_sModelName=Game&_sSearchString=<q>
//   → _idRow / _sName / _sProfileUrl / _sAbbreviation（注意：**不含条目数**）
async function searchGames(keyword, perpage = 10) {
  const q = String(keyword || "").trim();
  if (!q) return [];
  const url =
    "https://gamebanana.com/apiv11/Util/Search/Results?_sModelName=Game&_sOrder=best_match" +
    `&_sSearchString=${encodeURIComponent(q)}&_nPerpage=${Math.max(1, Math.min(50, Number(perpage) || 10))}`;
  const data = await fetchJson(url, {}, 2);
  const rec = (data && data._aRecords) || [];
  return rec
    .map((r) => ({
      id: Number(r._idRow) || 0,
      name: r._sName || "",
      abbr: r._sAbbreviation || "",
      profileUrl: r._sProfileUrl || (r._idRow ? "https://gamebanana.com/games/" + r._idRow : "")
    }))
    .filter((x) => x.id && x.name);
}

// 取某角色的分类网址（优先用角色缓存里的 _sUrl；旧数据回退到「角色名 → catId」映射）
async function fetchRoleUrl(gameId, gameName, roleName) {
  const want = String(roleName || "").trim();
  if (!want) return "";
  try {
    const list = await fetchGameCharacterList(gameId, gameName, false);
    const hit = list.find((x) => x.name === want);
    if (hit && hit.url) return hit.url;
  } catch (_) { /* 取列表失败：回退到 catId 映射 */ }
  try {
    const catIds = await fetchRoleCatIds(gameId);
    const id = catIds && catIds[want];
    if (id) return "https://gamebanana.com/mods/cats/" + id;
  } catch (_) { /* 无映射 */ }
  return "";
}

module.exports = {
  API_BASE,
  fetchJson,
  fetchJsonHeaders,
  extractModId,
  parseProfile,
  resolveMod,
  isNsfwRecord,
  processPageRecords,
  fetchOnePage,
  searchGameBananaMods,
  fetchModsByCategory,
  fetchRoleCatIds,
  normalizeKeyword,
  fetchGameCharacterList,
  fetchGameInfo,
  fetchCategories,
  catIdFromUrl,
  searchGames,
  fetchRoleUrl,
  normRoleEntries,
  PAGE_SIZE
};
