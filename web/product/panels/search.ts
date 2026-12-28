// gbmd「search」tab 面板：HTML 模板 + 挂载（由 manifest 声明、内核注入 #panel-search）。
export const html = `
<!-- 三种搜索通道（关键词 / 按角色 / 按时间）共用游戏与分级筛选；segmented 三选一，一次只展开当前通道 -->
<div class="card">
  <h2>搜索 Mod</h2>
  <p class="hint">选通道后搜索，共用下方游戏与分级筛选：关键词走中英自动归一，按角色抓该角色全部分类，按时间按新增/修改/更新筛选</p>
  <div class="segmented" id="searchChannels" role="tablist" aria-label="搜索通道">
    <button type="button" role="tab" data-channel="keyword" aria-selected="true">关键词</button>
    <button type="button" role="tab" data-channel="role" aria-selected="false">按角色</button>
    <button type="button" role="tab" data-channel="time" aria-selected="false">按时间</button>
  </div>
  <div class="search-channel" data-channel="keyword">
    <div class="row mt">
      <label>关键词 <input type="text" id="kwInput" placeholder="输入关键词" class="input-keyword"></label>
      <button class="primary" id="kwSearchBtn" type="button">关键词搜索</button>
    </div>
  </div>
  <div class="search-channel" data-channel="role" hidden>
    <div class="row mt">
      <div class="combo-anchor">
        <label>按角色 <input type="text" id="kwRoleInput" placeholder="输入过滤" class="input-role" disabled autocomplete="off" title="从香蕉网获取该游戏角色列表；选中后按该角色的香蕉网分类抓取全部 mod"></label>
        <div class="combo-list" id="kwRoleCombo" style="display:none"></div>
      </div>
      <button class="primary" id="roleSearchBtn" type="button">按角色抓取</button>
    </div>
  </div>
  <div class="search-channel" data-channel="time" hidden>
    <div class="row mt">
      <label>开始 <input type="date" id="searchStart"></label>
      <button class="ghost" id="earliestBtn" type="button" title="设为最早（2000-01-01，从第一个 mod 开始搜）">最早</button>
      <label>结束 <input type="date" id="searchEnd"></label>
      <button class="primary" id="searchBtn" type="button">按时间查询</button>
      <button class="ghost" id="stopSearchBtn" type="button" style="display:none">停止搜索</button>
    </div>
  </div>
  <div class="row mt">
    <label>游戏
      <select id="searchGameSelect">
        <option value="">— 请选择游戏 —</option>
      </select>
    </label>
    <label class="toggle-button"><input type="checkbox" id="filterNormal" checked>普通</label>
    <label class="toggle-button"><input type="checkbox" id="filterNsfw" checked>NSFW</label>
  </div>
  <div class="status" id="kwStatus"></div>
  <div class="status" id="searchStatus"></div>
</div>

<div class="card">
  <h2>搜索结果 <span id="resultCount" class="sub"></span></h2>
  <div class="row" style="margin-bottom:8px">
    <button class="primary" id="downloadSelectedBtn" type="button">下载勾选项</button>
    <button class="ghost" id="selectAllBtn" type="button" title="只勾选符合上方「普通/NSFW 筛选」的结果">全选</button>
    <button class="text-button" id="selectNoneBtn" type="button">全不选</button>
    <details class="menu-details">
      <summary class="text-button" aria-label="更多操作" title="更多操作">⋯</summary>
      <div class="menu-panel">
        <button class="text-button" id="saveSearchBtn" type="button" title="把当前搜索结果覆盖写入 search_cache.json">保存</button>
        <button class="text-button" id="clearSearchBtn" type="button">清空列表</button>
        <button class="text-button" id="exportSearchBtn" type="button" title="导出当前搜索记录为 JSON 文件（备份/迁移用）">导出记录</button>
        <button class="text-button" id="importSearchBtn" type="button" title="上传 JSON 文件导入搜索记录（按 modId 合并，导入覆盖原有）">导入记录</button>
      </div>
    </details>
    <input type="file" id="importSearchFile" accept=".json,application/json" aria-label="导入搜索记录" style="display:none">
  </div>
  <div class="result-list" id="searchResultList"><div class="empty">尚未搜索</div></div>
</div>
`;

import { $ } from "../../shared/src/utils.ts";
import { bindKeywordSearch, bindSearch } from "../../src/search.ts";

function bindSearchChannels() {
  const bar = $("#searchChannels");
  if (!bar) return;
  const channels = Array.from(bar.querySelectorAll("[data-channel]")) as HTMLElement[];
  const setChannel = (name: string) => {
    channels.forEach((tab) => tab.setAttribute("aria-selected", tab.dataset.channel === name ? "true" : "false"));
    document.querySelectorAll(".search-channel").forEach((section) => {
      (section as HTMLElement).hidden = (section as HTMLElement).dataset.channel !== name;
    });
  };
  channels.forEach((tab) => tab.addEventListener("click", () => setChannel(tab.dataset.channel || "keyword")));
}

export function mount() {
  bindSearch();
  bindKeywordSearch();
  bindSearchChannels();
}
