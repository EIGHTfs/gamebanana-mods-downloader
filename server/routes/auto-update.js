// 自动更新路由（表式）：统一实现已收到 server/update/routes-auto-update.js（闭包式 register(api)），
// 本文件用 routes-adapter 转成 createRoute 表；三项目共用同一份逻辑。
"use strict";

const { tableFromRegister } = require("../route/routes-adapter.js");
const routesAutoUpdate = require("../update/routes-auto-update.js");
const autoUpdate = require("../update");
const { sendJson, readBody } = require("../core/index.js");

module.exports = tableFromRegister(routesAutoUpdate, { sendJson, readBody, autoUpdate });
