// gbmd 设置分区「games」：HTML 模板（由 manifest 声明、内核注入 #panel-settings）。
import { icon } from "../../shared/src/icons.ts";

export const html = `
<div class="card">
      <h2>游戏下载路径（gamebanana.com.json）</h2>
      <p class="hint">网页设置读取 gamebanana.com.json：游戏名 + 香蕉网 id + 下载目录路径根目录；下载时自动找到游戏对应映射文件（mapping/&lt;游戏名&gt;.json）计算下载路径。${icon("folder-open")} 按钮 = 读取本地选择目录</p>
      <div class="grid-map-head" aria-hidden="true">
        <span>游戏名</span><span>中文名</span><span>游戏 ID</span><span>下载目录</span>
      </div>
      <div id="rootMapRows" class="grid-map-list"></div>
      <div class="row mt">
        <button class="primary" id="saveGamesBtn" type="button">保存下载路径</button>
        <button class="ghost" id="addGameOpenBtn" type="button">添加游戏</button>
        <span class="status" id="gamesStatus"></span>
      </div>
    </div>

<dialog class="app-dialog" id="addGameDialog" aria-labelledby="addGameDialogTitle">
  <div class="app-dialog-head">
    <h3 id="addGameDialogTitle">添加游戏</h3>
    <button class="app-icon-button" id="addGameCloseBtn" type="button" aria-label="关闭">×</button>
  </div>
  <div class="app-dialog-body">
    <!-- 按游戏名搜香蕉网游戏 → 返回 id 候选 → 点选填入下面的 id 框（不用再去网页查 id） -->
    <div class="row">
      <label>搜游戏 <input type="text" id="searchGameKw" placeholder="输入游戏名，如 Genshin / 原神" class="input-game-search"></label>
      <button class="ghost" id="searchGameBtn" type="button">搜索游戏</button>
      <span class="status" id="searchGameStatus"></span>
    </div>
    <div id="searchGameCandidates" style="display:none"></div>
    <div class="row">
      <label>香蕉网游戏 id <input type="number" id="addGameId" placeholder="8552（原神）" class="input-game-id"></label>
      <button class="primary" id="fetchGameBtn" type="button">获取游戏名</button>
      <span class="status" id="addGameStatus"></span>
    </div>
    <div class="row" id="addGamePreview" style="display:none">
      <span id="addGameName" style="font-weight:600"></span>
      <button class="success" id="addGameConfirmBtn" type="button">添加到游戏列表</button>
    </div>
  </div>
</dialog>
`;

import { $ } from "../../shared/src/utils.ts";
import { bindSettingsGames } from "../../src/settings.ts";

export function mount() {
  bindSettingsGames();
  const dialog = $("#addGameDialog") as HTMLDialogElement | null;
  const openButton = $("#addGameOpenBtn");
  const closeButton = $("#addGameCloseBtn");
  if (openButton) openButton.addEventListener("click", () => dialog?.showModal());
  if (closeButton) closeButton.addEventListener("click", () => dialog?.close());
}
