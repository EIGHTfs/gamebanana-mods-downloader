// gbmd「progress」tab 面板：HTML 模板 + 挂载（由 manifest 声明、内核注入 #panel-progress）。
export const html = `
<div class="card">
  <h2>下载进度</h2>
  <div class="row">
    <span id="taskState" style="font-weight:600">无任务</span>
    <button id="pauseBtn" type="button" disabled>暂停</button>
    <button id="resumeBtn" type="button" disabled>继续</button>
    <button id="stopBtn" type="button" disabled class="danger">终止</button>
    <button id="retryBtn" type="button" disabled class="ghost">重试失败</button>
    <details class="menu-details">
      <summary class="text-button" aria-label="更多操作" title="更多操作">⋯</summary>
      <div class="menu-panel">
        <button class="text-button" id="clearFailBtn" type="button" title="一键移除当前下载失败的列表（一次性，不影响之后新出现的失败）">清除失败</button>
        <button class="text-button" id="taskExportBtn" type="button" title="导出当前下载任务为 json（含已排队的链接）">导出任务 json</button>
        <button class="text-button" id="taskImportBtn" type="button" title="从任务 json 导入链接加入下载队列">导入任务 json</button>
      </div>
    </details>
    <input type="file" id="taskImportFile" accept=".json,application/json" aria-label="导入任务 json" style="display:none">
  </div>
  <div class="status" id="taskJsonStatus"></div>
  <div class="progress-wrap mt">
    <div class="progress-bar"><div class="progress-fill" id="progressFill" style="width:0%"></div></div>
  </div>
  <div id="taskMeta"></div>
  <div id="activeList" style="margin-top:6px"></div>
  <div class="row mt">
    <label>并发数 <input type="number" id="concurrencyInput" min="1" max="32" value="4" class="input-concurrency"></label>
    <button class="ghost" id="concurrencyBtn" type="button">应用</button>
        
    <div class="status" id="concurrencyStatus"></div>
  </div>
  <div class="row mt">
    <label class="toggle-button" title="开启后下载任务不实际下载文件，只做垃圾桶找回/归位/生成 HTML，需下载的项直接跳过">
      <input type="checkbox" id="restoreModeToggle">找回模式（不下载，仅找回/归位）
    </label>
    <span class="hint" id="restoreModeHint"></span>
  </div>
  <div id="taskList" class="mt"></div>
</div>
  
`;

import { bindProgress, bindTaskListCollapse } from "../../src/progress.ts";

export function mount() {
  bindProgress();
  bindTaskListCollapse();
}
