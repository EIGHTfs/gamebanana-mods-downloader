// 产品专属状态（gbmd）—— 通用状态（settings / searchResults / 两个 poll 定时器 / toastTimer）
// 在 ../shared/src/state.ts；ES 模块 import 绑定只读，赋值走 setXxx()。
export let renderedIds = new Set();

export let lightboxEl = null;

export let __renderTaskCache = { fingerprint: "", html: "" };

export let mergePlan = [];

export let emptyPlan = [];

export function setRenderedIds(value) { renderedIds = value; }
export function setLightboxEl(value) { lightboxEl = value; }
export function setRenderTaskCache(value) { __renderTaskCache = value; }
export function setMergePlan(value) { mergePlan = value; }
export function setEmptyPlan(value) { emptyPlan = value; }
