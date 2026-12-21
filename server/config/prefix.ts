/**
 * 前缀与命名：全项目**只有这一个地方**出现品牌前缀。
 *
 * 改前缀 = 只改下面 PREFIX 这一行；其余位置一律通过 helper 取名，不写死字面量。
 * test/prefix.test.cjs 会扫源码验证（前缀字面量除本文件外不得出现）。
 *
 * 为什么集中：前缀散落各处时，换一次就得全仓替换，漏一处就会和别的脚本撞 id / 撞存储键。
 * RETIRED_PREFIXES 是「用过的旧前缀」——改名时追加进来，门禁禁止它们再出现在源码里
 * （自动替换改不到注释、测试标题、文档里的旧前缀，它们会安静地变成错误的文档）。
 *
 * 说明（与 nexus-mods-plus-userscript 的 brand.ts 同一套思路）：
 *   - 静态文件（HTML/CSS / 浏览器直跑的 JS / Tampermonkey 脚本）无法 require 本模块，
 *     这类文件里的前缀仍是字面量 —— Phase 1 前端迁到 web/ 后改用 import；门禁当前只扫服务端。
 */
export const PREFIX = "GameBanana";

/** 用过的旧前缀（源码与注释里出现任何一个都会被门禁拦下） */
export const RETIRED_PREFIXES = ["gbmd", "gb"];

/** 页面内标识（DOM id、自定义元素标签名等） */
export function domId(name) { return `${PREFIX}-${name}`; }

/** localStorage 键 */
export function storageKey(name) { return `${PREFIX}-${name}`; }

/** 页面内 class（topbar 登录徽章三态） */
export function className(name) { return `${PREFIX}-${name}`; }

/** cookie 名（GameBanana_session） */
export function cookieName(name) { return `${PREFIX}_${name}`; }

/** 环境变量名（GAMEBANANA_XXX） */
export function envName(name) { return `${PREFIX.toUpperCase().replace(/[^A-Z0-9]/g, "_")}_${name}`; }

/** description.html 内嵌索引的 script 标签 id（GameBanana-index） */
export function scriptTagId(name) { return `${PREFIX}-${name}`; }

/** API 路径（/api/GameBanana-xxx） */
export function apiPath(name) { return `/api/${PREFIX}-${name}`; }

/** 通用：前缀 + 连字符 + 名字（文件后缀 / schema 名 / 导出文件前缀等） */
export function prefixed(name) { return `${PREFIX}-${name}`; }
