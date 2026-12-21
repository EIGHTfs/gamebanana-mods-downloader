import { $, setStatus, showToast } from "./utils.ts";
import { api } from "./api.ts";
import { loadTaskView, renderTask, showFeedback } from "./progress.ts";
import { openLightbox } from "./lightbox.ts";

export function bindRowActionDelegation() {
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

export function bindConcurrencyControl() {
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

export function bindRestoreMode() {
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

export function bindTheme() {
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
