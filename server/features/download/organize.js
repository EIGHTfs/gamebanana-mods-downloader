// ============================================================
// GameBanana Mod Downloader - 自动整理（2026-08-26）
//   判定规则：扫描 mod 目录，不在 HTML 文件列表（files/images/gifs 文件名）
//   里的文件 = 错误归类的外部 mod 遗留 → 移入游戏根垃圾桶（<根>/.trash）。
//   HTML 现在会 append-merge 记住历史文件（legacy），真正属于本 mod 的文件都在列表里，
//   所以误杀率很低（仅很久以前无 HTML 记录的老 mod 文件可能误移，且垃圾桶可找回）。
//   触发时机：
//     1) 手动建立 HTML 反查索引时：hash-index.rebuild 全库扫描 description.html 顺带清理
//        （2026-08-26 定：下载时 prepareMod 不加清理逻辑，避免事多混乱）
//   找回闭环：移入垃圾桶时保留 GameBanana 原名 → 将来下载该文件真正所属的 mod 时，
//     downloader 的 trash-restore 按原名从垃圾桶找回并归位到正确目录。
//   2026-08-26 修复（严重问题：作者更新只保留新版本，旧版本 zip 被误清）：
//     · 不在列表的文件先按 name-index 反查——命中且 modId 与当前 mod 相同 → 旧版本，
//       保留（下载方追加进 HTML legacy）
//     · 压缩包（zip/rar/7z 等）反查不到也保留——体积大、大概率是本 mod 旧版本（命名
//       差异）或别 mod 文件（其所属 mod 下载时自会处理），误清损失大
//     · 仅图片类（jpg/png/gif/webp 等）不在列表且反查不到（或属别 mod）→ 移入垃圾桶
//       （md5 名图、image_001.jpg 序列名图等历史遗留，体积小且垃圾桶可找回）
//   2026-08-26（完善）：空文件夹处理——完全空目录 / 仅含 description.html
//     的目录（文件被移走/下载失败/解包残留的空壳）→ 整个移入垃圾桶（可恢复，不直接删）。
//     由 rebuild 全库扫描时清理（cleanEmptyDirs）；仓库层目录（角色/代理人/UI 等）受保护。
//   零依赖（fs/path），供 downloader.js / hash-index.js 复用。
// ============================================================
"use strict";
const { PREFIX, envName } = require("../../config/prefix.ts");
const PART_SUFFIX = "." + PREFIX + ".part";

const fs = require("fs");
const path = require("path");
const { parseIndexObj, readIndexObj } = require("../hashindex/index-html");
// 数据目录同源：store/json-dir.js 的 JSON_DIR 跟着 DATA_DIR 走（装成 npm 包后落数据根），
//   这里若自行用 __dirname 推算，就会写进 <...>/node_modules/<pkg>/json ——
//   升级即丢、且包目录可能只读。保留 GAMEBANANA_JSON_DIR（envName("JSON_DIR")）作为显式覆盖。
const JSON_DIR = process.env[envName("JSON_DIR")]
  ? path.resolve(process.env[envName("JSON_DIR")])
  : require("../../shared/store/json-dir").JSON_DIR;
const INDEX_DIR = path.join(JSON_DIR, "index"); // 2026-09-02 按游戏分文件后的索引目录

let nameIndexCache = null; // { at, map } 懒加载 + 缓存（organize 高频调用时避免反复读盘）

// 2026-09-02 索引改为 json/index/<游戏>.json（每文件含 GameBanana/local/name 三块）——
//   合并全部游戏的 name 块作为反查表（原 html-name-index.json 已迁移拆分删除）
function loadNameIndex() {
  const now = Date.now();
  if (nameIndexCache && now - nameIndexCache.at < 60 * 1000) return nameIndexCache.map;
  const map = new Map();
  let files = [];
  try { files = fs.readdirSync(INDEX_DIR).filter((f) => f.endsWith(".json")); } catch (_) {}
  for (const f of files) {
    try {
      const obj = JSON.parse(fs.readFileSync(path.join(INDEX_DIR, f), "utf8"));
      for (const [k, v] of Object.entries(obj.name || {})) if (!map.has(k)) map.set(k, v);
    } catch (_) {}
  }
  nameIndexCache = { at: now, map };
  return map;
}

// parseIndexObj / readIndexObj 抽到 lib/index-html.js（P2 去重）

// 反查文件名属于哪个 modId（name-index 精确名，忽略后缀再查一次）
function lookupModId(fileName) {
  const key = String(fileName || "").toLowerCase().trim();
  if (!key) return "";
  const idx = loadNameIndex();
  const hit = idx.get(key) || idx.get(key.replace(/\.[a-z0-9]+$/i, ""));
  return hit ? String(hit.modId || "") : "";
}

// 压缩包扩展名（旧版本/归档文件都可能是 zip/rar/7z——体积大，误清损失大）
const ARCHIVE_RE = /\.(zip|rar|7z|tar|gz|tar\.gz)$/i;

// 受保护的仓库层目录名（分类层即使空了也不清）：角色/代理人/武器/UI/其他/NPC 等
const PROTECTED_NAMES = new Set([
  "角色", "女武神", "代理人", "武器", "UI", "其他", "NPC", "敌人",
  "Objects", "模型", "音频", "对象", "怪物", "皮肤",
  ".角色", ".代理人", ".女武神",
  "character", "weapon", "skin", "ui", "npc", "enemy", "object", "model", "audio", "other",
  "characters", "weapons", "skins", "npcs", "enemies", "objects", "models"
].map((x) => x.toLowerCase()));

// 目录是否为「空壳」：仅「完全空」（0 文件 0 子目录，排除隐藏/@eaDir/.trash/.git）
// 2026-08-26 修复（实测 1672 个误清）：有 description.html 的目录**不视为空壳**
//   ——HTML 是 mod 记录（可能文件在规范位置、目录留作记录），绝不自动清理；
//   角色/分类目录（Barbara – 芭芭拉 等动态名）也无 HTML，靠「完全空」判定天然保护。
//   仓库层（PROTECTED_NAMES）即使完全空也不清（分类层）。
function isShellDir(dir) {
  const bn = String(path.basename(dir) || "").toLowerCase().trim();
  if (PROTECTED_NAMES.has(bn)) return false; // 仓库层永不视为空壳
  let ents = [];
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return false; }
  const files = ents.filter((e) => e.isFile() && !e.name.startsWith(".") && !e.name.includes("@eaDir"));
  const subdirs = ents.filter((e) => e.isDirectory() && !e.name.startsWith(".") && e.name !== "@eaDir" && e.name !== ".trash" && e.name !== ".git");
  return files.length === 0 && subdirs.length === 0; // 完全空才算
}

// 扫描 root 全树，把空壳目录（完全空）移入 trashDir，**保留原相对路径结构**
//   （清理进垃圾桶保留原目录结构——trashDir/<相对路径>，可恢复、可追溯）
// 自底向上（先清深层，避免父目录因子目录存在不判定为空）；仓库层受保护
// 返回 { moved: [relPath...] }
function cleanEmptyDirs(root, trashDir) {
  const moved = [];
  if (!root || !fs.existsSync(root)) return { moved };
  fs.mkdirSync(trashDir, { recursive: true });
  const walk = (dir) => {
    let ents = [];
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
    // 先递归子目录（自底向上）
    for (const e of ents) {
      if (!e.isDirectory() || e.name.startsWith(".") || e.name === "@eaDir" || e.name === ".trash" || e.name === ".git") continue;
      const p = path.join(dir, e.name);
      walk(p);
      if (isShellDir(p)) {
        const rel = path.relative(root, p); // 相对路径（含层级）
        // 垃圾桶里镜像相对路径：trashDir/<rel>（父目录自动建），同路径冲突时加时间戳后缀
        let trashTarget = path.join(trashDir, rel);
        if (fs.existsSync(trashTarget)) trashTarget = trashTarget + "-" + Date.now();
        try {
          fs.mkdirSync(path.dirname(trashTarget), { recursive: true });
          fs.renameSync(p, trashTarget);
          moved.push(rel);
        } catch (_) {}
      }
    }
  };
  walk(root);
  return { moved };
}

// 扫描 modDir：不在 HTML 文件列表里的文件 → 移入 trashDir（保留原名，同名冲突加前缀）
// modId 参数：当前 mod 的 modId；反查命中同 modId 的文件视为旧版本，保留（返回 kept）
// relDir 参数（可选）：modDir 相对游戏根的路径，移入垃圾桶时镜像到 trashDir/<relDir>/<文件名>，
//   保留来源目录结构（2026-08-26，吸取教训：平铺丢层级难还原）
// 返回 { moved: [文件名], kept: [文件名], skipped: bool, reason: string }
function organizeDir(modDir, trashDir, modId, relDir) {
  const obj = readIndexObj(modDir);
  if (!obj) return { moved: [], kept: [], skipped: true, reason: "无 HTML 索引" };
  const known = new Set(); // 小写文件名集合（files/images/gifs，含 legacy 历史记录）
  for (const f of obj.files || []) if (f && f.file) known.add(String(f.file).toLowerCase());
  for (const im of obj.images || []) {
    if (im) {
      if (im.file) known.add(String(im.file).toLowerCase());
      if (im.GameBananaFile) known.add(String(im.GameBananaFile).toLowerCase());
    }
  }
  for (const g of obj.gifs || []) {
    if (g && g.file) known.add(String(g.file).toLowerCase());
    if (g && g.localFile) known.add(String(g.localFile).toLowerCase()); // 2026-08-30 本地名（URL 前缀）
  }

  let ents = [];
  try { ents = fs.readdirSync(modDir, { withFileTypes: true }); } catch (_) { return { moved: [], kept: [], error: "读取目录失败" }; }
  // 2026-12-02 修：原来这里无条件 mkdirSync(trashDir) + mkdirSync(trashDir/relDir)。
  //   本函数每个 mod 下载完就调一次，而 relDir = 相对游戏根的完整路径
  //   （如「角色/Keqing – 刻晴/[作者] mod名」）⇒ 每下载一个 mod 就在 .trash 里
  //   建出一条完整的空目录树。搬文件分支停用后尤其明显：只留空壳、零文件。
  //   实测 2026-12-02 07:28 原神下载 14 个 mod 后，.trash 里出现 30 个空目录。
  //   现在改为「确实要搬文件时才建目标目录」（见下方 ③ 分支的 mkdir）。
  const moved = [];
  const kept = [];
  const curModId = String(modId || obj.modId || "").trim();
  for (const e of ents) {
    if (!e.isFile()) continue; // 只处理文件（子目录由各自 HTML 管理，不整夹移动）
    const name = e.name;
    if (name === "description.html") continue;
    if (name.startsWith(".")) continue; // 隐藏文件（.DS_Store 等）不动
    // part 文件按主文件名判断（断点续传）：主文件在列表 → 保留 part
    const base = name.endsWith(PART_SUFFIX) ? name.slice(0, -PART_SUFFIX.length) : name;
    if (known.has(String(base).toLowerCase())) continue; // 本 mod 文件（含历史记录）→ 保留
    // 2026-08-26 修复：作者更新只保留新版本，旧版本 zip 从 GameBanana 页面消失。
    //   ① 反查 name-index：命中且 modId == 当前 mod → 旧版本，保留（下载方追加进 HTML）
    const ownerModId = lookupModId(base);
    if (curModId && ownerModId && ownerModId === curModId) {
      kept.push(name);
      continue;
    }
    // ② 压缩包（zip/rar/7z）反查不到/属别 mod → 也保留（体积大，可能是本 mod 旧版本
    //    命名差异，或别 mod 文件——其所属 mod 下载时自会归位；误清损失大）
    if (ARCHIVE_RE.test(base)) {
      kept.push(name);
      continue;
    }
    // ③ 【2026-11-28 已停用】仅图片类不在 HTML 列表 → 移入垃圾桶
    //   停用原因：mod 更新后新版 HTML 的 images 列表只含新图，旧图（序列名图、md5 名图、
    //   预览图）自然不在列表里；lookupModId 又依赖 index 里恰好收录了这张图，收录不到就
    //   「反查失败」，于是被当成遗留垃圾搬进 .trash。实测单库因此累积到 11.7 GB，
    //   而其中大量图片在新位置仍能找到同内容副本——说明它们不是垃圾，是旧版本附件。
    //   判据本身的缺陷：把「我们生成的 HTML」当成文件归属的唯一真相，而 HTML 只描述
    //   当前版本；「不在列表」≠「不属于这个 mod」。
    //   保留原实现以便需要时恢复（例如确实要清理串进目录的外来图片）。
    // const src = path.join(modDir, name);
    // // 2026-08-26：垃圾桶保留来源目录结构（trashDir/<relDir>/<文件名>）
    // const baseTrashDir = relDir ? path.join(trashDir, relDir) : trashDir;
    // // 恢复时必须在此处建目标目录（不能提到循环外预建，否则又会产生空 .trash 树）
    // fs.mkdirSync(baseTrashDir, { recursive: true });
    // let dst = path.join(baseTrashDir, name);
    // if (fs.existsSync(dst)) dst = path.join(baseTrashDir, `auto-整理-${Date.now()}-${name}`);
    // try {
    //   fs.renameSync(src, dst);
    //   moved.push(name);
    // } catch (_) {
    //   // 跨卷/失败 → 复制再删源
    //   try { fs.copyFileSync(src, dst); fs.unlinkSync(src); moved.push(name); } catch (_) {}
    // }
  }
  return { moved, kept, skipped: false };
}

module.exports = { organizeDir, readIndexObj, parseIndexObj, lookupModId, cleanEmptyDirs, isShellDir };
