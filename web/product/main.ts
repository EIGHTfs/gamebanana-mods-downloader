// gbmd 前端入口：boot(manifest)（内核统一初始化 + 按 manifest 挂载）。
import { boot } from "../shared/src/index.ts";
import { manifest } from "./manifest.ts";

boot(manifest);

// 测试用导出（row-html-baseline 基准测试在 vm 沙箱里取这些纯函数；
// 构建时 esbuild 用 globalName=GameBananaWeb 暴露成全局对象）。
export { rowHtml, isTaskEnded } from "../src/progress.ts";
export { esc, fmtSize, fmtSpeed } from "../shared/src/utils.ts";
export { typeIcon } from "../src/utils.ts";
