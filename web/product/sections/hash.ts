// gbmd 设置分区「hash」：HTML 模板（由 manifest 声明、内核注入 #panel-settings）。
import { icon } from "../../shared/src/icons.ts";

export const html = `
<div class="card">
      <h2>HTML 反查</h2>
      <p class="hint">输入文件 hash（md5）<b>或图片原始短名</b>（GameBanana 原名），反查它属于哪个 mod。三索引：GameBanana 信息表（hash → 线上 mod 信息）+ 本地表（hash → 实际下载位置）+ HTML 表（GameBanana 原名短名 → mod，扫描全部 description.html）。</p>
      <div class="row">
        <input type="text" id="hashInput" placeholder="hash 或图片短名" aria-label="hash 或图片短名" style="width:340px">
        <button id="hashQueryBtn" type="button">查询</button>
        <!-- 2026-09-02：重建索引支持选游戏（索引按游戏分文件存 json/index/<游戏名>.json） -->
        <select id="hashRebuildGame" title="选择要重建索引的游戏（默认全部）" aria-label="要重建索引的游戏" style="max-width:230px">
          <option value="">全部游戏</option>
        </select>
        <button id="hashRebuildBtn" type="button" class="ghost" title="下载了新 mod 后重建索引（启动时也会自动建）；选某游戏则只重建该游戏索引">重建索引</button>
      </div>
      <!-- 2026-09-02（#16）：未完成任务扫描并入重建索引——重建时顺带扫描，
           找出含 .part 残留 / html 记录文件本地缺失的未下载完 mod，整理成任务 json -->
      <div class="row" style="margin-top:6px">
        <label style="display:flex;align-items:center;gap:6px;cursor:pointer">
          <input type="checkbox" id="hashRebuildScan" checked>
          <span>重建时顺带扫描未完成任务（.part 残留 / 文件缺失 → 任务 json）</span>
        </label>
        <span class="status" id="scanIncompleteStatus"></span>
      </div>
      <!-- 2026-10-12：重建索引新增两个可选动作（**都默认不勾**）——
           ① 重写 HTML：把「描述区 GameBanana 图片外链本地化」等生成侧修复应用到**存量** HTML
              （实测 ≈6.5ms/目录，16k 目录 ≈1 分 45 秒，轻活；与重建索引同一遍遍历完成，不二次走盘）
           ② 补算 md5：重活——会逐个读图片内容算内容 md5 写回索引（实测读盘 ≈7–8MB/s，
              曾把 /api/task 拖到无响应）⇒ 只在空闲、确实需要时勾 -->
      <div class="row" style="margin-top:6px">
        <label style="display:flex;align-items:center;gap:6px;cursor:pointer">
          <input type="checkbox" id="hashRebuildHtml">
          <span>重建时顺带重写 HTML（描述区图片外链本地化；≈6.5ms/目录）</span>
        </label>
      </div>
      <div class="row" style="margin-top:6px">
        <label style="display:flex;align-items:center;gap:6px;cursor:pointer">
          <input type="checkbox" id="hashRebuildMd5">
          <span>重建时补算图片内容 md5（${icon("alert")} 重活：持续大量读盘 ≈7–8MB/s，建议空闲时用）</span>
        </label>
        <span class="status" id="hashRebuildStatus"></span>
      </div>
      <!-- 2026-10-12：进度列表的移除方式 —— 默认「整组完成才一起移除」：
           该 mod 还有文件在下载时，已下完的预览图仍留在列表里可见；整组完成后才一起消失。 -->
      <div class="row" style="margin-top:6px">
        <label style="display:flex;align-items:center;gap:6px;cursor:pointer">
          <span>进度列表移除方式</span>
          <select id="taskListRemoval" title="下载列表里已完成的项什么时候消失" style="max-width:320px">
            <option value="group">整组完成才一起移除（预览图下完后仍可见）</option>
            <option value="file">每个文件完成即移除</option>
          </select>
        </label>
      </div>
      <!-- 2026-09-02：导出按钮固定放这儿，扫描出 json 数据后才可点击（无数据禁用） -->
      <div class="row" style="margin-top:6px">
        <button id="scanIncompleteDlBtn" type="button" class="ghost" disabled title="扫描出未完成任务后可一键加入下载队列">一键加入下载队列</button>
        <button id="scanIncompleteExportBtn" type="button" class="ghost" disabled title="扫描出任务 json 后可导出保存/换端迁移">导出任务 json</button>
      </div>
      <div id="scanIncompleteResult" style="margin-top:8px"></div>
      <div class="status" id="hashStatus"></div>
      <div id="hashResult"></div>
      <hr style="border:none;border-top:1px dashed var(--border);margin:12px 0">
      <div class="row">
        <input type="text" id="hashSearchInput" placeholder="按 mod 名 / 作者搜索" aria-label="按 mod 名或作者搜索索引" style="width:340px">
        <button id="hashSearchBtn" type="button">搜索</button>
      </div>
      <div class="status" id="hashSearchStatus"></div>
      <div id="hashSearchResult"></div>
    </div>
`;

import { bindSettingsHashQuery, bindSettingsHashSearch, bindSettingsScanIncomplete } from "../../src/settings.ts";

export function mount() {
  bindSettingsHashQuery();
  bindSettingsHashSearch();
  bindSettingsScanIncomplete();
}
