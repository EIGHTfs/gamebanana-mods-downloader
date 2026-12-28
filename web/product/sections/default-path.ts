// gbmd 设置分区「default-path」：HTML 模板（由 manifest 声明、内核注入 #panel-settings）。
export const html = `
<div class="card">
      <h2>默认下载位置</h2>
      <p class="hint">未在下方配置下载路径的游戏，下载时自动落到<b>该根目录/游戏名</b>文件夹（下载时自动创建游戏名目录）。留空则不启用默认位置（未配置的游戏下载会报错提示）。</p>
      <div class="row">
        <input type="text" id="defaultDownloadPath" placeholder="/volume1/downloads/…" aria-label="默认下载路径" style="flex:1;min-width:200px">
      </div>
      <div class="row mt">
        <button class="primary" id="saveDefaultPathBtn" type="button">保存默认下载位置</button>
        <span class="status" id="defaultPathStatus"></span>
      </div>
    </div>
`;
