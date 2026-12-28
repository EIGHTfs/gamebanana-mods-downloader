// ============================================================
// GameBanana Mod Downloader - 下载功能（完全重写，旧代码仅供参考）
//
// 用户定义的下载流程（严格按四步，旧项目整理功能全部移除）：
//   第一步（生成 HTML）：
//     输入：香蕉网 mod 地址（https://gamebanana.com/mods/704164 或 704164 均可）
//     根据网页（GameBanana ProfilePage API）生成 HTML 文件，记录：
//       - 标题/作者/游戏/分类（分类 = category / superCategory）
//       - 文件列表（压缩包 md5、大小）、图片名（图片名本身就是 md5）、gif
//     同时算出下载路径 = gamebanana.com.json 中该游戏 downloadPath 根目录
//       + 仓库层（Characters→角色 / Weapons→武器 / Skins→空，per-game mapping 优先）
//       + 角色层（Sandrone → Sandrone – 桑多涅，英文 – 中文）
//       + [作者] mod名
//   第二步（查重归位）：
//     在整个游戏根目录范围搜索压缩包名、图片名；若存在于其他文件夹
//     → 直接 mv 该文件夹为计算出的完整下载路径（文件夹内全部文件完整保留），
//       并将 HTML 存于此文件夹（原有 HTML 则覆盖）
//   第三步（整理阶段）：
//     通过 HTML 检查文件完整性：
//       - 同名 .GameBanana.part 处理：主文件+part 都存在 → 删 part；
//         仅 part 存在 → 未下载完，支持断点续传
//       - 图片/文件按 GameBanana 原名落盘不重命名；finalizeHtmls 阶段补算内容 hash 供反查
//   第四步（正式下载）：
//     按 HTML 文件列表下载缺失文件（并发、.part+Range 断点续传、失败重试）；
//     不改原始文件名，除非含 Windows/Linux 非法字符 → 用空格替换
// ============================================================
"use strict";
const { PREFIX } = require("../../config/prefix.ts");
const PART_SUFFIX = "." + PREFIX + ".part";

const fs = require("fs");
const fsp = fs.promises;
const path = require("path");

/** 异步 existsSync 等价物：不存在返回 false，与同步版语义一致（含权限错误） */
async function exists(p) {
  try { await fsp.access(p); return true; } catch (_) { return false; }
}
const crypto = require("crypto");
const https = require("https");
const http = require("http");

const cfg = require("../../config");
const GameBananaApi = require("../games/GameBananaApi");
const mapping = require("../games/mapping");
const organize = require("./organize");
const { INDEX_TAG_ID, buildIndexBlock, parseIndexObj, readIndexObj } = require("../hashindex/index-html");
const { escapeHtml } = require("../../shared/infra/html-utils.js");
const hashIndex = require("../hashindex/hash-index");

// 2026-08-26 性能优化（实测 images.gamebanana.com 首连接 28-30s，keep-alive 复用后 0.7s）：
//   下载连接池——并发下载图片/文件时复用 TCP/TLS 连接，避免每文件吃一次慢首连接
const KEEP_ALIVE_MS = 60000;
const HTTPS_AGENT = new https.Agent({ keepAlive: true, keepAliveMsecs: KEEP_ALIVE_MS, maxSockets: 64, maxFreeSockets: 32 });
const HTTP_AGENT = new http.Agent({ keepAlive: true, keepAliveMsecs: KEEP_ALIVE_MS, maxSockets: 64, maxFreeSockets: 32 });

const jsonDir = require("../../shared/store/json-dir"); // 统一引用共享实现（B2 合并：lib 版已并入共享模块）
const TASK_FILE = jsonDir.migrateRuntimeJson("download_task.json"); //userdata-manifest.json file json/download_task.json 下载任务列表
// 2026-10-11 落盘优化：任务落盘走独立存储层（越界键清理 + 快照净化 + 原子写 + 合并写），可单测
const taskStore = require("./download-task-store");
const MAX_RETRY = 3;
const RETRY_DELAY_MS = 1500;

// ---------- 工具 ----------
function fileMd5(filePath) {
  return new Promise((resolve) => {
    try {
      const hash = crypto.createHash("md5");
      const stream = fs.createReadStream(filePath);
      // 2026-10-11：IO 归因——按实际读到的分块字节自报（谁在读一目了然）
      stream.on("data", (c) => { hash.update(c); try { hashIo(c.length); } catch (_) {} });
      stream.on("end", () => resolve(hash.digest("hex")));
      stream.on("error", () => resolve(""));
    } catch (_) { resolve(""); /* 文件不存在或读取失败，返回空字符串 */ }
  });
}

// 2026-10-12：IO 归因从「按 label」细化到「**按调用点**」。
//   站点在创建时固定下来（显式传入，不依赖抓栈），之后每次调用只做一次 Map 累加 —— 热路径零开销。
//   ⚠️ 原来这里用的是 `ioMonitor.count(...)` 但**从未 require** ⇒ 三处计数全被 try/catch 静默吞掉
//   （这就是 [io] 归因里始终看不到 hash / download-write 的原因）。此处补上 require 并改用 meter。
const ioMonitor = require("../browse/io-monitor");
const hashIo = ioMonitor.meter("hash", "downloader.js:fileMd5(stream/readFileSync)");
const downloadWriteIo = ioMonitor.meter("download-write", "downloader.js:finalizeDownload");

function fileMd5Sync(filePath) {
  try {
    const buf = fs.readFileSync(filePath);
    try { hashIo(buf.length); } catch (_) {}
    return crypto.createHash("md5").update(buf).digest("hex");
  } catch (_) { return ""; /* 文件不存在或读取失败，返回空字符串 */ }
}

function fmtSize(bytes) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0, n = bytes;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return n.toFixed(1) + " " + units[i];
}

// localGifName：HEAD 取不到大小时的兜底命名（主决策原名_大小MB，见 gifs 构建）。
//   前缀取 URL 路径最后一级目录段（postimg 每图一目录），否则 URL md5 前 8 位。
function localGifName(url, file) {
  let prefix = "";
  if (url) {
    try {
      const u = new URL(url);
      const segs = u.pathname.split("/").filter(Boolean);
      const dir = segs.length > 1 ? segs[segs.length - 2] : "";
      if (dir && !/[/\\:*?"<>|]/.test(dir) && dir.length <= 40) prefix = dir;
    } catch (_) {}
    if (!prefix) prefix = crypto.createHash("md5").update(String(url)).digest("hex").slice(0, 8);
  }
  return prefix ? prefix + "_" + file : file;
}

// 2026-08-30：gif 下载前先 HEAD 获取文件大小（Content-Length），
//   本地名 = 原名_大小MB(≥2位小数)（同名不同 URL 不覆盖）。失败返回 0（调用方兜底）
function httpHeadContentLength(url, timeoutMs) {
  return new Promise((resolve) => {
    let u;
    try { u = new URL(url); } catch (_) { return resolve(0); /* URL 格式错误，返回 0 */ }
    const mod = u.protocol === "https:" ? https : http;
    const req = mod.request(u, {
      method: "HEAD",
      timeout: timeoutMs || 12000,
      agent: u.protocol === "https:" ? HTTPS_AGENT : HTTP_AGENT
    }, (res) => {
      const len = parseInt(res.headers["content-length"] || "0", 10);
      res.resume();
      resolve(isFinite(len) && len > 0 ? len : 0);
    });
    req.on("timeout", () => { try { req.destroy(); } catch (_) { /* 请求已超时，destroy 可能失败 */ } resolve(0); });
    req.on("error", () => resolve(0));
    req.end();
  });
}

// gif 本地保存名：size>0 → 原名_大小MB（同名不同大小不覆盖）；HEAD 失败（size=0）→ localGifName 前缀兜底
function gifLocalName(safe, size, url) {
  const ext = path.extname(safe) || ".gif";
  const base = safe.slice(0, -ext.length) || "gif";
  return size > 0 ? `${base}_${(size / 1048576).toFixed(2)}MB${ext}` : localGifName(url, safe);
}

// 2026-08-30：一个 part 文件只需要一个线程修改（避免同名文件并发写互相覆盖）
const partLocks = new Map(); // partPath -> Promise（前序任务完成信号）
function withPartLock(partPath, fn) {
  const prev = partLocks.get(partPath) || Promise.resolve();
  const cur = prev.then(() => fn());
  partLocks.set(partPath, cur.catch(() => {})); // 存吞错后的完成信号，供下一个等待
  return cur;
}

function fmtDate(ts) {
  if (!ts) return "-";
  const d = new Date(ts * 1000);
  return isNaN(d.getTime()) ? "-" : d.toLocaleDateString("zh-CN");
}

function isImageExt(name) {
  return /\.(jpg|jpeg|png|webp|bmp)$/i.test(String(name || ""));
}

// ---------- HTML 索引块（机器可读，供 2/3/4 步复用）----------
// INDEX_TAG_ID / buildIndexBlock / parseIndexObj / readIndexObj 抽到 lib/index-html.js（P2 去重）

// ---------- 第一步：生成 HTML ----------
// 可见部分按的结构：
//   <h1>mod名</h1>
//   <p class="meta">作者 / 游戏 / 分类 / 版本 / 时间 / 原链接 / 下载路径</p>
//   + 文件列表（文件名/大小/MD5）+ 图片 + 描述（gif 外链替换为本地重命名名 localFile）
// 2026-10-11 修复：状态列原来读 `f.exists` —— 而 `f` 来自 GameBanana 索引（obj.files[]），**从来没有 exists 字段**
//   ⇒ 该列恒为空（HTML 文件表格"状态"没有数据来源）。
//   改为接真实数据源：文件是否已落在本 mod 的下载目录下。
//   ⚠️ obj.dir 是**相对**路径（相对 target.root，仅供展示），直接给 fs 用会按进程 CWD 解析 ⇒ 全部误判；
//      故由调用方传入绝对目录 absDir（writeIndexHtml 本来就拿到绝对 modDir）；拿不到时如实显示 "-"。
// @param {object} obj 索引对象
// @param {string} [absDir] 该 mod 的绝对目录（判定文件是否已下载用）
function buildHtmlContent(obj, absDir) {
  const cat = [obj.category, obj.superCategory].filter(Boolean).join(" / ");
  const baseDir = absDir || (path.isAbsolute(String(obj.dir || "")) ? obj.dir : "");
  const filesHtml = (obj.files || [])
    .map((f) => {
      let exists = f.exists;
      if (exists === undefined && baseDir) {
        try { exists = fs.existsSync(path.join(String(baseDir), String(f.file || ""))); } catch (_) { exists = false; }
      }
      const statusTxt = exists === undefined ? "-" : (exists ? "已下载" : "未下载");
      return `<tr><td>${escapeHtml(f.file)}</td><td>${fmtSize(f.size)}</td><td><code>${escapeHtml(f.GameBananaMd5 || f.hash || "-")}</code></td><td>${statusTxt}</td></tr>`;
    })
    .join("");
  const imagesHtml = (obj.images || [])
    .map((img) => `<a href="${escapeHtml(img.file)}" target="_blank"><img src="${escapeHtml(img.file)}" loading="lazy" class="thumb" alt="preview"></a>`)
    .join("");
  let descText = obj.text || "<p>（无描述）</p>";
  if (obj.gifs && obj.gifs.length) {
    obj.gifs.forEach((g, i) => {
      // gif 描述外链替换为本地重命名名 localFile（原名_大小MB；HEAD 失败则前缀兜底）
      const localName = g.localFile || g.file || `gif_${String(i + 1).padStart(3, "0")}.gif`;
      if (g.url) descText = String(descText).split(g.url).join(localName);
    });
  }
  // 2026-10-12 修复：**图片**外链同样要本地化（原来只处理了 gif）。
  //   现象：描述里常直接嵌 GameBanana 的 files.gamebanana.com 图片，而同一张图已下载到本目录
  //   （网格区就是按本地名引用的）⇒ 不替换就出现「本地有图、描述里却指向外链」，
  //   断网或 GameBanana 清理该图后描述区的图显示不出来（实测：某 mod 描述区 2 张图仍是外链，本地有同名文件）。
  //   两种匹配都做：① 索引里有 im.url 时精确替换；② 兜底按「URL 以本地文件名结尾」匹配替换
  //   （GameBanana 图片外链形如 …/img/ss/mods/<文件名>，覆盖 im.url 缺失的情况）。
  if (obj.images && obj.images.length) {
    obj.images.forEach((im) => {
      const localName = String(im.file || im.GameBananaFile || "");
      if (!localName) return;
      if (im.url) descText = String(descText).split(im.url).join(localName);
      const safe = localName.replace(/[.*+?^${}()|[\]\\]/g, (ch) => "\\" + ch);
      descText = String(descText).replace(
        new RegExp("https?://[^\"'\\s<>]*/" + safe + "(?=[\"'\\s<>]|$)", "g"), localName);
    });
  }
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(obj.name || "")} - ${escapeHtml(obj.author || "")}</title>
<style>
  body{font:14px/1.6 system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;max-width:960px;margin:0 auto;padding:24px;color:#222;background:#fafafa}
  h1{font-size:24px;margin:0 0 4px}
  .meta{color:#666;margin:0 0 16px}
  .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:8px;margin:16px 0}
  .thumb{width:100%;border-radius:6px;border:1px solid #ddd}
  table{width:100%;border-collapse:collapse;margin:16px 0;background:#fff}
  th,td{border:1px solid #ddd;padding:6px 8px;text-align:left;font-size:13px;word-break:break-all}
  th{background:#f0f0f0}
  code{color:#0a58ca;font-size:11px}
  .desc{background:#fff;border:1px solid #eee;border-radius:8px;padding:16px;margin:16px 0}
  .desc img{max-width:100%}
  h2{font-size:18px;border-bottom:2px solid #eee;padding-bottom:4px;margin-top:24px}
</style>
</head>
<body>
  <h1>${escapeHtml(obj.name || "")}</h1>
  <p class="meta">
    作者：<strong>${escapeHtml(obj.author || "")}</strong><br>
    游戏：${escapeHtml(obj.game || "")}　分类：${escapeHtml(cat || "-")}<br>
    版本：${escapeHtml(obj.version || "-")}<br>
    提交时间：${fmtDate(obj.dateAdded)}　最后更新：${fmtDate(obj.dateModified)}<br>
    原链接：<a href="${escapeHtml(obj.url || "")}">${escapeHtml(obj.url || "")}</a><br>
    下载路径：${escapeHtml(obj.dir || "-")}
  </p>

  <h2>文件列表（${(obj.files || []).length}）</h2>
  <table>
    <tr><th>文件名</th><th>大小</th><th>MD5</th><th>状态</th></tr>
    ${filesHtml || "<tr><td colspan='4'>（无文件）</td></tr>"}
  </table>

  <h2>图片（${(obj.images || []).length}）</h2>
  <div class="grid">${imagesHtml || "<p>（无预览图）</p>"}</div>

  <h2>描述</h2>
  <div class="desc">${descText}</div>

  ${buildIndexBlock(obj)}
</body>
</html>`;
}

function writeIndexHtml(modDir, obj) {
  fs.mkdirSync(modDir, { recursive: true });
  // 传绝对 modDir：HTML 里文件状态列要按真实磁盘存在性判定（obj.dir 是相对路径，不能给 fs 用）
  fs.writeFileSync(path.join(modDir, "description.html"), buildHtmlContent(obj, modDir), "utf8");
}

// ---------- 第一步：解析 + 算路径 + 生成 HTML ----------
/** 字符串字段的空值兜底（HTML 索引里统一记空串，不写 undefined） */
function strOf(v) {
  return v || "";
}

/** 旧 HTML 文件记录 → 新记录（标 legacy，保留可寻回信息） */
function toLegacyHtmlFile(oldF) {
  return {
    file: oldF.file, url: oldF.url || "", size: oldF.size || 0, GameBananaMd5: oldF.GameBananaMd5 || "",
    description: oldF.description || "", hash: oldF.hash || "", legacy: true
  };
}

/**
 * 旧 HTML 的文件记录 → 只保留「有下载地址」的（url 非空）。
 *   2026-08-30：纯本地、已失去记录的旧文件不再写进新 HTML（文件本身不移动不删除）。
 */
function legacyHtmlFiles(existing) {
  const out = [];
  const seen = new Set();
  for (const oldF of (existing && existing.files) || []) {
    if (!oldF || !oldF.file || !oldF.url) continue;
    const key = String(oldF.file).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(toLegacyHtmlFile(oldF));
  }
  return out;
}

/** 网上新文件记录并入：同名更新（保留旧 hash）、新名追加 */
function mergeNewHtmlFiles(merged, mod) {
  for (const f of mod.files || []) {
    const name = mapping.sanitizeName(f.file);
    const key = String(name).toLowerCase();
    const idx = merged.findIndex((x) => String(x.file).toLowerCase() === key);
    const next = {
      file: name, url: f.url || "", size: f.size || 0,
      GameBananaMd5: String(f.md5 || "").toLowerCase(), description: f.description || "",
      hash: idx >= 0 ? (merged[idx].hash || "") : ""
    };
    if (idx >= 0) merged[idx] = next; else merged.push(next);
  }
  return merged;
}

/**
 * 合并 HTML 文件记录：旧记录（保留可寻回）+ 网上新记录（追加/更新，不直接覆盖）。
 *   为什么要合并：作者删掉的文件若直接从 HTML 抹掉，本地那份就再也对不上号了。
 */
function mergeHtmlFiles(existing, mod) {
  return mergeNewHtmlFiles(legacyHtmlFiles(existing), mod);
}

/** 图片在 HTML 里的文件名：优先 img.file，否则取 URL 的 basename（去掉 query） */
function htmlImageName(img) {
  if (img && img.file) return mapping.sanitizeName(img.file);
  const fromUrl = (img && img.url) ? path.basename(String(img.url).split("?")[0]) : "";
  return mapping.sanitizeName(fromUrl);
}

/**
 * 合并 HTML 图片记录：GameBananaFile 保留 GameBanana 原始名（供旧记录匹配，file 可能被整理改名成 md5）；
 *   hash 从旧记录继承（重下时据此判断「内容已在库」跳过/垃圾桶找回）。
 */
function mergeHtmlImages(existing, mod) {
  return (mod.images || []).map((img) => {
    const name = htmlImageName(img);
    const old = (existing && existing.images || []).find((x) => x && (x.file === name || x.GameBananaFile === name));
    return { file: name, GameBananaFile: name, url: img.url || "", hash: (old && old.hash) || "" };
  });
}

/**
 * 构建 gif 记录：HEAD 取大小 ⇒ localFile = 原名_大小MB（同 mod 内唯一，同名不同 URL 不覆盖）；
 *   HEAD 失败回退 localGifName 前缀。file 保留 GameBanana 原名（如 dlni606-ad685320.gif）供按原名跳过/找回，
 *   原名缺失或非法时才回退序列名 gif_N.gif（通用名会破坏反查，仅兜底）。
 */
async function buildHtmlGifs(mod) {
  const out = [];
  for (const g of (mod.gifs || [])) {
    const raw = String((g && g.file) || "").trim();
    const safe = raw && !/[/\\:*?"<>|]/.test(raw) ? raw : `gif_${out.length + 1}` + ".gif";
    const url = (g && g.url) || "";
    const size = await httpHeadContentLength(url);
    out.push({ file: safe, localFile: gifLocalName(safe, size, url), url, size });
  }
  return out;
}

async function genIndexHtml(url) {
  const mod = await GameBananaApi.resolveMod(url);
  const target = mapping.buildTargetDir(mod); // 算下载路径（含映射）
  const existing = readIndexObj(target.dir) || null; // 旧 HTML 索引（合并图片 hash 用）
  const obj = {
    schema: 1,
    modId: strOf(mod.modId),
    name: strOf(mod.name),
    url: strOf(mod.profileUrl),
    author: strOf(mod.author),
    game: strOf(mod.game),
    category: strOf(mod.category),
    superCategory: strOf(mod.superCategory),
    warehouse: strOf(target.warehouse),
    item: strOf(target.item),
    // 2026-08-31：HTML 只记录相对路径（相对游戏根），完整路径由
    //   重建索引时按 HTML 所在相对位置实时计算替换——手动移动文件夹后重建可纠正
    dir: target.root ? (path.relative(target.root, target.dir) || "") : strOf(target.dir),
    version: strOf(mod.version),
    dateAdded: mod.dateAdded,
    dateModified: mod.dateModified,
    text: strOf(mod.text),
    files: mergeHtmlFiles(existing, mod),
    images: mergeHtmlImages(existing, mod),
    gifs: await buildHtmlGifs(mod),
    history: []
  };
  return { mod, target, obj };
}

// ---------- 第二步：查重归位 ----------
// 在整个游戏根目录范围搜索「压缩包名、图片名」；存在于其他文件夹
// → 直接 mv 该文件夹为计算出的完整下载路径（文件夹内全部文件完整保留），HTML 存入
// 规则：「找到文件路径不对的已下载文件，正式下载时跳过这些文件」
// 候选文件夹判定：
//   · 排除隐藏/.trash/根目录本身
//   · 排除仓库层目录（名字是已知仓库名：角色/光锥/武器/UI/NPC/Objects/.Mods 等）——不能整体移动仓库
//   · 含子目录的候选只接受「[作者] mod名」或「mod名」文件夹（避免移动装有多 mod 的容器目录）
//   · 优先级：含压缩包 > 含图片；文件夹名是 [作者] mod名 > mod名 > 其他
// 2026-08-26 优化（问题：大批量「一直准备中」）：原来每个 mod 都整根遍历一次找同名文件，
//   140 个 mod 就要遍历 140 次 → 改为每游戏根建一次「文件名 → 目录」索引缓存（惰性 + 5 分钟 TTL，
//   每次任务开始清空重建），之后每个 mod 的查重 O(1) 查索引，批次内只遍历一次根
let rootNameIndexCache = new Map(); // root -> { at, files: Map<lowername, dir> }

function buildRootNameIndex(root) {
  const files = new Map(); // lowername -> [dir, ...]（2026-08-26：同名文件可能散落在多个旧目录，记数组）
  const stack = [root];
  // 2026-08-26 修复（实测根因）：原来跳过所有 "." 开头目录 → .装备/.武器/.女武神 等隐藏
  //   「其他区」里的文件对第二步不可见 → 旧副本找不到 → 重复下载。
  //   现在只跳过 垃圾桶/git/@eaDir，.仓库名 等其他区正常索引（还能顺带实现"从垃圾桶找回整夹"）
  const skipDirs = new Set([".trash", ".git", "@eaDir", ".DS_Store"]);
  while (stack.length) {
    const dir = stack.pop();
    let ents = [];
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { continue; }
    for (const e of ents) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (skipDirs.has(e.name)) continue;
        stack.push(p);
      } else if (e.isFile() && !e.name.startsWith(".")) {
        const key = String(e.name).toLowerCase();
        if (!files.has(key)) files.set(key, []);
        const arr = files.get(key);
        if (!arr.includes(dir)) arr.push(dir);
      }
    }
  }
  return files;
}

function rootNameIndex(root) {
  const now = Date.now();
  const cached = rootNameIndexCache.get(root);
  if (cached && now - cached.at < 5 * 60 * 1000) return cached.files;
  const files = buildRootNameIndex(root);
  rootNameIndexCache.set(root, { at: now, files });
  return files;
}

function clearRootNameIndex() {
  rootNameIndexCache.clear();
}

// 2026-08-26 用户澄清算法：「按文件名搜索所有根目录文件列表的文件名，然后移动所有旧目录
//   （判定旧目录不是裸仓库目录）」——即：全根文件名索引反查 → 每个匹配文件的所在目录都是
//   「旧目录」→ 只要不是裸仓库目录（角色/装备/武器/UI/其他/.Mods 等分类层），全部移动/合并到
//   计算路径（不再只挑一个候选）。含子目录的容器目录（如角色目录）仍只认 [作者] mod名/mod名，
//   避免把装多个 mod 的容器整体搬走。
// 返回排序后的候选目录数组（含压缩包优先、[作者]mod/mod名优先）
function findExistingDir(root, finalDir, mod, wantFiles) {
  if (!root || !fs.existsSync(root)) return [];
  if (!wantFiles || !Object.keys(wantFiles).length) return [];
  const normDir = path.resolve(finalDir);

  // 已知仓库名（映射值 + 原始 key + 特殊目录）：这些目录是分类层（裸仓库目录），不能整体移动
  const game = (mod && mod.game) || "";
  const knownWh = new Set();
  try {
    const gameMap = cfg.readGameMapping(game);
    const wm = (gameMap && gameMap.warehouses) || {};
    for (const [k, v] of Object.entries(wm)) {
      knownWh.add(String(k).toLowerCase().trim());
      knownWh.add(String(v).toLowerCase().trim());
    }
  } catch (_) {}
  for (const [k, v] of Object.entries(cfg.CODE_WAREHOUSE_DEFAULTS)) {
    knownWh.add(String(k).toLowerCase().trim());
    knownWh.add(String(v).toLowerCase().trim());
  }
  knownWh.add(".mods");

  const bareName = String((mod && mod.name) || "").trim();
  const authoredName = "[" + String((mod && mod.author) || "?") + "] " + bareName;
  const isContainerName = (bn) => bn === authoredName || bn === bareName;

  // 用缓存索引（全根文件名列表）按文件名直接定位所在目录（O(1)）；同名文件可能散落在多个旧目录 → 全记
  const idx = rootNameIndex(root);
  const byDir = new Map(); // dir -> { score, files }
  for (const [name, w] of Object.entries(wantFiles)) {
    for (const dir of idx.get(name) || []) {
      if (!dir || !fs.existsSync(dir)) continue;
      if (path.resolve(dir) === normDir) continue;
      if (!byDir.has(dir)) byDir.set(dir, { score: 0, files: [] });
      const g = byDir.get(dir);
      g.score += w.kind === "archive" ? 100 : 1;
      g.files.push(name);
    }
  }

  const dirs = [];
  // 2026-08-26 用户规则：裸仓库目录（角色/装备等分类层）里的匹配文件移动文件本身
  const warehouseFiles = []; // { dir(裸仓库), files:[...], deleteHtml: true }
  // 2026-08-26 用户规则（新增）：直接移动文件夹前先检查文件夹名是不是当前 mod 名
  //   （[作者] mod名 / mod名）——文件夹名不是 mod 名的（可能是别的 mod 的正确目录，
  //   只是里面混入了本 mod 的文件，如 [Maquian] MAVUIKA-PRIME-SUPER-HEAVY 里混了 Sandrone 文件）
  //   → 不整夹移动，只移动匹配的文件本身（不动别人的目录、不删其 HTML）
  const moveFilesOnly = []; // { dir, files:[...], relDir, deleteHtml: bool }
  for (const [dir, g] of byDir) {
    const bn = path.basename(dir);
    if (knownWh.has(String(bn).toLowerCase().trim())) {
      warehouseFiles.push({ dir, files: g.files, relDir: path.relative(root, dir), deleteHtml: true });
      continue; // 裸仓库目录不整体移动（匹配文件由调用方移动文件本身 + 删仓库根 HTML）
    }
    // 2026-08-26 用户规则：整夹移动前先检查文件夹名是不是当前 mod 名
    if (!isContainerName(bn)) {
      moveFilesOnly.push({ dir, files: g.files, relDir: path.relative(root, dir), deleteHtml: false });
      continue; // 非 mod 名目录（可能是别的 mod 的正确目录）→ 只移动匹配文件本身
    }
    dirs.push({ dir, score: g.score, files: g.files, bn, relDir: path.relative(root, dir) });
  }
  // 排序：含压缩包多优先 → 名字是 [作者]mod/mod名 优先 → 浅优先
  dirs.sort((a, b) =>
    (b.score - a.score) ||
    ((isContainerName(b.bn) ? 1 : 0) - (isContainerName(a.bn) ? 1 : 0)) ||
    (a.relDir.split(path.sep).length - b.relDir.split(path.sep).length)
  );
  return { dirs, warehouseFiles, moveFilesOnly };
}

// 执行移动：mv 源文件夹 → 目标完整下载路径；目标已存在则合并（不覆盖，不丢文件）
// 2026-08-26：残留全重复的旧目录 → 游戏根 .trash（trashRoot 参数；缺省回退 dirname/.trash）
function moveDirTo(src, dst, trashRoot) {
  if (!src || !dst || path.resolve(src) === path.resolve(dst)) return { moved: false, reason: "same" };
  if (!fs.existsSync(src)) return { moved: false, reason: "missing" };
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  if (!fs.existsSync(dst)) {
    try {
      fs.renameSync(src, dst);
      return { moved: true, files: [] };
    } catch (_) {
      // 跨卷/失败 → 逐文件复制再删源
    }
  }
  // 目标已存在或 rename 失败：合并（目标已有文件保留，不覆盖）
  const movedFiles = [];
  try {
    for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
      const s2 = path.join(src, ent.name);
      const d2 = path.join(dst, ent.name);
      if (fs.existsSync(d2)) continue; // 目标已有 → 保留
      try { fs.renameSync(s2, d2); movedFiles.push(ent.name); } catch (_) {}
    }
    const rest = fs.readdirSync(src).filter((n) => n !== "@eaDir");
    if (rest.length === 0) { try { fs.rmdirSync(src); } catch (_) {} }
    else if (rest.length === 1 && rest[0] === "description.html") {
      // 只剩 HTML 的空壳 → 删除壳
      try { fs.rmSync(path.join(src, "description.html"), { force: true }); fs.rmdirSync(src); } catch (_) {}
    } else {
      // 2026-08-26「移动所有旧目录」：残留（目标已有同名=重复）→ 旧目录整体进游戏根垃圾桶（可恢复）
      // 2026-12-01 修：必须要求 rest 非空。`[].every(...)` 恒为 true，
      //   于是「旧目录已经完全搬空」也被判成「全重复」→ 空目录照样被 rename 进 .trash，
      //   每次整理都留下一个纯空壳的 .trash/<分类>/ 层级（实测 11-29 03:21 星穹 .trash/角色
      //   为 0 文件 / 7 个空目录）。空目录没有任何恢复价值，直接删掉即可。
      const allDup = rest.length > 0 && rest.every((n) => {
        try { return fs.existsSync(path.join(dst, n)) && fs.statSync(path.join(src, n)).size === fs.statSync(path.join(dst, n)).size; } catch (_) { return false; }
      });
      if (rest.length === 0) {
        // 搬空的旧目录：直接移除（含 @eaDir 残留），不进垃圾桶
        try { fs.rmSync(src, { recursive: true, force: true }); } catch (_) {}
      } else if (allDup) {
        const trashDir = trashRoot || path.join(path.dirname(dst), ".trash");
        try {
          fs.mkdirSync(trashDir, { recursive: true });
          // 2026-08-31：垃圾桶保留原始目录结构 —— trashDir/<相对根层级>/<原名>，不拍平
          const tb = path.dirname(trashDir); // trashDir 形如 <根>/.trash → 根
          let t = path.join(trashDir, path.relative(tb, src));
          if (fs.existsSync(t)) t = t + "-" + Date.now();
          fs.mkdirSync(path.dirname(t), { recursive: true });
          fs.renameSync(src, t);
          return { moved: true, files: movedFiles, trashed: t };
        } catch (_) {}
      }
    }
    return { moved: true, files: movedFiles };
  } catch (e) {
    return { moved: false, reason: e.message || String(e) };
  }
}

// ---------- 第三步：整理阶段（通过 HTML 检查文件完整性）----------
// ① .GameBanana.part：主文件+part 都存在 → 删 part；仅 part 存在 → 保留（断点续传）
// 文件名落盘：压缩包/图片按 GameBanana 原名（图片为 _sFile 短名）不重命名；
//   gif 重命名为 原名_大小MB（HEAD 取大小防同名覆盖，见 gifs 构建）。
//   原「图片重命名为内容 md5 去重」已移除——md5 名破坏按原名跳过/找回，也是误移帮凶。
async function integrityCheck(finalDir, obj, root) {
  const report = { partsDeleted: [], imagesRenamed: [], imagesTrashed: [] };
  // ① part 文件
  for (const f of obj.files || []) {
    if (!f || !f.file) continue;
    const full = path.join(finalDir, f.file);
    const part = full + PART_SUFFIX;
    if (fs.existsSync(full) && fs.existsSync(part)) {
      try { fs.unlinkSync(part); report.partsDeleted.push(f.file); } catch (_) {}
    }
    // 仅 part 存在 → 不删（未下载完，第四步断点续传）
  }
  // ② 不重命名图片、不自动清理图片（旧序列图/重复图由手动清理）。
  //    图片按 GameBanana 原名，HTML 记录与磁盘一致，按原名匹配跳过/找回即可。
  return report;
}

// ---------- 第四步：构建下载项（正式下载由消费者执行）----------
// 2026-09-03：「浏览器插件以前可以选择下载内容比如图片，压缩包」
// 对齐旧扩展 buildModDownloadItems 的 if (settings.toggles.files/images)；
//   HTML 第一步仍全量记录（查重/反查不丢），这里才按开关决定要不要入队下载。
//   gif 跟图片走；关掉 images 时预览图和 gif 都不下。
// 2026-09-13（下载优先级）：图片/gif 排在 files 前面 → 消费者按数组顺序取号，
//   图片先下载（预览图/截图快速到位），压缩包后下。
function buildDownloadItems(mod, finalDir, obj) {
  const items = [];
  const toggles = cfg.normalizeDownloadToggles(cfg.readConfig().downloadToggles);
  if (toggles.images) {
  for (const img of obj.images || []) {
    if (!img.url) continue;
    items.push({
      type: "image",
      url: img.url,
      path: path.join(finalDir, img.file),
      displayName: img.file,
      targetDir: finalDir,
      modId: mod.modId, modName: mod.name, modUrl: mod.profileUrl,
      author: mod.author, game: mod.game
    });
  }
  for (const g of obj.gifs || []) {
    if (!g.url) continue;
    // 2026-08-26（实测：kle·Fictional games-Isabella 的 gif 来自 patreon 图床，SA6400 网络不可达
    //   AggregateError 重试必失败）——沿用旧项目经验：不可达图床的 gif 直接标记跳过，不计失败
    const unreachable = /tumblr\.com|tenor\.com|patreonusercontent\.com/i.test(g.url || "");
    items.push({
      type: unreachable ? "skipped" : "image", // gif 走图片下载逻辑
      url: g.url,
      path: path.join(finalDir, g.localFile || g.file),
      displayName: g.localFile || g.file,
      size: (g && g.size) || 0,
      targetDir: finalDir,
      isGif: true,
      skipReason: unreachable ? "gif 源图床不可达（tumblr/tenor/patreon），已跳过" : undefined,
      modId: mod.modId, modName: mod.name, modUrl: mod.profileUrl,
      author: mod.author, game: mod.game
    });
  }
  }
  if (toggles.files) {
  for (const f of obj.files || []) {
    items.push({
      type: "file",
      url: f.url || "",
      path: path.join(finalDir, f.file),
      displayName: f.file,
      GameBananaMd5: f.GameBananaMd5 || "",
      size: f.size || 0,
      targetDir: finalDir,
      modId: mod.modId, modName: mod.name, modUrl: mod.profileUrl,
      author: mod.author, game: mod.game
    });
  }
  }
  return items;
}

// 单 mod 准备（第一步→第二步→第三步），返回 { items, obj, finalDir, report }
// ---- prepareMod 子步骤拆分（原 298 行拆为 5 个子函数）----

/** 第二步：查重归位——搜索旧目录/散落文件，移动到目标路径 */
async function step2FindAndMove(target, mod, obj, finalDir, trashRoot) {
  const wantFiles = {};
  for (const f of obj.files || []) {
    if (f && f.file) wantFiles[String(f.file).toLowerCase()] = { kind: "archive" };
  }
  for (const img of obj.images || []) {
    if (img && img.file) {
      const k = String(img.file).toLowerCase();
      if (!wantFiles[k]) wantFiles[k] = { kind: "image" };
    }
  }
  const found = findExistingDir(target.root, finalDir, mod, wantFiles);
  const foundDirs = (found && found.dirs) || [];
  const warehouseFiles = (found && found.warehouseFiles) || [];
  const moveFilesOnly = (found && found.moveFilesOnly) || [];
  const movedList = [];

  // 2026-11-29 快速路径：mod 改名 / 换分类目录时，直接把旧目录重命名成新路径。
  //   原来的做法是「逐文件搬进新目录 → 旧目录剩下的全是重复 → 整体搬进 .trash」，
  //   对大目录（单库曾达 11.7 GB）要搬几万次 IO，还会留下一份完整的 .trash 副本。
  //   而 findExistingDir 是按文件名反查定位旧目录的，与目录名无关 ——
  //   也就是说「旧目录」和「目标目录」之间只差一个路径，rename 即可，无需搬内容。
  //
  //   只判两个结构条件，不做任何内容检查：不在 HTML 列表里的图片/压缩包
  //   不代表杂物（mod 旧版附件正是这种形态），拿列表当判据会误伤 —— 这个坑刚踩过。
  //   旧目录里若真混了别的 mod 的文件，也是跟着走到新位置（文件仍在），
  //   比搬进 .trash 后无人认领要好。
  if (foundDirs.length === 1 && !(await exists(finalDir))) {
    try {
      await fsp.mkdir(path.dirname(finalDir), { recursive: true });
      // 二次确认：从上面那次 exists 到这里之间可能有并发任务建出了 finalDir。
      //   rename 落到「已存在的空目录」会静默替换掉它（Linux 语义），
      //   落到「已存在的非空目录」才报 ENOTEMPTY。所以必须把窗口压到最小。
      if (!(await exists(finalDir))) {
        const oldPath = foundDirs[0].dir;
        await fsp.rename(oldPath, finalDir);
        // 后验证：确认是「搬过去了」而不是「覆盖掉了什么」——
        //   旧路径必须已消失，新路径必须存在。任一不成立就退回原逻辑。
        if (!(await exists(oldPath)) && (await exists(finalDir))) {
          return { foundDirs: [], warehouseFiles: [], moveFilesOnly: [], movedList: [foundDirs[0].relDir + "(重命名)"] };
        }
      }
    } catch (_) {
      // 跨卷（EXDEV）、目标父目录不可写、目标已存在等 → 落回下面的搬文件逻辑
    }
  }

  if (foundDirs.length) {
    for (const f of foundDirs) {
      const mv = moveDirTo(f.dir, finalDir, trashRoot);
      if (mv.moved) movedList.push(f.relDir + (mv.trashed ? "(重复→trash)" : ""));
      else if (mv.reason === "same") movedList.push(f.relDir + "(已在目标)");
    }
  }
  const moveOnlyAll = [...warehouseFiles, ...moveFilesOnly];
  if (moveOnlyAll.length) {
    // 逐文件搬运改异步：文件数可达数千，同步 IO 会把事件循环整段占满
    for (const w of moveOnlyAll) {
      const srcHasHtml = await exists(path.join(w.dir, "description.html"));
      let ents = [];
      try { ents = await fsp.readdir(w.dir, { withFileTypes: true }); } catch (_) { continue; }
      for (const e of ents) {
        if (!e.isFile() || e.name.startsWith(".")) continue;
        if (!wantFiles[String(e.name).toLowerCase()]) continue;
        if (srcHasHtml) continue;
        const s = path.join(w.dir, e.name);
        const d = path.join(finalDir, e.name);
        if (await exists(d)) {
          try {
            await fsp.mkdir(trashRoot, { recursive: true });
            let tx = path.join(trashRoot, w.relDir || "", e.name);
            if (await exists(tx)) tx = tx + "-" + Date.now();
            await fsp.mkdir(path.dirname(tx), { recursive: true });
            await fsp.rename(s, tx);
            movedList.push(w.relDir + "/" + e.name + "(重复→trash)");
          } catch (_) { /* 移动失败，跳过 */ }
        } else {
          try { await fsp.rename(s, d); movedList.push(w.relDir + "/" + e.name); } catch (_) { /* 移动失败，跳过 */ }
        }
      }
      if (w.deleteHtml) {
        try { const h = path.join(w.dir, "description.html"); if (await exists(h)) { await fsp.unlink(h); console.log("[step2-warehouse-html] 删除仓库根HTML:", h.replace(target.root + "/", "")); } } catch (_) { /* 删除失败，跳过 */ }
      }
    }
  }
  return { foundDirs, warehouseFiles, movedList };
}

/** 第三步后半：垃圾桶找回——从 .trash 找回丢失的文件 */
function step3TrashRestore(target, obj, finalDir, trashRoot) {
  const trashDir = path.join(target.root, ".trash");
  const restored = [];
  if (!fs.existsSync(trashDir)) return restored;
  const trashNames = [];
  const collectTrash = (td, prefix) => {
    let ents = [];
    try { ents = fs.readdirSync(td, { withFileTypes: true }); } catch (_) { return; }
    for (const e of ents) {
      if (e.name.startsWith(".")) continue;
      const full = path.join(td, e.name);
      if (e.isDirectory()) collectTrash(full, prefix + e.name + path.sep);
      else if (e.isFile()) trashNames.push(prefix + e.name);
    }
  };
  collectTrash(trashDir, "");
  const trashSet = new Set(trashNames);
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const coreName = (name) =>
    String(name || "")
      .replace(/\.(zip|rar|7z)$/i, "")
      .replace(/^\d{4}_/, "")
      .replace(/_?[0-9a-f]{4,8}$/i, "")
      .replace(/[_\-\s]+/g, "")
      .toLowerCase();
  const isTrashName = (candidate) => {
    if (!candidate) return false;
    if (trashSet.has(candidate)) return true;
    const candCore = coreName(candidate);
    return trashNames.some((n) => {
      const base = path.basename(String(n));
      const re = new RegExp("^dup-归位-([^\-]+)-" + esc(candidate) + "$");
      if (re.test(base)) return true;
      const re2 = new RegExp("^dup-仓库散落-\d+-" + esc(candidate) + "$");
      if (re2.test(base)) return true;
      if (candCore && coreName(base) === candCore) return true;
      return false;
    });
  };
  const wantList = [];
  for (const f of obj.files || []) {
    if (f && f.file) wantList.push({ name: f.file, md5s: [f.hash, f.GameBananaMd5].filter(Boolean) });
  }
  for (const im of obj.images || []) {
    if (im && im.file) wantList.push({ name: im.file, md5s: [im.hash].filter(Boolean) });
  }
  for (const w of wantList) {
    const dst = path.join(finalDir, w.name);
    if (fs.existsSync(dst)) continue;
    let done = false;
    if (isTrashName(w.name)) {
      const exact = path.join(trashDir, w.name);
      let srcPick = null;
      if (fs.existsSync(exact)) srcPick = exact;
      else {
        const esc2 = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const hitName = trashNames.find((n) => {
          const base = path.basename(n);
          const re = new RegExp("^dup-归位-([^\-]+)-" + esc2(w.name) + "$");
          const re2 = new RegExp("^dup-仓库散落-\d+-" + esc2(w.name) + "$");
          if (re.test(base) || re2.test(base)) return true;
          if (coreName(base) && coreName(base) === coreName(w.name)) return true;
          return false;
        });
        if (hitName) srcPick = path.join(trashDir, hitName);
      }
      if (srcPick) {
        try { fs.renameSync(srcPick, dst); restored.push(w.name); done = true; } catch (_) { /* 找回失败 */ }
      }
    }
    if (!done) {
      for (const md5 of w.md5s) {
        const md5lower = String(md5).toLowerCase();
        if (!md5lower) continue;
        if (fs.existsSync(path.join(finalDir, md5lower + path.extname(w.name)))) { done = true; break; }
        const src = path.join(trashDir, md5lower + path.extname(w.name));
        if (fs.existsSync(src)) {
          try { fs.renameSync(src, dst); restored.push(w.name); done = true; break; } catch (_) { /* 找回失败 */ }
        }
      }
    }
  }
  return restored;
}

/** 第四步后半：标记已存在文件（跳过已下载） */
function step4MarkExists(mod, finalDir, obj, items) {
  for (const g of obj.gifs || []) {
    if (!g || !g.localFile || g.localFile === g.file) continue;
    const oldP = path.join(finalDir, g.file);
    const newP = path.join(finalDir, g.localFile);
    if (fs.existsSync(oldP) && !fs.existsSync(newP)) {
      try { fs.renameSync(oldP, newP); console.log("[gif-rename]", g.file, "→", g.localFile); } catch (_) { /* 重命名失败 */ }
    }
  }
  const exists = new Set();
  for (const it of items) {
    try {
      if (!it.path || !fs.existsSync(it.path)) continue;
      const st = fs.statSync(it.path);
      if (st.size <= 0) continue;
      if (it.isGif && it.size > 0 && st.size !== it.size) continue;
      exists.add(it.path);
    } catch (_) { /* stat 失败，跳过 */ }
  }
  const imgHashFileExists = (it) => {
    const im = (obj.images || []).find((x) => x && (x.file === it.displayName || x.GameBananaFile === it.displayName));
    if (!im || !im.hash) return false;
    const md5name = String(im.hash).toLowerCase() + (path.extname(it.displayName) || "");
    return fs.existsSync(path.join(finalDir, md5name));
  };
  for (const it of items) {
    if (exists.has(it.path)) { it._skip = true; it.exists = true; }
    else if (it.type === "image" && !it.isGif && imgHashFileExists(it)) { it._skip = true; it.exists = true; }
  }
}

async function prepareMod(url) {
  const settings = cfg.readConfig();
  const report = { step1: {}, step2: {}, step3: {} };

  // ---- 第一步：生成 HTML + 算下载路径 ----
  const { mod, target, obj } = await genIndexHtml(url);
  const finalDir = target.dir;
  report.step1 = { game: mod.game, warehouse: target.warehouse, item: target.item, dir: finalDir };

  // ---- 第二步：查重归位 ----
  const trashRoot = path.join(target.root, ".trash");
  const { foundDirs, warehouseFiles, movedList } = await step2FindAndMove(target, mod, obj, finalDir, trashRoot);
  report.step2 = { found: [...foundDirs.map((f) => f.relDir), ...warehouseFiles.map((w) => w.relDir)], moved: movedList.length, movedList };
  if (movedList.length) console.log("[step2-mv]", movedList.length, "个旧目录/散落文件 →", (finalDir.split("/Mods/")[1] || finalDir).slice(0, 50));

  // ---- 写入 HTML（第二步规定：HTML 存于该文件夹，原有 HTML 覆盖）----
  fs.mkdirSync(finalDir, { recursive: true });
  const oldObj = readIndexObj(finalDir);
  if (oldObj && oldObj.files) {
    for (const f of obj.files) {
      const old = oldObj.files.find((x) => x && x.file === f.file);
      if (old && old.hash) f.hash = old.hash;
    }
  }
  writeIndexHtml(finalDir, obj);

  // ---- 第三步：整理阶段（part 清理 + 图片/文件 hash 补算）----
  const root = target.root;
  report.step3 = await integrityCheck(finalDir, obj, root);
  if (report.step3.imagesRenamed.length || report.step3.imagesTrashed.length) {
    writeIndexHtml(finalDir, obj);
  }

  // ---- 垃圾桶找回 ----
  const restored = step3TrashRestore(target, obj, finalDir, trashRoot);
  if (restored.length) {
    report.step3.restored = restored;
    console.log("[trash-restore]", (finalDir.split("/Mods/")[1] || finalDir).slice(0, 40), "←", restored.length, "个文件");
  }

  // ---- 自动整理（不在 HTML 文件列表的文件 → 移入垃圾桶）----
  try {
    let relDir = "";
    try { relDir = path.relative(target.root, finalDir); } catch (_) { /* 相对路径计算失败 */ }
    const org = organize.organizeDir(finalDir, trashRoot, mod.modId, relDir);
    if (org.kept && org.kept.length) {
      let htmlChanged = false;
      const diskObj = readIndexObj(finalDir) || obj;
      for (const k of org.kept) {
        const base = k.endsWith(PART_SUFFIX) ? k.slice(0, -PART_SUFFIX.length) : k;
        const lower = String(base).toLowerCase();
        const inFiles = (diskObj.files || []).some((x) => x && String(x.file).toLowerCase() === lower);
        const inImgs = (diskObj.images || []).some((x) => x && (String(x.file || "").toLowerCase() === lower || String(x.GameBananaFile || "").toLowerCase() === lower));
        const inGifs = (diskObj.gifs || []).some((x) => x && (String(x.file || "").toLowerCase() === lower || String(x.localFile || "").toLowerCase() === lower));
        if (!inFiles && !inImgs && !inGifs) {
          let st = null;
          try { st = fs.statSync(path.join(finalDir, base)); } catch (_) { /* 文件不存在 */ }
          if (/.(zip|rar|7z|tar|gz)$/i.test(base)) {
            diskObj.files = diskObj.files || [];
            diskObj.files.push({ file: base, url: "", size: st ? st.size : 0, GameBananaMd5: "", hash: "", description: "旧版本文件（GameBanana 已下架，本地保留）", legacy: true });
            htmlChanged = true;
          } else if (isImageExt(base)) {
            diskObj.images = diskObj.images || [];
            diskObj.images.push({ file: base, GameBananaFile: base, url: "", hash: "" });
            htmlChanged = true;
          }
        }
      }
      if (htmlChanged) writeIndexHtml(finalDir, diskObj);
      console.log("[auto-organize-keep]", (finalDir.split("/Mods/")[1] || finalDir).slice(0, 50), "→ 保留旧版本", org.kept.length, "个（已追加 HTML 记录）");
    }
    if (org.moved && org.moved.length) {
      report.step3.autoOrganized = org.moved;
      console.log("[auto-organize]", (finalDir.split("/Mods/")[1] || finalDir).slice(0, 50), "→ 移出", org.moved.length, "个外部文件");
    }
  } catch (_) { /* organizeDir 失败，静默跳过 */ }

  // ---- 第四步：构建下载项（标记已存在）----
  const items = buildDownloadItems(mod, finalDir, obj);
  step4MarkExists(mod, finalDir, obj, items);
  return { mod, obj, finalDir, items, report };
}

// ---------- 下载（断点续传）----------
// ---------- 下载（断点续传）----------
// 停滞检测定时器：网络 received 与磁盘 stat 任一增长即视为下载进行中——
//   ① 网络慢但 data 事件持续 → received 增长（避免原 stat 版写盘缓冲延迟误报）
//   ② 写盘背压导致 pipe pause res、data 事件停摆 → 磁盘 stat 仍在增长（避免纯 received 版误报）
//   两者都连续 15s 无变化才判定停滞；停止/暂停仍 1s 内响应
function startStallWatcher(task, req, tmp, getReceived, isDone) {
  const STALL_TIMEOUT_MS = 15000;
  let lastReceived = getReceived();
  let lastSize = 0;
  try { lastSize = fs.statSync(tmp).size; } catch (_) {}
  let lastChangeAt = Date.now();
  return setInterval(() => {
    if (isDone()) { clearInterval(this); return; }
    if (task && (task.abort || task.pause)) {
      clearInterval(this);
      try { req.destroy(new Error(task.abort ? "已停止" : "已暂停")); } catch (_) {}
      return;
    }
    let curSize = lastSize;
    try { curSize = fs.statSync(tmp).size; } catch (_) {}
    if (getReceived() !== lastReceived || curSize !== lastSize) {
      lastReceived = getReceived();
      lastSize = curSize;
      lastChangeAt = Date.now();
    } else if (Date.now() - lastChangeAt >= STALL_TIMEOUT_MS) {
      clearInterval(this);
      try { req.destroy(new Error("下载停滞（网络与磁盘均无进展且未完成）")); } catch (_) {}
    }
  }, 1000);
}

// 下载完成收尾：空文件/大小不匹配校验 → rename → 返回 size
function finalizeDownload(tmp, destPath, contentLength, resumeOffset) {
  const st = fs.statSync(tmp);
  // 2026-10-11：IO 归因——下载落盘按实际字节自报（见 lib/io-monitor.js）
  try { downloadWriteIo(st.size); } catch (_) {}
  if (st.size === 0) throw new Error("下载后文件为空: " + destPath);
  if (contentLength > 0 && resumeOffset === 0 && st.size !== contentLength) {
    throw new Error(`文件大小不匹配（期望 ${contentLength}，实际 ${st.size}）: ${destPath}`);
  }
  fs.renameSync(tmp, destPath);
  return { size: st.size };
}

// 下载兜底 UA：配置 GameBananaUserAgent 缺失时使用（与 GameBanana-api.js 的兜底保持同一形态）
const DEFAULT_DL_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

/**
 * 构造下载 HTTP 错误；404 额外打上 `GameBananaUnavailable` 标记。
 * 依据（2026-10-12 实测）：我们用的 URL 就是 GameBanana 自己档案 API 给的 `_sDownloadUrl`，逐跳重定向到
 *   `filecacheNN` 后返回 404；换 UA / cookie / 缓存节点 / 加缓存参数一律 404，而档案 API 仍显示文件在
 *   （id、md5、大小齐全）⇒ 属 **GameBanana 侧文件不可用**，与「我们这边出错」区分开：界面单列、批量重试时跳过。
 */
function makeHttpError(code, url, tail) {
  const e = new Error(`下载失败 HTTP ${code}: ${url}${tail || ""}`);
  if (code === 404) e.GameBananaUnavailable = true;
  return e;
}

function downloadToFile(item, settings, onProgress) {
  return new Promise((resolve, reject) => {
    const destPath = item.path;
    const tmp = destPath + PART_SUFFIX;
    fs.mkdirSync(path.dirname(destPath), { recursive: true });

    let resumeOffset = 0;
    if (fs.existsSync(tmp)) {
      try { resumeOffset = fs.statSync(tmp).size; } catch (_) { resumeOffset = 0; }
    }

    // withCookie：首次带配置 cookie；若服务端以 4xx 拒绝（实测 2026-10-12：**过期 cookie 会让公开文件返回 403**，
    //   同一个 URL 不带 cookie 反而 200），则去掉 cookie 重试一次（见下方 4xx 分支）。
    function doFetch(u, redirLeft, useRange, withCookie = true) {
      const parsed = new URL(u);
      const mod = parsed.protocol === "https:" ? https : http;
      // 2026-10-12 修复：原来这里**写死** Chrome/120 的 UA，忽略了配置里的 GameBananaUserAgent——
      //   而 GameBanana 的会话与「登录浏览器的完整 UA」绑定（见 README 常见问题：UA 不一致会被判未登录）。
      //   改为与 GameBanana-api.js 同源：优先用配置的 GameBananaUserAgent，取不到才用兜底默认值。
      const headers = {
        "User-Agent": String(settings.GameBananaUserAgent || "").trim() || DEFAULT_DL_UA,
        Accept: "*/*",
        Referer: "https://gamebanana.com/"
      };
      if (settings.GameBananaCookie && withCookie) headers.Cookie = settings.GameBananaCookie;
      if (useRange && resumeOffset > 0) headers.Range = `bytes=${resumeOffset}-`;

      let done = false;
      // stallTimer 必须在本作用域声明：它既要在响应回调里 clear，也要在
      //   req.on("error") 里 clear —— 后者是响应回调的兄弟作用域。
      //   若把 const/let 写在响应回调内，请求在响应到达前就 error 时，
      //   下面 clearInterval(stallTimer) 会抛 ReferenceError 打死整个进程。
      let stallTimer = null;
      const req = mod.get(u, { headers, timeout: 120000, agent: parsed.protocol === "https:" ? HTTPS_AGENT : HTTP_AGENT }, (res) => {
        const code = res.statusCode || 0;
        if (code >= 300 && code < 400 && res.headers.location) {
          res.resume();
          if (redirLeft <= 0) return reject(new Error("重定向次数过多"));
          return doFetch(new URL(res.headers.location, u).toString(), redirLeft - 1, useRange, withCookie);
        }
        if (code === 416) {
          // Range 无效（part 残留或文件已更新）→ 删 part 从头下
          res.resume();
          try { fs.unlinkSync(tmp); } catch (_) {}
          resumeOffset = 0;
          return doFetch(u, redirLeft, false);
        }
        if (code >= 400) {
          // 2026-10-12：带 cookie 被拒 → 去掉 cookie 再试一次。
          //   实测：过期的 GameBananaCookie 会让**公开文件**返回 403，同一 URL 不带 cookie 返回 200。
          //   仅当「本次确实带了 cookie」且「尚未试过不带 cookie」时重试一次，避免与下载重试叠加成请求风暴。
          // 只对 403 去 cookie 重试（2026-10-12 **更正**）：403 并非 cookie 失效所致——
          //   实测同一 URL 带/不带 cookie 都是 403；真正决定登录态的是 **UA 是否与换取 cookie 的浏览器一致**：
          //     配置 UA + cookie → apiv13/Member/UiConfig 返回 _bIsLoggedIn=true（idMemberRow 有值）
          //     换成写死的 Chrome UA + 同一 cookie → _bIsLoggedIn=false
          //   故保留该重试仅作「cookie 被顶掉/真过期」的兜底；404 属 GameBanana 侧文件不可用
          //   （换 UA/cookie/节点/绕缓存全 404），对 404 重试纯属浪费请求。
          if (code === 403 && withCookie && settings.GameBananaCookie) {
            res.resume();
            console.log(`[dl-retry] HTTP ${code} 且带 cookie → 去掉 cookie 重试: ${u}`);
            return doFetch(u, redirLeft, useRange, false);
          }
          // 2026-10-11 诊断增强：4xx/5xx 时抓响应体前 200 字一并报出。
          //   香蕉网的 404/403 常在 body 里给原因（文件已删/需登录/链接过期），
          //   原实现只 res.resume() 丢弃响应体，导致任务被清空后无法回溯根因。
          let snippet = "";
          try { res.setEncoding("utf8"); } catch (_) {}
          res.on("data", (c) => { if (snippet.length < 200) snippet += c; });
          res.on("end", () => {
            const tail = snippet ? ` | 响应体: ${snippet.replace(/\s+/g, " ").slice(0, 200)}` : "";
            reject(makeHttpError(code, u, tail));
          });
          res.on("error", () => reject(makeHttpError(code, u)));
          return;
        }
        if (useRange && resumeOffset > 0 && code === 200) {
          // 服务器忽略 Range → 从头下
          res.resume();
          try { fs.unlinkSync(tmp); } catch (_) {}
          resumeOffset = 0;
          return doFetch(u, redirLeft, false);
        }

        const flags = resumeOffset > 0 ? "a" : "w";
        const file = fs.createWriteStream(tmp, { flags });
        const contentLength = parseInt(res.headers["content-length"] || "0", 10);
        let received = resumeOffset;
        const total = contentLength + resumeOffset;

        // 2026-08-30 修复（双判据）：停滞检测逻辑见 startStallWatcher
        stallTimer = startStallWatcher(task, req, tmp, () => received, () => done);

        res.on("data", (chunk) => {
          received += chunk.length;
          if (onProgress) onProgress(received, total);
        });
        res.pipe(file);
        res.on("end", () => {
          done = true;
          clearInterval(stallTimer);
          file.close(() => {
            try { resolve(finalizeDownload(tmp, destPath, contentLength, resumeOffset)); }
            catch (e) { reject(e); }
          });
        });
        res.on("error", (e) => {
          done = true;
          clearInterval(stallTimer);
          file.close(() => reject(e));
        });
      });
      req.on("timeout", () => req.destroy(new Error("下载超时（连接空闲）")));
      req.on("error", (e) => {
        done = true;
        if (stallTimer) clearInterval(stallTimer);   // 响应回调可能尚未执行
        reject(e);
      });
    }

    doFetch(item.url, 10, resumeOffset > 0);
  });
}

async function executeDownloadItem(item, settings, onProgress) {
  // 2026-08-27 找回模式：不实际下载——需下载的项直接标记跳过（只做 prepareMod 的
  //   垃圾桶找回/归位/HTML 生成）。放在所有判断最前，完全不影响正常下载流程。
  if (settings && settings.restoreOnly && !item._skip && item.type !== "error" && item.type !== "skipped") {
    return { path: item.path || "", ok: true, skipped: true, skipReason: "找回模式（不下载，仅归位/找回）" };
  }
  if (item.type === "error") {
    return { path: item.path || "", ok: false, error: item.buildError || "构建下载任务失败" };
  }
  // 2026-08-26 修复（实测失败 gif 根因）：type="skipped"（不可达图床 gif 等）此前漏了分支，
  //   直接落入下载分支去请求 → AggregateError 失败；这里必须直接返回跳过
  if (item.type === "skipped") {
    return { path: item.path || "", ok: true, skipped: true, skipReason: item.skipReason || "已跳过" };
  }
  if (item._skip) {
    return { path: item.path, ok: true, skipped: true, exists: true };
  }
  let lastErr = null;
  // 2026-08-26：自动跳过**仅限 gif**（gif 不强求，失败直接跳过不显示失败）；
  //   压缩包/图片失败 → 正常重试并显示失败（可手动重试/跳过）
  const maxAttempt = item.isGif ? 1 : (MAX_RETRY + 1);
  for (let attempt = 0; attempt < maxAttempt; attempt++) {
    if (attempt > 0) {
      // 2026-10-11：重试间隔改**递增退避**（1.5s → 3s → 6s，总等待 ≈10.5s）。
      //   原来是固定 RETRY_DELAY_MS=1.5s（4 次共 ≈4.5s），几十秒级的网络抖动必然扛不过——
      //   实测「下载后文件为空」那条就是这么留下来的（重试时该文件已能正常下到 13.4MB）。
      const waited = await new Promise((resolve) => {
        let remaining = RETRY_DELAY_MS * Math.pow(2, attempt - 1);
        const step = 250;
        const timer = setInterval(() => {
          remaining -= step;
          if (task && (task.abort || task.pause)) { clearInterval(timer); resolve(false); return; }
          if (remaining <= 0) { clearInterval(timer); resolve(true); }
        }, step);
      });
      if (!waited) return { path: item.path, ok: false, error: "已停止/暂停，放弃重试" };
    }
    try {
      const info = await downloadToFile(item, settings, onProgress);
      let hash = "";
      let size = 0;
      try {
        hash = await fileMd5(item.path);
        size = fs.statSync(item.path).size;
      } catch (_) {}
      item._hash = hash;
      item._size = size;
      return { path: item.path, ok: true, size, hash, item };
    } catch (e) {
      lastErr = e;
      if (task && (task.abort || task.pause)) break;
    }
  }
  const errMsg = (lastErr && (lastErr.message || String(lastErr))) || "下载失败";
  // 2026-10-12：GameBanana 侧文件不可用（CDN 404）单独标记——界面单列、批量重试跳过
  const GameBananaGone = !!(lastErr && lastErr.GameBananaUnavailable);
  // 2026-10-11 失败诊断日志（可 grep）：把失败原因落进服务端日志，而不只写进 resultsMap。
  //   原因：resultsMap 会被「清除失败」「终止任务」清掉，清完就再也查不到根因（实测踩过：
  //   某个 mod 的压缩包全部 404，用户清掉失败项后无从定位）。日志保留 URL + HTTP 状态码 + 目标路径 + 原因。
  if (!item.isGif) {
    const httpHit = (String(errMsg).match(/HTTP \d+/) || ["HTTP -"])[0];
    console.log(`[dl-fail${GameBananaGone ? "-GameBanana" : ""}] ${item.type || "file"} | ${httpHit} | url=${item.url || "-"} | path=${item.path || "-"} | ${String(errMsg).slice(0, 300)}`);
  }
  // gif 失败 → 自动跳过（不显示失败）；其他文件失败 → 正常显示失败（可重试/跳过）
  if (item.isGif) return { path: item.path, ok: true, skipped: true, skipReason: "gif 下载失败，已跳过（不强求）: " + errMsg };
  return { path: item.path, ok: false, error: errMsg, GameBananaUnavailable: GameBananaGone || undefined };
}

// ---------- 任务状态 ----------
let task = null;

// 2026-10-11 落盘优化（实测驱动）：部署端 json/download_task.json 12.7MB、saveTask 单次 ≈100ms
//   （stringify 80ms + 写盘 21ms），却被 ~18 处调用（含每个文件的状态变化）→ 万级任务时主线程被
//   同步写盘占满、页面卡顿；且非原子写中断会留下半个 JSON（任务列表损坏）。
//   现在：脏标记 + 合并写（≤500ms 一次）+ 临时文件 rename 原子替换 + 落盘前清越界键。
const taskWriter = taskStore.createTaskWriter({
  filePath: TASK_FILE,
  ensureDir: () => jsonDir.ensureJsonDir(),
  getTask: () => task,
  throttleMs: 10000,   // 2026-10-11 实测：38MB 任务文件 × 2 次/秒 ≈ 76–95MB/s 写盘，把服务器拖到接口超时（8s/60s）。放宽到 10s：状态新鲜度足够（崩溃最多回退 10s 进度），写盘降 20 倍
  log: (m) => console.log(m)
});
// 2026-10-15：启动时说明实际生效的存储后端。
//   为什么打这行：SQLite 后端依赖内置 node:sqlite（Node ≥22.5 才有，实测 v20/v14 都没有），
//   现场排障需要一眼看出「这台机器走的是哪条路」，而不是靠猜。
try {
  const sm = taskStore.storageMode(TASK_FILE);
  console.log("[task-store] 存储后端: " + (sm.mode === "sqlite" ? "SQLite（行级增量写）" : "JSON（回落）")
    + "  |  Node " + process.version
    + (sm.reason ? "  |  回落原因: " + sm.reason : "")
    + "  |  库文件: " + taskStore.dbPathOf(TASK_FILE));
} catch (_) {}
// 进程退出兜底：把节流窗口内还没落盘的状态补写（flush 是同步写，exit 阶段可用）
process.once("exit", () => { try { taskWriter.flush(); } catch (_) {} });
let running = false;
let downloadIdx = 0;
let resultsByIndex = new Map();
let modDirByItem = new Map(); // item -> { finalDir, obj }（下载完成后更新 HTML）

function saveTask() {
  // 2026-10-11 改：委托给 download-task-store 的节流写入器（脏标记 + 合并写 ≤500ms + 原子替换 + 越界键清理）。
  //   旧实现（每次全量同步写；万级任务实测 ≈100ms/次且被 ~18 处调用）保留备查，勿删：
  //   try {
  //     const t = task ? {
  //       ...task,
  //       activeItems: (task.activeItems || []).map((a) => ({ ...a, _spT: undefined, _spLast: undefined })),
  //       preparingItem: task.preparingItem ? { name: task.preparingItem.name, type: "preparing" } : null
  //     } : null;
  //     jsonDir.ensureJsonDir();
  //     fs.writeFileSync(TASK_FILE, JSON.stringify(t, null, 2), "utf8");
  //   } catch (_) {}
  taskWriter.save();
}

/** 立即落盘（关键节点用：终止/暂停/恢复/重启恢复/进程退出）——不等节流窗口 */
function flushTask() {
  taskWriter.flush();
}

function getTask() {
  let totalSpeed = 0;
  for (const a of (task && task.activeItems) || []) {
    if (a && a.speed > 0) totalSpeed += a.speed;
  }
  if (task) task.totalSpeed = totalSpeed;
  return task;
}

// ---------- 任务查询：摘要 / 分页（2026-10-11 P0-2 接口瘦身）----------
// 背景：任务涨到 3.6 万项后 `/api/task` 单次 34.3MB，而前端每 2 秒轮询一次 ⇒ ≈17MB/s，
//   任何页面（含搜索页）都在拉，页面直接卡死。
// 现在拆成三个查询：
//   · getTaskSummary() —— 状态/统计/活动项，**不含** items/resultsMap（体积几十 KB 级）
//   · getTaskItems()   —— 按区间回「未完成」项 + 其结果（进度页列表用，filter=open）
//   · getTaskDone()    —— 按区间回「已完成」项 + 其结果（已完成列表按需拉，filter=done）
// 终态判据：结果 ok===true 或 skipped===true；ok:false 属**失败**，仍算未完成（要留在列表里可重试）。

/** 取某下标的结果（resultsMap 优先，回退 results 实时快照） */
function resultAt(idx) {
  if (task && task.resultsMap && task.resultsMap[idx] != null) return task.resultsMap[idx];
  const arr = (task && task.results) || [];
  return idx < arr.length ? arr[idx] : null;
}

/** 是否终态（成功或跳过） */
function isTerminal(r) {
  return !!(r && (r.ok === true || r.skipped === true));
}

/** 任务摘要（不含 items/resultsMap/results，供前端轮询） */
function getTaskSummary() {
  if (!task) return null;
  getTask(); // 刷新 totalSpeed
  const items = task.items || [];
  const rm = task.resultsMap || {};
  let ok = 0, skipped = 0, failed = 0, GameBananaGone = 0;
  for (const k of Object.keys(rm)) {
    const r = rm[k];
    if (!r || typeof r !== "object") continue;
    if (r.skipped) skipped++;
    else if (r.ok === true) ok++;
    else if (r.ok === false) { if (r.GameBananaUnavailable) GameBananaGone++; else failed++; }   // GameBanana 侧不可用单列，不计入失败
  }
  const { items: _i, resultsMap: _r, results: _res, pendingMods: _p, ...rest } = task;
  return Object.assign(rest, {
    itemsTotal: items.length,
    okCount: ok,
    skippedCount: skipped,
    failCount: failed,            // 不含 GameBanana 侧不可用
    GameBananaUnavailableCount: GameBananaGone,   // GameBanana 侧文件不可用（CDN 404）：单列，批量重试会跳过
    pendingModsCount: (task.pendingMods || []).length,
    itemsIncluded: false // 明确告知前端：本次未带 items（列表请用 /api/task/items）
  });
}

/**
 * 分页取项 + 结果。
 * @param {object} opts { filter: "open"(默认)|"done"|"all", offset, limit }
 * @returns {{ ok:boolean, items:Array<{idx:number,item:object,result:object|null}>, total:number, offset:number, limit:number, filter:string }}
 */
function getTaskItems(opts = {}) {
  const out = { ok: true, items: [], total: 0, offset: 0, limit: 0, filter: "open" };
  // 2026-10-12：支持注入任务/结果（供单测用；不传时用模块级当前任务）——
  //   便于在**不动真实任务文件**的前提下验证 filter="group" 的分组语义（open/done/all 同理）。
  const srcTask = opts.task || task;
  if (!srcTask) return out;
  const all = srcTask.items || [];
  const resultAtFn = typeof opts.resultAt === "function" ? opts.resultAt : (i) => resultAt(i);
  const filter = ["open", "done", "all", "group"].indexOf(opts.filter) >= 0 ? opts.filter : "open";
  const offset = Math.max(0, Number(opts.offset) || 0);
  const limit = Math.min(2000, Math.max(1, Number(opts.limit) || 500));
  // 2026-10-12：filter="group" —— 「整组移除」模式（本项目的默认行为，恢复 P0-2 之前的效果）：
  //   按 targetDir（= 同一个 mod 的目标目录，与 finalizeHtmls 的分组口径一致）分组，
  //   只要该组**还有未完成项**，就把这一组**全部**项（含已完成的）都返回
  //   ⇒ 预览图下完后仍留在列表里，直到该 mod 整组完成才一起消失。
  //   对照：filter="open" 是「每个文件完成即消失」（P0-2 之后的行为，保留为可选项）。
  let groupKeep = null;
  if (filter === "group") {
    groupKeep = new Set();
    const hasOpen = new Map();
    for (let i = 0; i < all.length; i++) {
      if (!all[i]) continue;
      const k = all[i].targetDir || "";
      if (!hasOpen.has(k)) hasOpen.set(k, false);
      if (!isTerminal(resultAtFn(i))) hasOpen.set(k, true);
    }
    for (const [k, open] of hasOpen) if (open) groupKeep.add(k);
  }
  const picked = [];
  for (let i = 0; i < all.length; i++) {
    if (!all[i]) continue;
    const terminal = isTerminal(resultAtFn(i));
    if (filter === "open" && terminal) continue;
    if (filter === "done" && !terminal) continue;
    if (filter === "group" && !groupKeep.has(all[i].targetDir || "")) continue;
    picked.push(i);
  }
  out.total = picked.length; out.offset = offset; out.limit = limit; out.filter = filter;
  for (const i of picked.slice(offset, offset + limit)) {
    out.items.push({ idx: i, item: all[i], result: resultAtFn(i) || null });
  }
  return out;
}

// ---------- 主循环 ----------
async function runDownloadLoop() {
  if (running) return;
  running = true;
  try { await doDownloadLoop(); }
  finally { running = false; }
}

async function doDownloadLoop() {
  if (!isTaskActive(task)) return;
  const settings = cfg.readConfig();
  task.status = "running";

  // 2026-08-26 修复（实测：同一进程连续下载第二个任务时 doneCount=0 全部未执行）：
  // downloadIdx / resultsByIndex / modDirByItem 是模块级状态，新循环必须重置；
  // 恢复任务时从 task.resultsMap 重建已完成的项（consume 跳过），避免重启后重复下载。
  downloadIdx = 0;
  resultsByIndex = new Map();
  if (task.resultsMap) {
    for (const [k, v] of Object.entries(task.resultsMap)) {
      resultsByIndex.set(parseInt(k, 10), v);
    }
  }
  modDirByItem.clear();
  clearRootNameIndex(); // 2026-08-26：每批任务重建一次「文件名→目录」索引（第二步查重用）

  try {
    // 生产者：逐个 mod 准备（第一步→第二步→第三步）；消费者：并发下载
    const MAX_CONCURRENCY = 32;
    const consumers = [];
    for (let i = 0; i < MAX_CONCURRENCY; i++) consumers.push(consumeTaskItem(settings));
    await Promise.all([produceTaskMod(), ...consumers]);
  } catch (e) {
    // 循环内异常由各步骤自己捕获；这里兜底
    task.error = e.message || String(e);
    saveTask();
  }

  // ---------- 收尾 ----------
  if (!task) return;
  if (task.abort || task.pause) {
    const wasAbort = task.abort;
    task.status = wasAbort ? "stopped" : "paused";
    task.message = wasAbort ? "已终止" : "已暂停";
    task.abort = false;
    task.pause = false;
    task.currentItem = null;
    task.preparingItem = null;
    task.activeItems = [];
    task.updatedAt = Date.now();
    saveTask();
    return;
  }
  task.status = "done";
  task.doneAt = Date.now();
  task.message = "全部完成";
  saveTask();
  // 2026-10-11 收尾耗时探针：finalizeHtmls 每批只跑一次，但内含 8 处同步 fs 调用 + 6 个循环
  //   （圈复杂度 84，审计拦截项）。万级任务时可能在「全部完成」瞬间阻塞事件循环——
  //   先量出真实耗时再决定是否拆分/优化（避免凭直觉拆函数换来 1% 收益）。
  const __finT0 = Date.now();
  try { await finalizeHtmls(); } catch (_) {}
  // 2026-10-12：收尾期间索引只更新内存（ingestModDir 传 deferSave），这里统一落盘——
  //   每个游戏索引只写一次，而不是每个 mod 目录写一次（后者实测写了几十 GB、收尾 634 秒、接口被堵死）
  try {
    const savedGames = hashIndex.flushDirtyGames();
    if (savedGames) console.log(`[hash-index] 收尾统一落盘：${savedGames} 个游戏索引`);
  } catch (_) {}
  console.log("[task] finalizeHtmls 收尾耗时 " + (Date.now() - __finT0) + "ms");
}

// ---------- 生产者循环体：逐个 mod 准备 ----------
async function produceTaskMod() {
  while (task && !task.abort && !task.pause) {
    // 2026-08-26 追加任务立刻开始：pendingMods 处理完不退出——若还有下载项在跑，
    //   等待新追加（task.pendingMods 增长）继续生产；全部完成才退出
    if (task.buildIndex >= (task.pendingMods || []).length) {
      // 2026-08-26 追加任务立刻开始：有活跃下载/未完成项 → produce 等待新追加
      const stillActive = (task.activeItems || []).length > 0 || ((task.items || []).length > 0 && resultsByIndex.size < (task.items || []).length);
      if (stillActive) {
        task.waitingAppend = true;
        await new Promise((r) => setTimeout(r, 300));
        continue; // 新追加后 buildIndex < pendingMods.length → 继续生产
      }
      // 无活跃下载且无未完成项 → 任务完成，produce 退出（等 consume 也退出 → 收尾 done）
      task.waitingAppend = false;
      return;
    }
    task.waitingAppend = false;
    const myIdx = task.buildIndex;
    task.buildIndex++;
    const modRef = task.pendingMods[myIdx];
    // 2026-08-30：准备阶段去重——该 mod 已在下载列表（排队中/已成功/已跳过）→
    //   不再准备，直接记录去重跳过项（items 计数保持，结果标记 skip 原因）
    if (modInTask(modRef.profileUrl, myIdx)) {
      task.items = task.items || [];
      task.items.push({ type: "skipped", displayName: modRef.name || modRef.profileUrl, modName: modRef.name, modUrl: modRef.profileUrl, path: "", url: modRef.profileUrl, skipReason: "已在下载列表（去重跳过）" });
      task.preparingItem = null;
      task.updatedAt = Date.now();
      saveTask();
      continue;
    }
    task.preparingItem = { name: modRef.name || modRef.profileUrl, type: "preparing" };
    task.message = `准备 ${myIdx + 1}/${(task.pendingMods || []).length} · 已完成 ${resultsByIndex.size} 项`;
    saveTask();
    try {
      const res = await prepareMod(modRef.profileUrl);
      if (res.report.step2.moved) console.log("[step2-mv]", (res.report.step2.found || ""), "→", (res.report.step1.dir || "").split("/Mods/")[1] || "");
      for (const it of res.items) {
        modDirByItem.set(it, { finalDir: res.finalDir, obj: res.obj });
      }
      task.items = task.items || [];
      task.items.push(...res.items);
    } catch (e) {
      task.items = task.items || [];
      if (e && e.skip) {
        task.items.push({ type: "skipped", displayName: modRef.name || modRef.profileUrl, modName: modRef.name, modUrl: modRef.profileUrl, path: "", url: modRef.profileUrl, skipReason: e.message || "未配置根目录" });
      } else {
        task.items.push({ type: "error", displayName: modRef.name || modRef.profileUrl, modName: modRef.name, modUrl: modRef.profileUrl, path: "", url: modRef.profileUrl, buildError: e.message || String(e) });
      }
    }
    task.preparingItem = null;
    task.updatedAt = Date.now();
    saveTask();
  }
}

// ---------- 消费者循环体：并发下载一个 item ----------
// 2026-09-06 修复（问题：并发数增加后不立即生效）：
//   原设计：消费者数量在任务启动时按初始并发数定死，中途改 task.concurrency
//   只能调小（消费者等 cur 限流），无法调大——因为消费者数量不增加，实际并发上限=初始值。
//   现改为：始终启动 MAX_CONCURRENCY(32) 个消费者，每个消费者取项前按「当前并发数」限流。
//   调大 → 空闲消费者立即醒来多开（活跃数 < cur 就不等）；调小 → 消费者自动等待。
async function consumeTaskItem(settings) {
  const MAX_CONCURRENCY = 32;
  while (task && !task.abort && !task.pause) {
    const cur = Math.max(1, Math.min(MAX_CONCURRENCY, parseInt(task.concurrency, 10) || 4));
    if ((task.activeItems || []).length >= cur) {
      await new Promise((r) => setTimeout(r, 300));
      continue;
    }
    const activeIdx = new Set((task.activeItems || []).map((a) => a.idx));
    while (downloadIdx < (task.items || []).length &&
           (resultsByIndex.has(downloadIdx) || activeIdx.has(downloadIdx))) downloadIdx++;
    const idx = downloadIdx;
    if (idx >= (task.items || []).length) {
      // 生产者未完成则等待；produce 在等追加（waitingAppend）也不退出
      const stillProducing = task.buildIndex < (task.pendingMods || []).length || task.preparingItem || task.waitingAppend;
      if (stillProducing) { await new Promise((r) => setTimeout(r, 200)); continue; }
      return;
    }
    downloadIdx++;
    const item = task.items[idx];
    const activeKey = item.path || item.url || `idx${idx}`;
    const activeItem = { key: activeKey, idx, name: item.displayName || item.path || item.url || "", modName: item.modName || "", type: item.type, received: 0, total: 0 };
    if (!task.activeItems) task.activeItems = [];
    task.activeItems.push(activeItem);
    task.currentItem = activeItem;
    task.message = `正在下载 ${resultsByIndex.size + 1}/${(task.items || []).length} 项（${task.activeItems.length} 线程进行中）`;
    saveTask();
    let r;
    try {
      r = await withPartLock(item.path + PART_SUFFIX, () => executeDownloadItem(item, settings, (received, total) => {
        activeItem.received = received;
        activeItem.total = total;
        const now = Date.now();
        if (!activeItem._spT) { activeItem._spT = now; activeItem._spLast = received; }
        else {
          const dt = (now - activeItem._spT) / 1000;
          if (dt >= 0.5) {
            activeItem.speed = Math.max(0, (received - activeItem._spLast) / dt);
            activeItem._spT = now;
            activeItem._spLast = received;
          }
        }
      }));
      resultsByIndex.set(idx, r);
    } catch (e) {
      resultsByIndex.set(idx, { path: item.path, ok: false, error: e.message || String(e) });
    }
    // 2026-08-26 修复（问题：下载进度 UI 看不到每文件状态）：
    // resultsByIndex 是内存实时表，必须同步回填到 task.resultsMap（前端轮询 /api/task 读它），
    // 否则任务完成后 resultsMap 恒空 → 成功/跳过/失败统计与逐文件状态全部不显示。
    task.resultsMap = {};
    for (const [i, rr] of resultsByIndex) task.resultsMap[i] = rr;
    task.activeItems = (task.activeItems || []).filter((a) => a.key !== activeKey);
    task.doneCount = resultsByIndex.size;
    task.updatedAt = Date.now();
    saveTask();
  }
}

// 下载完成后：把成功下载的文件 hash 写进 HTML files/images 记录 + 图片 md5 整理收敛
// 2026-08-26 修复：不再依赖 produce 阶段的 modDirByItem（重试/跳过补下载时 produce 未运行，
//   modDirByItem 为空 → HTML 不会更新）——改为按 item.targetDir 从 task.items 直接分组，
//   目标目录的 HTML 对象从磁盘读取（readIndexObj）
// 2026-10-11 性能修复：记录已收尾过的 item（WeakSet，内存态、不入库）——
//   收尾会对每个 item 做 existsSync + statSync，并读其所在目录的 description.html；
//   实测 36,739 项 ⇒ ≈7 万次同步 stat + 58.5MB 索引读，是收尾耗时的主要构成之一。
//   已收尾过且状态未变的项不必重做（重试/新下载会换 item 对象，WeakSet 自然失效）。
// 2026-10-12（C）：收尾跳过判据从「对象是否收尾过」改为「**收尾后结果有没有变**」。
//   原实现用 WeakSet 记对象 ⇒ 同一 item 对象**重试成功**后仍被跳过 ⇒ 该目录的 HTML 状态停在旧值
//   （用户侧表现为「下载完了但状态/列表没回写」）。现在记签名 `_hash:_size`：重试会更新它们 ⇒ 签名变 ⇒ 重做。
const finalizedSig = new WeakMap();

/** 该 item 是否算「已完成」（要写进 HTML）：跳过项，或内容 hash 有值且文件仍在盘上 */
function itemIsDone(item) {
  if (item._skip) return true;
  return item._hash !== undefined && item._hash !== "" && fs.existsSync(item.path);
}

/** 文件项并入 obj.files：命中则按 hash/size 更新，未命中则追加一条；返回是否有改动 */
function mergeFileItem(obj, item, name) {
  const f = (obj.files || []).find((x) => x && x.file === name);
  if (f) {
    if (f.hash && f.hash === item._hash) return false;
    f.hash = item._hash || f.hash;
    f.size = item._size || f.size;
    return true;
  }
  obj.files = obj.files || [];
  obj.files.push({ file: name, url: item.url || "", size: item._size || 0, GameBananaMd5: item.GameBananaMd5 || "", hash: item._hash || "", description: "" });
  return true;
}

/**
 * 图片项并入 obj.images：命中则补 GameBananaFile / 更新 hash（补 GameBananaFile 本身不算改动，与拆分前一致）；
 *   未命中且文件确实在盘上才追加（避免把没下下来的图记进 HTML）。
 */
function mergeImageItem(obj, item, name, onDisk) {
  const im = (obj.images || []).find((x) => x && (x.file === name || x.GameBananaFile === name));
  if (im) {
    if (!im.GameBananaFile && item.displayName) im.GameBananaFile = item.displayName;
    if (!im.hash || im.hash !== item._hash) { im.hash = item._hash || im.hash; return true; }
    return false;
  }
  if (!onDisk) return false;
  obj.images = obj.images || [];
  obj.images.push({ file: name, GameBananaFile: item.displayName || name, url: item.url || "", hash: item._hash || "" });
  return true;
}

/** 把单个已完成 item 并入 HTML 索引对象（文件表 / 图片表）；返回是否有改动 */
function mergeItemIntoObj(obj, item) {
  const name = path.basename(item.path);
  const onDisk = fs.existsSync(item.path) && fs.statSync(item.path).size > 0;
  if (item.type === "file") return mergeFileItem(obj, item, name);
  if (item.type === "image" && !item.isGif) return mergeImageItem(obj, item, name, onDisk);
  return false;
}

/**
 * 下载时顺便还原历史 md5 名图片：HTML 记录 hash(=内容md5) + file(=GameBanana原名)，
 *   若目录里存在 hash.jpg（旧逻辑遗留的 md5 名）→ 重命名为 GameBanana 原名。
 * @returns {{reverted:number, changed:boolean}}
 */
function revertMd5NamedImages(finalDir, obj) {
  let reverted = 0;
  let changed = false;
  try {
    for (const im of obj.images || []) {
      const md5 = String(im.hash || "").toLowerCase().trim();
      const GameBananaName = im.file || im.GameBananaFile || "";
      if (!/^[0-9a-f]{32}$/.test(md5) || !GameBananaName) continue;
      const md5Path = path.join(finalDir, md5 + path.extname(GameBananaName));
      const GameBananaPath = path.join(finalDir, GameBananaName);
      if (fs.existsSync(md5Path) && !fs.existsSync(GameBananaPath) && path.resolve(md5Path) !== path.resolve(GameBananaPath)) {
        try { fs.renameSync(md5Path, GameBananaPath); reverted++; changed = true; } catch (_) {}
      }
    }
  } catch (_) {}
  return { reverted, changed };
}

/** 收尾一个目录：并入已完成项、还原 md5 名图片、有改动才写 HTML 并并入反查索引 */
function finalizeOneDir(finalDir, g) {
  const obj = g.obj || readIndexObj(finalDir);
  if (!obj) return;
  let changed = false;
  // 2026-08-26：HTML 只显示「下载完成的」+「追加旧文件」
  //   · 只把本次实际成功下载的文件写进 HTML（失败项不记录，UI 也不显示失败）
  //   · 追加旧文件：GameBanana 页面上没有、但目录里实际存在的旧 mod 压缩包/图片也写进 HTML
  //     （用目标目录磁盘扫描补齐——避免「已下载但不认识」的文件被漏记）
  for (const item of g.items) {
    if (!item || !item.path) continue;
    if (!itemIsDone(item)) continue; // 失败/未完成 → 不进 HTML
    if (mergeItemIntoObj(obj, item)) changed = true;
  }
  const rev = revertMd5NamedImages(finalDir, obj);
  if (rev.changed) changed = true;
  if (rev.reverted > 0) console.log(`[md5-revert] ${finalDir.split("/Mods/")[1] || finalDir} ← 还原 ${rev.reverted} 张 md5 名图片为 GameBanana 原名`);
  // 2026-08-30：整组完成时对 hash 为空的图片/gif 补算内容 md5 写回 HTML。
  // 2026-08-30：纯本地已失去记录的旧文件不再「磁盘扫描追加记录」（不移动不删除）
  // 2026-10-11 停用：图片/gif **内容 md5 自动回填**（原 2026-08-30 逻辑，整体注释保留备查）
  //   停用理由：反查索引的主键是 GameBanana 自带的 GameBananaMd5（hash-index.js putLocal(f.GameBananaMd5, …)）
  //   与 GameBanana 原名（图片短名本身即 GameBanana 的 hash，nameIndex 还支持无后缀补全），内容 md5 只是
  //   第三层冗余键；而它要对每个「尚无 hash」的文件读整份内容算 md5
  //   ⇒ 实测批次收尾持续 ≈7–8MB/s 读盘，连 /api/task 都被拖到无响应（表现为「一开任务硬盘大量读」）。
  //   需要补内容 hash 时手动「重建索引」/ POST /api/hash-rebuild（走索引文件，不读文件内容）。
  // const md5Filled = 0;
  // let md5Seen = 0;
  // for (const im of obj.images || []) {
  //   if (!im || im.hash) continue;
  //   const ip = path.join(finalDir, im.file || im.GameBananaFile || "");
  //   if (ip && fs.existsSync(ip)) {
  //     if (++md5Seen % 20 === 0) await new Promise((r) => setTimeout(r, 0));
  //     const h = await fileMd5(ip);
  //     if (h) { im.hash = h; md5Filled++; changed = true; }
  //   }
  // }
  // for (const g of obj.gifs || []) {
  //   if (!g || g.hash) continue;
  //   const gp = path.join(finalDir, g.localFile || g.file || "");
  //   if (gp && fs.existsSync(gp)) {
  //     if (++md5Seen % 20 === 0) await new Promise((r) => setTimeout(r, 0));
  //     const h = await fileMd5(gp);
  //     if (h) {
  //       g.hash = h;
  //       if (!g.size) { try { g.size = fs.statSync(gp).size; } catch (_) {} }
  //       md5Filled++; changed = true;
  //     }
  //   }
  // }
  // 图片按 GB 原名不重命名（不再 md5 收敛）；gif 的 原名_大小MB 命名在 gifs 构建处完成
  if (changed) {
    writeIndexHtml(finalDir, obj);
    // 2026-10-11 性能修复（实测 363–455 秒收尾的真凶）：ingestModDir 会重写整个游戏索引文件，
    //   原来无条件对每个 mod 目录调用（数千次 × 数 MB ⇒ [io] 归因实测写盘 121MB/s）。
    //   只有该目录内容真的变了才需要并入；deferSave 让批量收尾期间只更新内存索引，
    //   结束后由 flushDirtyGames() 每游戏写一次（原来每目录写一次，单份 15–26MB ⇒ 数十 GB 写盘）
    try { hashIndex.ingestModDir(finalDir, { deferSave: true }); } catch (_) {}
  }
  // 本目录处理完 → 记录这些 item 的当前签名（下次 finalize 只有结果变了才重做）
  for (const it of g.items) finalizedSig.set(it, `${it._hash || ""}:${it._size || 0}`);
}

/** 收集本次要收尾的目录：按 targetDir 分组，已收尾且签名未变的跳过 */
function collectFinalizeDirs() {
  const dirs = new Map(); // finalDir -> { obj, items: [] }
  for (const item of task.items || []) {
    if (!item || !item.targetDir || !item.path) continue;
    // 已收尾且此后结果没变 → 跳过（省掉重复 stat / 读索引）；重试成功会改 _hash/_size ⇒ 签名变 ⇒ 重做
    if (finalizedSig.get(item) === `${item._hash || ""}:${item._size || 0}`) continue;
    if (!dirs.has(item.targetDir)) {
      dirs.set(item.targetDir, { obj: readIndexObj(item.targetDir), items: [] });
    }
    dirs.get(item.targetDir).items.push(item);
  }
  return dirs;
}

async function finalizeHtmls() {
  const dirs = collectFinalizeDirs();
  // 2026-10-12 性能修复（实测定位，与任务文件大小无关）：
  //   批次收尾把 /api/* 连续堵死 **74 秒**（期间写盘 90–128MB/s、读 4,598 个目录的 description.html 共 73.6MB，
  //   与 4,598×16KB 完全吻合）。收尾是**同步全树处理**，长任务占满事件循环 ⇒ 接口全部超时。
  //   每处理 5 个目录让出一次事件循环：总耗时不变，但期间服务可正常响应。
  let finalizedDirs = 0;
  for (const [finalDir, g] of dirs) {
    if (++finalizedDirs % 5 === 0) await new Promise((r) => setImmediate(r));
    try { finalizeOneDir(finalDir, g); } catch (_) {}
  }
}

// ---------- 对外控制 ----------
// 2026-08-30（简化）：去重不看状态——只要重复的 modId 就跳过。
// 判定范围：task.pendingMods（排队/已处理）与 task.items（构建过，含成功/失败/跳过/error）中出现过同 modId → 跳过。
function modInTask(url, excludePendingIdx) {
  if (!task) return false;
  const id = (() => { try { return String(GameBananaApi.extractModId(url) || "").trim(); } catch (_) { return ""; } })();
  if (!id) return false;
  const pend = task.pendingMods || [];
  for (let i = 0; i < pend.length; i++) {
    if (i === excludePendingIdx) continue;
    const m = pend[i];
    let mid = "";
    try { mid = String(GameBananaApi.extractModId((m && (m.profileUrl || m.url)) || "") || "").trim(); } catch (_) {}
    if (mid === id) return true;
  }
  const its = task.items || [];
  for (let i = 0; i < its.length; i++) {
    const it = its[i];
    if (!it) continue;
    let itid = "";
    try { itid = String(GameBananaApi.extractModId((it.modUrl || it.url) || "") || "").trim(); } catch (_) {}
    if (itid === id) return true;
  }
  return false;
}

// ---------- 追加计划（纯函数，便携可测；2026-09-05 用户规则：导入=只有追加，没有覆盖）-----
// 用户规则：
//   · 导入/提交一律「追加」——运行中/暂停中/准备中直接追到 pendingMods；
//   · done（已完成）→ 列表保留展示，但新任务开始（导入）前清空旧批次 → 追加到空；
//   · stopped（已终止=按钮清空队列）→ 追加到空（新建批次）；
//   · 结果：没有「覆盖」路径，看起来像覆盖的操作实际都是「追加到空」。
// 返回 { reset: "new"|"done"|"stopped"|null, append: [url], dedupSkipped, listSkipped }
function planForAppend(t, urls, extractModId) {
  const ex = (u) => { try { return String((extractModId || GameBananaApi.extractModId)(u) || "").trim(); } catch (_) { return ""; } };
  // status-check-ok: 这里不是「是否结束」判定，而是要在 done/stopped 之间区分重置模式（两者语义不同）
  const reset = !t ? "new" : (t.status === "done" ? "done" : (t.status === "stopped" ? "stopped" : null));
  let list = (urls || []).slice();
  // 本批内重复 modId 只留一个
  const seen = new Set();
  let dedupSkipped = 0;
  list = list.filter((u) => {
    const id = ex(u);
    if (!id) return true;
    if (seen.has(id)) { dedupSkipped++; return false; }
    seen.add(id);
    return true;
  });
  // 已在列表（pendingMods + items 出现过同 modId）→ 跳过（仅不清空批次时才有旧列表）
  // 2026-10-11 性能修复（实测 12,784ms → 14ms）：原来是「每个待追加项 × 逐条扫全表」的 O(n×m)——
  //   现场规模 2,544 × (pendingMods 3,655 + items 36,739) ≈ 1.03 亿次 extractModId，
  //   表现就是点「启动/继续 N 个 mod」后长时间无响应（主线程纯 CPU 阻塞）。
  //   改为：先把两侧已有 modId 收进 Set（各扫一遍），再按 Set 判定 ⇒ O(n+m)；
  //   跳过计数与 append 结果与旧实现逐字节等价（test/append-dedup.test.cjs 有对照断言）。
  let listSkipped = 0;
  if (!reset) {
    const existing = new Set();
    for (const m of (t && t.pendingMods) || []) {
      const id = ex(m && (m.profileUrl || m.url));
      if (id) existing.add(id);
    }
    for (const it of (t && t.items) || []) {
      const id = ex(it && (it.modUrl || it.url));
      if (id) existing.add(id);
    }
    list = list.filter((u) => {
      const id = ex(u);
      if (!id) return true;
      if (existing.has(id)) { listSkipped++; return false; }
      return true;
    });
  }
  return { reset, append: list, dedupSkipped, listSkipped };
}

// 重置任务为「空批次」：开始新批次前清空旧 items/results/pendingMods（done=已完成列表、stopped=终止列表）
function resetTaskBatch(reason) {
  task.status = "preparing";
  task.pendingMods = [];
  task.buildIndex = 0;
  task.items = [];
  task.currentIndex = 0;
  task.results = [];
  task.resultsMap = {};
  task.doneCount = 0;
  task.currentItem = null;
  task.activeItems = [];
  task.preparingItem = null;
  task.abort = false;
  task.pause = false;
  task.updatedAt = Date.now();
  console.log(`[task] ${reason}：清空旧批次，开始新批次`);
}

async function startDownloadTask({ mods }) {
  let urls = (mods || [])
    .map((m) => String((m && (m.profileUrl || m.url || m)) || "").trim())
    .filter((u) => u && GameBananaApi.extractModId(u));
  if (!urls.length) throw new Error("没有有效的 mod 链接");

  // 只有追加：先算计划（是否需清空旧批次 + 去重 + 跳过已在列表）
  const plan = planForAppend(task, urls);

  if (plan.reset === "new") {
    // 无任务 → 新建空任务骨架，再追加（追加到空）
    task = {
      status: "preparing",
      pendingMods: [],
      buildIndex: 0,
      items: [],
      currentIndex: 0,
      results: [],
      resultsMap: {},
      doneCount: 0,
      currentItem: null,
      activeItems: [],
      preparingItem: null,
      concurrency: cfg.readConfig().downloadConcurrency || 4,
      message: "",
      startedAt: Date.now(),
      updatedAt: Date.now(),
      abort: false,
      pause: false
    };
    // 2026-08-27 找回模式：pendingMods 倒序（旧的 mod 在前，先处理旧 mod 找回）
    if (cfg.readConfig().restoreOnly) plan.append.reverse();
    console.log("[task] 新建下载任务");
  } else if (plan.reset) {
    // done / stopped → 新任务开始前清空旧批次（保留展示到导入这一刻），再追加到空
    resetTaskBatch(plan.reset === "done" ? "任务已完成" : "任务已终止");
  }

  task.pendingMods = task.pendingMods || [];
  task.pendingMods.push(...plan.append.map((u) => ({ profileUrl: u, name: u })));
  const skipped = plan.dedupSkipped + plan.listSkipped;
  task.message = `已追加 ${plan.append.length} 个 mod 到下载队列` + (skipped > 0 ? `（跳过 ${skipped} 个已在下载列表）` : "");
  task.updatedAt = Date.now();
  console.log(`[task] 追加 ${plan.append.length} 个 mod 到下载队列` + (skipped > 0 ? `（跳过 ${skipped} 个）` : ""));
  saveTask();

  // 2026-08-26 修复（问题：paused 时提交显示「追加中」不下载）：
  //   paused 状态提交新 mod → 自动恢复下载（用户期望立即开始，而非只追加）
  if (task.status === "running" || task.status === "preparing") {
    runDownloadLoop();
  } else if (task.status === "paused") {
    task.status = "running";
    task.pause = false;
    task.abort = false;
    task.message = `已恢复下载（追加 ${plan.append.length} 个 mod）` + (skipped > 0 ? `（跳过 ${skipped} 个已在下载列表）` : "");
    task.updatedAt = Date.now();
    saveTask();
    flushTask();   // 批次开始/追加：立即落盘，不等节流窗口
    runDownloadLoop();
  }
  return task;
}

function pauseTask() {
  if (!task) return { ok: false, error: "没有任务" };
  task.pause = true;
  task.status = "paused";
  task.message = "已暂停";
  task.updatedAt = Date.now();
  saveTask();
  flushTask();   // 暂停：立即落盘
  console.log("[task] 暂停");
  return { ok: true };
}

function resumeTask() {
  // status-check-ok: 「继续」动作只对 paused 有意义，其它状态一律拒绝（正向语义，不会因新增状态而误放行）
  if (!task || task.status !== "paused") return { ok: false, error: "没有可继续的任务" };
  task.status = "running";
  task.message = "继续下载…";
  task.pause = false;
  task.abort = false;
  task.updatedAt = Date.now();
  saveTask();
  flushTask();   // 继续：立即落盘
  runDownloadLoop();
  console.log("[task] 继续");
  return { ok: true };
}

function stopTask() {
  if (!task) return { ok: false, error: "没有任务" };
  // 2026-08-26 修复（问题：停止后实际还在下载）：
  //   原来设 abort=true 后立即 task=null——下载循环的 abort 检查是「task && task.abort」，
  //   task 变 null 后检查恒 false，正在下载的请求不会中断，继续下完。
  //   正确：设 abort=true 保留 task 引用（下载循环会 destroy 活跃请求），
  //   循环退出（收尾处理 abort）后再由循环把 task 置 null/清理。
  task.abort = true;
  task.pause = false;
  task.status = "stopped";
  task.message = "已终止";
  task.pendingMods = [];
  task.buildIndex = 0;
  task.preparingItem = null;
  task.updatedAt = Date.now();
  flushTask();   // 先把最终状态落盘（保证文件内容是完整的最新状态）
  try { taskStore.dropStore(TASK_FILE); } catch (_) {}
  // 2026-10-11：终止 = 清空队列（删任务文件）→ 必须取消节流窗口内残留的写盘，
  //   否则 500ms 后那次合并写会把刚删掉的任务文件又写回来（任务"复活"）
  taskWriter.cancel();
  // 不再立即 task=null——等 doDownloadLoop 收尾（检测 abort → destroy 请求 → 清理）
  modDirByItem.clear();
  console.log("[task] 终止（清空队列）");
  return { ok: true };
}

function setConcurrency(n) {
  let v = parseInt(n, 10);
  if (isNaN(v) || v < 1) v = 1;
  // 2026-08-26：并发上限 16 → 32（大任务批量下载时可开到 32）
  if (v > 32) v = 32;
  if (task) {
    task.concurrency = v;
    task.updatedAt = Date.now();
    saveTask();
  }
  // 2026-08-26 修复：应用并发数同时写入 config.json（downloadConcurrency），
  //   无任务/下次新任务也按此并发启动（原来无任务时应用不落盘，下次还是 4）
  try {
    const c = cfg.readConfig();
    if (c.downloadConcurrency !== v) {
      c.downloadConcurrency = v;
      cfg.writeConfig(c);
    }
  } catch (_) {}
  return { ok: true, concurrency: v };
}

// 2026-08-27 找回模式开关：开启后不实际下载，只做找回/归位/HTML 生成
function setRestoreMode(on) {
  const c = cfg.readConfig();
  c.restoreOnly = !!on;
  cfg.writeConfig(c);
  return { ok: true, restoreOnly: c.restoreOnly };
}
function getRestoreMode() {
  return !!cfg.readConfig().restoreOnly;
}

// 2026-08-26 加回：跳过失败项——按 path 或 url 匹配，标记 skipped
// （前端立即消失；不写 skip-list，下次重新发起下载会再尝试——与旧项目最终行为一致）
// 2026-08-26 修复（问题：跳过/重试不能正常使用）：
//   · 结果表同时看 resultsByIndex 与 task.resultsMap（重启/重试后 resultsByIndex 可能不全）
//   · 「卡住」项（无任何结果、任务已 done 的重试残留）也能被跳过/重试
function syncResultsMap() {
  const merged = {};
  if (task.resultsMap) for (const [k, v] of Object.entries(task.resultsMap)) merged[k] = v;
  for (const [i, r] of resultsByIndex) merged[i] = r;
  task.resultsMap = merged;
  task.updatedAt = Date.now();
  saveTask();
}

function resultAt(i) {
  const r = resultsByIndex.get(i);
  if (r) return r;
  return (task.resultsMap && task.resultsMap[i]) || null;
}

function skipItem({ path: p, url: u }) {
  if (!task) return { ok: false, error: "无下载任务" };
  const active = new Set((task.activeItems || []).map((a) => a.idx));
  let found = 0;
  for (let i = 0; i < (task.items || []).length; i++) {
    const item = task.items[i];
    if (!item) continue;
    const matchPath = p && item.path && String(item.path) === String(p);
    const matchUrl = u && item.url && String(item.url) === String(u);
    if (!matchPath && !matchUrl) continue;
    const r = resultAt(i);
    if (r && r.ok && !r.skipped) continue; // 已成功 → 不跳
    if (active.has(i)) continue;           // 正在下载 → 不跳
    const marked = { path: item.path, ok: true, skipped: true, exists: r && r.exists, skipReason: "已跳过（下次请求可再下载）" };
    resultsByIndex.set(i, marked);
    if (task.resultsMap) task.resultsMap[i] = marked;
    found++;
  }
  if (!found) return { ok: true, skipped: 0, message: "无匹配的失败项" };
  syncResultsMap();
  return { ok: true, skipped: found, message: `已跳过 ${found} 个失败项（下次请求可再下载）` };
}

// 2026-09-02 修复：SA6400 实测 3 个错误项为 type=error、path=""（只有 mod url），
//   旧逻辑 if (!item.path) continue 把它们排除 → 用户「不能清除」。
//   清除 = 标记 skipped，错误项按 url 匹配即可（无需 path）。
function skipAllFailed() {
  if (!task) return { ok: false, error: "无下载任务" };
  const active = new Set((task.activeItems || []).map((a) => a.idx));
  let n = 0;
  for (let i = 0; i < (task.items || []).length; i++) {
    const item = task.items[i];
    if (!item) continue;
    const r = resultAt(i);
    if (r && r.ok) continue;   // 成功/已跳过 → 不动
    if (active.has(i)) continue;
    const marked = { path: item.path, ok: true, skipped: true, skipReason: "已清除（下次请求可再下载）" };
    resultsByIndex.set(i, marked);
    if (task.resultsMap) task.resultsMap[i] = marked;
    n++;
  }
  if (n) syncResultsMap();
  return { ok: true, skipped: n, message: n ? `已清除 ${n} 个失败项（下次请求可再下载）` : "无失败项" };
}

// 2026-09-01 重试重构（三个 bug）：
//   ① 单个任务重试失败会所有任务都重试 → 支持单项重试（传 url/path 只重试匹配项）
//   ② 不在下载列表的错误也重试 → 排除 type:"error"/"skipped"（构建失败/去重跳过/图床不可达，
//      重试无意义）；只重试「在下载列表且确实失败」的项
//   ③ 任务列表没开始的也重试 → 任务 running/preparing 时无结果的项 = 还没开始，
//      不重试（本来就会继续下载）；仅任务已结束（done/paused）时的无结果残留（卡住）才重试
//   ④ 重试没有重置任务列表状态 → 清 task.results 旧快照、重算 doneCount/currentIndex，
//      前端 resultOf 不再回退读到旧失败结果
// ---------- 任务状态判定（统一入口，勿在别处重写）----------
// 2026-10-11 两次事故后收敛：**新增状态时排除式写法会静默并入旧分支**（paused 曾被当成「已结束」，
//   导致前端在途行冒出重试按钮、后端「重试失败」把 3 万多条未下载项全部重新入队 ⇒ 写盘风暴）。
//   规则由 scripts/check-status-logic.mjs 机械检查（已纳入 node --test）。
/** 任务是否处于「活跃」（会继续推进下载） */
function isTaskActive(task) {
  return !!task && (task.status === "running" || task.status === "preparing");
}
/** 任务是否已「结束」（只有这三个终态；paused 不算） */
function isTaskEnded(task) {
  return !!task && (task.status === "done" || task.status === "stopped" || task.status === "error");
}

// 调用：retryFailed() 全量；retryFailed({ url, path }) 单项
function retryFailed(q = {}) {
  if (!task) return { ok: false, error: "无下载任务" };
  const wantUrl = q && q.url ? String(q.url).trim() : "";
  const wantPath = q && q.path ? String(q.path).trim() : "";
  const single = !!(wantUrl || wantPath);
  const active = new Set((task.activeItems || []).map((a) => a.idx));
  const stillRunning = task.status === "running" || task.status === "preparing";
  // 2026-10-11 修（与前端 isTaskEnded 对齐）：只有 done/stopped/error 才算「任务已结束」。
  //   原来用 stillRunning 取反当结束判断 ⇒ **暂停**也被当成结束 ⇒ 暂停态点「重试失败」会把
  //   所有「尚无结果」（其实只是还没轮到下载）的项判为卡住并全部重新入队——实测 3 万多条一起重试，
  //   结果表被清空、任务文件反复重写，直接把服务拖到接口超时（写盘 ≈76–95MB/s）。
  const ended = isTaskEnded(task);   // 统一判定（见文件上方 isTaskEnded 说明）
  const failedIdx = [];
  for (let i = 0; i < (task.items || []).length; i++) {
    const item = task.items[i];
    if (!item || !item.path || item._skip) continue;
    if (item.type === "error" || item.type === "skipped") continue; // 不在下载列表的错误/跳过不重试
    if (single) {
      const hit = (wantPath && item.path && String(item.path) === wantPath) ||
                  (wantUrl && item.url && String(item.url) === wantUrl);
      if (!hit) continue; // 单项重试：只处理匹配项
    }
    if (active.has(i)) continue;
    const r = resultAt(i);
    if (r && r.ok && !r.skipped) continue; // 已成功
    if (r && r.skipped) continue;          // 已跳过
    if (!r && !ended) continue;            // 未结束（含暂停）：无结果 = 还没轮到，不是失败/卡住 → 不重试
    // 2026-10-12：GameBanana 侧不可用（CDN 404）批量重试跳过——实测换 UA/cookie/节点/绕缓存全 404，重试无效；
    //   单项手动重试仍允许（源站可能恢复，交给用户自己决定）。
    if (r && r.GameBananaUnavailable && !single) continue;
    failedIdx.push(i); // 确实失败 或 卡住（任务已结束的无结果残留）→ 重新入队
  }
  // 2026-10-11 新增：type=error 的项（mod 解析/构建失败，无 path）也支持重试——
  //   实测 mods/552273 因响应被截断（瞬时故障）被记为 error，而前端对无 path 的 error 项只给「🚫清除」、
  //   后端下面也显式跳过 error 项 ⇒ 该 mod 只能被丢弃、无法补救。
  //   修法：把该 mod 重新放回 pendingMods，由生产者循环重新解析构建（条目结构与追加任务一致：{profileUrl,name}）。
  let reQueued = 0;
  for (let i = 0; i < (task.items || []).length; i++) {
    const item = task.items[i];
    if (!item || item.type !== "error" || item._skip) continue;
    if (single) {
      const hit = (wantUrl && item.url && String(item.url) === wantUrl) ||
                  (wantPath && item.path && String(item.path) === wantPath);
      if (!hit) continue;
    }
    const rr = resultAt(i);
    if (rr && rr.skipped) continue;
    task.pendingMods = task.pendingMods || [];
    task.pendingMods.push({ profileUrl: item.modUrl || item.url, name: item.modName || item.url });
    if (task.resultsMap) delete task.resultsMap[i];
    resultsByIndex.delete(i);
    item._skip = true;   // 旧错误项标记跳过，避免与新解析出的项重复显示
    reQueued++;
  }
  if (!failedIdx.length && !reQueued) return { ok: true, retried: 0, message: single ? "无匹配的失败项" : "无失败项可重试" };
  failedIdx.sort((a, b) => a - b);
  let minIdx = Infinity;
  for (const i of failedIdx) {
    resultsByIndex.delete(i);
    if (task.resultsMap) delete task.resultsMap[i];
    if (i < minIdx) minIdx = i;
  }
  if (downloadIdx > minIdx) downloadIdx = minIdx;
  // 2026-08-26 修复（问题：重试不生效）：done 任务重试后必须转 running，
  //   否则 doDownloadLoop 的 status 守卫直接 return，重新入队的项永远不会被下载
  task.status = "running";
  task.pause = false;
  task.abort = false;
  // 2026-09-01 重置任务列表状态：清旧 results 快照 + 重算计数（前端 resultOf 会回退读 task.results）
  task.results = [];
  // 用 task.resultsMap（持久真相，重启后 resultsByIndex 是空的）重算完成数，
  // 而非内存态 resultsByIndex.size——否则重启后重试会误显示 0 完成
  task.doneCount = Object.keys(task.resultsMap || {}).length;
  task.currentIndex = Math.min(task.currentIndex || 0, minIdx);
  task.message = single ? `已重新入队 1 个失败项` : `已重新入队 ${failedIdx.length} 个失败项`;
  task.updatedAt = Date.now();
  saveTask();
  runDownloadLoop();
  return { ok: true, retried: failedIdx.length + reQueued, message: task.message };
}

// 启动时恢复任务（2026-08-26 修复：重启后下载列表不应消失）
//   · running → 继续下载
//   · paused / done → 恢复任务（列表保留在网页，可继续/重试/查看历史）
//   · preparing（无任何下载项）→ 清理残留
function restorePendingTask() {
  try {
    // 2026-10-15：改走存储层双读 —— SQLite 库优先；库不存在或为空时回落旧 download_task.json。
    //   为什么必须双读：切到 SQLite 之后，旧部署的下载队列还在 json 里，读不到就等于把列表丢掉。
    task = taskStore.loadTask(TASK_FILE) || null;
  } catch (_) { task = null; }
  if (!task) return;
  const hasItems = Array.isArray(task.items) && task.items.length > 0;
  // 2026-08-26 修复（问题：重启后搜索的巨量任务自动恢复海量下载）：
  //   重启后一律恢复为「暂停」状态——保留列表供查看/手动继续，不自动开始下载。
  //   防止搜索批量（几千个 mod）重启后自动海量下载。
  if ((task.status === "running" || task.status === "paused" || task.status === "done") && hasItems) {
    // 保留列表：paused 停在暂停态，done 保持完成态，前端可见
    task.activeItems = [];
    task.currentItem = null;
    task.preparingItem = null;
    task.status = "paused";
    task.pause = true;
    task.abort = false;
    task.message = "已暂停（重启后保留，点「继续」恢复下载）";
    saveTask();
    flushTask();   // 重启恢复：立即落盘，避免节流窗口内进程再次退出导致状态没写
  } else {
    // preparing 且无下载项 → 残留，清理
    task.status = "stopped";
    task.message = "已终止（启动时清理残留任务）";
    try { taskStore.dropStore(TASK_FILE); } catch (_) {}
    task = null;
  }
}

module.exports = {
  getTask,
  getTaskSummary,
  getTaskItems,
  // 2026-10-11：导出以便单测覆盖「追加去重」的语义与复杂度（原 O(n×m) 曾致 12.8 秒无响应）
  planForAppend,
  // 2026-10-11：导出以便单测覆盖 HTML 文件表格「状态」列的数据来源（原读不存在的 f.exists ⇒ 恒为空）
  buildHtmlContent,
  // 2026-10-15：导出以便单测覆盖 HTML 索引对象构建（genIndexHtml 拆分出的纯合并逻辑）
  mergeHtmlFiles,
  mergeHtmlImages,
  // 2026-10-12：导出以便单测覆盖下载请求头（UA 取配置、带 cookie 被 4xx 拒绝时去 cookie 重试）
  downloadToFile,
  startDownloadTask,
  pauseTask,
  resumeTask,
  stopTask,
  setConcurrency,
  setRestoreMode,
  getRestoreMode,
  retryFailed,
  skipItem,
  skipAllFailed,
  restorePendingTask,
  planForAppend, // 2026-09-05 便携测试用：导入追加计划（纯函数，不触碰全局状态）
  runDownloadLoop,
  downloadToFile,
  executeDownloadItem,
  prepareMod,
  findExistingDir,
  rootNameIndex,
  integrityCheck,
  buildHtmlContent,
  parseIndexObj,
  readIndexObj,
  gifLocalName
};
