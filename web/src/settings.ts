import { setSettings, settings } from "../shared/src/state.ts";
import { $, esc, setStatus, showToast } from "../shared/src/utils.ts";
import { icon, setStatusIcon, showToastIcon } from "../shared/src/icons.ts";
import { downloadJsonFile } from "./utils.ts";
import { api, withAuth } from "../shared/src/api.ts";
import { renderTask } from "./progress.ts";
import { checkGameBananaLoginStatus, updateGameBananaUserBadge } from "./login.ts";
import { BRAND } from "../product/brand.ts";

export function makeRootRow(name, entry) {
  const div = document.createElement("div");
  div.className = "grid-map-row";
  const cn = (entry && entry.cn) || "";
  const id = (entry && entry.id) || "";
  const p = (entry && entry.downloadPath) || "";
  // 桌面按列排（列头 .grid-map-head 在 games.ts），手机竖排成卡片：每个字段自带 .grid-map-label
  div.innerHTML = `
    <div class="grid-map-field">
      <span class="grid-map-label">游戏名</span>
      <input class="root-game" value="${esc(name)}" readonly aria-label="游戏名">
    </div>
    <div class="grid-map-field">
      <span class="grid-map-label">中文名</span>
      <input class="root-cn" value="${esc(cn)}" readonly aria-label="中文名">
    </div>
    <div class="grid-map-field">
      <span class="grid-map-label">游戏 ID</span>
      <input class="root-id" value="${esc(id)}" readonly aria-label="游戏 ID">
    </div>
    <div class="grid-map-field grid-map-path-field">
      <span class="grid-map-label">下载目录</span>
      <div class="grid-map-path">
        <input class="root-path" placeholder="下载路径根目录" value="${esc(p)}" aria-label="下载目录">
      </div>
    </div>`;
  // 2026-09-02 目录选择统一走 path-picker.js 小模块：一行接入（自动加「选择目录」按钮 + 弹窗绑定）
  PathPicker.attach(div.querySelector(".root-path"));
  return div;
}

// ---------- 目录选择弹窗：统一由 path-picker.js 小模块提供（PathPicker.attach / bindEvents）----------
// 任何「下载路径」输入框一行接入：PathPicker.attach(inputEl)。历史函数 openBrowse/loadBrowse/bindBrowse 已移除（2026-09-02封装小模块复用）。

export function renderGamesRows() {
  const wrap = $("#rootMapRows");
  wrap.innerHTML = "";
  const games = (typeof window.__games === "object" && window.__games) || {};
  for (const [name, entry] of Object.entries(games)) {
    wrap.appendChild(makeRootRow(name, entry));
  }
}

// ---- bindSettings 子步骤拆分（原430行拆为6个子函数）----

/** 设置-游戏管理：保存/添加游戏 */

export function bindSettingsGames() {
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
      if (r.ok !== true) throw new Error(r.error || "保存失败");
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
      const r = await api(`/api/${BRAND.prefix}-search-games?q=` + encodeURIComponent(q) + "&perpage=10");
      if (r.ok !== true) throw new Error(r.error || "搜索失败");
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
  $("#searchGameKw").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) $("#searchGameBtn").click(); });
  $("#fetchGameBtn").addEventListener("click", async () => {
    const id = parseInt($("#addGameId").value, 10);
    const st = $("#addGameStatus");
    if (!id || id <= 0) { setStatus(st, "请输入香蕉网游戏 id", "err"); return; }
    setStatus(st, "获取中…", "");
    try {
      const r = await api(`/api/${BRAND.prefix}-game-info?id=` + id);
      if (r.ok !== true) throw new Error(r.error || "获取失败");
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
      if (r.ok !== true) throw new Error(r.error || "添加失败");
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

export function bindSettingsCookie() {
  const saveBtn = $("#saveCookieBtn");
  if (saveBtn) saveBtn.addEventListener("click", async () => {
    const payload = {
      GameBananaCookie: $("#cookieInput").value.trim(),
      GameBananaUserAgent: navigator.userAgent
    };
    try {
      const r = await api("/api/settings", "POST", payload);
      if (r.ok !== true) throw new Error(r.error || "保存失败");
      setSettings(r.settings);
      const cookieEl = $("#cookieInput");
      if (cookieEl) {
        cookieEl.value = "";
        cookieEl.placeholder = "已保存（再贴新凭证才会覆盖；留空不改）";
        cookieEl.dataset.filled = "1";
      }
      showToastIcon("check", "已保存设置", "ok");
      updateGameBananaUserBadge();
    } catch (e) {
      showToastIcon("x", "保存失败：" + e.message, "err");
    }
  });
  const saveDefPathBtn = $("#saveDefaultPathBtn");
  if (saveDefPathBtn) saveDefPathBtn.addEventListener("click", async () => {
    const st = $("#defaultPathStatus");
    const v = ($("#defaultDownloadPath").value || "").trim();
    try {
      const r = await api("/api/settings", "POST", { defaultDownloadPath: v });
      if (r.ok !== true) throw new Error(r.error || "保存失败");
      setSettings(r.settings);
      setStatus(st, "已保存默认下载位置" + (v ? `：${v}` : "（已清空，未配置游戏下载将报错提示）"), "ok");
    } catch (e) {
      setStatus(st, "保存失败: " + e.message, "err");
    }
  });
}

/** 设置-未完成任务扫描 */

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
    if (r.ok !== true) throw new Error(r.error || "扫描失败");
    lastScanTaskJson = r.taskJson;
    const list = (r.taskJson && r.taskJson.tasks) || [];
    setStatusIcon(st, "check", `发现 ${r.count} 个未完成任务（${r.links.length} 个可下载链接）`, "ok");
    if (exBtn && lastScanTaskJson) exBtn.disabled = false;
    if (dlBtn && r.links && r.links.length) dlBtn.disabled = false;
    out.innerHTML = list.length
      ? '<div style="max-height:260px;overflow:auto;border:1px solid var(--border);border-radius:6px;padding:6px">' +
        list.map((t) => {
          const miss = (t.missingFiles || []).slice(0, 3).map((m) => esc(m)).join("、");
          const parts = (t.partFiles || []).length ? `，part: ${esc((t.partFiles || [])[0])}` : "";
          return `<div style="padding:3px 4px;border-bottom:1px dashed var(--border)">${icon("package")} <b>${esc(t.name || t.modId || t.url)}</b>` +
            (t.game ? ` <span class="hint">(${esc(t.game)})</span>` : "") +
            `<br><span class="hint" style="font-size:12px">${esc(t.modDir || "")}</span>` +
            (miss ? `<br><span class="hint" style="font-size:12px;color:var(--warn)">缺: ${miss}</span>` : "") + parts +
            `</div>`;
        }).join("") + '</div>'
      : '<div class="hint">无未完成任务（全部 mod 下载完整）</div>';
  } catch (e) {
    setStatus(st, "扫描失败: " + e.message, "err");
  }
}

export function bindSettingsScanIncomplete() {
  lastScanTaskJson = null;
  const scanDlBtn = $("#scanIncompleteDlBtn");
  if (scanDlBtn) scanDlBtn.addEventListener("click", async () => {
    const st = $("#scanIncompleteStatus");
    if (!lastScanTaskJson || !lastScanTaskJson.tasks || !lastScanTaskJson.tasks.length) return;
    const links = lastScanTaskJson.tasks.map((t) => t.url || t.modId).filter(Boolean);
    try {
      const rr = await api("/api/scan-incomplete/download", "POST", { links });
      if (rr.ok !== true) throw new Error(rr.error || "加入失败");
      setStatusIcon(st, "check", `已将 ${rr.count || links.length} 个未完成任务加入下载队列`, "ok");
      try { const t = await api("/api/task"); if (t.ok && t.task) renderTask(t.task); } catch (_) { /* 刷新任务失败 */ }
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

export function bindSettingsTaskIO() {
  const taskExportBtn = $("#taskExportBtn");
  if (taskExportBtn) taskExportBtn.addEventListener("click", async () => {
    const st = $("#taskJsonStatus");
    try {
      const r = await api("/api/task/export");
      if (r.ok !== true) throw new Error(r.error || "导出失败");
      downloadJsonFile(r.taskJson, `下载任务-${new Date().toISOString().slice(0, 10)}.json`);
      setStatusIcon(st, "check", `已导出 ${r.taskJson.count} 个任务链接`, "ok");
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
        if (r.ok !== true) throw new Error(r.error || "导入失败");
        setStatusIcon(st, "check", `已导入 ${r.imported} 个链接加入下载队列`, "ok");
        try { const t = await api("/api/task"); if (t.ok && t.task) renderTask(t.task); } catch (_) { /* 刷新任务失败 */ }
      } catch (e) {
        setStatus(st, "导入失败: " + e.message, "err");
      } finally {
        taskImportFile.value = "";
      }
    });
  }
}

/** 设置-密码/数据备份恢复 */

export function bindSettingsSecurity() {
  const GameBananaLoginBtn = $("#loginCheckBtn");
  if (GameBananaLoginBtn) GameBananaLoginBtn.addEventListener("click", checkGameBananaLoginStatus);
  checkGameBananaLoginStatus();
  $("#changePwdBtn").addEventListener("click", async () => {
    const pwd = $("#newPwd").value;
    const old = $("#oldPwd").value;
    if (pwd.length < 4) { $("#pwdStatus").textContent = "密码至少 4 位"; return; }
    try {
      const r = await api("/api/change-password", "POST", { oldPassword: old, password: pwd });
      if (r.ok !== true) throw new Error(r.error || "修改失败");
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
      a.download = `${BRAND.prefix}-userdata-${new Date().toISOString().slice(0, 10)}.zip`;
      a.click();
      URL.revokeObjectURL(a.href);
      setStatusIcon(st, "check", "已导出用户数据 zip（含全部清单文件）", "ok");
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
      if (r.ok !== true) throw new Error(r.error || "导入失败");
      setStatusIcon(st, "check", `导入完成：恢复 ${r.restored.length} 个文件，跳过 ${r.skipped.length} 个`, "ok");
    } catch (e) {
      st.textContent = "导入失败: " + (e && e.message || e);
      st.className = "status err";
    } finally {
      ev.target.value = "";
    }
  });
}

/** 设置-HTML反查/索引重建 */

export function bindSettingsHashQuery() {
  async function hashQuery() {
    const h = String($("#hashInput").value || "").trim();
    const st = $("#hashStatus"), res = $("#hashResult");
    if (!h) { setStatus(st, "请输入 hash 或图片短名", "err"); return; }
    st.className = "status";
    st.textContent = "查询中…";
    try {
      const r = await api("/api/hash-query?hash=" + encodeURIComponent(h));
      if (r.ok !== true) throw new Error(r.error || "查询失败");
      if (!r.found) {
        st.textContent = "未找到（试试：压缩包 GameBanana 页面 MD5 / 图片原始短名，或先「重建索引」）";
        st.className = "status err";
        res.innerHTML = "";
        return;
      }
      const isLocal = r.source === "local";
      const srcLabel = isLocal ? icon("check") + " 本地表命中" : (r.source === "html" ? icon("info") + " HTML 表命中（按 GameBanana 原名反查）" : icon("info") + " GameBanana 表命中（此 mod 未在本机下载）");
      st.innerHTML = srcLabel + "（" + (r.file.kind === "image" ? "图片" : "文件") + "）";
      st.className = isLocal ? "status ok" : "status";
      const rel = (r.modDir || "").split("/").slice(-4).join("/");
      res.innerHTML =
        '<div class="mm-mis">' + icon("package") + ' <b>' + esc(r.mod.name) + '</b> by ' + esc(r.mod.author) +
        (r.mod.game ? "（" + esc(r.mod.game) + "）" : "") +
        (r.mod.modId ? " [mods/" + esc(r.mod.modId) + "]" : "") + "</div>" +
        '<div class="hint">' + icon("link") + ' <a href="' + esc(r.mod.url || "") + '" target="_blank">' + esc(r.mod.url || "") + "</a></div>" +
        (isLocal ? '<div class="hint">' + icon("folder") + ' 本地目录：<code>' + esc(rel) + "</code></div>" : "") +
        '<div class="hint">文件：<code>' + esc(r.file.name || "") + "</code>" +
        (r.file.GameBananaMd5 ? "（MD5: <code>" + esc(r.file.GameBananaMd5) + "</code>）" : "") + "</div>" +
        (!isLocal && r.mod.url
          ? '<div class="row mt"><button id="hashDlBtn" type="button" class="primary">' + icon("download") + ' 下载此 mod</button><span class="hint" id="hashDlStatus"></span></div>'
          : "");
      const dlBtn = $("#hashDlBtn");
      if (dlBtn) {
        dlBtn.addEventListener("click", async () => {
          const ds = $("#hashDlStatus");
          if (ds) { setStatus(ds, "已提交下载…", ""); }
          try {
            const rr = await api("/api/download", "POST", { links: [r.mod.url] });
            if (rr.ok !== true) throw new Error(rr.error || "提交失败");
            if (ds) { setStatusIcon(ds, "check", "已加入下载（见「下载进度」页）", "ok"); }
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
  if (hi) hi.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) hashQuery(); });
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
      if (r.ok !== true) throw new Error(r.error || "启动失败");
      const doScan = !!($("#hashRebuildScan") && $("#hashRebuildScan").checked);
      const poll = async () => {
        const s = await api("/api/hash-index-status");
        if (s.ok && s.running) { setTimeout(poll, 1500); return; }
        const gInfo = (s.ok && s.games && s.games[game]) || null;
        st.innerHTML = game
          ? icon("check") + ` 「${esc(game)}」索引已重建：GameBanana 表 ${gInfo ? gInfo.GameBanana : "?"} 条，本地表 ${gInfo ? gInfo.local : "?"} 条`
          : icon("check") + " 索引已重建：GameBanana 表 " + (s.ok ? s.GameBanana : "?") + " 条，本地表 " + (s.ok ? s.local : "?") + " 条";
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

export function bindSettingsHashSearch() {
  async function hashSearch() {
    const q = String($("#hashSearchInput").value || "").trim();
    const st = $("#hashSearchStatus"), res = $("#hashSearchResult");
    if (q.length < 2) { setStatus(st, "关键词至少 2 个字符", "err"); return; }
    st.className = "status";
    st.textContent = "搜索中…";
    try {
      const r = await api("/api/hash-index-search?q=" + encodeURIComponent(q));
      if (r.ok !== true) throw new Error(r.error || "搜索失败");
      if (!r.count) {
        st.textContent = "GameBanana 表中无匹配（试试其他关键词，或先「重建索引」覆盖全部已下载 mod）";
        st.className = "status";
        res.innerHTML = "";
        return;
      }
      st.innerHTML = icon("check") + " 命中 " + r.count + " 个 mod（GameBanana 表）";
      st.className = "status ok";
      res.innerHTML = r.results.map((m) =>
        '<div class="mm-mis">' + icon("package") + ' <b>' + esc(m.modName) + '</b> by ' + esc(m.author) +
        (m.game ? "（" + esc(m.game) + "）" : "") +
        (m.hasLocal ? ' <span class="badge badge-ok">已下载</span>' : ' <span class="badge badge-off">未下载</span>') +
        ' <span class="hint">' + m.fileCount + " 个文件</span></div>" +
        '<div class="row" style="margin:2px 0 8px 0"><a class="hint" href="' + esc(m.url || "") + '" target="_blank">' + esc(m.url || "") + "</a>" +
        (!m.hasLocal && m.url
          ? '<button class="ghost" data-dl="' + esc(m.url) + '" style="margin-left:8px">' + icon("download") + ' 下载</button>'
          : "") + "</div>"
      ).join("");
      res.querySelectorAll("button[data-dl]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          btn.disabled = true;
          btn.textContent = "提交中…";
          try {
            const rr = await api("/api/download", "POST", { links: [btn.dataset.dl] });
            if (rr.ok !== true) throw new Error(rr.error || "提交失败");
            btn.innerHTML = icon("check") + " 已加入下载";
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
  if (hsi) hsi.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) hashSearch(); });
}

export function bindSettings() {
  bindSettingsGames();
  bindSettingsCookie();
  bindSettingsScanIncomplete();
  bindSettingsTaskIO();
  bindSettingsSecurity();
  bindSettingsHashQuery();
  bindSettingsHashSearch();
}

// 2026-09-01 参照 iwara /api/account-check：剩余天数格式化

export async function loadSettings() {
  try {
    const r = await api("/api/settings");
    if (r.ok !== true) throw new Error(r.error);   // 失败抛给下面的 catch（与原先读到 undefined 后报错的行为一致）
    setSettings(r.settings);
    // 2026-09-02 回填默认下载位置（#17）
    const defPathEl = $("#defaultDownloadPath");
    if (defPathEl && settings.defaultDownloadPath) defPathEl.value = settings.defaultDownloadPath || "";
    // 2026-09-02 默认下载位置同样挂目录选择（path-picker.js 小模块一行接入，幂等）
    if (defPathEl && window.PathPicker) PathPicker.attach(defPathEl);
    // 2026-08-26：设置里不要并发数（只在「下载进度」页改）——不再回填 dlConcurrency
    // 2026-09-01 后端脱敏：不回传 GameBananaCookie 明文，改用 hasGameBananaCookie 提示 + dataset.filled 只填一次
    const cookieEl = $("#cookieInput");
    if (cookieEl && cookieEl.dataset.filled !== "1" && !cookieEl.value.trim()) {
      cookieEl.placeholder = settings.hasGameBananaCookie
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
