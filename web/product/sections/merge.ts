// gbmd 设置分区「merge」：HTML 模板（由 manifest 声明、内核注入 #panel-settings）。
import { icon } from "../../shared/src/icons.ts";

export const html = `
<div class="card">

      <!-- 2026-08-31：文件夹合并 = 卡片第一个功能（h3 小标题），重新获取角色 之后换行分隔 -->
      <h3 style="margin:14px 0 8px;font-size:14px;color:var(--primary)">${icon("shuffle")} 文件夹合并（按映射重命名角色目录）</h3>
      <p class="hint" style="margin:4px 0 8px">根据映射将文件夹重命名为「英文 – 中文」；同角色已有规范目录时内容并入，空目录进根目录 .trash（可恢复）</p>
      <div class="row">
        <label>游戏
          <select id="mmGameSelect">
            <option value="">— 请选择游戏 —</option>
          </select>
        </label>
        <button id="mmMergeBtn" type="button">预览合并计划</button>
        <button id="mmMergeGoBtn" type="button">确认执行</button>
        <span class="status" id="mmMergeStatus"></span>
      </div>
      <div id="mmMergePlan"></div>

      <!-- 2026-08-31：清空空文件夹（空壳/仅含 HTML 也算，选游戏，带被清目录预览） -->
      <h3 style="margin:14px 0 8px;font-size:14px;color:var(--primary)">${icon("eraser")} 清空空文件夹（空壳 / 仅含 HTML）</h3>
      <div class="row">
        <label>游戏
          <select id="mmEmptyGame">
            <option value="">— 请选择游戏 —</option>
          </select>
        </label>
        <button id="mmEmptyBtn" type="button">预览待清空</button>
        <button id="mmEmptyGoBtn" type="button">确认清空</button>
        <span class="status" id="mmEmptyStatus"></span>
      </div>
      <div id="mmEmptyPlan"></div>

      <!-- 2026-08-26：手动添加映射（选游戏/选仓库/填英文名+中文名 → 写入 mapping JSON） -->
      <h3 style="margin:14px 0 8px;font-size:14px;color:var(--primary)">${icon("plus")} 手动添加角色映射</h3>
      <div class="row">
        <label>游戏
          <select id="mmAddGame"><option value="">— 请选择游戏 —</option></select>
        </label>
        <label>仓库目录
          <select id="mmAddWarehouse" disabled><option value="">— 请先选择游戏 —</option></select>
        </label>
        <div style="position:relative">
          <label>英文名 <input type="text" id="mmAddEn" placeholder="输入过滤" style="width:170px" disabled autocomplete="off"></label>
          <div class="combo-list" id="mmComboList" style="display:none"></div>
        </div>
        <label>中文名 <input type="text" id="mmAddZh" placeholder="奥黛塔" style="width:110px" disabled></label>
        <button class="primary" id="mmAddBtn" type="button">添加映射</button>
        <button class="ghost" id="mmRefreshChars" type="button" title="从香蕉网重新获取角色列表并保存到 json/role-cache.json（搜索页选角色也用它）">${icon("refresh")} 重新获取角色</button>
        <span class="status" id="mmAddStatus"></span>
      </div>
    </div>
`;

import { bindMerge } from "../../src/merge.ts";

export function mount() {
  bindMerge();
}
