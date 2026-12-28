import { lightboxEl, setLightboxEl } from "./state.ts";
import { icon } from "../shared/src/icons.ts";

let lastFocus: any = null;

export function closeLightbox() {
  if (!lightboxEl) return;
  lightboxEl.remove();
  setLightboxEl(null);
  document.removeEventListener("keydown", onLightboxKey);
  document.removeEventListener("wheel", onLightboxWheel);
  // 关闭后把焦点还给打开它的元素（键盘用户不迷路）
  if (lastFocus && typeof lastFocus.focus === "function") lastFocus.focus();
  lastFocus = null;
}

export function onLightboxKey(e) {
  if (e.key === "Escape") { closeLightbox(); return; }
  // 弹层是模态的：Tab 只在弹层内的可聚焦元素间循环（本弹层只有一个"关闭"按钮）
  if (e.key === "Tab" && lightboxEl) {
    const btn = lightboxEl.querySelector(".lightbox-close");
    if (btn) { e.preventDefault(); (btn as HTMLElement).focus(); }
  }
}

export function onLightboxWheel() { closeLightbox(); }

export function openLightbox(src, cap) {
  closeLightbox();
  lastFocus = document.activeElement;
  const mask = document.createElement("div");
  mask.className = "lightbox-mask";
  mask.setAttribute("role", "dialog");
  mask.setAttribute("aria-modal", "true");
  mask.setAttribute("aria-label", cap || "图片预览");
  mask.tabIndex = -1;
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
  // 关闭按钮：键盘可达（Esc 之外的第二条关闭路径）
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "lightbox-close";
  closeBtn.setAttribute("aria-label", "关闭预览");
  closeBtn.innerHTML = icon("x");
  closeBtn.addEventListener("click", (e) => { e.stopPropagation(); closeLightbox(); });
  mask.appendChild(closeBtn);
  // 点遮罩关闭；点图片本身不关（便于细看）
  mask.addEventListener("click", (e) => { if (e.target === mask) closeLightbox(); });
  document.body.appendChild(mask);
  setLightboxEl(mask);
  document.addEventListener("keydown", onLightboxKey);
  document.addEventListener("wheel", onLightboxWheel);
  closeBtn.focus();
}

// 失败行「重试 / 跳过」按钮 / 错误文本复制（事件委托）
