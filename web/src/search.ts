import { searchPollTimer, searchResults, setSearchPollTimer, setSearchResults } from "../shared/src/state.ts";
import { renderedIds } from "./state.ts";
import { $, esc, setStatus } from "../shared/src/utils.ts";
import { fmtTs } from "./utils.ts";
import { api, withAuth } from "../shared/src/api.ts";
import { switchTab } from "../shared/src/tabs.ts";
import { persistDownloadToggles } from "./download.ts";
import { rowHtml } from "./progress.ts";
import { loadGameBananaCharacters, renderCombo } from "./merge.ts";
import { BRAND } from "../product/brand.ts";

export function bindSearch() {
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

export function bindSearchDates() {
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

export function bindSearchStart() {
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
      setSearchResults([]);
      const resEl = $("#searchResult");
      if (resEl) resEl.innerHTML = "";
      const r = await api("/api/search", "POST", { startDate, endDate, contentFilter, games: [game] });
      if (r.ok !== true) throw new Error(r.error || "启动失败");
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

export function bindSearchStopClear() {
  $("#stopSearchBtn").addEventListener("click", async () => {
    await api("/api/search/stop", "POST", {});
    $("#stopSearchBtn").style.display = "none";
    $("#searchBtn").disabled = false;
    $("#searchStatus").textContent = "已停止搜索（保留已找到的结果）";
  });

  $("#clearSearchBtn").addEventListener("click", async () => {
    setSearchResults([]);
    renderSearchResults(true);   // 清空 → 全量重建（重置增量状态）
    await api("/api/search/clear", "POST", {});
    $("#searchStatus").textContent = "列表已清空";
  });
}

// 导出搜索记录（备份、迁移、手动恢复）

export function bindSearchExport() {
  $("#exportSearchBtn").addEventListener("click", async () => {
    try {
      const r = await fetch("/api/search/export", withAuth({}));
      if (r.status === 401) { location.href = "/login.html"; return; }
      const blob = await r.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${BRAND.prefix}-search-records-${new Date().toISOString().slice(0, 10)}.jsonl`;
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

export function bindSearchImport() {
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
      if (r.ok !== true) throw new Error(r.error || "导入失败");
      // 刷新显示：重新拉取合并后的 cache
      const c = await api("/api/search/cache");
      if (c.ok && c.cache && c.cache.results) { setSearchResults(c.cache.results); renderSearchResults(true); }   // 载入缓存 = 新结果集 → 全量重建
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

export function bindSearchSelectAll() {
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

export function bindSearchSave() {
  $("#saveSearchBtn").addEventListener("click", async () => {
    try {
      const r = await api("/api/search/save", "POST", { results: searchResults });
      if (r.ok !== true) throw new Error(r.error || "保存失败");
      $("#searchStatus").textContent = `✅ 已保存 ${r.total} 条到 search_cache.json`;
      $("#searchStatus").className = "status ok";
    } catch (e) {
      $("#searchStatus").textContent = "保存失败: " + e.message;
      $("#searchStatus").className = "status err";
    }
  });
}

// 下载选中项（勾选的搜索结果显示 mod → 启动后台下载）

export function bindSearchDownloadSelected() {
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
      if (r.ok !== true) throw new Error(r.error || "启动失败");
      $("#searchStatus").textContent = `已启动后台下载（${selected.length} 个 mod），进度见「下载进度」标签`;
      $("#searchStatus").className = "status ok";
      switchTab("progress");
    } catch (e) {
      $("#searchStatus").textContent = "启动失败：" + e.message;
      $("#searchStatus").className = "status err";
    }
  });
}

export async function keywordSearch() {
  const q = ($("#kwInput").value || "").trim();
  const game = $("#searchGameSelect").value;
  const st = $("#kwStatus");
  if (!q || !game) { if (st) setStatus(st, "请输入关键词并选择游戏", "err"); return; }
  if (st) { setStatus(st, "搜索中…", ""); }
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await api("/api/keyword-search?q=" + encodeURIComponent(q) + "&game=" + encodeURIComponent(game) + "&perpage=50&max=100");
      if (r.ok !== true) throw new Error(r.error || "search failed");
      setSearchResults(r.results || []);
      // 2026-08-31：关键词搜索也按 普通/NSFW 筛选（与时间搜索共用筛选）
      const wantNormal = $("#filterNormal") ? $("#filterNormal").checked : true;
      const wantNsfw = $("#filterNsfw") ? $("#filterNsfw").checked : true;
      if (!(wantNormal && wantNsfw)) {
        setSearchResults(searchResults.filter((it) => (it.isNsfw ? wantNsfw : wantNormal)));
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

export function bindKeywordSearch() {
  // 关键词搜索入口保留（2026-10-08：它是独立功能，浏览器扩展 crx/extension/search.js 也走同一端点；
  //   只有「选角色」改成了按角色分类抓取，见下方 pickRole）。
  $("#kwSearchBtn").addEventListener("click", keywordSearch);
  $("#kwInput").addEventListener("keydown", (e) => { if (e.key === "Enter") keywordSearch(); });

  // ---- 2026-08-27：搜索页「选角色」——从香蕉网获取角色列表（同设置页手动添加映射的机制，仓库目录写死"角色"）----
  const roleInput = $("#kwRoleInput");
  const roleCombo = $("#kwRoleCombo");
  let kwRoleChars = [];
  // 选游戏后加载角色列表（照搬设置页 loadGameBananaCharacters，独立存 kwRoleChars）
  $("#searchGameSelect").addEventListener("change", async () => {
    const game = $("#searchGameSelect").value;
    if (!game) { roleInput.disabled = true; roleInput.value = ""; kwRoleChars = []; return; }
    roleInput.disabled = false;
    roleInput.placeholder = "加载角色…";
    const st = $("#kwStatus");
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const r = await api(`/api/${BRAND.prefix}-characters?game=` + encodeURIComponent(game));
        if (r.ok !== true) throw new Error(r.error || "获取失败");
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
        if (r.ok !== true) throw new Error(r.error || "抓取失败");
        setSearchResults(r.results || []);
        // 与时间搜索共用「普通/NSFW」筛选
        const wantNormal = $("#filterNormal") ? $("#filterNormal").checked : true;
        const wantNsfw = $("#filterNsfw") ? $("#filterNsfw").checked : true;
        if (!(wantNormal && wantNsfw)) {
          setSearchResults(searchResults.filter((it) => (it.isNsfw ? wantNsfw : wantNormal)));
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

export function startSearchPoll() {
  if (searchPollTimer) clearInterval(searchPollTimer);
  // 2026-08-31 防重入：上一次请求未返回时跳过本次（原实现无标志，慢响应会堆叠）
  let inFlight = false;
  setSearchPollTimer(setInterval(async () => {
    if (inFlight) return;
    inFlight = true;
    try {
      const r = await api("/api/search-status");
      if (r.ok !== true) return;   // 失败响应无 task，按原逻辑（t 为空）直接返回
      const t = r.task;
      if (!t) return;
      if (t.status === "running") {
        $("#searchStatus").textContent = t.message + "（后台运行中）";
      } else {
        clearInterval(searchPollTimer);
        setSearchPollTimer(null);
        $("#searchBtn").disabled = false;
        $("#stopSearchBtn").style.display = "none";
        $("#searchStatus").textContent = t.message;
        $("#searchStatus").className = "status ok";
      }
      if (t.results) {
        setSearchResults(t.results);
        renderSearchResults();
      }
    } catch (_) {}
    finally { inFlight = false; }
  }, 2000));
}

/** 渲染搜索结果列表。
 *  @param {boolean} reset 结果集被整体替换（新搜索/清空/载入缓存）时传 true → 全量重建；
 *                         默认 false → **增量追加**（搜索任务只增不减，保留已有行与用户勾选）。
 *  2026-10-09 改：原来无条件整块重建 innerHTML，导致搜索轮询每 2 秒清空用户勾选（且 1680 行重复重建）。 */

export function renderSearchResults(reset = false) {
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
