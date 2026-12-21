import { _toastTimer, setToastTimer } from "./state.ts";
import { renderTask } from "./progress.ts";

export const $ = (sel: string): any => document.querySelector(sel);

export function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// 2026-08-31 优美化：统一状态行写入（文本 + 样式），替代散落的 textContent/className 样板

export function setStatus(el, msg, type) {
  if (!el) return;
  el.textContent = msg;
  el.className = type && type !== "status" ? "status " + type : "status";
}

// 2026-09-02 任务 json 导出：浏览器端生成 Blob 下载文件

export function downloadJsonFile(obj, filename) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename || "download.json";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 300);
}

// 2026-09-01 悬浮提示（右下角 toast，自动淡出；保存设置等操作反馈用）

export function showToast(msg, type) {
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
  setToastTimer(setTimeout(() => { el.classList.remove("show"); }, 3200));
}

export function fmtTs(ts) {
  if (!ts) return "-";
  const d = new Date(ts * 1000);
  return isNaN(d.getTime()) ? "-" : d.toLocaleString("zh-CN", { hour12: false });
}

export function typeIcon(t) {
  switch (t) {
    case "file": return "📦";
    case "image": return "🖼";
    case "blocked": return "🚫";
    case "skipped": return "⏭";
    case "error": return "⚠";
    default: return "•";
  }
}

export function typeLabel(t) {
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

export function fmtSpeed(s) {
  if (!s || s <= 0) return "";
  return s >= 1048576 ? (s / 1048576).toFixed(2) + " MB/s" : Math.round(s / 1024) + " KB/s";
}

// 文件大小格式化：**按量级自动选单位**（B / KB / MB / GB / TB）
//   2026-10-11 新增：下载列表每行显示「已下载大小 / 文件大小」，单位随数值自动切换，
//   不再固定 MB（小图显示 0.0 MB、大包显示 4096.0 MB 都不好读）。

export function fmtSize(n) {
  const b = Number(n);
  if (!b || b < 0) return "";
  if (b < 1024) return Math.round(b) + " B";
  if (b < 1048576) return (b / 1024).toFixed(1) + " KB";
  if (b < 1073741824) return (b / 1048576).toFixed(1) + " MB";
  if (b < 1099511627776) return (b / 1073741824).toFixed(2) + " GB";
  return (b / 1099511627776).toFixed(2) + " TB";
}

export function diffArrow(from, to) {
  return '<span class="diff-from">' + esc(from) + '</span> → <span class="diff-to">' + esc(to) + '</span>';
}

// 2026-08-26 优化（问题：网页刷新下载进度每次重新加载半天）：
//   renderTask 每次 2 秒轮询都全量遍历 items 分组 + 重渲染 DOM（任务几百上千项时卡顿）。
//   加分组指纹缓存：items/resultsMap 未变化时直接复用上次的 taskList HTML。
