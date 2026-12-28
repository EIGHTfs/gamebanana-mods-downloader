import { settings, taskPollTimer, setTaskPollTimer } from "../shared/src/state.ts";
import { __renderTaskCache } from "./state.ts";
import { $, esc, fmtSize, fmtSpeed } from "../shared/src/utils.ts";
import { icon } from "../shared/src/icons.ts";
import { typeIcon, typeLabel } from "./utils.ts";
import { api, errorText } from "../shared/src/api.ts";
import { bindConcurrencyControl, bindRestoreMode, bindRowActionDelegation } from "./interactions.ts";

export function bindProgress() {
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

export async function loadTaskView() {
  const r = await api("/api/task");
  const t = r.ok ? r.task : null;
  if (!t) return null;
  // 2026-10-12：列表移除方式跟随设置 ——
  //   "group"（默认）= 整组完成才一起移除：该 mod 还有未完成项时，已完成项（含预览图）仍留在列表
  //   "file"         = 每个文件完成即移除（P0-2 之后的行为）
  //   后端 getTaskItems 对应 filter="group" / "open"。
  const removalSel = $("#taskListRemoval");
  if (removalSel) {
    if (!removalSel._GameBananaBound) {
      removalSel._GameBananaBound = true;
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
  return merged;
}

// 暂停/继续/停止后立即刷新列表（不等 2s 轮询）+ 停止清空列表

export async function refreshTaskView() {
  try {
    const t = await loadTaskView();
    if (t) renderTask(t);
  } catch (_) {}
}

// 任务总控按钮：暂停/继续/停止/全局重试/一键清除失败

export function bindTaskControlButtons() {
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
    else showFeedback(errorText(r, "重试失败"), "err");
  });
  // 2026-08-26 加回：一键清除下载失败（失败项标记跳过，前端立即消失）
  $("#clearFailBtn").addEventListener("click", async () => {
    const r = await api("/api/skip-all-failed", "POST", {});
    if (r && r.ok) { if (r.skipped > 0 && r.message) showFeedback(r.message, "ok"); try { const t = await loadTaskView(); if (t) renderTask(t); } catch (_) {} }
    else showFeedback(errorText(r, "清除失败失败"), "err");
  });
}

// 2026-09-18 新增：预览图灯箱——点缩略图放大，点遮罩 / Esc / 滚轮 关闭

export function showFeedback(msg, type) {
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

export function startTaskPoll() {
  if (taskPollTimer) clearInterval(taskPollTimer);
  // 2026-08-31 防重入：上一次请求未返回时跳过本次
  let inFlight = false;
  setTaskPollTimer(setInterval(async () => {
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
  }, 2000));
}

export function updateSpeedHud(task) {
  const el = $("#speedHud");
  if (!el) return;
  const sp = task && task.totalSpeed ? task.totalSpeed : 0;
  if (sp > 0) {
    el.hidden = false;
    el.innerHTML = icon("download") + " " + fmtSpeed(sp);
  } else {
    el.hidden = true;
  }
}

export function renderTask(task) {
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

export function renderEmptyTask() {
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
//   在途项（尚无结果）被判为「卡住/失败」：全局「重试失败」按钮亮起、每行冒出「重试/跳过」
//   ——表现为「手动暂停被算作任务失败」。暂停只是没下完，不属于收尾。

export function isTaskEnded(task) {
  return !!task && (task.status === "done" || task.status === "stopped" || task.status === "error");
}

// 任务总览统计：进度/成功失败跳过/全局重试按钮判定

export function taskStats(task, doneMap) {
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

  const doneValues = Object.values((task.resultsMap || {}) as Record<string, any>);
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
  if (GameBananaGoneCount) metaText += ` | ${icon("globe")} GameBanana 侧不可用 ${GameBananaGoneCount}`;
  return { total, done, pct, metaText, okCount, skipCount, failCount, GameBananaGoneCount };
}

// 进度条 + 任务 meta 文本

export function renderProgressBar(task, stats) {
  $("#progressFill").style.width = stats.pct + "%";
  $("#taskMeta").innerHTML = stats.metaText + (task.message ? " ｜ " + esc(task.message) : "");
}

// 进行中的活动项列表（activeList）

export function renderActiveArea(task) {
  const activeEl = $("#activeList");
  if (task.status === "running" || task.status === "preparing") {
    const preparing = task.preparingItem;
    const active = task.activeItems || [];
    let html = "";
    // 2026-08-26：准备阶段也展示（status=preparing 时同样显示准备进度 + 当前解析的 mod）
    if (preparing && preparing.name) {
      const prepCount = `${(task.buildIndex || 0) + 1}/${(task.pendingModsCount != null ? task.pendingModsCount : (task.pendingMods || []).length)}`;
      html += `<div class="item" style="padding:4px 8px;background:var(--card2)"><span class="icon">${icon("hourglass")}</span><span>准备 ${prepCount}: ${esc(preparing.name)}</span></div>`;
    } else if (task.status === "preparing" && (task.pendingModsCount != null ? task.pendingModsCount : (task.pendingMods || []).length)) {
      const prepCount = `${(task.buildIndex || 0)}/${(task.pendingModsCount != null ? task.pendingModsCount : (task.pendingMods || []).length)}`;
      html += `<div class="item" style="padding:4px 8px;background:var(--card2)"><span class="icon">${icon("hourglass")}</span><span>准备中（${prepCount}）…</span></div>`;
    }
    if (active.length) {
      html += `<div class="hint" style="margin:4px 0">${icon("download")} 进行中（${active.length} 线程）:</div>`;
      active.forEach((a) => {
        const fromHtml = a.modName ? ` <span class="hint">· 来自 ${esc(a.modName)}</span>` : "";
        const spd = a.speed ? ` <span class="status-text">${icon("zap")} ${fmtSpeed(a.speed)}</span>` : "";
        html += `<div class="item" style="padding:4px 8px;background:rgba(59,130,246,.08)"><span class="icon">${typeIcon(a.type)}</span><span>${esc(a.name)}${fromHtml}</span>${spd}</div>`;
      });
    }
    activeEl.innerHTML = html || "";
  } else {
    activeEl.innerHTML = "";
  }
}

// 分组构建 + 可见组过滤（返回带 keptRows 的组数组）

export function buildTaskGroups(task, doneMap) {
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
//   全部处理完但含失败 → 只留失败行（可「重试 / 跳过」）；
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

export function rowActiveMap(task) {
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

export function rowResultState(r) {
  if (!r) return null;
  if (r.skipped) return { cls: "ok", icon: icon("skip-forward"), statusText: r.exists ? "已存在（跳过）" : "已忽略" };
  if (r.ok) return { cls: "ok", icon: icon("check"), statusText: "成功" };
  // 2026-10-12：GameBanana 侧文件不可用（CDN 404）单独标注——不是本侧故障，批量重试会跳过
  if (r.GameBananaUnavailable) return { cls: "fail", icon: icon("globe"), statusText: "GameBanana 侧不可用（源站已取不到，重试无效）" };
  return { cls: "fail", icon: icon("x"), statusText: r.error || "失败" };
}

/** 忽略/跳过原因（如「游戏未配置下载路径」）或构建失败原因追加到状态文案（2026-09-02） */

export function rowAppendReason(item, statusText) {
  if (item.skipReason) return statusText + `（${item.skipReason}）`;
  if (item.buildError) return statusText + `（${item.buildError}）`;
  return statusText;
}

/**
 * 失败/卡住行的操作按钮：
 *   有 path → 「重试 / 跳过」；type=error 且无 path（构建失败）→ 「重试 / 清除」。
 *   能否操作由调用方判定后传入 canAct（有结果看是否失败，无结果看任务是否已收尾）。
 */

export function rowActionButtons(item, canAct) {
  if (!canAct) return "";
  if (item.path) {
    return ` <button class="mm-retry-btn" data-url="${esc(item.url || "")}" data-path="${esc(item.path || "")}" title="重试下载此文件">${icon("refresh")} 重试</button>` +
      ` <button class="mm-skip-btn" data-url="${esc(item.url || "")}" data-path="${esc(item.path || "")}" title="跳过此文件（下次请求可再下载）">${icon("ban")} 跳过</button>`;
  }
  if (item.type === "error" && (item.url || item.displayName)) {
    // 2026-10-11 修：无 path 的错误项（mod 解析/构建失败）原先只给「清除」⇒ 瞬时故障（响应被截断）
//   也只能把 mod 丢掉。现在同时给「重试」——后端会把该 mod 放回 pendingMods 重新解析构建。
    return ` <button class="mm-retry-btn" data-url="${esc(item.url || "")}" data-path="" title="重新解析并下载此 mod">${icon("refresh")} 重试</button>` +
      ` <button class="mm-skip-btn" data-url="${esc(item.url || "")}" data-path="" title="清除此错误（下次请求可再尝试此 mod）">${icon("ban")} 清除</button>`;
  }
  return "";
}

/**
 * 缩略图（图片项且文件已就绪；gif 加 GIF 角标）。
 *   缩略图与放大图同源（服务端 /api/image 直接回原图），路径在 URL 里编码。
 */

export function rowThumb(item, hasFile) {
  if (!(item.type === "image" && hasFile)) return "";
  const thumbSrc = `/api/image?path=${encodeURIComponent(item.path || "")}`;
  const img = `<img class="row-thumb row-thumb-clickable" src="${thumbSrc}" loading="lazy" alt="${esc(item.displayName || "")}" data-full="${thumbSrc}" data-cap="${esc(item.displayName || item.path || "")}" title="点击放大">`;
  return item.isGif ? `<span class="row-thumb-wrap">${img}<span class="row-thumb-badge">GIF</span></span>` : img;
}

/** 行内进度条状态：成功 100% 绿 / 失败 100% 红 / 下载中实时蓝 / 未开始 0% */

export function rowBarState(r, ap) {
  if (r) return { pct: 100, cls: r.ok ? "row-bar-ok" : "row-bar-fail" };
  if (ap) return { pct: ap.total > 0 ? Math.min(100, Math.round((ap.received / ap.total) * 100)) : 0, cls: "row-bar-active" };
  return { pct: 0, cls: "row-bar-pending" };
}

/**
 * 「已下载 / 文件大小」文案（2026-10-11 新增，单位按量级自动切换见 fmtSize）：
 *   下载中 → activeItems 的 received/total；已完成 → 结果里的 size；未开始但已知大小 → 0 B / size。
 *   注意：有 activeItems 但 received/total 都取不到时**不**回落到 size（与拆分前一致）。
 */

export function rowSizeText(item, r, ap) {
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

export function rowStatusHtml(cls, statusText) {
  return (cls === "fail" && statusText && statusText !== "失败" && statusText !== "错误")
    ? `<span class="mm-err-copy" title="点击复制错误文本" data-copy="${esc(statusText)}">${esc(statusText)}</span>`
    : esc(statusText);
}

/** 单行 HTML：组装上面各片段（拆分前是同一个大函数，输出逐字节不变） */

export function rowHtml(item, idx, task, doneMap) {
  const resultOf = (idx2) => (doneMap[idx2] != null ? doneMap[idx2] : (idx2 < (task.results || []).length ? task.results[idx2] : null));
  const activeMap = rowActiveMap(task);
  const r = resultOf(idx);
  const st = rowResultState(r);
  const cls = st ? st.cls : "pending";
  const statusIcon = st ? st.icon : typeIcon(item.type);
  let statusText = rowAppendReason(item, st ? st.statusText : typeLabel(item.type));
// 2026-08-26 加回：失败行「重试 / 跳过」按钮；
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
  if (ap && ap.speed) statusText += ` ${icon("zap")}${fmtSpeed(ap.speed)}`;
  const barHtml = `<span class="row-bar ${bar.cls}"><span class="row-bar-fill" style="width:${bar.pct}%"></span></span>`;
  const sizeText = rowSizeText(item, r, ap);
  const sizeHtml = sizeText ? `<span class="row-size" title="已下载 / 文件大小">${esc(sizeText)}</span>` : "";
  const statusHtml = rowStatusHtml(cls, statusText);
  return `<div class="item ${cls}"><span class="icon">${statusIcon}</span><span class="item-name">${esc(item.displayName || item.path || item.url || "")}${barHtml}${sizeHtml}</span><span class="status-text">${statusHtml}${actBtns}</span>${thumb}</div>`;
}

// 分组外层 HTML（折叠头 + 行列表）

export function groupHtml(g, gi, rows) {
  // 2026-09-13：折叠状态按组 key 记忆（localStorage）
  const key = g.key;
  return `<div class="mod-group">
    <div class="mod-group-head" data-group="${esc(key)}"><span><span class="mg-arrow">${icon("chevron-down")}</span><span class="group-num">${gi + 1}.</span><span>${esc(g.key)}</span></span><span class="mod-group-dir">${icon("folder")} ${esc(g.targetDir)}</span></div>
    <div class="mod-group-body">${rows}</div>
  </div>`;
}

// 2026-09-13：下载列表分组折叠（默认展开）。折叠状态按组 key 存 localStorage，
//   每次 renderTask 渲染后调用 applyGroupCollapsedState 恢复；点击表头切换。

export const GROUP_COLLAPSE_KEY = "GameBanana_group_collapsed";

export function loadCollapsedGroups() {
  try { return new Set(JSON.parse(localStorage.getItem(GROUP_COLLAPSE_KEY) || "[]")); }
  catch (_) { return new Set(); }
}

export function applyGroupCollapsedState() {
  const collapsed = loadCollapsedGroups();
  document.querySelectorAll("#taskList .mod-group").forEach((g) => {
    const head = g.querySelector(".mod-group-head");
    const key = head && head.dataset.group;
    g.classList.toggle("collapsed", !!key && collapsed.has(key));
  });
}

export function bindTaskListCollapse() {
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
