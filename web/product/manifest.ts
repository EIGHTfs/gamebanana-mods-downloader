// gbmd 的 composition root：声明本产品的 tab / 设置分区 / 品牌 —— 内核 boot(manifest) 按此挂载。
import type { ProductManifest } from "../shared/src/types.ts";
import { api } from "../shared/src/api.ts";
import { $ } from "../shared/src/utils.ts";
import { searchResults, setSearchResults } from "../shared/src/state.ts";
import { bindBatch, bindDownloadToggles, loadGameSelects } from "../src/download.ts";
import { bindKeywordSearch, bindSearch, renderSearchResults, startSearchPoll } from "../src/search.ts";
import { bindProgress, bindTaskListCollapse } from "../src/progress.ts";
import { bindSettings, loadSettings } from "../src/settings.ts";
import { bindMerge } from "../src/merge.ts";
import { updateGameBananaUserBadge } from "../src/login.ts";

export const manifest: ProductManifest = {
  id: "gamebanana",
  brand: { prefix: "GameBanana", title: "GameBanana Mod Downloader", themeKey: "GameBanana-theme" },
  tabs: [
    { id: "download", label: "⬇ 下载", mount: () => { bindDownloadToggles(); bindBatch(); } },
    { id: "progress", label: "📊 下载进度", mount: () => { bindProgress(); bindTaskListCollapse(); } },
    { id: "search", label: "🔍 搜索", mount: () => { bindSearch(); bindKeywordSearch(); } },
    { id: "settings", label: "⚙ 设置", mount: () => { bindSettings(); if (window.PathPicker) PathPicker.bindEvents(); bindMerge(); } },
  ],
  settings: {
    sections: [
      { id: "games", title: "游戏下载路径（gamebanana.com.json）" },
      { id: "default-path", title: "默认下载位置" },
      { id: "merge", title: "角色合并 / 空文件夹清理" },
      { id: "cred", title: "登录凭证" },
      { id: "hash", title: "HTML 反查" },
      { id: "password", title: "修改密码" },
      { id: "data", title: "📦 数据备份 / 恢复" },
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
      if (c.cache && c.cache.results && c.cache.results.length) {
        setSearchResults(c.cache.results);
        renderSearchResults(true);
      }
      // 恢复「搜索正在后台运行」的状态
      const st = await api("/api/search-status");
      if (st.task && st.task.status === "running") {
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
