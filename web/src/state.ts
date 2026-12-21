// 共享状态（2026-12-21 从 app.js 拆出）—— ES 模块的 import 绑定只读，
// 所以赋值走 setXxx()：各模块读 import 的 let（实时绑定），写调 setter。

export let settings = null;

export let searchResults = [];
// 2026-10-09：已渲染到列表里的 modId 集合（增量渲染用）。
// 背景（实测）：搜索任务每 2 秒轮询一次 → searchResults = t.results; renderSearchResults()，
//   而旧实现每次整块重建 #searchResultList.innerHTML ⇒ 用户刚勾的复选框被全部清空，
//   表现为「1680 项点全选后点下载无效」（实测：全选后 +145ms 勾中 1680，+830ms 变 0）；
//   同时 1680 行每 2 秒白重建一次。改为增量渲染：只追加尚未渲染的行，已有行的 DOM 与勾选状态保持不动。

export let renderedIds = new Set();

export let searchPollTimer = null;

export let taskPollTimer = null;

// 会话 cookie 兜底（2026-10-14 实测故障）：
//   Cookie 按 host 隔离、**不看端口** —— 同一台机器有多个地址（多网卡 IP / 主机名 / zerotier），
//   换个地址打开就带不上 cookie，前端一遇 401 就跳登录页，表现为「刚登录又要登录」。
//   实测：GameBanana 今天 3 次登录全部签了 30 天、服务端当天未重启，说明丢的不是服务端会话而是 cookie。
//   服务端 extractToken() 本就支持 Authorization: Bearer（server/auth/auth.js），
//   因此登录时把服务端返回的 token 存本地、请求时一并带上：cookie 丢失也能免登录。

export let _toastTimer = null;

export let lightboxEl = null;

export let __renderTaskCache = { fingerprint: "", html: "" };

export let mergePlan = [];

export let emptyPlan = [];

export function setSettings(value) { settings = value; }
export function setSearchResults(value) { searchResults = value; }
export function setRenderedIds(value) { renderedIds = value; }
export function setSearchPollTimer(value) { searchPollTimer = value; }
export function setTaskPollTimer(value) { taskPollTimer = value; }
export function setToastTimer(value) { _toastTimer = value; }
export function setLightboxEl(value) { lightboxEl = value; }
export function setRenderTaskCache(value) { __renderTaskCache = value; }
export function setMergePlan(value) { mergePlan = value; }
export function setEmptyPlan(value) { emptyPlan = value; }
