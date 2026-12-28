// 产品专属工具（gbmd）—— 通用工具（$ / esc / setStatus / showToast / fmtSize / fmtSpeed / diffArrow）
// 在 ../shared/src/utils.ts，改这里别把通用工具再复制一份。
import { icon } from "../shared/src/icons.ts";

export function downloadJsonFile(obj, filename) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename || "download.json";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 300);
}

export function fmtTs(ts) {
  if (!ts) return "-";
  const d = new Date(ts * 1000);
  return isNaN(d.getTime()) ? "-" : d.toLocaleString("zh-CN", { hour12: false });
}

export function typeIcon(t) {
  switch (t) {
    case "file": return icon("package");
    case "image": return icon("image");
    case "blocked": return icon("ban");
    case "skipped": return icon("skip-forward");
    case "error": return icon("alert");
    default: return icon("dot");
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
