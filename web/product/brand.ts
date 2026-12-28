// 前端品牌声明（唯一来源）：manifest 与各产品模块都从这里取前缀/标题，不在别处写死字面量。
// 服务端对应 server/config/prefix.ts（同一套命名规则：前缀 + "-" + 名字）。
const PREFIX = "GameBanana";

export const BRAND = {
  prefix: PREFIX,
  title: "GameBanana Mod Downloader",
  themeKey: `${PREFIX}-theme`,
};
