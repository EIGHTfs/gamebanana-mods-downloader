// ============================================================
// GameBanana Mod Downloader - 前端主逻辑（tab + 轮询）
// ============================================================
"use strict";

const $ = (sel) => document.querySelector(sel);

let settings = null;
let searchResults = [];
// 2026-10-09：已渲染到列表里的 modId 集合（增量渲染用）。
// 背景（实测）：搜索任务每 2 秒轮询一次 → searchResults = t.results; renderSearchResults()，
//   而旧实现每次整块重建 #searchResultList.innerHTML ⇒ 用户刚勾的复选框被全部清空，
//   表现为「1680 项点全选后点下载无效」（实测：全选后 +145ms 勾中 1680，+830ms 变 0）；
//   同时 1680 行每 2 秒白重建一次。改为增量渲染：只追加尚未渲染的行，已有行的 DOM 与勾选状态保持不动。
let renderedIds = new Set();
let searchPollTimer = null;
let taskPollTimer = null;

// 会话 cookie 兜底（2026-10-14 实测故障）：
//   Cookie 按 host 隔离、**不看端口** —— 同一台机器有多个地址（多网卡 IP / 主机名 / zerotier），
//   换个地址打开就带不上 cookie，前端一遇 401 就跳登录页，表现为「刚登录又要登录」。
//   实测：GameBanana 今天 3 次登录全部签了 30 天、服务端当天未重启，说明丢的不是服务端会话而是 cookie。
//   服务端 extractToken() 本就支持 Authorization: Bearer（server/auth/auth.js），
//   因此登录时把服务端返回的 token 存本地、请求时一并带上：cookie 丢失也能免登录。
const AUTH_TOKEN_KEY = "auth-token";
function readAuthToken() {
  try { return localStorage.getItem(AUTH_TOKEN_KEY) || ""; } catch (_) { return ""; }
}
function saveAuthToken(t) {
  try { t ? localStorage.setItem(AUTH_TOKEN_KEY, t) : localStorage.removeItem(AUTH_TOKEN_KEY); } catch (_) {}
}
/** 给请求配置补上 Bearer 头；没有 token 时原样返回（不影响原有 cookie 鉴权） */
function withAuth(opts) {
  const o = Object.assign({}, opts || {});
  const t = readAuthToken();
  if (t) o.headers = Object.assign({}, o.headers || {}, { Authorization: "Bearer " + t });
  return o;
}

async function api(path, method = "GET", body) {
  const opts = { method, headers: {} };
  if (body !== undefined) {
    opts.headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(body);
  }
  const r = await fetch(path, withAuth(opts));
  if (r.status === 401) {
    location.href = "/login.html";
    throw new Error("未登录");
  }
  return r.json();
}

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// 2026-08-31 优美化：统一状态行写入（文本 + 样式），替代散落的 textContent/className 样板
function setStatus(el, msg, type) {
  if (!el) return;
  el.textContent = msg;
  el.className = type && type !== "status" ? "status " + type : "status";
}

// 2026-09-02 任务 json 导出：浏览器端生成 Blob 下载文件
function downloadJsonFile(obj, filename) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename || "download.json";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 300);
}

// 2026-09-01 悬浮提示（右下角 toast，自动淡出；保存设置等操作反馈用）
let _toastTimer = null;
function showToast(msg, type) {
  let el = $("#appToast");
  if (!el) {
    el = document.createElement("div");
    el.id = "appToast";
    el.className = "app-toast";
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.className = "app-toast " + (type === "err" ? "err" : "ok") + " show";
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => { el.classList.remove("show"); }, 3200);
}

function fmtTs(ts) {
  if (!ts) return "-";
  const d = new Date(ts * 1000);
  return isNaN(d.getTime()) ? "-" : d.toLocaleString("zh-CN", { hour12: false });
}

function typeIcon(t) {
  switch (t) {
    case "file": return "📦";
    case "image": return "🖼";
    case "blocked": return "🚫";
    case "skipped": return "⏭";
    case "error": return "⚠";
    default: return "•";
  }
}

function typeLabel(t) {
  switch (t) {
    case "file": return "文件";
    case "image": return "图片";
    case "blocked": return "已屏蔽";
    case "skipped": return "已忽略";
    case "error": return "错误";
    default: return t;
  }
}

// ---------- Tab 切换 ----------
function bindTabs() {
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
      tab.classList.add("active");
      $("#panel-" + tab.dataset.tab).classList.add("active");
      try { history.replaceState(null, "", "#" + tab.dataset.tab); } catch (_) {}
    });
  });
  window.addEventListener("hashchange", () => {
    const name = location.hash.replace(/^#/, "");
    if (name && document.querySelector(`.tab[data-tab="${name}"]`)) switchTab(name);
  });
  const initial = location.hash.replace(/^#/, "");
  if (initial && document.querySelector(`.tab[data-tab="${initial}"]`)) switchTab(initial);
}

function switchTab(name) {
  const tab = document.querySelector(`.tab[data-tab="${name}"]`);
  if (tab) tab.click();
}

// ---------- 批量下载 ----------
// 2026-09-03：「浏览器插件以前可以选择下载内容比如图片，压缩包」
// 勾选即时写入 /api/settings 的 downloadToggles；搜索「下载勾选项」也走同一份 config，不必每次 POST 再带。
function currentDownloadToggles() {
  const filesEl = $("#dlToggleFiles");
  const imagesEl = $("#dlToggleImages");
  return {
    files: filesEl ? filesEl.checked : true,
    images: imagesEl ? imagesEl.checked : true
  };
}

async function persistDownloadToggles() {
  const downloadToggles = currentDownloadToggles();
  try {
    const r = await api("/api/settings", "POST", { downloadToggles });
    if (r && r.ok && r.settings) settings = r.settings;
  } catch (_) {}
  return downloadToggles;
}

function bindDownloadToggles() {
  ["dlToggleFiles", "dlToggleImages"].forEach((id) => {
    const el = $("#" + id);
    if (!el) return;
    el.addEventListener("change", () => { persistDownloadToggles(); });
  });
}

function bindBatch() {
  $("#batchBtn").addEventListener("click", async () => {
    const links = $("#batchInput").value.split("\n").map((s) => s.trim()).filter((s) => s);
    if (!links.length) { $("#batchStatus").textContent = "请输入链接"; return; }
    $("#batchBtn").disabled = true;
    $("#batchStatus").textContent = "启动中…";
    try {
      await persistDownloadToggles();
      const r = await api("/api/download", "POST", { links });
      if (!r.ok) throw new Error(r.error || "启动失败");
      $("#batchStatus").textContent = `已启动后台下载（${links.length} 个 mod），进度见「下载进度」标签`;
      $("#batchStatus").className = "status ok";
      switchTab("progress");
    } catch (e) {
      $("#batchStatus").textContent = "启动失败：" + e.message;
      $("#batchStatus").className = "status err";
    } finally {
      $("#batchBtn").disabled = false;
    }
  });
  $("#clearBtn").addEventListener("click", () => {
    $("#batchInput").value = "";
    $("#batchStatus").textContent = "";
  });
}

// ---------- 搜索 ----------
function loadGameSelects() {
  api("/api/games").then((r) => {
    if (!(r && r.ok && r.games)) return;
    const opts = '<option value="">— 请选择游戏 —</option>' +
      Object.entries(r.games).map(([name, entry]) =>
        `<option value="${esc(name)}">${esc(entry && entry.cn ? entry.cn + "（" + name + "）" : name)}</option>`).join("");
    $("#searchGameSelect").innerHTML = opts;
    const mm = $("#mmGameSelect");
    if (mm) mm.innerHTML = opts;
    const mmAdd = $("#mmAddGame");
    if (mmAdd) mmAdd.innerHTML = opts;
    const mmEmpty = $("#mmEmptyGame");
    if (mmEmpty) mmEmpty.innerHTML = opts;
    // 2026-09-02 重建索引按游戏：下拉复用已配置游戏列表（值为游戏名）
    const hrg = $("#hashRebuildGame");
    if (hrg) {
      const saved = hrg.value;
      hrg.innerHTML = '<option value="">全部游戏</option>' +
        Object.entries(r.games).map(([name, entry]) =>
          `<option value="${esc(name)}">${esc(entry && entry.cn ? entry.cn + "（" + name + "）" : name)}</option>`).join("");
      hrg.value = saved;
    }
  }).catch(() => {});
}

function bindSearch() {
  bindSearchDates();
  bindSearchStart();
  bindSearchStopClear();
  bindSearchExport();
  bindSearchImport();
  bindSearchSelectAll();
  bindSearchSave();
  bindSearchDownloadSelected();
}

// 搜索日期初始化 + 最早日期按钮
function bindSearchDates() {
  const localDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  // 开始和结束都默认今天（bindInputs 内部也会兜底，这里提前填好防闪烁）
  const today = (window.SearchDateRange && SearchDateRange.todayYmd()) || localDate(new Date());
  if (!$("#searchStart").value) $("#searchStart").value = today;
  if (!$("#searchEnd").value) $("#searchEnd").value = today;
  if (window.SearchDateRange && $("#searchStart") && $("#searchEnd")) {
    SearchDateRange.bindInputs($("#searchStart"), $("#searchEnd"), function () {
      $("#searchStatus").textContent = "已自动修正日期范围";
    });
  }

  $("#earliestBtn").addEventListener("click", () => {
    $("#searchStart").value = (window.SearchDateRange && SearchDateRange.EARLIEST) || "2000-01-01";
    if (window.SearchDateRange && $("#searchEnd")) {
      const r = SearchDateRange.enforceDateRules($("#searchStart").value, $("#searchEnd").value);
      $("#searchStart").value = r.startDate;
      $("#searchEnd").value = r.endDate;
    }
    $("#searchStatus").textContent = "开始日期已设为最早（2000-01-01）";
  });
}

// 启动按时间搜索
function bindSearchStart() {
  $("#searchBtn").addEventListener("click", async () => {
    const range = window.SearchDateRange
      ? SearchDateRange.enforceDateRules($("#searchStart").value, $("#searchEnd").value)
      : { startDate: $("#searchStart").value || "2000-01-01", endDate: $("#searchEnd").value };
    $("#searchStart").value = range.startDate;
    $("#searchEnd").value = range.endDate;
    const startDate = range.startDate || "2000-01-01";
    const endDate = range.endDate;
    if (!endDate) { $("#searchStatus").textContent = "请选择结束日期"; return; }
    const game = $("#searchGameSelect").value;
    if (!game) { $("#searchStatus").textContent = "请选择要筛选的游戏"; return; }
    const contentFilter = [];
    if ($("#filterNormal").checked) contentFilter.push("normal");
    if ($("#filterNsfw").checked) contentFilter.push("nsfw");
    if (!contentFilter.length) { $("#searchStatus").textContent = "请至少选择一个内容分级"; return; }
    $("#searchBtn").disabled = true;
    $("#searchStatus").textContent = "启动搜索…";
    try {
      // 2026-08-26 修复（问题：中途搜了别的没覆盖旧搜索）：
      //   先停掉旧搜索（避免「已有搜索任务」报错 + 旧结果残留），再启动新搜索
      try { await api("/api/search/stop", "POST", {}); } catch (_) {}
      // 清空旧的搜索结果显示
      searchResults = [];
      const resEl = $("#searchResult");
      if (resEl) resEl.innerHTML = "";
      const r = await api("/api/search", "POST", { startDate, endDate, contentFilter, games: [game] });
      if (!r.ok) throw new Error(r.error || "启动失败");
      $("#searchStatus").textContent = "搜索中…（后台运行，可切换标签）";
      $("#searchStatus").className = "status";
      $("#stopSearchBtn").style.display = "inline-block";
      startSearchPoll();
    } catch (e) {
      $("#searchStatus").textContent = "搜索失败：" + e.message;
      $("#searchStatus").className = "status err";
      $("#searchBtn").disabled = false;
    }
  });
}

// 停止 / 清空搜索
function bindSearchStopClear() {
  $("#stopSearchBtn").addEventListener("click", async () => {
    await api("/api/search/stop", "POST", {});
    $("#stopSearchBtn").style.display = "none";
    $("#searchBtn").disabled = false;
    $("#searchStatus").textContent = "已停止搜索（保留已找到的结果）";
  });

  $("#clearSearchBtn").addEventListener("click", async () => {
    searchResults = [];
    renderSearchResults(true);   // 清空 → 全量重建（重置增量状态）
    await api("/api/search/clear", "POST", {});
    $("#searchStatus").textContent = "列表已清空";
  });
}

// 导出搜索记录（备份、迁移、手动恢复）
function bindSearchExport() {
  $("#exportSearchBtn").addEventListener("click", async () => {
    try {
      const r = await fetch("/api/search/export", withAuth({}));
      if (r.status === 401) { location.href = "/login.html"; return; }
      const blob = await r.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "GameBanana-search-records-" + new Date().toISOString().slice(0, 10) + ".jsonl";
      a.click();
      URL.revokeObjectURL(a.href);
      $("#searchStatus").textContent = "已导出搜索记录 JSONL";
    } catch (e) {
      $("#searchStatus").textContent = "导出失败: " + e.message;
      $("#searchStatus").className = "status err";
    }
  });
}

// 导入搜索记录（JSONL 导出文件，或旧 JSON：数组 / {results:[...]} / {records:[...]}）
function bindSearchImport() {
  $("#importSearchBtn").addEventListener("click", () => { $("#importSearchFile").click(); });
  $("#importSearchFile").addEventListener("change", async (ev) => {
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    $("#searchStatus").textContent = "正在导入 " + file.name + " …";
    try {
      const text = await file.text();
      if (!text.trim()) { $("#searchStatus").textContent = "导入失败: 文件是空的"; $("#searchStatus").className = "status err"; ev.target.value = ""; return; }
      // 搜索记录导出就是 JSONL：原文交给服务端解析（不在浏览器 JSON.parse —— JSONL 整体不是合法 JSON）。
      //   服务端同时兼容旧的 JSON 文件（数组 / {results:[…]} / {records:[…]}）。
      const r = await api("/api/search/import", "POST", { json: text });
      if (!r.ok) throw new Error(r.error || "导入失败");
      // 刷新显示：重新拉取合并后的 cache
      const c = await api("/api/search/cache");
      if (c.cache && c.cache.results) { searchResults = c.cache.results; renderSearchResults(true); }   // 载入缓存 = 新结果集 → 全量重建
      $("#searchStatus").textContent = `✅ 导入完成：新增 ${r.added} 条，覆盖 ${r.replaced} 条，当前共 ${r.total} 条`;
      $("#searchStatus").className = "status";
    } catch (e) {
      $("#searchStatus").textContent = "导入失败: " + e.message;
      $("#searchStatus").className = "status err";
    } finally {
      ev.target.value = ""; // 允许再次选择同一文件
    }
  });
}

// 全选/全不选（全选依据普通/NSFW 筛选）
function bindSearchSelectAll() {
  // 2026-08-31：全选也依据上面搜索功能部分的 普通/NSFW 筛选（只勾选符合筛选的）
  $("#selectAllBtn").addEventListener("click", () => {
    const wantNormal = $("#filterNormal").checked;
    const wantNsfw = $("#filterNsfw").checked;
    // 2026-10-09 改：先按 modId 建索引（O(n)），替代「每个复选框都 searchResults.find()」的 O(n²)。
    //   实测 1680 项时旧写法要做 ~280 万次比较（约 119ms，随条数平方增长）。
    const byId = new Map(searchResults.map((x) => [String(x.modId), x]));
    document.querySelectorAll("#searchResultList input[type=checkbox]").forEach((cb) => {
      const it = byId.get(cb.id.replace(/^cb-/, ""));
      cb.checked = !!it && (it.isNsfw ? wantNsfw : wantNormal);
    });
  });
  $("#selectNoneBtn").addEventListener("click", () => {
    document.querySelectorAll("#searchResultList input[type=checkbox]").forEach((cb) => (cb.checked = false));
  });
}

// 保存搜索结果（覆盖写入 search_cache.json）
function bindSearchSave() {
  $("#saveSearchBtn").addEventListener("click", async () => {
    try {
      const r = await api("/api/search/save", "POST", { results: searchResults });
      if (!r.ok) throw new Error(r.error || "保存失败");
      $("#searchStatus").textContent = `✅ 已保存 ${r.total} 条到 search_cache.json`;
      $("#searchStatus").className = "status ok";
    } catch (e) {
      $("#searchStatus").textContent = "保存失败: " + e.message;
      $("#searchStatus").className = "status err";
    }
  });
}

// 下载选中项（勾选的搜索结果显示 mod → 启动后台下载）
function bindSearchDownloadSelected() {
  $("#downloadSelectedBtn").addEventListener("click", async () => {
    // 2026-10-09 改：一次性拿全部已勾选 id（Set），替代「每个结果都 getElementById」的逐条查询
    const checkedIds = new Set(
      Array.from(document.querySelectorAll("#searchResultList input[type=checkbox]"))
        .filter((cb) => cb.checked)
        .map((cb) => cb.id.replace(/^cb-/, ""))
    );
    const selected = searchResults.filter((it) => checkedIds.has(String(it.modId)));
    if (!selected.length) { $("#searchStatus").textContent = "请先勾选要下载的 mod"; return; }
    $("#searchStatus").textContent = `正在启动 ${selected.length} 个 mod 的下载…`;
    try {
      await persistDownloadToggles();
      const r = await api("/api/download-selected", "POST", { items: selected });
      if (!r.ok) throw new Error(r.error || "启动失败");
      $("#searchStatus").textContent = `已启动后台下载（${selected.length} 个 mod），进度见「下载进度」标签`;
      $("#searchStatus").className = "status ok";
      switchTab("progress");
    } catch (e) {
      $("#searchStatus").textContent = "启动失败：" + e.message;
      $("#searchStatus").className = "status err";
    }
  });
}

async function keywordSearch() {
  const q = ($("#kwInput").value || "").trim();
  const game = $("#searchGameSelect").value;
  const st = $("#kwStatus");
  if (!q || !game) { if (st) setStatus(st, "请输入关键词并选择游戏", "err"); return; }
  if (st) { setStatus(st, "搜索中…", ""); }
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await api("/api/keyword-search?q=" + encodeURIComponent(q) + "&game=" + encodeURIComponent(game) + "&perpage=50&max=100");
      if (!r || !r.ok) throw new Error((r && r.error) || "search failed");
      searchResults = r.results || [];
      // 2026-08-31：关键词搜索也按 普通/NSFW 筛选（与时间搜索共用筛选）
      const wantNormal = $("#filterNormal") ? $("#filterNormal").checked : true;
      const wantNsfw = $("#filterNsfw") ? $("#filterNsfw").checked : true;
      if (!(wantNormal && wantNsfw)) {
        searchResults = searchResults.filter((it) => (it.isNsfw ? wantNsfw : wantNormal));
      }
      renderSearchResults(true);   // 关键词搜索 = 新结果集 → 全量重建
      if (st) {
        const norm = r.normalized ? `（${r.normalized.from} → ${r.normalized.to}）` : "";
        st.textContent = `关键词「${q}」${norm}: ${searchResults.length} 个结果${(wantNormal && wantNsfw) ? "" : "（已按分级筛选）"}`;
        st.className = "status ok";
      }
      return;
    } catch (e) {
      if (attempt < 2) { if (st) { setStatus(st, "网络抖动，重试 " + (attempt + 1) + "/2…", ""); } await new Promise((r2) => setTimeout(r2, 1500)); }
      else { if (st) setStatus(st, "搜索失败: " + e.message, "err"); }
    }
  }
}

function bindKeywordSearch() {
  // 关键词搜索入口保留（2026-10-08：它是独立功能，浏览器扩展 crx/extension/search.js 也走同一端点；
  //   只有「选角色」改成了按角色分类抓取，见下方 pickRole）。
  $("#kwSearchBtn").addEventListener("click", keywordSearch);
  $("#kwInput").addEventListener("keydown", (e) => { if (e.key === "Enter") keywordSearch(); });

  // ---- 2026-08-27：搜索页「选角色」——从香蕉网获取角色列表（同设置页手动添加映射的机制，仓库目录写死"角色"）----
  const roleInput = $("#kwRoleInput");
  const roleCombo = $("#kwRoleCombo");
  let kwRoleChars = [];
  // 选游戏后加载角色列表（照搬设置页 loadGbCharacters，独立存 kwRoleChars）
  $("#searchGameSelect").addEventListener("change", async () => {
    const game = $("#searchGameSelect").value;
    if (!game) { roleInput.disabled = true; roleInput.value = ""; kwRoleChars = []; return; }
    roleInput.disabled = false;
    roleInput.placeholder = "加载角色…";
    const st = $("#kwStatus");
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const r = await api("/api/GameBanana-characters?game=" + encodeURIComponent(game));
        if (!r.ok) throw new Error(r.error || "获取失败");
        // 2026-10-08：角色缓存改为对象数组 [{name,url}]，这里只取名字（兼容旧的字符串数组）
        kwRoleChars = (r.characters || []).map((c) => (typeof c === "string" ? c : c.name)).filter(Boolean);
        roleInput.placeholder = "输入过滤";
        if (st) setStatus(st, `已加载 ${kwRoleChars.length} 个角色${r.fromCache ? "（缓存）" : ""}（选角色后自动搜索；设置页可手动刷新）`, "ok");
        return;
      } catch (e) {
        if (attempt === 0) { if (st) { setStatus(st, "获取角色列表失败，重试…", ""); } await new Promise((r2) => setTimeout(r2, 1200)); }
        else { if (st) setStatus(st, "获取角色列表失败: " + e.message, "err"); roleInput.placeholder = "加载失败，可手动输入"; }
      }
    }
  });
  // 自绘过滤下拉（照搬设置页 renderCombo）
  function renderRoleCombo(filter) {
    const q = String(filter || "").trim().toLowerCase();
    const matched = q ? kwRoleChars.filter((c) => c.toLowerCase().includes(q)) : kwRoleChars;
    const shown = matched.slice(0, 20);
    if (!shown.length) { roleCombo.innerHTML = '<div class="combo-empty">无匹配角色</div>'; roleCombo.style.display = "block"; return; }
    roleCombo.innerHTML = shown.map((c) => `<div class="combo-item" data-v="${esc(c)}">${esc(c)}</div>`).join("");
    roleCombo.style.display = "block";
  }
  roleInput.addEventListener("focus", () => { if (!roleInput.disabled) renderRoleCombo(roleInput.value); });
  roleInput.addEventListener("input", () => renderRoleCombo(roleInput.value));
  roleInput.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      const items = document.querySelectorAll("#kwRoleCombo .combo-item");
      if (items.length) { e.preventDefault(); const cur = document.querySelector("#kwRoleCombo .combo-item.hover") || items[0]; cur.classList.remove("hover"); (cur.nextElementSibling || items[0]).classList.add("hover"); }
    } else if (e.key === "ArrowUp") {
      const items = document.querySelectorAll("#kwRoleCombo .combo-item");
      if (items.length) { e.preventDefault(); const cur = document.querySelector("#kwRoleCombo .combo-item.hover") || items[0]; cur.classList.remove("hover"); (cur.previousElementSibling || items[items.length - 1]).classList.add("hover"); }
    } else if (e.key === "Enter") {
      const cur = document.querySelector("#kwRoleCombo .combo-item.hover");
      if (cur) { e.preventDefault(); roleInput.value = cur.dataset.v; roleCombo.style.display = "none"; pickRole(cur.dataset.v); }
    } else if (e.key === "Escape") {
      roleCombo.style.display = "none";
    }
  });
  document.addEventListener("click", (e) => {
    const item = e.target.closest && e.target.closest("#kwRoleCombo .combo-item");
    if (item) { roleInput.value = item.dataset.v; roleCombo.style.display = "none"; pickRole(item.dataset.v); return; }
    if (!e.target.closest("#kwRoleInput") && !e.target.closest("#kwRoleCombo")) roleCombo.style.display = "none";
  });
  // 2026-10-08：② 按角色通道 —— 选中角色 → 按该角色的**香蕉网分类**抓取全部 mod
  //   （原实现是填关键词走关键词搜索，只按标题匹配、会漏；现在走 /api/role-mods：
  //     角色网址 → catId → 该分类下全量）。与①关键词通道相互独立，各自有自己的按钮。
  async function pickRole(name) {
    const game = $("#searchGameSelect").value;
    const st = $("#kwStatus");
    if (!game) { if (st) setStatus(st, "请先选择游戏", "err"); return; }
    if (!name) { if (st) setStatus(st, "请先选择角色", "err"); return; }
    if (st) setStatus(st, `按角色「${name}」的分类抓取…`, "");
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const r = await api("/api/role-mods?game=" + encodeURIComponent(game) + "&role=" + encodeURIComponent(name) + "&perpage=100");
        if (!r || !r.ok) throw new Error((r && r.error) || "抓取失败");
        searchResults = r.results || [];
        // 与时间搜索共用「普通/NSFW」筛选
        const wantNormal = $("#filterNormal") ? $("#filterNormal").checked : true;
        const wantNsfw = $("#filterNsfw") ? $("#filterNsfw").checked : true;
        if (!(wantNormal && wantNsfw)) {
          searchResults = searchResults.filter((it) => (it.isNsfw ? wantNsfw : wantNormal));
        }
        renderSearchResults(true);   // 按角色抓取 = 新结果集 → 全量重建
        if (st) {
          st.textContent = `角色「${name}」（分类 ${r.catId || "-"}）: ${searchResults.length} 个结果${(wantNormal && wantNsfw) ? "" : "（已按分级筛选）"}`;
          st.className = "status ok";
        }
        return;
      } catch (e) {
        if (attempt < 2) { if (st) { setStatus(st, "网络抖动，重试 " + (attempt + 1) + "/2…", ""); } await new Promise((r2) => setTimeout(r2, 1500)); }
        else { if (st) setStatus(st, "抓取失败: " + e.message, "err"); }
      }
    }
  }
  // ② 通道的显式按钮：按输入框里当前的角色名抓取（与下拉选中同一入口）
  $("#roleSearchBtn").addEventListener("click", () => pickRole(($("#kwRoleInput").value || "").trim()));
}

function startSearchPoll() {
  if (searchPollTimer) clearInterval(searchPollTimer);
  // 2026-08-31 防重入：上一次请求未返回时跳过本次（原实现无标志，慢响应会堆叠）
  let inFlight = false;
  searchPollTimer = setInterval(async () => {
    if (inFlight) return;
    inFlight = true;
    try {
      const r = await api("/api/search-status");
      const t = r.task;
      if (!t) return;
      if (t.status === "running") {
        $("#searchStatus").textContent = t.message + "（后台运行中）";
      } else {
        clearInterval(searchPollTimer);
        searchPollTimer = null;
        $("#searchBtn").disabled = false;
        $("#stopSearchBtn").style.display = "none";
        $("#searchStatus").textContent = t.message;
        $("#searchStatus").className = "status ok";
      }
      if (t.results) {
        searchResults = t.results;
        renderSearchResults();
      }
    } catch (_) {}
    finally { inFlight = false; }
  }, 2000);
}

/** 渲染搜索结果列表。
 *  @param {boolean} reset 结果集被整体替换（新搜索/清空/载入缓存）时传 true → 全量重建；
 *                         默认 false → **增量追加**（搜索任务只增不减，保留已有行与用户勾选）。
 *  2026-10-09 改：原来无条件整块重建 innerHTML，导致搜索轮询每 2 秒清空用户勾选（且 1680 行重复重建）。 */
function renderSearchResults(reset) {
  const list = $("#searchResultList");
  $("#resultCount").textContent = `共 ${searchResults.length} 个`;
  if (!searchResults.length) {
    list.innerHTML = '<div class="empty">暂无结果</div>';
    renderedIds.clear();
    return;
  }
  // 需要全量重建的兜底情形：显式 reset / 列表为空 / 结果被换成另一批（首项变了或变少）
  const firstKey = String(searchResults[0].modId);
  const needFull = reset === true
    || !list.querySelector(".result-item")
    || searchResults.length < renderedIds.size
    || !renderedIds.has(firstKey);
  if (needFull) { list.innerHTML = ""; renderedIds.clear(); }

  const rowHtml = (it) => `
    <div class="result-item">
      <input type="checkbox" id="cb-${it.modId}">
      <span class="badge ${it.isNsfw ? "nsfw" : "normal"}">${it.isNsfw ? "NSFW" : "普通"}</span>
      <span class="name"><a href="${esc(it.profileUrl)}" target="_blank">${esc(it.name)}</a></span>
      <span class="meta">${esc(it.game)} · ${esc(it.author)}</span>
      <span class="meta">${(() => { const a = fmtTs(it.dateAdded); return a !== "-" ? a : fmtTs(it.dateUpdated); })()}</span>
    </div>`;
  const frag = document.createDocumentFragment();
  let added = 0;
  for (const it of searchResults) {
    const key = String(it.modId);
    if (renderedIds.has(key)) continue;   // 已渲染过 → 保持原 DOM（勾选状态不丢）
    const tmp = document.createElement("div");
    tmp.innerHTML = rowHtml(it);
    frag.appendChild(tmp.firstElementChild);
    renderedIds.add(key);
    added++;
  }
  if (added) list.appendChild(frag);

  // 旧实现（保留备查，勿删）：
  // $("#searchResultList").innerHTML = searchResults.map((it) => `...rows...`).join("");
}

// ---------- 下载进度 ----------
function bindProgress() {
  bindTaskControlButtons();
  bindRowActionDelegation();
  bindConcurrencyControl();
  bindRestoreMode();
  startTaskPoll();
}

// 2026-10-11 P0-2：进度页数据 = 后端摘要（状态/统计/活动项）+ 按需拉取的「未完成项」分页。
//   为什么：/api/task 原来回整个任务（3.6 万项 ⇒ 34.3MB/次 × 每 2 秒 ≈17MB/s），页面被拖死。
//   这里把「摘要 + 未完成项」拼成 renderTask 需要的形状（items 用稀疏数组、resultsMap 只放未完成项），
//   渲染逻辑本身不用改。
async function loadTaskView() {
  const r = await api("/api/task");
  const t = r && r.task;
  if (!t) return null;
  // 2026-10-12：列表移除方式跟随设置 ——
  //   "group"（默认）= 整组完成才一起移除：该 mod 还有未完成项时，已完成项（含预览图）仍留在列表
  //   "file"         = 每个文件完成即移除（P0-2 之后的行为）
  //   后端 getTaskItems 对应 filter="group" / "open"。
  const removalSel = $("#taskListRemoval");
  if (removalSel) {
    if (!removalSel._gbmdBound) {
      removalSel._gbmdBound = true;
      removalSel.addEventListener("change", async () => {
        try { await api("/api/settings", "POST", { taskListRemoval: removalSel.value }); } catch (_) {}
      });
    }
    if (settings) removalSel.value = settings.taskListRemoval || "group";
  }
  const removalMode = (settings && settings.taskListRemoval) === "file" ? "file" : "group";
  const page = await api("/api/task/items?filter=" + (removalMode === "file" ? "open" : "group") + "&limit=2000");
  const merged = Object.assign({}, t, { items: [], resultsMap: {} });
  for (const row of ((page && page.items) || [])) {
    if (!row || row.idx == null) continue;
    merged.items[row.idx] = row.item;
    if (row.result) merged.resultsMap[row.idx] = row.result;
  }
  merged.openTotal = (page && page.total) || 0;
  return merged;
}

// 暂停/继续/停止后立即刷新列表（不等 2s 轮询）+ 停止清空列表
async function refreshTaskView() {
  try {
    const t = await loadTaskView();
    if (t) renderTask(t);
  } catch (_) {}
}

// 任务总控按钮：暂停/继续/停止/全局重试/一键清除失败
function bindTaskControlButtons() {
  $("#pauseBtn").addEventListener("click", async () => {
    const r = await api("/api/task/pause", "POST", {});
    if (r && r.ok) refreshTaskView();
  });
  $("#resumeBtn").addEventListener("click", async () => {
    const r = await api("/api/task/resume", "POST", {});
    if (r && r.ok) refreshTaskView();
  });
  $("#stopBtn").addEventListener("click", async () => {
    const r = await api("/api/task/stop", "POST", {});
    if (r && r.ok) {
      refreshTaskView(); // 立即刷新（task=null → 列表清空显示"暂无任务"）
    }
  });
  $("#retryBtn").addEventListener("click", async () => {
    const r = await api("/api/task/retry-failed", "POST", {});
    if (r && r.ok) { if (r.message) showFeedback(r.message, "ok"); try { const t = await loadTaskView(); if (t) renderTask(t); } catch (_) {} }
    else showFeedback((r && r.error) || "重试失败", "err");
  });
  // 2026-08-26 加回：一键清除下载失败（失败项标记跳过，前端立即消失）
  $("#clearFailBtn").addEventListener("click", async () => {
    const r = await api("/api/skip-all-failed", "POST", {});
    if (r && r.ok) { if (r.skipped > 0 && r.message) showFeedback(r.message, "ok"); try { const t = await loadTaskView(); if (t) renderTask(t); } catch (_) {} }
    else showFeedback((r && r.error) || "清除失败失败", "err");
  });
}

// 2026-09-18 新增：预览图灯箱——点缩略图放大，点遮罩 / Esc / 滚轮 关闭
let lightboxEl = null;
function closeLightbox() {
  if (!lightboxEl) return;
  lightboxEl.remove();
  lightboxEl = null;
  document.removeEventListener("keydown", onLightboxKey);
  document.removeEventListener("wheel", onLightboxWheel);
}
function onLightboxKey(e) { if (e.key === "Escape") closeLightbox(); }
function onLightboxWheel() { closeLightbox(); }
function openLightbox(src, cap) {
  closeLightbox();
  const mask = document.createElement("div");
  mask.className = "lightbox-mask";
  const img = document.createElement("img");
  img.className = "lightbox-img";
  img.src = src;
  img.alt = cap || "";
  mask.appendChild(img);
  if (cap) {
    const c = document.createElement("div");
    c.className = "lightbox-cap";
    c.textContent = cap;
    mask.appendChild(c);
  }
  // 点遮罩关闭；点图片本身不关（便于细看）
  mask.addEventListener("click", (e) => { if (e.target === mask) closeLightbox(); });
  document.body.appendChild(mask);
  lightboxEl = mask;
  document.addEventListener("keydown", onLightboxKey);
  document.addEventListener("wheel", onLightboxWheel);
}

// 失败行 🔄重试 / 🚫跳过 / 错误文本复制（事件委托）
function bindRowActionDelegation() {
  document.addEventListener("click", async (ev) => {
    // 2026-09-18 新增：点缩略图放大（.row-thumb-clickable）
    const thumbEl = ev.target.closest && ev.target.closest(".row-thumb-clickable");
    if (thumbEl) {
      ev.preventDefault();
      openLightbox(thumbEl.dataset.full || thumbEl.src, thumbEl.dataset.cap || "");
      return;
    }
    // 2026-09-02 新增：错误文本点击复制（.mm-err-copy）
    const errCopy = ev.target.closest(".mm-err-copy");
    if (errCopy) {
      ev.preventDefault();
      const txt = errCopy.dataset.copy || errCopy.textContent || "";
      try {
        if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(txt); }
        else { // 非 https（http 局域网）时 clipboard API 不可用 → 临时 textarea 回退
          const ta = document.createElement("textarea");
          ta.value = txt; ta.style.position = "fixed"; ta.style.opacity = "0";
          document.body.appendChild(ta); ta.select();
          document.execCommand("copy"); document.body.removeChild(ta);
        }
        showToast("已复制错误文本", "ok");
      } catch (_) { showToast("复制失败，请手动选中复制", "err"); }
      return;
    }
    const retryBtn = ev.target.closest(".mm-retry-btn");
    if (retryBtn) {
      ev.preventDefault();
      // 2026-09-01 修复（问题：单任务重试变成全部重试）——行级按钮只重试这一项
      const r = await api("/api/task/retry-failed", "POST", { url: retryBtn.dataset.url || "", path: retryBtn.dataset.path || "" });
      if (r && r.ok) { if (r.message) showFeedback(r.message, "ok"); try { const t = await loadTaskView(); if (t) renderTask(t); } catch (_) {} }
      else showFeedback((r && r.error) || "重试失败", "err");
      return;
    }
    const skipBtn = ev.target.closest(".mm-skip-btn");
    if (skipBtn) {
      ev.preventDefault();
      const r = await api("/api/skip", "POST", { url: skipBtn.dataset.url, path: skipBtn.dataset.path });
      if (r && r.ok) { try { const t = await loadTaskView(); if (t) renderTask(t); } catch (_) {} }
      else showFeedback((r && r.error) || "跳过失败", "err");
      return;
    }
  });
}

// 应用并发数按钮——照搜索的反馈模式（状态文字 + 按钮禁用恢复 + 成功/失败）
function bindConcurrencyControl() {
  $("#concurrencyBtn").addEventListener("click", async () => {
    const btn = $("#concurrencyBtn");
    const input = $("#concurrencyInput");
    const st = $("#concurrencyStatus");
    const v = parseInt(input.value, 10);
    if (!v || v < 1) { if (st) setStatus(st, "并发数无效（至少 1）", "err"); return; }
    btn.disabled = true;
    btn.textContent = "应用中…";
    if (st) { setStatus(st, "应用并发数…", ""); }
    try {
      const r = await api("/api/task/concurrency", "POST", { concurrency: v });
      if (r && r.ok) {
        input.value = r.concurrency;
        if (st) setStatus(st, "✅ 并发数已设为 " + r.concurrency, "ok");
        // 立即拉最新任务刷新显示
        try {
          const t = await api("/api/task");
          if (t && t.task) renderTask(t.task);
        } catch (_) {}
      } else {
        if (st) setStatus(st, "应用失败：" + ((r && r.error) || "未知错误"), "err");
      }
    } catch (e) {
      if (st) setStatus(st, "应用失败：" + (e.message || String(e)), "err");
    } finally {
      btn.disabled = false;
      btn.textContent = "应用";
    }
  });
}

// 2026-08-27 找回模式开关：开启后不实际下载，只归位/找回；仅无任务时可控制
function bindRestoreMode() {
  const rmToggle = $("#restoreModeToggle");
  if (!rmToggle) return;
  const rmHint = $("#restoreModeHint");
  window.__setRestoreModeDisabled = (task) => {
    const busy = task && (task.status === "running" || task.status === "paused" || task.status === "preparing" || task.status === "done");
    rmToggle.disabled = !!busy;
    if (rmHint) {
      if (rmToggle.disabled) rmHint.textContent = "有任务进行中/已暂停，停止或完成后才能修改";
      else rmHint.textContent = rmToggle.checked ? "当前开启：需下载的项会直接跳过（只找回/归位）" : "当前关闭：正常下载";
    }
  };
  const applyRm = (on) => {
    rmToggle.checked = on;
    if (rmHint) {
      rmHint.textContent = on ? "当前开启：需下载的项会直接跳过（只找回/归位）" : "当前关闭：正常下载";
      rmHint.style.color = on ? "#c62828" : "";
    }
  };
  api("/api/task/restore-mode").then((r) => { if (r && r.ok) applyRm(r.restoreOnly); }).catch(() => {});
  rmToggle.addEventListener("change", async () => {
    if (rmToggle.disabled) { rmToggle.checked = !rmToggle.checked; return; }
    const on = rmToggle.checked;
    try {
      const r = await api("/api/task/restore-mode", "POST", { enabled: on });
      if (r && r.ok) applyRm(r.restoreOnly);
      else { applyRm(!on); if (rmHint) rmHint.textContent = "保存失败：" + ((r && r.error) || "未知错误"); }
    } catch (e) {
      applyRm(!on);
      if (rmHint) rmHint.textContent = "保存失败：" + (e.message || String(e));
    }
  });
}

// 2026-08-26 及时反馈：顶部浮动提示（2.5s 自动消失）
function showFeedback(msg, type) {
  let el = $("#feedbackToast");
  if (!el) {
    el = document.createElement("div");
    el.id = "feedbackToast";
    el.style.cssText = "position:fixed;top:70px;left:50%;transform:translateX(-50%);z-index:9999;padding:10px 20px;border-radius:8px;font-size:14px;box-shadow:0 4px 12px rgba(0,0,0,.3);transition:opacity .3s";
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.style.background = type === "ok" ? "#1e7d32" : "#c62828";
  el.style.color = "#fff";
  el.style.opacity = "1";
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.style.opacity = "0"; }, 2500);
}

function startTaskPoll() {
  if (taskPollTimer) clearInterval(taskPollTimer);
  // 2026-08-31 防重入：上一次请求未返回时跳过本次
  let inFlight = false;
  taskPollTimer = setInterval(async () => {
    if (inFlight) return;
    // 2026-10-11 修（搜索页卡死的真因）：**不在进度页时不拉任务**。
    //   实测 /api/task 全量单次 34.3MB（items 36,739 条），每 2 秒一轮 ⇒ ≈17MB/s 持续拉取；
    //   而轮询是全局的，切到「搜索」页也照拉 ⇒ 页面直接卡死（现象：点搜索后卡住不动）。
    //   判据用「任务列表元素是否可见」，不依赖标签状态实现；切回进度页后 2 秒内自动恢复刷新。
    const listEl = $("#taskList");
    if (!listEl || listEl.offsetParent === null) return;
    inFlight = true;
    try {
      const t = await loadTaskView();
      if (t) renderTask(t);
    } catch (_) {}
    finally { inFlight = false; }
  }, 2000);
}

function fmtSpeed(s) {
  if (!s || s <= 0) return "";
  return s >= 1048576 ? (s / 1048576).toFixed(2) + " MB/s" : Math.round(s / 1024) + " KB/s";
}

// 文件大小格式化：**按量级自动选单位**（B / KB / MB / GB / TB）
//   2026-10-11 新增：下载列表每行显示「已下载大小 / 文件大小」，单位随数值自动切换，
//   不再固定 MB（小图显示 0.0 MB、大包显示 4096.0 MB 都不好读）。
function fmtSize(n) {
  const b = Number(n);
  if (!b || b < 0) return "";
  if (b < 1024) return Math.round(b) + " B";
  if (b < 1048576) return (b / 1024).toFixed(1) + " KB";
  if (b < 1073741824) return (b / 1048576).toFixed(1) + " MB";
  if (b < 1099511627776) return (b / 1073741824).toFixed(2) + " GB";
  return (b / 1099511627776).toFixed(2) + " TB";
}

function updateSpeedHud(task) {
  const el = $("#speedHud");
  if (!el) return;
  const sp = task && task.totalSpeed ? task.totalSpeed : 0;
  if (sp > 0) {
    el.hidden = false;
    el.textContent = "⬇ " + fmtSpeed(sp);
  } else {
    el.hidden = true;
  }
}

function diffArrow(from, to) {
  return '<span class="diff-from">' + esc(from) + '</span> → <span class="diff-to">' + esc(to) + '</span>';
}

// 2026-08-26 优化（问题：网页刷新下载进度每次重新加载半天）：
//   renderTask 每次 2 秒轮询都全量遍历 items 分组 + 重渲染 DOM（任务几百上千项时卡顿）。
//   加分组指纹缓存：items/resultsMap 未变化时直接复用上次的 taskList HTML。
let __renderTaskCache = { fingerprint: "", html: "" };

function renderTask(task) {
  updateSpeedHud(task);
  const stateText = { running: "下载中", preparing: "准备中", done: "已完成", paused: "已暂停", stopped: "已终止", error: "出错" };
  $("#taskState").textContent = task ? (stateText[task.status] || task.status) : "无任务";
  // 2026-08-27：找回模式开关——有任务时禁用
  if (window.__setRestoreModeDisabled) window.__setRestoreModeDisabled(task);
  if (!task) { renderEmptyTask(); return; }

  // 2026-08-26 修复：doneMap 必须在使用前声明（stuckOrFailed 先引用会 TDZ ReferenceError
  //   → renderTask 每次抛错被轮询 catch 吞掉 → 前端不显示、后台正常的根因）
  const doneMap = task.resultsMap || {};
  const stats = taskStats(task, doneMap); // 总览统计（进度/成功/失败/可重试判定）
  renderProgressBar(task, stats);
  renderActiveArea(task);

  $("#pauseBtn").disabled = !(task.status === "running" || task.status === "preparing");
  $("#resumeBtn").disabled = !(task.status === "paused");
  $("#stopBtn").disabled = !(task.status === "running" || task.status === "preparing" || task.status === "paused");
  if (task.concurrency && document.activeElement !== $("#concurrencyInput")) $("#concurrencyInput").value = task.concurrency;

  if (task.status === "stopped") {
    $("#taskList").innerHTML = '<div class="empty">已终止</div>';
    return;
  }

  // 2026-08-26 优化：分组指纹缓存——items/resultsMap/status 未变则复用上次 HTML，避免全量重渲染
  const fp = (task.items || []).length + ":" + Object.keys(task.resultsMap || {}).length + ":" + (task.doneCount || 0) + ":" + (task.status || "");
  if (__renderTaskCache.fingerprint === fp && __renderTaskCache.html !== "") {
    $("#taskList").innerHTML = __renderTaskCache.html;
    applyGroupCollapsedState(); // 2026-09-13：缓存复用同样恢复折叠状态
    return;
  }

  const groups = buildTaskGroups(task, doneMap);
  const html = groups.map((g, gi) => {
    const rows = g.keptRows.map(({ item, idx }) => rowHtml(item, idx, task, doneMap));
    return groupHtml(g, gi, rows);
  }).join("");
  __renderTaskCache.fingerprint = fp;
  __renderTaskCache.html = html || '<div class="empty">暂无任务</div>';
  $("#taskList").innerHTML = html || '<div class="empty">暂无任务</div>';
  applyGroupCollapsedState(); // 2026-09-13：渲染后按 localStorage 恢复各分组折叠状态
}

// 无任务时渲染空态 + 按钮禁用 + 并发数回填
function renderEmptyTask() {
  $("#progressFill").style.width = "0%";
  $("#taskMeta").textContent = "尚未开始下载";
  $("#activeList").innerHTML = "";
  $("#taskList").innerHTML = '<div class="empty">暂无任务</div>';
  $("#pauseBtn").disabled = true;
  $("#resumeBtn").disabled = true;
  $("#stopBtn").disabled = true;
  $("#retryBtn").disabled = true;
  // 2026-08-26 无任务时也显示 config 持久化的并发数
  if (settings && settings.downloadConcurrency) {
    const ci = $("#concurrencyInput");
    if (ci && document.activeElement !== ci) ci.value = settings.downloadConcurrency;
  }
}

// 2026-10-11 修：任务是否已「收尾」（done/stopped/error）。
//   旧写法用「status 不是 running/preparing」当收尾判断，把**暂停**也算进去了 ⇒ 手动暂停时
//   在途项（尚无结果）被判为「卡住/失败」：全局「重试失败」按钮亮起、每行冒出 🔄重试/🚫跳过
//   ——表现为「手动暂停被算作任务失败」。暂停只是没下完，不属于收尾。
function isTaskEnded(task) {
  return !!task && (task.status === "done" || task.status === "stopped" || task.status === "error");
}

// 任务总览统计：进度/成功失败跳过/全局重试按钮判定
function taskStats(task, doneMap) {
  // 2026-08-26 修复：失败项 + 卡住项（无结果且任务已收尾）都可重试 → 全局重试按钮启用判定
  const stuckOrFailed = (task.items || []).some((it, i) => {
    if (!it || !it.path) return false;
    const rr = doneMap[i];
    // GameBanana 侧不可用（CDN 404）不计入可重试：批量重试会跳过它，按钮状态要如实反映
    return (rr && !rr.ok && !rr.skipped && !rr.GameBananaUnavailable) || (!rr && isTaskEnded(task));
  });
  $("#retryBtn").disabled = !stuckOrFailed;
  const itemsLen = (task.items || []).length;
  const rmKeys = Object.keys(task.resultsMap || {}).map(Number);
  const rmMax = rmKeys.length ? Math.max(...rmKeys) + 1 : 0;
  const total = Math.max(itemsLen, rmMax, task.doneCount || 0, (task.results || []).length);
  const done = task.doneCount != null ? task.doneCount : (task.currentIndex || 0);
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

  const doneValues = Object.values(task.resultsMap || {});
  // 2026-10-11 P0-2：/api/task 只回摘要时，列表里只有「未完成项」，resultsMap 不再是全量 ⇒
  //   统计优先用后端摘要给的计数（okCount/skippedCount/failCount），回退到本地结果表。
  const okCount = task.okCount != null ? task.okCount : doneValues.filter((r) => r && r.ok && !r.skipped).length;
  const skipCount = task.skippedCount != null ? task.skippedCount : doneValues.filter((r) => r && r.skipped).length;
  // 2026-10-12：GameBanana 侧不可用（CDN 404）单列——后端已把它从 failCount 剔除，此处独立展示并单列计数
  const GameBananaGoneCount = task.GameBananaUnavailableCount != null
    ? task.GameBananaUnavailableCount
    : doneValues.filter((r) => r && !r.ok && r.GameBananaUnavailable).length;
  const failCount = task.failCount != null
    ? task.failCount
    : doneValues.filter((r) => r && !r.ok && !r.GameBananaUnavailable).length;
  let metaText = `${done}/${total} 项 | 成功 ${okCount} | 失败 ${failCount}`;
  if (skipCount) metaText += ` | 跳过 ${skipCount}`;
  if (GameBananaGoneCount) metaText += ` | 🌐 GameBanana 侧不可用 ${GameBananaGoneCount}`;
  return { total, done, pct, metaText, okCount, skipCount, failCount, GameBananaGoneCount };
}

// 进度条 + 任务 meta 文本
function renderProgressBar(task, stats) {
  $("#progressFill").style.width = stats.pct + "%";
  $("#taskMeta").textContent = stats.metaText + (task.message ? " ｜ " + task.message : "");
}

// 进行中的活动项列表（activeList）
function renderActiveArea(task) {
  const activeEl = $("#activeList");
  if (task.status === "running" || task.status === "preparing") {
    const preparing = task.preparingItem;
    const active = task.activeItems || [];
    let html = "";
    // 2026-08-26：准备阶段也展示（status=preparing 时同样显示准备进度 + 当前解析的 mod）
    if (preparing && preparing.name) {
      const prepCount = `${(task.buildIndex || 0) + 1}/${(task.pendingModsCount != null ? task.pendingModsCount : (task.pendingMods || []).length)}`;
      html += `<div class="item" style="padding:4px 8px;background:var(--card2)"><span class="icon">⏳</span><span>准备 ${prepCount}: ${esc(preparing.name)}</span></div>`;
    } else if (task.status === "preparing" && (task.pendingModsCount != null ? task.pendingModsCount : (task.pendingMods || []).length)) {
      const prepCount = `${(task.buildIndex || 0)}/${(task.pendingModsCount != null ? task.pendingModsCount : (task.pendingMods || []).length)}`;
      html += `<div class="item" style="padding:4px 8px;background:var(--card2)"><span class="icon">⏳</span><span>准备中（${prepCount}）…</span></div>`;
    }
    if (active.length) {
      html += `<div class="hint" style="margin:4px 0">⬇ 进行中（${active.length} 线程）:</div>`;
      active.forEach((a) => {
        const fromHtml = a.modName ? ` <span class="hint">· 来自 ${esc(a.modName)}</span>` : "";
        const spd = a.speed ? ` <span class="status-text">⚡ ${fmtSpeed(a.speed)}</span>` : "";
        html += `<div class="item" style="padding:4px 8px;background:rgba(59,130,246,.08)"><span class="icon">${typeIcon(a.type)}</span><span>${esc(a.name)}${fromHtml}</span>${spd}</div>`;
      });
    }
    activeEl.innerHTML = html || "";
  } else {
    activeEl.innerHTML = "";
  }
}

// 分组构建 + 可见组过滤（返回带 keptRows 的组数组）
function buildTaskGroups(task, doneMap) {
  const groups = [];
  const groupMap = new Map();
  (task.items || []).forEach((item, idx) => {
    const key = item.modUrl || item.modName || item.targetDir || "(未知)";
    if (!groupMap.has(key)) {
      const g = { key, targetDir: item.targetDir || "", items: [] };
      groupMap.set(key, g);
      groups.push(g);
    }
    groupMap.get(key).items.push({ item, idx });
  });
  const resultOf = (idx) => (doneMap[idx] != null ? doneMap[idx] : (idx < (task.results || []).length ? task.results[idx] : null));  // 正在下载项的实时进度（idx -> {received,total,speed}）——每行文件进度条用
  // 2026-08-26：每组 mod 一组出现在下载列表，整组下载完才从任务列表移除；
  //   组内还有未处理(下载中/准备) → 整组显示全部行（各带状态）；
  //   全部处理完但含失败 → 只留失败行（可 🔄重试 / 🚫跳过）；
  //   全成功/全跳过 → 整组移除不再显示
  return groups.filter((g) => {
    const hasPending = g.items.some(({ idx }) => resultOf(idx) == null);
    if (hasPending) { g.keptRows = g.items; return true; }
    const failed = g.items.filter(({ idx }) => {
      const r = resultOf(idx);
      return r && r.ok === false && !r.skipped;
    });
    if (failed.length) { g.keptRows = failed; return true; }
    return false;
  });
}

// 单行 HTML：状态/按钮/缩略图/进度条（含错误文本可复制）
// ============================================================
// 任务行 HTML（rowHtml）—— 2026-10-15 拆分
//
// 为什么拆：原实现是单个 79 行函数、圈复杂度 51（审计 blocker，阈值 10）——
//   分支全挤在一处，改一个状态要通读全函数，且没有测试能挡住 HTML 悄悄变样。
// 怎么拆：按「取数据 → 定状态 → 拼片段 → 组装」切成 7 个小函数，rowHtml 只做组装。
// 不改任何输出：test/row-html-baseline.test.cjs 用 21 个覆盖每条分支的夹具把输出
//   sha256 钉死，拆分前后必须逐字节一致（改动渲染逻辑时该基准会立刻变红）。
// ============================================================

/** 由 task.activeItems 建「下标 → 实时进度」索引（下载中的行用它取进度/速度） */
function rowActiveMap(task) {
  const activeMap = {};
  (task.activeItems || []).forEach((a) => {
    if (a && a.idx != null) activeMap[a.idx] = { received: a.received || 0, total: a.total || 0, speed: a.speed || 0 };
  });
  return activeMap;
}

/**
 * 由结果定「状态类名 / 图标 / 状态文案」；无结果返回 null（调用方回落到类型图标与文案）。
 * @returns {{cls:string, icon:string, statusText:string}|null}
 */
function rowResultState(r) {
  if (!r) return null;
  if (r.skipped) return { cls: "ok", icon: "⏭", statusText: r.exists ? "已存在（跳过）" : "已忽略" };
  if (r.ok) return { cls: "ok", icon: "✓", statusText: "成功" };
  // 2026-10-12：GameBanana 侧文件不可用（CDN 404）单独标注——不是本侧故障，批量重试会跳过
  if (r.GameBananaUnavailable) return { cls: "fail", icon: "🌐", statusText: "GameBanana 侧不可用（源站已取不到，重试无效）" };
  return { cls: "fail", icon: "✗", statusText: r.error || "失败" };
}

/** 忽略/跳过原因（如「游戏未配置下载路径」）或构建失败原因追加到状态文案（2026-09-02） */
function rowAppendReason(item, statusText) {
  if (item.skipReason) return statusText + `（${item.skipReason}）`;
  if (item.buildError) return statusText + `（${item.buildError}）`;
  return statusText;
}

/**
 * 失败/卡住行的操作按钮：
 *   有 path → 🔄重试 / 🚫跳过；type=error 且无 path（构建失败）→ 🔄重试 / 🚫清除。
 *   能否操作由调用方判定后传入 canAct（有结果看是否失败，无结果看任务是否已收尾）。
 */
function rowActionButtons(item, canAct) {
  if (!canAct) return "";
  if (item.path) {
    return ` <button class="mm-retry-btn" data-url="${esc(item.url || "")}" data-path="${esc(item.path || "")}" title="重试下载此文件">🔄 重试</button>` +
      ` <button class="mm-skip-btn" data-url="${esc(item.url || "")}" data-path="${esc(item.path || "")}" title="跳过此文件（下次请求可再下载）">🚫 跳过</button>`;
  }
  if (item.type === "error" && (item.url || item.displayName)) {
    // 2026-10-11 修：无 path 的错误项（mod 解析/构建失败）原先只给「清除」⇒ 瞬时故障（响应被截断）
    //   也只能把 mod 丢掉。现在同时给「🔄 重试」——后端会把该 mod 放回 pendingMods 重新解析构建。
    return ` <button class="mm-retry-btn" data-url="${esc(item.url || "")}" data-path="" title="重新解析并下载此 mod">🔄 重试</button>` +
      ` <button class="mm-skip-btn" data-url="${esc(item.url || "")}" data-path="" title="清除此错误（下次请求可再尝试此 mod）">🚫 清除</button>`;
  }
  return "";
}

/**
 * 缩略图（图片项且文件已就绪；gif 加 GIF 角标）。
 *   缩略图与放大图同源（服务端 /api/image 直接回原图），路径在 URL 里编码。
 */
function rowThumb(item, hasFile) {
  if (!(item.type === "image" && hasFile)) return "";
  const thumbSrc = `/api/image?path=${encodeURIComponent(item.path || "")}`;
  const img = `<img class="row-thumb row-thumb-clickable" src="${thumbSrc}" loading="lazy" alt="${esc(item.displayName || "")}" data-full="${thumbSrc}" data-cap="${esc(item.displayName || item.path || "")}" title="点击放大">`;
  return item.isGif ? `<span class="row-thumb-wrap">${img}<span class="row-thumb-badge">GIF</span></span>` : img;
}

/** 行内进度条状态：成功 100% 绿 / 失败 100% 红 / 下载中实时蓝 / 未开始 0% */
function rowBarState(r, ap) {
  if (r) return { pct: 100, cls: r.ok ? "row-bar-ok" : "row-bar-fail" };
  if (ap) return { pct: ap.total > 0 ? Math.min(100, Math.round((ap.received / ap.total) * 100)) : 0, cls: "row-bar-active" };
  return { pct: 0, cls: "row-bar-pending" };
}

/**
 * 「已下载 / 文件大小」文案（2026-10-11 新增，单位按量级自动切换见 fmtSize）：
 *   下载中 → activeItems 的 received/total；已完成 → 结果里的 size；未开始但已知大小 → 0 B / size。
 *   注意：有 activeItems 但 received/total 都取不到时**不**回落到 size（与拆分前一致）。
 */
function rowSizeText(item, r, ap) {
  if (ap) {
    const recv = fmtSize(ap.received);
    const tot = fmtSize(ap.total);
    return (recv || tot) ? ((recv || "0 B") + " / " + (tot || "—")) : "";
  }
  if (r && r.size) return fmtSize(r.size);
  if (item.size) return "0 B / " + fmtSize(item.size);
  return "";
}

/** 状态文案：失败且不是泛化文案（失败/错误）时可点击复制，便于排查反馈（2026-09-02） */
function rowStatusHtml(cls, statusText) {
  return (cls === "fail" && statusText && statusText !== "失败" && statusText !== "错误")
    ? `<span class="mm-err-copy" title="点击复制错误文本" data-copy="${esc(statusText)}">${esc(statusText)}</span>`
    : esc(statusText);
}

/** 单行 HTML：组装上面各片段（拆分前是同一个大函数，输出逐字节不变） */
function rowHtml(item, idx, task, doneMap) {
  const resultOf = (idx2) => (doneMap[idx2] != null ? doneMap[idx2] : (idx2 < (task.results || []).length ? task.results[idx2] : null));
  const activeMap = rowActiveMap(task);
  const r = resultOf(idx);
  const st = rowResultState(r);
  const cls = st ? st.cls : "pending";
  const icon = st ? st.icon : typeIcon(item.type);
  let statusText = rowAppendReason(item, st ? st.statusText : typeLabel(item.type));
  // 2026-08-26 加回：失败行 🔄重试 / 🚫跳过 按钮；
  //   2026-08-26 修复：卡住行（无结果且任务已收尾）也显示按钮（重试/跳过后才能处理它）
  //   2026-10-11 修：收尾判定改用 isTaskEnded()——暂停不属于收尾，在途行不再冒出重试/跳过按钮
  //   2026-09-02 新增：type=error 且 path="" 的错误项（构建失败，只有 mod url）——无法重试（无文件可下），
  //     但可清除（标记跳过），按钮文案见 rowActionButtons
  const canAct = r ? (r.ok === false && !r.skipped) : isTaskEnded(task);
  const actBtns = rowActionButtons(item, canAct);
  // 2026-08-26：跳过的图片也显示预览图（已存在/已下载的图片项都显示缩略图）
  const hasFile = r && (r.ok || (r.skipped && r.exists)) && item.path;
  const thumb = rowThumb(item, hasFile);
  const ap = activeMap[idx];
  const bar = rowBarState(r, ap);
  if (ap && ap.speed) statusText += ` ⚡${fmtSpeed(ap.speed)}`;
  const barHtml = `<span class="row-bar ${bar.cls}"><span class="row-bar-fill" style="width:${bar.pct}%"></span></span>`;
  const sizeText = rowSizeText(item, r, ap);
  const sizeHtml = sizeText ? `<span class="row-size" title="已下载 / 文件大小">${esc(sizeText)}</span>` : "";
  const statusHtml = rowStatusHtml(cls, statusText);
  return `<div class="item ${cls}"><span class="icon">${icon}</span><span class="item-name">${esc(item.displayName || item.path || item.url || "")}${barHtml}${sizeHtml}</span><span class="status-text">${statusHtml}${actBtns}</span>${thumb}</div>`;
}

// 分组外层 HTML（折叠头 + 行列表）
function groupHtml(g, gi, rows) {
  // 2026-09-13：折叠状态按组 key 记忆（localStorage）
  const key = g.key;
  return `<div class="mod-group">
    <div class="mod-group-head" data-group="${esc(key)}"><span><span class="mg-arrow">▼</span><span class="group-num">${gi + 1}.</span><span>${esc(g.key)}</span></span><span class="mod-group-dir">📁 ${esc(g.targetDir)}</span></div>
    <div class="mod-group-body">${rows}</div>
  </div>`;
}

// 2026-09-13：下载列表分组折叠（默认展开）。折叠状态按组 key 存 localStorage，
//   每次 renderTask 渲染后调用 applyGroupCollapsedState 恢复；点击表头切换。
const GROUP_COLLAPSE_KEY = "GameBanana_group_collapsed";
function loadCollapsedGroups() {
  try { return new Set(JSON.parse(localStorage.getItem(GROUP_COLLAPSE_KEY) || "[]")); }
  catch (_) { return new Set(); }
}
function applyGroupCollapsedState() {
  const collapsed = loadCollapsedGroups();
  document.querySelectorAll("#taskList .mod-group").forEach((g) => {
    const head = g.querySelector(".mod-group-head");
    const key = head && head.dataset.group;
    g.classList.toggle("collapsed", !!key && collapsed.has(key));
  });
}
function bindTaskListCollapse() {
  const list = $("#taskList");
  if (!list || list.dataset.collapseBound) return;
  list.dataset.collapseBound = "1";
  list.addEventListener("click", (e) => {
    const head = e.target.closest && e.target.closest(".mod-group-head");
    if (!head || !head.dataset.group) return;
    const group = head.closest(".mod-group");
    if (!group) return;
    const collapsed = loadCollapsedGroups();
    const key = head.dataset.group;
    if (group.classList.contains("collapsed")) { group.classList.remove("collapsed"); collapsed.delete(key); }
    else { group.classList.add("collapsed"); collapsed.add(key); }
    try { localStorage.setItem(GROUP_COLLAPSE_KEY, JSON.stringify([...collapsed])); } catch (_) {}
  });
}

// ---------- 主题切换（2026-08-26：蓝白=白天模式，香蕉风深色=夜间模式）----------
function bindTheme() {
  const btn = $("#themeBtn");
  const apply = () => {
    const night = document.documentElement.getAttribute("data-theme") === "night";
    btn.textContent = night ? "☀️ 白天" : "🌙 夜间";
    try { localStorage.setItem("GameBanana-theme", night ? "night" : "day"); } catch (_) {}
  };
  btn.addEventListener("click", () => {
    const night = document.documentElement.getAttribute("data-theme") === "night";
    if (night) document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", "night");
    apply();
  });
  apply();
}

// ---------- 设置 ----------
function makeRootRow(name, entry) {
  const div = document.createElement("div");
  div.className = "grid-map-row";
  const cn = (entry && entry.cn) || "";
  const id = (entry && entry.id) || "";
  const p = (entry && entry.downloadPath) || "";
  div.innerHTML = `
    <input class="root-game" value="${esc(name)}" readonly style="background:var(--card2);max-width:200px">
    <input class="root-cn" value="${esc(cn)}" readonly style="background:var(--card2);max-width:90px">
    <input class="root-id" value="${esc(id)}" readonly style="background:var(--card2);max-width:70px">
    <input class="root-path" placeholder="下载路径根目录" value="${esc(p)}" style="flex:1">`;
  // 2026-09-02 目录选择统一走 path-picker.js 小模块：一行接入（自动加 📂 按钮 + 弹窗绑定）
  PathPicker.attach(div.querySelector(".root-path"));
  return div;
}

// ---------- 目录选择弹窗：统一由 path-picker.js 小模块提供（PathPicker.attach / bindEvents）----------
// 任何「下载路径」输入框一行接入：PathPicker.attach(inputEl)。历史函数 openBrowse/loadBrowse/bindBrowse 已移除（2026-09-02封装小模块复用）。

function renderGamesRows() {
  const wrap = $("#rootMapRows");
  wrap.innerHTML = "";
  const games = (typeof window.__games === "object" && window.__games) || {};
  for (const [name, entry] of Object.entries(games)) {
    wrap.appendChild(makeRootRow(name, entry));
  }
}

// ---- bindSettings 子步骤拆分（原430行拆为6个子函数）----

/** 设置-游戏管理：保存/添加游戏 */
function bindSettingsGames() {
  $("#saveGamesBtn").addEventListener("click", async () => {
    const games = {};
    document.querySelectorAll("#rootMapRows .grid-map-row").forEach((row) => {
      const name = row.querySelector(".root-game").value.trim();
      const cn = row.querySelector(".root-cn").value.trim();
      const id = row.querySelector(".root-id").value.trim();
      const p = row.querySelector(".root-path").value.trim();
      if (!name) return;
      games[name] = { cn, id: id ? Number(id) : 0, downloadPath: p };
    });
    try {
      const r = await api("/api/games", "POST", { games });
      if (!r.ok) throw new Error(r.error || "保存失败");
      window.__games = r.games;
      renderGamesRows();
      $("#gamesStatus").textContent = "已保存到 json/gamebanana.com.json";
      $("#gamesStatus").className = "status ok";
    } catch (e) {
      $("#gamesStatus").textContent = "保存失败：" + e.message;
      $("#gamesStatus").className = "status err";
    }
  });
  // 2026-10-08：按游戏名搜香蕉网游戏 → 候选（id · 名称 · 缩写）→ 点选填入 id 框并自动走既有「获取游戏名」流程
  $("#searchGameBtn").addEventListener("click", async () => {
    const q = ($("#searchGameKw").value || "").trim();
    const st = $("#searchGameStatus");
    const box = $("#searchGameCandidates");
    if (!q) { setStatus(st, "请输入游戏名", "err"); return; }
    setStatus(st, "搜索中…", "");
    box.style.display = "none";
    try {
      const r = await api("/api/GameBanana-search-games?q=" + encodeURIComponent(q) + "&perpage=10");
      if (!r.ok) throw new Error(r.error || "搜索失败");
      const list = r.candidates || [];
      if (!list.length) { setStatus(st, "没有匹配的游戏", "err"); return; }
      box.innerHTML = list.map((c) =>
        `<div class="cand-item" data-id="${c.id}" data-name="${esc(c.name)}" style="cursor:pointer;padding:4px 6px;border-radius:6px">`
        + `<b>${c.id}</b> · ${esc(c.name)}${c.abbr ? ` <span class="sub">${esc(c.abbr)}</span>` : ""}</div>`).join("");
      box.style.display = "block";
      box.querySelectorAll(".cand-item").forEach((el) => el.addEventListener("click", () => {
        $("#addGameId").value = el.dataset.id;
        box.style.display = "none";
        setStatus(st, `已选「${el.dataset.name}」（id ${el.dataset.id}），正在获取游戏名…`, "ok");
        $("#fetchGameBtn").click(); // 复用既有流程：取游戏名 → 预览 → 添加到游戏列表
      }));
      setStatus(st, `找到 ${list.length} 个候选，点一条填入`, "ok");
    } catch (e) {
      setStatus(st, "搜索失败: " + e.message, "err");
    }
  });
  $("#searchGameKw").addEventListener("keydown", (e) => { if (e.key === "Enter") $("#searchGameBtn").click(); });
  $("#fetchGameBtn").addEventListener("click", async () => {
    const id = parseInt($("#addGameId").value, 10);
    const st = $("#addGameStatus");
    if (!id || id <= 0) { setStatus(st, "请输入香蕉网游戏 id", "err"); return; }
    setStatus(st, "获取中…", "");
    try {
      const r = await api("/api/GameBanana-game-info?id=" + id);
      if (!r.ok) throw new Error(r.error || "获取失败");
      window.__addGameInfo = r.info;
      $("#addGameName").textContent = `游戏名：${r.info.name}（香蕉网 id ${id}）`;
      $("#addGamePreview").style.display = "flex";
      st.textContent = "";
    } catch (e) {
      st.textContent = "获取失败: " + e.message;
      st.className = "status err";
    }
  });
  $("#addGameConfirmBtn").addEventListener("click", async () => {
    const info = window.__addGameInfo;
    const st = $("#addGameStatus");
    if (!info) return;
    const games = { ...(window.__games || {}) };
    games[info.name] = { id: info.id, cn: info.name, downloadPath: "" };
    try {
      const r = await api("/api/games", "POST", { games });
      if (!r.ok) throw new Error(r.error || "添加失败");
      window.__games = r.games;
      renderGamesRows();
      st.textContent = `已添加「${info.name}」（下载路径请在下方填写后保存）`;
      st.className = "status ok";
      $("#addGamePreview").style.display = "none";
      $("#addGameId").value = "";
    } catch (e) {
      st.textContent = "添加失败: " + e.message;
      st.className = "status err";
    }
  });
}

/** 设置-Cookie/默认路径 */
function bindSettingsCookie() {
  const saveBtn = $("#saveCookieBtn");
  if (saveBtn) saveBtn.addEventListener("click", async () => {
    const payload = {
      GameBananaCookie: $("#cookieInput").value.trim(),
      GameBananaUserAgent: navigator.userAgent
    };
    try {
      const r = await api("/api/settings", "POST", payload);
      if (!r.ok) throw new Error(r.error || "保存失败");
      settings = r.settings;
      const cookieEl = $("#cookieInput");
      if (cookieEl) {
        cookieEl.value = "";
        cookieEl.placeholder = "已保存（再贴新凭证才会覆盖；留空不改）";
        cookieEl.dataset.filled = "1";
      }
      showToast("✅ 已保存设置", "ok");
      updateGbUserBadge();
    } catch (e) {
      showToast("❌ 保存失败：" + e.message, "err");
    }
  });
  const saveDefPathBtn = $("#saveDefaultPathBtn");
  if (saveDefPathBtn) saveDefPathBtn.addEventListener("click", async () => {
    const st = $("#defaultPathStatus");
    const v = ($("#defaultDownloadPath").value || "").trim();
    try {
      const r = await api("/api/settings", "POST", { defaultDownloadPath: v });
      if (!r.ok) throw new Error(r.error || "保存失败");
      settings = r.settings;
      setStatus(st, "已保存默认下载位置" + (v ? `：${v}` : "（已清空，未配置游戏下载将报错提示）"), "ok");
    } catch (e) {
      setStatus(st, "保存失败: " + e.message, "err");
    }
  });
}

/** 设置-未完成任务扫描 */
function bindSettingsScanIncomplete() {
  let lastScanTaskJson = null;
  async function runScanIncomplete() {
    const st = $("#scanIncompleteStatus");
    const out = $("#scanIncompleteResult");
    if (!st || !out) return;
    const dlBtn = $("#scanIncompleteDlBtn");
    const exBtn = $("#scanIncompleteExportBtn");
    if (dlBtn) dlBtn.disabled = true;
    if (exBtn) exBtn.disabled = true;
    lastScanTaskJson = null;
    setStatus(st, "扫描全部游戏根目录（.part 残留 / 文件缺失）…", "");
    out.innerHTML = "";
    try {
      const r = await api("/api/scan-incomplete", "POST", {});
      if (!r.ok) throw new Error(r.error || "扫描失败");
      lastScanTaskJson = r.taskJson;
      const list = (r.taskJson && r.taskJson.tasks) || [];
      setStatus(st, `✅ 发现 ${r.count} 个未完成任务（${r.links.length} 个可下载链接）`, "ok");
      if (exBtn && lastScanTaskJson) exBtn.disabled = false;
      if (dlBtn && r.links && r.links.length) dlBtn.disabled = false;
      out.innerHTML = list.length
        ? '<div style="max-height:260px;overflow:auto;border:1px solid var(--border);border-radius:6px;padding:6px">' +
          list.map((t) => {
            const miss = (t.missingFiles || []).slice(0, 3).map((m) => esc(m)).join("、");
            const parts = (t.partFiles || []).length ? `，part: ${esc((t.partFiles || [])[0])}` : "";
            return `<div style="padding:3px 4px;border-bottom:1px dashed var(--border)">📦 <b>${esc(t.name || t.modId || t.url)}</b>` +
              (t.game ? ` <span class="hint">(${esc(t.game)})</span>` : "") +
              `<br><span class="hint" style="font-size:12px">${esc(t.modDir || "")}</span>` +
              (miss ? `<br><span class="hint" style="font-size:12px;color:var(--warn,#c77)">缺: ${miss}</span>` : "") + parts +
              `</div>`;
          }).join("") + '</div>'
        : '<div class="hint">无未完成任务（全部 mod 下载完整）</div>';
    } catch (e) {
      setStatus(st, "扫描失败: " + e.message, "err");
    }
  }
  const scanDlBtn = $("#scanIncompleteDlBtn");
  if (scanDlBtn) scanDlBtn.addEventListener("click", async () => {
    const st = $("#scanIncompleteStatus");
    if (!lastScanTaskJson || !lastScanTaskJson.tasks || !lastScanTaskJson.tasks.length) return;
    const links = lastScanTaskJson.tasks.map((t) => t.url || t.modId).filter(Boolean);
    try {
      const rr = await api("/api/scan-incomplete/download", "POST", { links });
      if (!rr.ok) throw new Error(rr.error || "加入失败");
      setStatus(st, `✅ 已将 ${rr.count || links.length} 个未完成任务加入下载队列`, "ok");
      try { const t = await api("/api/task"); if (t && t.task) renderTask(t.task); } catch (_) { /* 刷新任务失败 */ }
    } catch (e) {
      setStatus(st, "加入下载失败: " + e.message, "err");
    }
  });
  const scanExBtn = $("#scanIncompleteExportBtn");
  if (scanExBtn) scanExBtn.addEventListener("click", () => {
    if (!lastScanTaskJson) return;
    downloadJsonFile(lastScanTaskJson, `未完成任务-${new Date().toISOString().slice(0, 10)}.json`);
  });
}

/** 设置-任务导出/导入 */
function bindSettingsTaskIO() {
  const taskExportBtn = $("#taskExportBtn");
  if (taskExportBtn) taskExportBtn.addEventListener("click", async () => {
    const st = $("#taskJsonStatus");
    try {
      const r = await api("/api/task/export");
      if (!r.ok) throw new Error(r.error || "导出失败");
      downloadJsonFile(r.taskJson, `下载任务-${new Date().toISOString().slice(0, 10)}.json`);
      setStatus(st, `✅ 已导出 ${r.taskJson.count} 个任务链接`, "ok");
    } catch (e) {
      setStatus(st, "导出失败: " + e.message, "err");
    }
  });
  const taskImportBtn = $("#taskImportBtn");
  const taskImportFile = $("#taskImportFile");
  if (taskImportBtn && taskImportFile) {
    taskImportBtn.addEventListener("click", () => taskImportFile.click());
    taskImportFile.addEventListener("change", async () => {
      const st = $("#taskJsonStatus");
      const f = taskImportFile.files && taskImportFile.files[0];
      if (!f) return;
      try {
        const text = await f.text();
        const r = await api("/api/task/import", "POST", { json: text });
        if (!r.ok) throw new Error(r.error || "导入失败");
        setStatus(st, `✅ 已导入 ${r.imported} 个链接加入下载队列`, "ok");
        try { const t = await api("/api/task"); if (t && t.task) renderTask(t.task); } catch (_) { /* 刷新任务失败 */ }
      } catch (e) {
        setStatus(st, "导入失败: " + e.message, "err");
      } finally {
        taskImportFile.value = "";
      }
    });
  }
}

/** 设置-密码/数据备份恢复 */
function bindSettingsSecurity() {
  const GameBananaLoginBtn = $("#loginCheckBtn");
  if (GameBananaLoginBtn) GameBananaLoginBtn.addEventListener("click", checkGbLoginStatus);
  checkGbLoginStatus();
  $("#changePwdBtn").addEventListener("click", async () => {
    const pwd = $("#newPwd").value;
    const old = $("#oldPwd").value;
    if (pwd.length < 4) { $("#pwdStatus").textContent = "密码至少 4 位"; return; }
    try {
      const r = await api("/api/change-password", "POST", { oldPassword: old, password: pwd });
      if (!r.ok) throw new Error(r.error || "修改失败");
      $("#pwdStatus").textContent = "密码已修改";
      $("#pwdStatus").className = "status ok";
      $("#newPwd").value = "";
      $("#oldPwd").value = "";
    } catch (e) {
      $("#pwdStatus").textContent = e.message;
      $("#pwdStatus").className = "status err";
    }
  });
  $("#exportDataBtn").addEventListener("click", async () => {
    const st = $("#dataStatus");
    st.textContent = "正在导出…";
    st.className = "status";
    try {
      const r = await fetch("/api/data/export", withAuth({}));
      if (r.status === 401) { location.href = "/login.html"; return; }
      if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || "导出失败"); }
      const blob = await r.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "GameBanana-userdata-" + new Date().toISOString().slice(0, 10) + ".zip";
      a.click();
      URL.revokeObjectURL(a.href);
      st.textContent = "✅ 已导出用户数据 zip（含全部清单文件）";
      st.className = "status ok";
    } catch (e) {
      st.textContent = "导出失败: " + (e && e.message || e);
      st.className = "status err";
    }
  });
  $("#importDataBtn").addEventListener("click", () => { $("#importDataFile").click(); });
  $("#importDataFile").addEventListener("change", async (ev) => {
    const file = ev.target.files && ev.target.files[0];
    const st = $("#dataStatus");
    if (!file) return;
    st.textContent = "正在导入 " + file.name + " …";
    st.className = "status";
    try {
      const b64 = await new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result).split(",")[1] || "");
        fr.onerror = reject;
        fr.readAsDataURL(file);
      });
      if (!b64) throw new Error("读取文件失败");
      const r = await api("/api/data/import", "POST", { data: b64 });
      if (!r.ok) throw new Error(r.error || "导入失败");
      st.textContent = `✅ 导入完成：恢复 ${r.restored.length} 个文件，跳过 ${r.skipped.length} 个` + (r.note ? "。" + r.note : "");
      st.className = "status ok";
    } catch (e) {
      st.textContent = "导入失败: " + (e && e.message || e);
      st.className = "status err";
    } finally {
      ev.target.value = "";
    }
  });
}

/** 设置-HTML反查/索引重建 */
function bindSettingsHashQuery() {
  async function hashQuery() {
    const h = String($("#hashInput").value || "").trim();
    const st = $("#hashStatus"), res = $("#hashResult");
    if (!h) { setStatus(st, "请输入 hash 或图片短名", "err"); return; }
    st.className = "status";
    st.textContent = "查询中…";
    try {
      const r = await api("/api/hash-query?hash=" + encodeURIComponent(h));
      if (!r.ok) throw new Error(r.error || "查询失败");
      if (!r.found) {
        st.textContent = "未找到（试试：压缩包 GameBanana 页面 MD5 / 图片原始短名，或先「重建索引」）";
        st.className = "status err";
        res.innerHTML = "";
        return;
      }
      const isLocal = r.source === "local";
      const srcLabel = isLocal ? "✅ 本地表命中" : (r.source === "html" ? "ℹ️ HTML 表命中（按 GameBanana 原名反查）" : "ℹ️ GameBanana 表命中（此 mod 未在本机下载）");
      st.textContent = srcLabel + "（" + (r.file.kind === "image" ? "图片" : "文件") + "）";
      st.className = isLocal ? "status ok" : "status";
      const rel = (r.modDir || "").split("/").slice(-4).join("/");
      res.innerHTML =
        '<div class="mm-mis">📦 <b>' + esc(r.mod.name) + '</b> by ' + esc(r.mod.author) +
        (r.mod.game ? "（" + esc(r.mod.game) + "）" : "") +
        (r.mod.modId ? " [mods/" + esc(r.mod.modId) + "]" : "") + "</div>" +
        '<div class="hint">🔗 <a href="' + esc(r.mod.url || "") + '" target="_blank">' + esc(r.mod.url || "") + "</a></div>" +
        (isLocal ? '<div class="hint">📁 本地目录：<code>' + esc(rel) + "</code></div>" : "") +
        '<div class="hint">文件：<code>' + esc(r.file.name || "") + "</code>" +
        (r.file.GameBananaMd5 ? "（MD5: <code>" + esc(r.file.GameBananaMd5) + "</code>）" : "") + "</div>" +
        (!isLocal && r.mod.url
          ? '<div class="row mt"><button id="hashDlBtn" type="button" class="primary">⬇ 下载此 mod</button><span class="hint" id="hashDlStatus"></span></div>'
          : "");
      const dlBtn = $("#hashDlBtn");
      if (dlBtn) {
        dlBtn.addEventListener("click", async () => {
          const ds = $("#hashDlStatus");
          if (ds) { setStatus(ds, "已提交下载…", ""); }
          try {
            const rr = await api("/api/download", "POST", { links: [r.mod.url] });
            if (!rr.ok) throw new Error(rr.error || "提交失败");
            if (ds) { setStatus(ds, "✅ 已加入下载（见「下载进度」页）", "ok"); }
            dlBtn.disabled = true;
          } catch (e) {
            if (ds) { setStatus(ds, "失败: " + e.message, "err"); }
          }
        });
      }
    } catch (e) {
      st.textContent = "查询失败: " + e.message;
      st.className = "status err";
    }
  }
  const hq = $("#hashQueryBtn");
  if (hq) hq.addEventListener("click", hashQuery);
  const hi = $("#hashInput");
  if (hi) hi.addEventListener("keydown", (e) => { if (e.key === "Enter") hashQuery(); });
  const hr = $("#hashRebuildBtn");
  if (hr) hr.addEventListener("click", async () => {
    const st = $("#hashStatus");
    const gameSel = $("#hashRebuildGame");
    const game = gameSel ? gameSel.value : "";
    st.className = "status";
    st.textContent = game
      ? `后台重建「${game}」索引…（可继续查询旧索引）`
      : "后台重建全部游戏索引…（可继续查询旧索引）";
    try {
      const r = await api("/api/hash-rebuild", "POST", {
        game: game || "",
        // 2026-10-12：两个可选动作（面板上默认不勾）——重写存量 HTML / 补算图片内容 md5
        html: !!($("#hashRebuildHtml") && $("#hashRebuildHtml").checked),
        md5: !!($("#hashRebuildMd5") && $("#hashRebuildMd5").checked),
      });
      if (!r.ok) throw new Error(r.error || "启动失败");
      const doScan = !!($("#hashRebuildScan") && $("#hashRebuildScan").checked);
      const poll = async () => {
        const s = await api("/api/hash-index-status");
        if (s && s.running) { setTimeout(poll, 1500); return; }
        const gInfo = (s && s.games && s.games[game]) || null;
        st.textContent = game
          ? `✅ 「${game}」索引已重建：GameBanana 表 ${gInfo ? gInfo.GameBanana : "?"} 条，本地表 ${gInfo ? gInfo.local : "?"} 条`
          : "✅ 索引已重建：GameBanana 表 " + (s ? s.GameBanana : "?") + " 条，本地表 " + (s ? s.local : "?") + " 条（" + (s ? s.htmls : "?") + " 个 HTML）";
        st.className = "status ok";
        if (doScan) { try { await runScanIncomplete(); } catch (_) { /* 扫描失败 */ } }
      };
      setTimeout(poll, 1200);
    } catch (e) {
      st.textContent = "重建失败: " + e.message;
      st.className = "status err";
    }
  });
  api("/api/hash-index-status").then((s) => {
    if (s && s.ok) {
      const st = $("#hashStatus");
      if (st) {
        const gCount = s.games ? Object.keys(s.games).length : 0;
        st.textContent = "索引：GameBanana 表 " + (s.GameBanana || 0) + " 条 / 本地表 " + (s.local || 0) + " 条" +
          (gCount ? `（${gCount} 个游戏）` : "") + (s.running ? "，重建中…" : "");
        st.className = "status";
      }
    }
  }).catch(() => { /* 获取索引状态失败 */ });
}

/** 设置-GameBanana表模糊搜索 */
function bindSettingsHashSearch() {
  async function hashSearch() {
    const q = String($("#hashSearchInput").value || "").trim();
    const st = $("#hashSearchStatus"), res = $("#hashSearchResult");
    if (q.length < 2) { setStatus(st, "关键词至少 2 个字符", "err"); return; }
    st.className = "status";
    st.textContent = "搜索中…";
    try {
      const r = await api("/api/hash-index-search?q=" + encodeURIComponent(q));
      if (!r.ok) throw new Error(r.error || "搜索失败");
      if (!r.count) {
        st.textContent = "GameBanana 表中无匹配（试试其他关键词，或先「重建索引」覆盖全部已下载 mod）";
        st.className = "status";
        res.innerHTML = "";
        return;
      }
      st.textContent = "✅ 命中 " + r.count + " 个 mod（GameBanana 表）";
      st.className = "status ok";
      res.innerHTML = r.results.map((m) =>
        '<div class="mm-mis">📦 <b>' + esc(m.modName) + '</b> by ' + esc(m.author) +
        (m.game ? "（" + esc(m.game) + "）" : "") +
        (m.hasLocal ? ' <span class="badge" style="background:#2e7d32">已下载</span>' : ' <span class="badge" style="background:#888">未下载</span>') +
        ' <span class="hint">' + m.fileCount + " 个文件</span></div>" +
        '<div class="row" style="margin:2px 0 8px 0"><a class="hint" href="' + esc(m.url || "") + '" target="_blank">' + esc(m.url || "") + "</a>" +
        (!m.hasLocal && m.url
          ? '<button class="ghost" data-dl="' + esc(m.url) + '" style="margin-left:8px">⬇ 下载</button>'
          : "") + "</div>"
      ).join("");
      res.querySelectorAll("button[data-dl]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          btn.disabled = true;
          btn.textContent = "提交中…";
          try {
            const rr = await api("/api/download", "POST", { links: [btn.dataset.dl] });
            if (!rr.ok) throw new Error(rr.error || "提交失败");
            btn.textContent = "✅ 已加入下载";
          } catch (e) { btn.textContent = "失败: " + e.message; btn.disabled = false; }
        });
      });
    } catch (e) {
      st.textContent = "搜索失败: " + e.message;
      st.className = "status err";
    }
  }
  const hss = $("#hashSearchBtn");
  if (hss) hss.addEventListener("click", hashSearch);
  const hsi = $("#hashSearchInput");
  if (hsi) hsi.addEventListener("keydown", (e) => { if (e.key === "Enter") hashSearch(); });
}

function bindSettings() {
  bindSettingsGames();
  bindSettingsCookie();
  bindSettingsScanIncomplete();
  bindSettingsTaskIO();
  bindSettingsSecurity();
  bindSettingsHashQuery();
  bindSettingsHashSearch();
}

// 2026-09-01 参照 iwara /api/account-check：剩余天数格式化
function fmtGbLoginRemain(r) {
  if (!r || r.remainingDays == null) return "";
  const d = r.remainingDays;
  if (d <= 0) return "已过期";
  return "剩 " + Math.floor(d) + " 天";
}

// 2026-09-01 参照 iwara formatIwaraLoginBlock：检测登录状态多行块（含凭证明细）
function fmtGbLoginBlock(r) {
  const L = [];
  const cred = (r && r.cred) || {};
  const name = (r && r.username) || "";
  if (!r || !r.cookieSet) {
    L.push("❌ 未配置 Cookie");
  } else if (r.warnLevel === "expired") {
    L.push("❌ 登录已过期" + (r.remainingDays != null ? "（" + fmtGbLoginRemain(r) + "）" : ""));
  } else if (r.loggedIn) {
    const remain = fmtGbLoginRemain(r);
    L.push((r.warnLevel === "warn" ? "⚠️ 已登录" : "✅ 已登录") + (remain ? "（" + remain + "）" : ""));
    L.push("👤 用户名: " + (name || "(未取到)"));
    if (r.idRow) L.push("🆔 用户 id: " + r.idRow);
    if (r.profileUrl) L.push("🔗 " + r.profileUrl);
    if (r.warnLevel === "warn") L.push("请尽快更新凭证");
  } else {
    L.push("❌ 未登录");
    if (r.detail) L.push(r.detail);
  }
  L.push("───");
  L.push("完整 Cookie: " + (cred.cookieChars || 0) + " 字符 / " + (cred.cookieItems || 0) + " 项 ｜ 存于服务器（不回传明文）");
  L.push("含 sess: " + (cred.hasSess ? "✅ 有" : "❌ 无"));
  L.push("含 rmc: " + (cred.hasRmc ? "✅ 有" : "❌ 无"));
  return L.join("\n");
}

async function checkGbLoginStatus() {
  const el = $("#loginStatus");
  const btn = $("#loginCheckBtn");
  if (!el) return;
  el.className = "login-detect";
  el.textContent = "检测中…";
  if (btn) btn.disabled = true;
  try {
    const r = await api("/api/GameBanana-login-status");
    updateGbUserBadge(r);
    el.textContent = fmtGbLoginBlock(r);
    el.className = "login-detect " + (r.warnLevel === "expired" || !r.loggedIn || !r.cookieSet ? "err" : (r.warnLevel === "warn" ? "warn" : "ok"));
  } catch (e) {
    el.textContent = "❌ 检测失败: " + (e.message || String(e));
    el.className = "login-detect err";
  } finally {
    if (btn) btn.disabled = false;
  }
}

// 2026-09-01：顶部时间前面显示当前登录的用户名（复用 /api/GameBanana-login-status 的 username）
// 2026-09-01 参照 iwara updateIwaraUserBadge：r 可传入复用（检测按钮点完直接刷新），否则自取
async function updateGbUserBadge(r) {
  const el = $("#UserBadge");
  const nameEl = $("#UserName");
  const remainEl = $("#UserRemain");
  if (!el) return;
  const setStack = (name, remain, cls) => {
    if (nameEl) nameEl.textContent = name;
    else el.textContent = name;
    if (remainEl) remainEl.textContent = remain || "";
    el.className = "sub header-stack " + cls;
  };
  try {
    if (!r) r = await api("/api/GameBanana-login-status");
    const name = r.username || "";
    const remain = fmtGbLoginRemain(r);
    // 顶部两行：第一行用户名（加粗样式），第二行剩余天数（嵌套 span 只填文本）
    if (!r || !r.cookieSet) {
      setStack("未配置凭证", "需粘贴 Cookie", "GameBanana-user-err");
      el.title = "设置页粘贴 GameBanana Cookie（sess+rmc）";
      return;
    }
    if (r.warnLevel === "expired" || !r.loggedIn) {
      setStack(r.warnLevel === "expired" ? "已过期" : "未登录", remain, "GameBanana-user-err");
      el.title = r.detail || "GameBanana Cookie 已过期，请重新复制";
    } else if (r.warnLevel === "warn") {
      setStack(name || "已登录", "⚠️ " + remain, "GameBanana-user-warn");
      el.title = r.profileUrl || "GameBanana 已登录用户";
    } else {
      setStack(name || "已登录", remain, "GameBanana-user-ok");
      el.title = r.profileUrl || "GameBanana 已登录用户";
    }
  } catch (_) {
    setStack("", "", "");
  }
}

async function loadSettings() {
  try {
    const r = await api("/api/settings");
    settings = r.settings;
    // 2026-09-02 回填默认下载位置（#17）
    const defPathEl = $("#defaultDownloadPath");
    if (defPathEl && settings.defaultDownloadPath) defPathEl.value = settings.defaultDownloadPath || "";
    // 2026-09-02 默认下载位置同样挂目录选择（path-picker.js 小模块一行接入，幂等）
    if (defPathEl && window.PathPicker) PathPicker.attach(defPathEl);
    // 2026-08-26：设置里不要并发数（只在「下载进度」页改）——不再回填 dlConcurrency
    // 2026-09-01 后端脱敏：不回传 GameBananaCookie 明文，改用 hasGbCookie 提示 + dataset.filled 只填一次
    const cookieEl = $("#cookieInput");
    if (cookieEl && cookieEl.dataset.filled !== "1" && !cookieEl.value.trim()) {
      cookieEl.placeholder = settings.hasGbCookie
        ? "已保存 Cookie（再贴新凭证才会覆盖；留空不改）"
        : "粘贴 Cookie 后点保存（sess=xxx; rmc=xxx）";
    }
    // 2026-09-03 回填下载内容勾选（downloadToggles，缺省全开）
    const t = settings.downloadToggles || { files: true, images: true };
    const filesEl = $("#dlToggleFiles");
    const imagesEl = $("#dlToggleImages");
    if (filesEl) filesEl.checked = t.files !== false;
    if (imagesEl) imagesEl.checked = t.images !== false;
  } catch (_) {}
  try {
    const g = await api("/api/games");
    if (g.ok && g.games) {
      window.__games = g.games;
      renderGamesRows();
    }
  } catch (_) {}
}

// ---------- 文件夹合并 ----------
let mergePlan = [];
async function mergeRolesPreview() {
  const game = $("#mmGameSelect").value;
  const st = $("#mmMergeStatus");
  if (!game) { setStatus(st, "请先选择游戏", "err"); return; }
  st.textContent = "扫描角色目录…";
  st.className = "status";
  const d = await api("/api/merge-roles", "POST", { dryRun: true, game });
  const el = $("#mmMergePlan");
  if (!d || !d.ok) { setStatus(st, "失败: " + ((d && d.error) || "未知"), "err"); return; }
  mergePlan = d.merged || [];
  st.textContent = `发现 ${d.groups} 组可合并角色目录（${mergePlan.length} 个将归一到标准「英文 – 中文」，变体目录并入标准目录）`;
  st.className = "status ok";
  el.innerHTML = mergePlan.length
    ? mergePlan.map((m) => `<div class="mm-mis">${diffArrow(m.from.split("/Mods/")[1] || m.from, m.to.split("/Mods/")[1] || m.to)}</div>`).join("")
    : '<div class="hint">无需要合并的角色目录</div>';
}
async function mergeRolesRun() {
  if (!mergePlan.length) { showFeedback("请先「预览合并计划」", "err"); return; }
  const game = $("#mmGameSelect").value;
  const st = $("#mmMergeStatus");
  st.textContent = "合并中…";
  st.className = "status";
  const d = await api("/api/merge-roles", "POST", { dryRun: false, game });
  if (!d || !d.ok) { setStatus(st, "失败: " + ((d && d.error) || "未知"), "err"); return; }
  st.textContent = `合并完成：${(d.merged || []).length} 个目录，${(d.skipped || []).length} 跳过，${(d.trashed || []).length} 进回收站`;
  st.className = "status ok";
  $("#mmMergePlan").innerHTML = "";
  mergePlan = [];
}

// ---------- 清空空文件夹（2026-08-31：空壳/仅含HTML也算，选游戏，带被清目录预览）----------
let emptyPlan = [];
async function emptyDirsPreview() {
  const game = $("#mmEmptyGame").value;
  const st = $("#mmEmptyStatus");
  if (!game) { setStatus(st, "请先选择游戏", "err"); return; }
  st.textContent = "扫描空文件夹…";
  st.className = "status";
  const d = await api("/api/cleanup-empty-dirs", "POST", { dryRun: true, game });
  const el = $("#mmEmptyPlan");
  if (!d || !d.ok) { setStatus(st, "失败: " + ((d && d.error) || "未知"), "err"); return; }
  emptyPlan = d.cleared || [];
  st.textContent = `发现 ${emptyPlan.length} 个空文件夹（空壳/仅含HTML，预览见下）`;
  st.className = "status ok";
  el.innerHTML = emptyPlan.length
    ? emptyPlan.map((m) => {
        const from = (m.dir || "").split("/Mods/")[1] || m.dir || "";
        const to = (m.trash || "").split("/Mods/")[1] || m.trash || ".trash";
        return `<div class="mm-mis">${diffArrow(from, to)}</div>`;
      }).join("")
    : '<div class="hint">没有空文件夹</div>';
}
async function emptyDirsRun() {
  if (!emptyPlan.length) { showFeedback("请先「预览待清空」", "err"); return; }
  const game = $("#mmEmptyGame").value;
  const st = $("#mmEmptyStatus");
  st.textContent = "清空中…";
  st.className = "status";
  const d = await api("/api/cleanup-empty-dirs", "POST", { dryRun: false, game });
  if (!d || !d.ok) { setStatus(st, "失败: " + ((d && d.error) || "未知"), "err"); return; }
  st.textContent = `已清空：${(d.cleared || []).length} 个，跳过 ${(d.skipped || []).length} 个（已进 .trash 可恢复）`;
  st.className = "status ok";
  $("#mmEmptyPlan").innerHTML = "";
  emptyPlan = [];
}

function bindMerge() {
  $("#mmMergeBtn").addEventListener("click", mergeRolesPreview);
  $("#mmMergeGoBtn").addEventListener("click", mergeRolesRun);
  $("#mmEmptyBtn").addEventListener("click", emptyDirsPreview);
  $("#mmEmptyGoBtn").addEventListener("click", emptyDirsRun);
  bindMergeMapping();
}

/** 映射管理：手动添加映射（游戏/仓库/角色级联选择） */
function bindMergeMapping() {
  bindMappingGameSelect();
  bindMappingWarehouseSelect();
  bindMappingCombo();
  bindMappingAdd();
}

// 游戏下拉：切换后加载仓库列表（未选游戏禁用其余输入）
function bindMappingGameSelect() {
  $("#mmAddGame").addEventListener("change", async () => {
    const game = $("#mmAddGame").value;
    const wh = $("#mmAddWarehouse");
    const en = $("#mmAddEn"), zh = $("#mmAddZh");
    if (!game) {
      wh.disabled = true; en.disabled = true; zh.disabled = true;
      wh.innerHTML = '<option value="">— 请先选择游戏 —</option>';
      en.value = ""; zh.value = "";
      return;
    }
    wh.disabled = false;
    en.disabled = true; zh.disabled = true; en.value = ""; zh.value = "";
    wh.innerHTML = '<option value="">— 加载中 —</option>';
    try {
      const r = await api("/api/GameBanana-warehouses?game=" + encodeURIComponent(game));
      if (!r.ok) throw new Error(r.error || "获取失败");
      wh.innerHTML = '<option value="">— 请选择仓库 —</option>' +
        (r.warehouses || []).map((w) =>
          `<option value="${esc(w.name)}">${esc(w.name)}${w.type === "characters" && w.from ? "（来自" + esc(w.from) + "）" : ""}${w.local && w.type !== "characters" ? "（" + esc(w.local) + "）" : ""}</option>`).join("");
      loadGbCharacters();
    } catch (e) {
      wh.innerHTML = '<option value="">— 获取失败 —</option>';
    }
  });
  $("#mmAddGame").addEventListener("change", () => { window.__gbChars = []; $("#mmComboList").style.display = "none"; });
}

// 仓库下拉：切换后启用英文/中文输入并加载角色
function bindMappingWarehouseSelect() {
  $("#mmAddWarehouse").addEventListener("change", () => {
    const en = $("#mmAddEn"), zh = $("#mmAddZh");
    if (!$("#mmAddWarehouse").value) { en.disabled = true; zh.disabled = true; en.value = ""; return; }
    en.disabled = false; zh.disabled = false;
    loadGbCharacters();
  });
}

// 角色下拉联想：聚焦/输入过滤 + 键盘上下/回车/ESC + 点击选中
function bindMappingCombo() {
  $("#mmAddEn").addEventListener("focus", () => { if (!$("#mmAddEn").disabled) renderCombo($("#mmAddEn").value); });
  $("#mmAddEn").addEventListener("input", () => renderCombo($("#mmAddEn").value));
  $("#mmAddEn").addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      const items = document.querySelectorAll("#mmComboList .combo-item");
      if (items.length) { e.preventDefault(); const cur = document.querySelector("#mmComboList .combo-item.hover") || items[0]; cur.classList.remove("hover"); (cur.nextElementSibling || items[0]).classList.add("hover"); }
    } else if (e.key === "ArrowUp") {
      const items = document.querySelectorAll("#mmComboList .combo-item");
      if (items.length) { e.preventDefault(); const cur = document.querySelector("#mmComboList .combo-item.hover") || items[0]; cur.classList.remove("hover"); (cur.previousElementSibling || items[items.length - 1]).classList.add("hover"); }
    } else if (e.key === "Enter") {
      const cur = document.querySelector("#mmComboList .combo-item.hover");
      if (cur) { e.preventDefault(); $("#mmAddEn").value = cur.dataset.v; $("#mmComboList").style.display = "none"; }
    } else if (e.key === "Escape") {
      $("#mmComboList").style.display = "none";
    }
  });
  document.addEventListener("click", (e) => {
    const item = e.target.closest && e.target.closest(".combo-item");
    if (item) { $("#mmAddEn").value = item.dataset.v; $("#mmComboList").style.display = "none"; return; }
    if (!e.target.closest || !e.target.closest("#mmAddEn")) $("#mmComboList").style.display = "none";
  });
  $("#mmRefreshChars").addEventListener("click", () => {
    if (!$("#mmAddGame").value) { const st = $("#mmAddStatus"); if (st) setStatus(st, "请先选择游戏", "err"); return; }
    loadGbCharacters(true);
  });
}

// 添加角色按钮：校验 → POST → 清空输入
function bindMappingAdd() {
  $("#mmAddBtn").addEventListener("click", async () => {
    const game = $("#mmAddGame").value;
    const en = $("#mmAddEn").value.trim();
    const zh = $("#mmAddZh").value.trim();
    const st = $("#mmAddStatus");
    if (!game || !en || !zh) { if (st) setStatus(st, "请选择游戏并填写英文名/中文名", "err"); return; }
    try {
      const r = await api("/api/mapping/add-role", "POST", { game, en, zh });
      if (!r.ok) throw new Error(r.error || "添加失败");
      if (st) setStatus(st, `已添加：${en} → ${zh}（已写入 mapping/${game}.json）`, "ok");
      $("#mmAddEn").value = "";
      $("#mmAddZh").value = "";
    } catch (e) {
      if (st) setStatus(st, "添加失败: " + e.message, "err");
    }
  });
}

// 加载角色列表（force=强制从香蕉网刷新并保存缓存）
async function loadGbCharacters(force) {
  const game = $("#mmAddGame").value;
  const st = $("#mmAddStatus");
  if (!game) return;
  if (st) { setStatus(st, force ? "从香蕉网重新获取角色列表…" : "加载角色列表…", ""); }
  const qs = "/api/GameBanana-characters?game=" + encodeURIComponent(game) + (force ? "&refresh=1" : "");
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await api(qs);
      if (!r.ok) throw new Error(r.error || "获取失败");
      // 2026-10-08：角色缓存改为对象数组 [{name,url}]，设置页下拉只需要名字（兼容旧格式）
      window.__gbChars = (r.characters || []).map((c) => (typeof c === "string" ? c : c.name)).filter(Boolean);
      if (st) {
        st.textContent = force
          ? `已重新获取并保存 ${window.__gbChars.length} 个角色（json/role/<游戏名>.json，含分类网址）`
          : `已加载 ${window.__gbChars.length} 个角色${r.fromCache ? "（缓存）" : "（新获取）"}（英文名输入时过滤选择）`;
        st.className = "status ok";
      }
      return;
    } catch (e) {
      if (attempt === 0) { if (st) { setStatus(st, "网络抖动，重试…", ""); } await new Promise((r2) => setTimeout(r2, 1200)); }
      else if (st) setStatus(st, "获取失败: " + e.message, "err");
    }
  }
}

// 输入联想列表渲染（按过滤词匹配，最多 20 条）
function renderCombo(filter) {
  const list = window.__gbChars || [];
  const el = $("#mmComboList");
  const q = String(filter || "").trim().toLowerCase();
  const matched = q
    ? list.filter((c) => c.toLowerCase().includes(q))
    : list;
  const shown = matched.slice(0, 20);
  if (!shown.length) { el.innerHTML = '<div class="combo-empty">无匹配角色</div>'; el.style.display = "block"; return; }
  el.innerHTML = shown.map((c) => `<div class="combo-item" data-v="${esc(c)}">${esc(c)}</div>`).join("");
  el.style.display = "block";
}

// ---------- 退出 ----------
function bindLogout() {
  $("#logoutBtn").addEventListener("click", async () => {
    await api("/api/logout", "POST", {});
    // 2026-10-14：登出时一并清掉本地 token，否则 Bearer 兜底会把刚登出的会话又「自动登录」回来
    saveAuthToken("");
    location.href = "/login.html";
  });
}

// ---------- 启动 ----------
async function init() {
  try {
    const st = await api("/api/status");
    // 2026-08-26：未设置密码 → 不强制跳 setup，直接可用（页面顶部警告）
    if (st.needsSetup) {
      const w = $("#noPwdWarn");
      if (w) w.style.display = "block";
      // 未设密码时隐藏退出按钮（没有登录态概念）
      const lb = $("#logoutBtn");
      if (lb) lb.style.display = "none";
    } else if (st.needsAuth) {
      // 已设密码但未登录 → 登录页
      const s = await api("/api/settings");
      if (!s.ok) { location.href = "/login.html"; return; }
    }
  } catch (_) {}
  bindTabs();
  bindDownloadToggles();
  bindBatch();
  bindSearch();
  bindKeywordSearch();
  bindProgress();
  bindTaskListCollapse(); // 2026-09-13：下载列表分组折叠（默认展开）
  bindSettings();
  // 2026-09-02 目录选择弹窗事件由 path-picker.js 小模块绑定（原 bindBrowse 已移除）
  if (window.PathPicker) PathPicker.bindEvents();
  bindMerge();
  bindTheme();
  bindLogout();
  // 2026-08-26 修复：刷新后并发数显示 config 持久化值（无任务时 input 回填 downloadConcurrency）
  try {
    const sr = await api("/api/settings");
    if (sr && sr.ok && sr.settings && sr.settings.downloadConcurrency) {
      const ci = $("#concurrencyInput");
      if (ci && document.activeElement !== ci) ci.value = sr.settings.downloadConcurrency;
    }
  } catch (_) {}
  loadGameSelects();
  await loadSettings();
  updateGbUserBadge(); // 2026-09-01 顶部显示当前登录用户名（时间前）
  try {
    // 2026-08-26 恢复显示最近一次搜索结果（重启后恢复显示，不被覆盖）
    const c = await api("/api/search/cache");
    if (c.cache && c.cache.results && c.cache.results.length) {
      searchResults = c.cache.results;
      renderSearchResults(true);   // 启动恢复缓存 = 新结果集 → 全量重建
    }
    // 恢复「搜索正在后台运行」的状态：若 search-status 是 running 才继续轮询
    const st = await api("/api/search-status");
    if (st.task && st.task.status === "running") {
      $("#searchBtn").disabled = true;
      $("#stopSearchBtn").style.display = "inline-block";
      startSearchPoll();
    }
  } catch (_) {}
  function updServerTime() {
    const t = new Date();
    // 顶部两行：年月日 / 时分秒（嵌套 span 只填文本）
    const dateEl = $("#serverDate");
    const clockEl = $("#serverClock");
    const el = $("#serverTime");
    if (dateEl) dateEl.textContent = t.toLocaleDateString("zh-CN");
    if (clockEl) clockEl.textContent = t.toLocaleTimeString("zh-CN", { hour12: false });
    if (!dateEl && el) el.textContent = t.toLocaleDateString("zh-CN") + " " + t.toLocaleTimeString("zh-CN", { hour12: false });
  }
  updServerTime();
  setInterval(updServerTime, 1000);
}

init();
