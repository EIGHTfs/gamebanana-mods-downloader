// gbmd 的 composition root：声明本产品的 tab / 设置分区 / 品牌 —— 内核 boot(manifest) 按此挂载。
// 面板与设置分区的 HTML 模板在 ./panels/*、./sections/*（从 index.html 迁出）。
import type { ProductManifest } from "../shared/src/types.ts";
import { BRAND } from "./brand.ts";
import { api } from "../shared/src/api.ts";
import { $ } from "../shared/src/utils.ts";
import { icon } from "../shared/src/icons.ts";
import { setSearchResults } from "../shared/src/state.ts";
import { renderSearchResults, startSearchPoll } from "../src/search.ts";
import { loadGameSelects } from "../src/download.ts";
import { loadSettings } from "../src/settings.ts";
import { updateGameBananaUserBadge } from "../src/login.ts";
import * as downloadPanel from "./panels/download.ts";
import * as progressPanel from "./panels/progress.ts";
import * as searchPanel from "./panels/search.ts";
import * as gamesSection from "./sections/games.ts";
import * as defaultPathSection from "./sections/default-path.ts";
import * as mergeSection from "./sections/merge.ts";
import * as credSection from "./sections/cred.ts";
import * as hashSection from "./sections/hash.ts";
import * as updateSection from "./sections/update.ts";
import * as passwordSection from "./sections/password.ts";
import * as dataSection from "./sections/data.ts";

export const manifest: ProductManifest = {
  id: "gamebanana",
  brand: BRAND,
  tabs: [
    { id: "download", label: icon("download") + " 下载", html: downloadPanel.html, mount: downloadPanel.mount },
    { id: "progress", label: icon("chart") + " 下载进度", html: progressPanel.html, mount: progressPanel.mount },
    { id: "search", label: icon("search") + " 搜索", html: searchPanel.html, mount: searchPanel.mount },
    { id: "settings", label: icon("gear") + " 设置", mount: () => { if (window.PathPicker) PathPicker.bindEvents(); } },
  ],
  settings: {
    sections: [
      { id: "games", title: "游戏下载路径（gamebanana.com.json）", html: gamesSection.html, mount: gamesSection.mount },
      { id: "default-path", title: "默认下载位置", html: defaultPathSection.html },
      { id: "merge", title: "角色合并 / 空文件夹清理", html: mergeSection.html, mount: mergeSection.mount },
      { id: "cred", title: "登录凭证", html: credSection.html, mount: credSection.mount },
      { id: "hash", title: "HTML 反查", html: hashSection.html, mount: hashSection.mount },
      { id: "update", title: "自动更新", html: updateSection.html },
      { id: "password", title: "修改密码", html: passwordSection.html, mount: passwordSection.mount },
      { id: "data", title: icon("package") + " 数据备份 / 恢复", html: dataSection.html, mount: dataSection.mount },
    ],
  },
  afterInit: async () => {
    // 刷新后并发数显示 config 持久化值（无任务时 input 回填 downloadConcurrency）
    try {
      const sr = await api("/api/settings");
      if (sr && sr.ok && sr.settings && sr.settings.downloadConcurrency) {
        const ci = $("#concurrencyInput");
        if (ci && document.activeElement !== ci) ci.value = sr.settings.downloadConcurrency;
      }
    } catch (_) {}
    loadGameSelects();
    await loadSettings();
    updateGameBananaUserBadge(); // 顶部显示当前登录用户名
    try {
      // 恢复显示最近一次搜索结果（重启后恢复显示，不被覆盖）
      const c = await api("/api/search/cache");
      if (c.ok && c.cache && c.cache.results && c.cache.results.length) {
        setSearchResults(c.cache.results);
        renderSearchResults(true);
      }
      // 恢复「搜索正在后台运行」的状态
      const st = await api("/api/search-status");
      if (st.ok && st.task && st.task.status === "running") {
        $("#searchBtn").disabled = true;
        $("#stopSearchBtn").style.display = "inline-block";
        startSearchPoll();
      }
    } catch (_) {}
    // 顶部时钟
    function updServerTime() {
      const t = new Date();
      const dateEl = $("#serverDate");
      const clockEl = $("#serverClock");
      const el = $("#serverTime");
      if (dateEl) dateEl.textContent = t.toLocaleDateString("zh-CN");
      if (clockEl) clockEl.textContent = t.toLocaleTimeString("zh-CN", { hour12: false });
      if (!dateEl && el) el.textContent = t.toLocaleDateString("zh-CN") + " " + t.toLocaleTimeString("zh-CN", { hour12: false });
    }
    updServerTime();
    setInterval(updServerTime, 1000);
  },
};
