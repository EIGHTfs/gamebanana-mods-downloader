import { emptyPlan, mergePlan, setEmptyPlan, setMergePlan } from "./state.ts";
import { $, diffArrow, esc, setStatus } from "../shared/src/utils.ts";
import { api, errorText } from "../shared/src/api.ts";
import { showFeedback } from "./progress.ts";
import { BRAND } from "../product/brand.ts";

export async function mergeRolesPreview() {
  const game = $("#mmGameSelect").value;
  const st = $("#mmMergeStatus");
  if (!game) { setStatus(st, "请先选择游戏", "err"); return; }
  st.textContent = "扫描角色目录…";
  st.className = "status";
  const d = await api("/api/merge-roles", "POST", { dryRun: true, game });
  const el = $("#mmMergePlan");
  if (!d || d.ok !== true) { setStatus(st, "失败: " + errorText(d, "未知"), "err"); return; }
  setMergePlan(d.merged || []);
  st.textContent = `发现 ${d.groups} 组可合并角色目录（${mergePlan.length} 个将归一到标准「英文 – 中文」，变体目录并入标准目录）`;
  st.className = "status ok";
  el.innerHTML = mergePlan.length
    ? mergePlan.map((m) => `<div class="mm-mis">${diffArrow(m.from.split("/Mods/")[1] || m.from, m.to.split("/Mods/")[1] || m.to)}</div>`).join("")
    : '<div class="hint">无需要合并的角色目录</div>';
}

export async function mergeRolesRun() {
  if (!mergePlan.length) { showFeedback("请先「预览合并计划」", "err"); return; }
  const game = $("#mmGameSelect").value;
  const st = $("#mmMergeStatus");
  st.textContent = "合并中…";
  st.className = "status";
  const d = await api("/api/merge-roles", "POST", { dryRun: false, game });
  if (!d || d.ok !== true) { setStatus(st, "失败: " + errorText(d, "未知"), "err"); return; }
  st.textContent = `合并完成：${(d.merged || []).length} 个目录，${(d.skipped || []).length} 跳过，${(d.trashed || []).length} 进回收站`;
  st.className = "status ok";
  $("#mmMergePlan").innerHTML = "";
  setMergePlan([]);
}

// ---------- 清空空文件夹（2026-08-31：空壳/仅含HTML也算，选游戏，带被清目录预览）----------

export async function emptyDirsPreview() {
  const game = $("#mmEmptyGame").value;
  const st = $("#mmEmptyStatus");
  if (!game) { setStatus(st, "请先选择游戏", "err"); return; }
  st.textContent = "扫描空文件夹…";
  st.className = "status";
  const d = await api("/api/cleanup-empty-dirs", "POST", { dryRun: true, game });
  const el = $("#mmEmptyPlan");
  if (!d || d.ok !== true) { setStatus(st, "失败: " + errorText(d, "未知"), "err"); return; }
  setEmptyPlan(d.cleared || []);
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

export async function emptyDirsRun() {
  if (!emptyPlan.length) { showFeedback("请先「预览待清空」", "err"); return; }
  const game = $("#mmEmptyGame").value;
  const st = $("#mmEmptyStatus");
  st.textContent = "清空中…";
  st.className = "status";
  const d = await api("/api/cleanup-empty-dirs", "POST", { dryRun: false, game });
  if (!d || d.ok !== true) { setStatus(st, "失败: " + errorText(d, "未知"), "err"); return; }
  st.textContent = `已清空：${(d.cleared || []).length} 个，跳过 ${(d.skipped || []).length} 个（已进 .trash 可恢复）`;
  st.className = "status ok";
  $("#mmEmptyPlan").innerHTML = "";
  setEmptyPlan([]);
}

export function bindMerge() {
  $("#mmMergeBtn").addEventListener("click", mergeRolesPreview);
  $("#mmMergeGoBtn").addEventListener("click", mergeRolesRun);
  $("#mmEmptyBtn").addEventListener("click", emptyDirsPreview);
  $("#mmEmptyGoBtn").addEventListener("click", emptyDirsRun);
  bindMergeMapping();
}

/** 映射管理：手动添加映射（游戏/仓库/角色级联选择） */

export function bindMergeMapping() {
  bindMappingGameSelect();
  bindMappingWarehouseSelect();
  bindMappingCombo();
  bindMappingAdd();
}

// 游戏下拉：切换后加载仓库列表（未选游戏禁用其余输入）

export function bindMappingGameSelect() {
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
      const r = await api(`/api/${BRAND.prefix}-warehouses?game=` + encodeURIComponent(game));
      if (r.ok !== true) throw new Error(r.error || "获取失败");
      wh.innerHTML = '<option value="">— 请选择仓库 —</option>' +
        (r.warehouses || []).map((w) =>
          `<option value="${esc(w.name)}">${esc(w.name)}${w.type === "characters" && w.from ? "（来自" + esc(w.from) + "）" : ""}${w.local && w.type !== "characters" ? "（" + esc(w.local) + "）" : ""}</option>`).join("");
      loadGameBananaCharacters();
    } catch (e) {
      wh.innerHTML = '<option value="">— 获取失败 —</option>';
    }
  });
  $("#mmAddGame").addEventListener("change", () => { window.__GameBananaChars = []; $("#mmComboList").style.display = "none"; });
}

// 仓库下拉：切换后启用英文/中文输入并加载角色

export function bindMappingWarehouseSelect() {
  $("#mmAddWarehouse").addEventListener("change", () => {
    const en = $("#mmAddEn"), zh = $("#mmAddZh");
    if (!$("#mmAddWarehouse").value) { en.disabled = true; zh.disabled = true; en.value = ""; return; }
    en.disabled = false; zh.disabled = false;
    loadGameBananaCharacters();
  });
}

// 角色下拉联想：聚焦/输入过滤 + 键盘上下/回车/ESC + 点击选中

export function bindMappingCombo() {
  $("#mmAddEn").addEventListener("focus", () => { if (!$("#mmAddEn").disabled) renderCombo($("#mmAddEn").value); });
  $("#mmAddEn").addEventListener("input", () => renderCombo($("#mmAddEn").value));
  $("#mmAddEn").addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      const items = document.querySelectorAll("#mmComboList .combo-item");
      if (items.length) { e.preventDefault(); const cur = document.querySelector("#mmComboList .combo-item.hover") || items[0]; cur.classList.remove("hover"); (cur.nextElementSibling || items[0]).classList.add("hover"); }
    } else if (e.key === "ArrowUp") {
      const items = document.querySelectorAll("#mmComboList .combo-item");
      if (items.length) { e.preventDefault(); const cur = document.querySelector("#mmComboList .combo-item.hover") || items[0]; cur.classList.remove("hover"); (cur.previousElementSibling || items[items.length - 1]).classList.add("hover"); }
    } else if (e.key === "Enter" && !e.isComposing) {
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
    loadGameBananaCharacters(true);
  });
}

// 添加角色按钮：校验 → POST → 清空输入

export function bindMappingAdd() {
  $("#mmAddBtn").addEventListener("click", async () => {
    const game = $("#mmAddGame").value;
    const en = $("#mmAddEn").value.trim();
    const zh = $("#mmAddZh").value.trim();
    const st = $("#mmAddStatus");
    if (!game || !en || !zh) { if (st) setStatus(st, "请选择游戏并填写英文名/中文名", "err"); return; }
    try {
      const r = await api("/api/mapping/add-role", "POST", { game, en, zh });
      if (r.ok !== true) throw new Error(r.error || "添加失败");
      if (st) setStatus(st, `已添加：${en} → ${zh}（已写入 mapping/${game}.json）`, "ok");
      $("#mmAddEn").value = "";
      $("#mmAddZh").value = "";
    } catch (e) {
      if (st) setStatus(st, "添加失败: " + e.message, "err");
    }
  });
}

// 加载角色列表（force=强制从香蕉网刷新并保存缓存）

export async function loadGameBananaCharacters(force = false) {
  const game = $("#mmAddGame").value;
  const st = $("#mmAddStatus");
  if (!game) return;
  if (st) { setStatus(st, force ? "从香蕉网重新获取角色列表…" : "加载角色列表…", ""); }
  const qs = `/api/${BRAND.prefix}-characters?game=` + encodeURIComponent(game) + (force ? "&refresh=1" : "");
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await api(qs);
      if (r.ok !== true) throw new Error(r.error || "获取失败");
      // 2026-10-08：角色缓存改为对象数组 [{name,url}]，设置页下拉只需要名字（兼容旧格式）
      window.__GameBananaChars = (r.characters || []).map((c) => (typeof c === "string" ? c : c.name)).filter(Boolean);
      if (st) {
        st.textContent = force
          ? `已重新获取并保存 ${window.__GameBananaChars.length} 个角色（json/role/<游戏名>.json，含分类网址）`
          : `已加载 ${window.__GameBananaChars.length} 个角色${r.fromCache ? "（缓存）" : "（新获取）"}（英文名输入时过滤选择）`;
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

export function renderCombo(filter) {
  const list = window.__GameBananaChars || [];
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
