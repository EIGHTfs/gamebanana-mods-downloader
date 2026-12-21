// lib/index-html.js —— description.html 内嵌「机器可读索引块」的读写（P2 去重）
//   块格式：<script id="{scriptTagId('index')}" type="application/json">{ schema:1, ... }</script>
//   原 4 处重复（downloader/organize/hash-index/incomplete-scan）合一，逻辑原样搬。
"use strict";
const { scriptTagId } = require("../../config/prefix.ts");

const fs = require("fs");
const path = require("path");

const INDEX_TAG_ID = scriptTagId("index");

// 写索引块（供 downloader.buildHtmlContent 内嵌）
function buildIndexBlock(obj) {
  return `<script id="${INDEX_TAG_ID}" type="application/json">\n` +
    JSON.stringify(obj, null, 2) +
    `\n</script>`;
}

// 解析索引块（schema!==1 视为无效）
function parseIndexObj(html) {
  if (!html) return null;
  const re = new RegExp(`<script id="${INDEX_TAG_ID}"[^>]*>([\\s\\S]*?)<\\/script>`);
  const m = html.match(re);
  if (!m) return null;
  try {
    const obj = JSON.parse(m[1]);
    if (obj && obj.schema === 1) return obj;
  } catch (_) { /* JSON 解析失败，返回 null */ }
  return null;
}

// 读 modDir/description.html 并解析（不存在/解析失败返回 null）
// 注意：使用同步 IO 是因为此函数在批量扫描中调用，文件通常很小（<10KB）
// 2026-10-12：按**调用点**计数——meter 在模块加载时创建一次（站点固定，热路径零开销）
const indexReadIo = require("../browse/io-monitor").meter("index-read", "index-html.js:readIndexObj");

function readIndexObj(modDir) {
  const p = path.join(modDir, "description.html");
  if (!fs.existsSync(p)) return null;
  try {
    const html = fs.readFileSync(p, "utf8");
    // 2026-10-11：IO 归因——索引读取按实际字节自报（见 lib/io-monitor.js）
    // 2026-10-12：改用按调用点的 meter（站点固定，热路径零开销）
    try { indexReadIo(html.length); } catch (_) {}
    return parseIndexObj(html);
  } catch (_) { return null; }
}

module.exports = { INDEX_TAG_ID, buildIndexBlock, parseIndexObj, readIndexObj };
