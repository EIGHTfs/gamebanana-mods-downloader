// ============================================================
// test/api-contract.test.cjs —— API 契约门禁（阶段 3）
//
// 三件事（缺一不可）：
//   1. 契约自检：shared/api-contract.json 结构合法、与 server/features/*/ 路由文件实际注册路由集合一致；
//   2. 真实 handler 响应校验：逐条调用路由表里的真实 handler（mock req/res），用真实响应体比对契约：
//      - 响应状态码必须在 responses 里声明过；
//      - 对象默认闭集：出现未声明字段失败；required 缺失失败；类型 / enum / nullable 不匹配失败；
//      - 契约声明过的端点必须被本测试实际打到（neverExercised → 覆盖门禁失败）。
//   3. 自证有效：故意造漂移样本（多字段 / 缺必填 / 错类型 / 错枚举）必须被校验器判失败；
//      覆盖门禁抽掉一个端点必须失败。
//
// 隔离：全部状态写入临时沙箱（DATA_DIR / AUTO_UPDATE_CONFIG_FILE + fs 路径重定向到临时目录），
// 不污染真实 json/、mapping/、server/config.json 与自动更新配置；测试结束清理沙箱。
// 网络与重活全部打桩（GameBananaApi / hashIndex.rebuild / autoUpdate.start|stop|scheduleRestart /
// downloader.startDownloadTask），只调用真实路由 handler 的响应逻辑，不改其运行时行为。
// ============================================================
"use strict";

const { makeLog, loggedTest } = require("./helpers/test-log.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after } = require("node:test");
const { Writable } = require("node:stream");

const log = makeLog("api-contract");
const ROOT = path.join(__dirname, "..");
const CONTRACT_PATH = path.join(ROOT, "shared", "api-contract.json");

// 前缀一律走 server/config/prefix.ts 的 helper，不在这里写死品牌前缀字面量
const { apiPath, prefixed, cookieName, envName } = require(path.join(ROOT, "server", "config", "prefix.ts"));

const contract = JSON.parse(fs.readFileSync(CONTRACT_PATH, "utf8"));
const contractDefs = contract.$defs || {};
const contractEndpoints = contract.endpoints || {};
const contractKeys = Object.keys(contractEndpoints);

// ───────────────────────── 临时沙箱与 fs 重定向 ─────────────────────────
const TMP_BASE = process.platform === "win32" ? os.tmpdir() : "/tmp";
const SANDBOX = fs.mkdtempSync(path.join(TMP_BASE, prefixed("contract-")));
const SANDBOX_JSON = path.join(SANDBOX, "json");
const SANDBOX_MAPPING = path.join(SANDBOX, "mapping");
const SANDBOX_SERVER = path.join(SANDBOX, "server");
const SANDBOX_UPDATES = path.join(SANDBOX, "update");
const SANDBOX_BROWSE = path.join(SANDBOX, "browse");
const REPO_JSON_DIR = path.join(ROOT, "json");
const REPO_MAPPING_DIR = path.join(ROOT, "mapping");
const REPO_CONFIG_FILE = path.join(ROOT, "server", "config.json");
const REPO_AUTO_UPDATE_FILE = path.join(ROOT, "server", "shared", "update", "auto-update-config.json");
const REPO_AUTO_UPDATE_STATE_FILE = path.join(ROOT, ".auto-update-state.json");
const SANDBOX_AUTO_UPDATE_FILE = path.join(SANDBOX_UPDATES, "auto-update-config.json");
const SANDBOX_AUTO_UPDATE_STATE_FILE = path.join(SANDBOX, ".auto-update-state.json");

function writeSandboxFile(relativePath, content) {
  const target = path.join(SANDBOX, relativePath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
  return target;
}

// 初始夹具：两个游戏 + 对应 mapping + 空站点配置（测试内通过真实接口改配置/密码）
writeSandboxFile("json/gamebanana.com.json", JSON.stringify({
  "Genshin Impact": { id: 8552, cn: "原神", downloadPath: path.join(SANDBOX, "Mods", "Genshin Impact") },
  "Wuthering Waves": { id: 20357, cn: "鸣潮", downloadPath: path.join(SANDBOX, "Mods", "Wuthering Waves") },
}));
writeSandboxFile("mapping/Genshin Impact.json", JSON.stringify({
  roles: { Sandrone: "桑多涅", Furina: "芙宁娜" },
  variants: { "桑多涅": ["桑多涅", "Sandrone"], "芙宁娜": ["芙宁娜", "Furina"] },
  warehouses: { characters: "角色", skins: "角色/.角色" },
}));
writeSandboxFile("mapping/Wuthering Waves.json", JSON.stringify({ roles: { Chisa: "千咲" }, variants: {} }));
writeSandboxFile("server/config.json", "{}");
writeSandboxFile("browse/ModsA/a.png", Buffer.from("89504e470d0a1a0a", "hex"));
writeSandboxFile("browse/ModsB/readme.txt", "not an image");
writeSandboxFile("server/shared/update/.keep.json", "{}");

// 环境变量必须在 require server 模块之前设置（模块加载时解析路径）
process.env.DATA_DIR = SANDBOX_SERVER;
process.env[envName("DATA_DIR")] = SANDBOX_SERVER;
process.env.AUTO_UPDATE_CONFIG_FILE = SANDBOX_AUTO_UPDATE_FILE;

const originalFs = new Map();

function mapReadPath(value) {
  if (typeof value !== "string") return value;
  if (!path.isAbsolute(value)) return value;
  const resolved = path.resolve(value);
  const redirectDir = (fromDir, toDir) => {
    if (resolved === fromDir || resolved.startsWith(fromDir + path.sep)) {
      return path.join(toDir, path.relative(fromDir, resolved));
    }
    return null;
  };
  return redirectDir(REPO_JSON_DIR, SANDBOX_JSON)
    || redirectDir(REPO_MAPPING_DIR, SANDBOX_MAPPING)
    || (resolved === REPO_CONFIG_FILE ? path.join(SANDBOX_SERVER, "config.json") : null)
    || (resolved === REPO_AUTO_UPDATE_FILE ? SANDBOX_AUTO_UPDATE_FILE : null)
    || (resolved === REPO_AUTO_UPDATE_STATE_FILE ? SANDBOX_AUTO_UPDATE_STATE_FILE : null)
    || value;
}

function mapWritePath(value) {
  const mapped = mapReadPath(value);
  if (typeof mapped !== "string") return mapped;
  const resolved = path.resolve(mapped);
  // 测试日志目录是测试框架的正常产物，不属于运行时数据，放行写真实 logs/
  for (const logDir of [path.join(ROOT, "test", "logs"), path.join(ROOT, "logs")]) {
    if (resolved === logDir || resolved.startsWith(logDir + path.sep)) return mapped;
  }
  if (resolved === ROOT || resolved.startsWith(ROOT + path.sep)) {
    return path.join(SANDBOX, "repowrites", path.relative(ROOT, resolved));
  }
  return mapped;
}

function patchFsFunction(target, name, mapArgs) {
  const original = target[name];
  if (typeof original !== "function") return;
  originalFs.set(target === fsPromises ? `promises.${name}` : name, { target, name, original });
  target[name] = function patched(...args) {
    const mappedArgs = mapArgs(args, mapReadPath, mapWritePath);
    return original.apply(target, mappedArgs);
  };
}

const fsPromises = fs.promises;
for (const name of [
  "existsSync", "readFileSync", "readdirSync", "statSync", "lstatSync", "accessSync",
  "createReadStream", "openSync", "realpathSync",
]) {
  patchFsFunction(fs, name, (args, mapRead) => {
    const next = args.slice();
    next[0] = mapRead(next[0]);
    return next;
  });
}
for (const name of ["writeFileSync", "appendFileSync", "mkdirSync", "unlinkSync", "rmSync", "createWriteStream"]) {
  patchFsFunction(fs, name, (args, _mapRead, mapWrite) => {
    const next = args.slice();
    next[0] = mapWrite(next[0]);
    return next;
  });
}
patchFsFunction(fs, "renameSync", (args, _mapRead, mapWrite) => {
  const next = args.slice();
  next[0] = mapWrite(next[0]);
  next[1] = mapWrite(next[1]);
  return next;
});
patchFsFunction(fs, "copyFileSync", (args, mapRead, mapWrite) => {
  const next = args.slice();
  next[0] = mapRead(next[0]);
  next[1] = mapWrite(next[1]);
  return next;
});
for (const name of ["readFile", "readdir", "stat", "lstat", "access"]) {
  patchFsFunction(fsPromises, name, (args, mapRead) => {
    const next = args.slice();
    next[0] = mapRead(next[0]);
    return next;
  });
}
for (const name of ["writeFile", "mkdir", "rm", "unlink"]) {
  patchFsFunction(fsPromises, name, (args, _mapRead, mapWrite) => {
    const next = args.slice();
    next[0] = mapWrite(next[0]);
    return next;
  });
}
patchFsFunction(fsPromises, "rename", (args, _mapRead, mapWrite) => {
  const next = args.slice();
  next[0] = mapWrite(next[0]);
  next[1] = mapWrite(next[1]);
  return next;
});
patchFsFunction(fsPromises, "copyFile", (args, mapRead, mapWrite) => {
  const next = args.slice();
  next[0] = mapRead(next[0]);
  next[1] = mapWrite(next[1]);
  return next;
});

// ───────────────────────── require 路由与依赖（沙箱就绪之后） ─────────────────────────
// /api/data/import 依赖外部 unzip 命令；本机可能没装，且沙箱所在盘可能 noexec。
// 这里只替换「unzip 解压」这一步：把模拟解压结果写进传入的临时 outDir，
// 之后的清单白名单校验/写回仍走 data-backup 的真实 restoreFromDir 逻辑。
const childProcess = require("node:child_process");
const originalExecFile = childProcess.execFile;
childProcess.execFile = function patchedExecFile(command, args, options, callback) {
  if (command === "unzip" && Array.isArray(args)) {
    const outDir = args[args.indexOf("-d") + 1];
    if (args.includes("-d") && outDir) {
      try {
        fs.mkdirSync(path.join(outDir, "mapping"), { recursive: true });
        fs.writeFileSync(path.join(outDir, "mapping", "import-test.json"), JSON.stringify({ roles: {} }));
        fs.writeFileSync(path.join(outDir, "rogue.txt"), "rogue");
        setImmediate(() => callback(null, "", ""));
      } catch (error) {
        setImmediate(() => callback(error));
      }
      return null;
    }
  }
  return originalExecFile.call(childProcess, command, args, options, callback);
};

const settingsRoutes = require(path.join(ROOT, "server", "features", "settings", "settings.js"));
// 认证路由（登录/登出/状态/改密）走框架层唯一实现（server/app.js 也走同一份 buildAuthRegistry）
const core = require(path.join(ROOT, "server", "shared", "infra", "index.js"));
const cfg = require(path.join(ROOT, "server", "config"));
const { buildAuthRegistry, createAuthHandler } = require(path.join(ROOT, "server", "features", "auth", "auth-framework.js"));
const credRoutes = require(path.join(ROOT, "server", "features", "auth", "cred.js"));
const gamesRoutes = require(path.join(ROOT, "server", "features", "games", "games.js"));
const searchRoutes = require(path.join(ROOT, "server", "features", "search", "search-route.js"));
const downloadRoutes = require(path.join(ROOT, "server", "features", "download", "download.js"));
const hashRoutes = require(path.join(ROOT, "server", "features", "hashindex", "hashindex.js"));
const browseRoutes = require(path.join(ROOT, "server", "features", "browse", "browse.js"));
const dataRoutes = require(path.join(ROOT, "server", "features", "backup", "data.js"));
const mergeRoutes = require(path.join(ROOT, "server", "features", "merge", "merge.js"));
const autoUpdateRoutes = require(path.join(ROOT, "server", "features", "update", "auto-update.js"));

const GameBananaApi = require(path.join(ROOT, "server", "features", "games", "GameBananaApi.js"));
const downloader = require(path.join(ROOT, "server", "features", "download", "downloader.js"));
const hashIndex = require(path.join(ROOT, "server", "features", "hashindex", "hash-index.js"));
const autoUpdate = require(path.join(ROOT, "server", "shared", "update", "index.js"));

const authDeps = { sendJson: core.sendJson, readBody: core.readBody, cfg, auth: core.auth };
const authRegistry = buildAuthRegistry(authDeps);
const authRoutes = createAuthHandler(authDeps);   // (req,res,url)=>boolean，同 server/app.js 的挂载

// 对齐 server/app.js 的鉴权初始化：会话文件落沙箱、cookie 名来自 prefix helper。
// 门禁直调路由表、不启动 app.js，所以这里补同一份 init（否则 cookieName 是默认 token 而非生产值）。
require(path.join(ROOT, "server", "shared", "infra", "index.js")).auth.init({
  sessionFile: path.join(SANDBOX_JSON, "sessions.json"),
  cookieName: cookieName("session"),
});

// ───────────────────────── 网络与重活打桩（只替换外部副作用，不改路由逻辑） ─────────────────────────
const stubCharacters = [
  { name: "Furina", url: "https://gamebanana.com/mods/cats/12345" },
  { name: "Sandrone", url: "" },
];
GameBananaApi.fetchGameCharacterList = async () => stubCharacters;
GameBananaApi.fetchRoleUrl = async () => "https://gamebanana.com/mods/cats/12345";
GameBananaApi.fetchModsByCategory = async (gameId, catId, page) => ({
  records: page === 1 ? [{ id: 101, name: "Mod A", author: "Author", profileUrl: "https://gamebanana.com/mods/101", isNsfw: false }] : [],
  hasMore: false,
  total: 1,
});
GameBananaApi.searchGames = async () => [{ id: 8552, name: "Genshin Impact", abbr: "GI", profileUrl: "https://gamebanana.com/games/8552" }];
GameBananaApi.fetchGameInfo = async (id) => ({
  id,
  name: "Genshin Impact",
  roots: [
    { id: 1, name: "Skins", itemCount: 10, categoryCount: 2 },
    { id: 2, name: "Characters", itemCount: 20, categoryCount: 3 },
  ],
});
GameBananaApi.normalizeKeyword = (game, query) => query;
GameBananaApi.searchGameBananaMods = async () => [{ id: 201, name: "Ni Hao", author: "A", profileUrl: "https://gamebanana.com/mods/201", isNsfw: false }];
const gameBananaLoginResponses = {
  uiConfig: {
    json: { _bIsLoggedIn: true, _idMemberRow: 99 },
    setCookies: ["rmc=def; Expires=" + new Date(Date.now() + 30 * 86400000).toUTCString()],
  },
  profile: { _sName: "Tester", _sProfileUrl: "https://gamebanana.com/members/99" },
};
let loginStatusStubMode = "ok";
GameBananaApi.fetchJsonHeaders = async () => {
  if (loginStatusStubMode === "throw") throw new Error("模拟网络失败");
  return gameBananaLoginResponses.uiConfig;
};
GameBananaApi.fetchJson = async () => {
  if (loginStatusStubMode === "throw") throw new Error("模拟网络失败");
  return gameBananaLoginResponses.profile;
};
GameBananaApi.fetchGameCharacterListOriginal = GameBananaApi.fetchGameCharacterList;
GameBananaApi.fetchRoleUrlOriginal = GameBananaApi.fetchRoleUrl;

hashIndex.rebuild = () => Promise.resolve();
hashIndex.queryByHash = () => ({
  source: "local",
  modName: "Mod A",
  url: "https://gamebanana.com/mods/101",
  author: "Author",
  game: "Genshin Impact",
  modId: "101",
  file: "a.png",
  GameBananaMd5: "",
  hash: "abc",
  kind: "image",
  modDir: path.join(SANDBOX, "Mods", "Genshin Impact", "Mod A"),
});
hashIndex.searchGb = () => [{
  modId: "101", modName: "Mod A", author: "Author", game: "Genshin Impact",
  url: "https://gamebanana.com/mods/101", fileCount: 2, hasLocal: true,
}];

autoUpdate.stop = () => {};
autoUpdate.start = () => {};
autoUpdate.scheduleRestart = () => {};

// ───────────────────────── HTTP req/res mock 与调用器 ─────────────────────────
function makeResponseMock() {
  const chunks = [];
  let resolveEnded;
  // 必须继承 Writable：/api/image 用 stream.pipe(res)（dest 需要 .on / .write / .end）
  const response = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(Buffer.from(chunk));
      callback();
    },
  });
  response.statusCode = 200; // 对齐真实 http.ServerResponse 的默认 200
  response.headers = {};
  response.body = null;
  response.ended = new Promise((resolve) => { resolveEnded = resolve; });
  response.writeHead = function writeHead(statusCode, headers) {
    this.statusCode = statusCode;
    if (headers) for (const [key, value] of Object.entries(headers)) this.headers[key.toLowerCase()] = value;
    return this;
  };
  response.setHeader = function setHeader(name, value) {
    this.headers[String(name).toLowerCase()] = value;
    return this;
  };
  response.getHeader = function getHeader(name) {
    return this.headers[String(name).toLowerCase()];
  };
  const nativeEnd = response.end.bind(response);
  response.end = function end(chunk, encoding, callback) {
    if (typeof chunk === "function") { callback = chunk; chunk = undefined; encoding = undefined; }
    else if (typeof encoding === "function") { callback = encoding; encoding = undefined; }
    if (chunk !== undefined && chunk !== null) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), typeof encoding === "string" ? encoding : "utf8"));
    }
    if (!response.finished) {
      response.finished = true;
      response.body = Buffer.concat(chunks);
      resolveEnded();
    }
    if (typeof callback === "function") nativeEnd(callback);
    else nativeEnd();
    return this;
  };
  return response;
}

function makeRequestMock(method, body) {
  const request = { method, headers: {}, socket: { localPort: 8081 } };
  if (method !== "GET" && method !== "HEAD") request._bodyCache = body === undefined ? {} : body;
  return request;
}

async function invokeRoute(routeTable, method, pathname, options = {}) {
  const url = { pathname, query: options.query || {} };
  const request = makeRequestMock(method, options.body);
  const response = makeResponseMock();
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("handler 超时未结束（5s）")), 5000);
  });
  try {
    const matched = await routeTable(request, response, url, {});
    if (!matched) throw new Error(`路由表未匹配 ${method} ${pathname}`);
    await Promise.race([response.ended, timeout]);
    return response;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// ───────────────────────── 契约校验器（JSON Schema 子集） ─────────────────────────
function jsTypeOf(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

function validateSchema(schema, value, pointer, errors, seenDepth = 0) {
  if (errors.length > 60 || seenDepth > 30) return;
  if (!schema || typeof schema !== "object") { errors.push(`${pointer}: 契约 schema 非对象`); return; }
  if (schema.nullable === true && value === null) return;
  if (schema.$ref) {
    const refName = String(schema.$ref).replace(/^#\/\$defs\//, "");
    const target = contractDefs[refName];
    if (!target) { errors.push(`${pointer}: 未知 $ref ${schema.$ref}`); return; }
    validateSchema(target, value, pointer, errors, seenDepth + 1);
    return;
  }
  if (value === null) {
    errors.push(`${pointer}: 值为 null，但契约未声明 nullable`);
    return;
  }
  const declaredTypes = schema.type
    ? (Array.isArray(schema.type) ? schema.type : [schema.type])
    : (schema.properties || schema.additionalProperties !== undefined ? ["object"] : null);
  if (declaredTypes && !declaredTypes.some((typeName) => jsTypeOf(value) === typeName)) {
    errors.push(`${pointer}: 期望类型 ${declaredTypes.join("|")}，实际 ${jsTypeOf(value)}（${JSON.stringify(value).slice(0, 80)}）`);
    return;
  }
  if (Array.isArray(schema.enum) && !schema.enum.some((allowed) => Object.is(allowed, value))) {
    errors.push(`${pointer}: 值 ${JSON.stringify(value)} 不在 enum [${schema.enum.map((x) => JSON.stringify(x)).join(", ")}] 中`);
    return;
  }
  if (jsTypeOf(value) === "object") {
    const properties = schema.properties || {};
    for (const requiredKey of schema.required || []) {
      if (!Object.prototype.hasOwnProperty.call(value, requiredKey)) {
        errors.push(`${pointer}: 缺少必填字段 ${requiredKey}`);
      }
    }
    for (const key of Object.keys(value)) {
      const childPointer = `${pointer}.${key}`;
      if (Object.prototype.hasOwnProperty.call(properties, key)) {
        validateSchema(properties[key], value[key], childPointer, errors, seenDepth + 1);
      } else if (schema.additionalProperties === true) {
        // 显式开放对象：任意键允许
      } else if (schema.additionalProperties && typeof schema.additionalProperties === "object") {
        validateSchema(schema.additionalProperties, value[key], childPointer, errors, seenDepth + 1);
      } else {
        errors.push(`${childPointer}: 未在契约声明的字段（闭集对象不允许额外字段）`);
      }
    }
  } else if (jsTypeOf(value) === "array") {
    const itemSchema = schema.items;
    if (itemSchema && typeof itemSchema === "object") {
      value.forEach((item, index) => validateSchema(itemSchema, item, `${pointer}[${index}]`, errors, seenDepth + 1));
    }
  }
}

function contentTypeMatches(actualHeader, expected) {
  const normalize = (text) => String(text || "").split(";")[0].trim().toLowerCase();
  const actual = normalize(actualHeader);
  const expectedList = Array.isArray(expected) ? expected : [expected];
  return expectedList.some((item) => {
    const candidate = normalize(item);
    if (candidate.endsWith("/*")) return actual.startsWith(candidate.slice(0, -1));
    return actual === candidate;
  });
}

const exercisedEndpoints = new Set();
const contractFailures = [];

function recordFailure(message) {
  contractFailures.push(message);
}

/** 用契约校验一份真实响应；返回解析后的 body（ndjson 返回行数组） */
function verifyResponse(endpointKey, response) {
  exercisedEndpoints.add(endpointKey);
  const endpoint = contractEndpoints[endpointKey];
  if (!endpoint) {
    recordFailure(`${endpointKey}: 契约里没有该端点`);
    return undefined;
  }
  const statusKey = String(response.statusCode);
  const responseSchema = endpoint.responses && endpoint.responses[statusKey];
  if (!responseSchema) {
    recordFailure(`${endpointKey}: 返回了契约未声明的状态码 ${statusKey}（body=${response.body.toString("utf8").slice(0, 200)}）`);
    return undefined;
  }
  if (responseSchema.contentType !== undefined) {
    const actualType = response.headers["content-type"];
    if (!contentTypeMatches(actualType, responseSchema.contentType)) {
      recordFailure(`${endpointKey} ${statusKey}: Content-Type 期望 ${JSON.stringify(responseSchema.contentType)}，实际 ${JSON.stringify(actualType)}`);
    }
  }
  const bodyText = response.body.toString("utf8");
  if (responseSchema.type === "binary" || responseSchema.type === "text") {
    if (responseSchema.type === "binary" && response.body.length === 0) {
      recordFailure(`${endpointKey} ${statusKey}: 二进制响应为空`);
    }
    return bodyText;
  }
  if (responseSchema.type === "ndjson") {
    const lines = bodyText.split(/\r?\n/).filter((line) => line.trim() !== "");
    const parsedLines = [];
    for (const [index, line] of lines.entries()) {
      let parsed;
      try { parsed = JSON.parse(line); } catch (error) {
        recordFailure(`${endpointKey} ${statusKey}: ndjson 第 ${index + 1} 行不是合法 JSON：${error.message}`);
        continue;
      }
      const errors = [];
      if (responseSchema.lines) validateSchema(responseSchema.lines, parsed, `$[line ${index + 1}]`, errors);
      if (errors.length) recordFailure(`${endpointKey} ${statusKey}: ndjson 第 ${index + 1} 行不符：\n  - ${errors.join("\n  - ")}`);
      parsedLines.push(parsed);
    }
    return parsedLines;
  }
  let parsedBody;
  try {
    parsedBody = JSON.parse(bodyText);
  } catch (error) {
    recordFailure(`${endpointKey} ${statusKey}: 响应不是 JSON（${error.message}）：${bodyText.slice(0, 200)}`);
    return undefined;
  }
  const errors = [];
  validateSchema(responseSchema, parsedBody, "$", errors);
  if (errors.length) {
    recordFailure(`${endpointKey} ${statusKey}: 与契约不符：\n  - ${errors.join("\n  - ")}`);
  }
  return parsedBody;
}

async function callEndpoint(label, routeTable, method, pathname, options = {}, expectedStatus = 200) {
  let response;
  try {
    response = await invokeRoute(routeTable, method, pathname, options);
  } catch (error) {
    recordFailure(`[${label}] 调用 ${method} ${pathname} 抛错：${error.message}`);
    return null;
  }
  if (response.statusCode !== expectedStatus) {
    recordFailure(`[${label}] ${method} ${pathname} 期望 HTTP ${expectedStatus}，实际 ${response.statusCode}（body=${response.body.toString("utf8").slice(0, 300)}）`);
  }
  const endpointKey = `${method} ${pathname}`;
  const parsed = verifyResponse(endpointKey, response);
  log.info(`${label}: ${method} ${pathname} → ${response.statusCode}，校验 ${contractFailures.length} 项失败累计`);
  return parsed;
}

// ───────────────────────── 契约自检工具 ─────────────────────────
const ALLOWED_SCHEMA_KEYS = new Set([
  "type", "properties", "required", "items", "enum", "$ref", "nullable", "description",
  "additionalProperties", "contentType", "lines",
]);
const ALLOWED_TYPES = new Set(["string", "number", "boolean", "object", "array", "null", "binary", "text", "ndjson", "empty"]);

function checkSchemaShape(schema, where, problems) {
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) {
    problems.push(`${where}: schema 必须是对象`);
    return;
  }
  for (const key of Object.keys(schema)) {
    if (!ALLOWED_SCHEMA_KEYS.has(key)) problems.push(`${where}: 不支持的 schema 关键字 ${key}`);
  }
  if (schema.$ref !== undefined) {
    if (typeof schema.$ref !== "string" || !schema.$ref.startsWith("#/$defs/")) problems.push(`${where}: $ref 非法 ${schema.$ref}`);
    else if (!contractDefs[schema.$ref.slice("#/$defs/".length)]) problems.push(`${where}: $ref 指向不存在的 $defs ${schema.$ref}`);
  }
  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    for (const typeName of types) if (!ALLOWED_TYPES.has(typeName)) problems.push(`${where}: 未知 type ${typeName}`);
  }
  if (schema.enum !== undefined && (!Array.isArray(schema.enum) || schema.enum.length === 0)) problems.push(`${where}: enum 必须是非空数组`);
  if (schema.required !== undefined) {
    if (!Array.isArray(schema.required)) problems.push(`${where}: required 必须是数组`);
    else for (const key of schema.required) {
      if (schema.properties && !Object.prototype.hasOwnProperty.call(schema.properties, key)) {
        problems.push(`${where}: required 字段 ${key} 未在 properties 声明`);
      }
    }
  }
  if (schema.properties !== undefined) {
    for (const [key, sub] of Object.entries(schema.properties)) checkSchemaShape(sub, `${where}.properties.${key}`, problems);
  }
  if (schema.items !== undefined) checkSchemaShape(schema.items, `${where}.items`, problems);
  if (schema.additionalProperties !== undefined && typeof schema.additionalProperties !== "boolean") {
    checkSchemaShape(schema.additionalProperties, `${where}.additionalProperties`, problems);
  }
  if (schema.lines !== undefined) checkSchemaShape(schema.lines, `${where}.lines`, problems);
}

function collectRegisteredRoutes() {
  const routeKeys = [];
  const modules = [
    ["auth-framework", authRegistry], ["settings", settingsRoutes], ["cred", credRoutes], ["games", gamesRoutes],
    ["search", searchRoutes], ["download", downloadRoutes], ["hashindex", hashRoutes], ["browse", browseRoutes],
    ["data", dataRoutes], ["merge", mergeRoutes], ["auto-update", autoUpdateRoutes],
  ];
  const visitList = (list) => {
    for (const entry of list || []) {
      const p = entry.pattern !== undefined ? entry.pattern : entry.path;
      if (entry.method === "*") { routeKeys.push(`GET ${p}`); routeKeys.push(`POST ${p}`); }  // registry 通配按契约口径展开
      else routeKeys.push(`${entry.method} ${p}`);
    }
  };
  const visitTable = (table, label) => {
    if (!table || (typeof table !== "object" && typeof table !== "function")) return;
    if (Array.isArray(table.routes)) visitList(table.routes);
    if (Array.isArray(table.publicRoutes)) visitList(table.publicRoutes);
    if (table.public) visitTable(table.public, `${label}.public`);
  };
  for (const [label, moduleExports] of modules) visitTable(moduleExports, label);
  return routeKeys;
}

function assertCoverage(exercisedSet) {
  const missing = contractKeys.filter((key) => !exercisedSet.has(key));
  if (missing.length) {
    throw new Error(`契约声明过的端点未被门禁实际打到（neverExercised ${missing.length} 个）：\n  - ${missing.join("\n  - ")}`);
  }
}

// ───────────────────────── 测试 1：契约自检 + 路由表对齐 ─────────────────────────
loggedTest(log, "契约自检：schema 子集合规、端点与路由表一致、覆盖门禁函数可报缺", () => {
  const problems = [];
  assert.ok(contractDefs && typeof contractDefs === "object", "契约缺少 $defs");
  assert.ok(contractEndpoints && typeof contractEndpoints === "object", "契约缺少 endpoints");
  for (const [defName, def] of Object.entries(contractDefs)) checkSchemaShape(def, `$defs.${defName}`, problems);
  const seenPaths = new Set();
  for (const [key, endpoint] of Object.entries(contractEndpoints)) {
    if (endpoint.method !== "GET" && endpoint.method !== "POST") problems.push(`${key}: method 非 GET/POST`);
    if (key !== `${endpoint.method} ${endpoint.path}`) problems.push(`${key}: key 与 method/path 不一致`);
    if (!String(endpoint.path).startsWith("/api/")) problems.push(`${key}: path 必须以 /api/ 开头`);
    if (endpoint.auth !== "public" && endpoint.auth !== "login") problems.push(`${key}: auth 必须是 public/login`);
    if (typeof endpoint.description !== "string" || endpoint.description.length < 10) problems.push(`${key}: 缺少 description`);
    if (!endpoint.responses || !Object.keys(endpoint.responses).length) problems.push(`${key}: responses 为空`);
    const pathKey = `${endpoint.method} ${endpoint.path}`;
    if (seenPaths.has(pathKey)) problems.push(`${key}: 端点重复`);
    seenPaths.add(pathKey);
    if (endpoint.query) checkSchemaShape(endpoint.query, `${key}.query`, problems);
    if (endpoint.body) checkSchemaShape(endpoint.body, `${key}.body`, problems);
    for (const [statusCode, responseSchema] of Object.entries(endpoint.responses || {})) {
      if (!/^[1-5][0-9]{2}$/.test(statusCode)) problems.push(`${key}: 非法状态码 ${statusCode}`);
      checkSchemaShape(responseSchema, `${key}.responses.${statusCode}`, problems);
    }
  }
  assert.deepEqual(problems, [], "契约格式自检失败：\n" + problems.join("\n"));

  // 契约必须与真实注册路由表完全一致（新增路由必须同步契约）
  const registered = collectRegisteredRoutes();
  const registeredSet = new Set(registered);
  const contractSet = new Set(contractKeys);
  const onlyInCode = [...registeredSet].filter((key) => !contractSet.has(key));
  const onlyInContract = contractKeys.filter((key) => !registeredSet.has(key));
  assert.deepEqual(
    { onlyInCode, onlyInContract },
    { onlyInCode: [], onlyInContract: [] },
    `契约与 server/features 注册路由不一致：\n只在代码里: ${onlyInCode.join(", ")}\n只在契约里: ${onlyInContract.join(", ")}`
  );
  assert.equal(registeredSet.size, contractKeys.length, "路由/契约端点数不一致");

  // 覆盖门禁自证：抽掉任意一个端点必须报 neverExercised
  const sampleKey = contractKeys[0];
  const simulated = new Set(contractKeys.filter((key) => key !== sampleKey));
  assert.throws(() => assertCoverage(simulated), new RegExp(sampleKey.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.doesNotThrow(() => assertCoverage(new Set(contractKeys)));
});

// ───────────────────────── 测试 2：校验器自证（漂移一定会被拦） ─────────────────────────
loggedTest(log, "校验器自证：多字段/缺必填/错类型/错枚举/错 nullable 都会被判失败", () => {
  const defs = contractDefs;
  const statusSchema = contractEndpoints["GET /api/status"].responses["200"];
  const goodBody = { ok: true, needsSetup: false, needsAuth: false, authed: false, port: 8642, uptimeSec: 0, version: "0.0.0" };
  const run = (schema, value) => { const errors = []; validateSchema(schema, value, "$", errors); return errors; };
  assert.deepEqual(run(statusSchema, goodBody), [], "合法样本应通过");

  const extraFieldErrors = run(statusSchema, { ...goodBody, unexpectedField: 1 });
  assert.ok(extraFieldErrors.some((line) => line.includes("未在契约声明")), "多字段必须报错");

  const missingRequiredErrors = run(statusSchema, { ok: true, needsSetup: false });
  assert.ok(missingRequiredErrors.some((line) => line.includes("缺少必填字段 needsAuth")), "缺必填必须报错");

  const wrongTypeErrors = run(statusSchema, { ok: true, needsSetup: "false", needsAuth: false });
  assert.ok(wrongTypeErrors.some((line) => line.includes("期望类型 boolean")), "错类型必须报错");

  const nullableErrors = run(statusSchema, { ok: true, needsSetup: null, needsAuth: false });
  assert.ok(nullableErrors.some((line) => line.includes("未声明 nullable")), "非 nullable 字段给 null 必须报错");

  const enumErrors = run(defs.GameEntry, { id: 1, cn: "原神", downloadPath: "/tmp/x" });
  assert.deepEqual(enumErrors, [], "GameEntry 合法样本应通过");
  const variantDef = contractDefs.MappingFile.properties.variants;
  const variantErrors = run(variantDef, { "角色": [1, 2] });
  assert.ok(variantErrors.some((line) => line.includes("期望类型 string|array") || line.includes("期望类型 string")), "变体值类型必须被校验");

  const taskSchema = contractDefs.TaskSummary;
  const taskErrors = run(taskSchema, { status: "bogus" });
  assert.ok(taskErrors.some((line) => line.includes('不在 enum')), "枚举值非法必须报错");
  assert.ok(taskErrors.some((line) => line.includes("缺少必填字段")), "TaskSummary 缺必填必须报错");
});

// ───────────────────────── 测试 3：逐端点真实响应 vs 契约 + 覆盖门禁 ─────────────────────────
loggedTest(log, "真实 handler 响应逐一比对契约（62 端点）并执行覆盖门禁", async () => {
  exercisedEndpoints.clear();
  contractFailures.length = 0;

  const requiredCookieName = cookieName("session");

  // ── A. status / settings / auth / cred ──
  await callEndpoint("status.get", authRoutes, "GET", "/api/status");
  await callEndpoint("status.post", authRoutes, "POST", "/api/status", { body: {} });

  const settingsGet = await callEndpoint("settings.get", settingsRoutes, "GET", "/api/settings");
  if (settingsGet && settingsGet.settings) {
    assert.equal("autoUpdate" in settingsGet.settings, false);
    assert.deepEqual(collectSecretKeyHits(settingsGet.settings), [], "settings 不得含凭据类字段（递归）");
  }
  await callEndpoint("settings.badCookie", settingsRoutes, "POST", "/api/settings", { body: { GameBananaCookie: "foo=bar" } }, 400);
  const settingsUpdated = await callEndpoint("settings.post", settingsRoutes, "POST", "/api/settings", {
    body: { downloadConcurrency: 3, downloadToggles: { files: false, images: true }, taskListRemoval: "file" },
  });
  if (settingsUpdated && settingsUpdated.settings) {
    assert.equal(settingsUpdated.settings.downloadConcurrency, 3);
    assert.deepEqual(settingsUpdated.settings.downloadToggles, { files: false, images: true });
    assert.equal(settingsUpdated.settings.taskListRemoval, "file");
  }

  await callEndpoint("io", settingsRoutes, "GET", "/api/io");
  await callEndpoint("cred.before", credRoutes, "GET", "/api/cred");
  await callEndpoint("loginStatus.noCookie", credRoutes, "GET", apiPath("login-status"));

  const loginNoPassword = await callEndpoint("login.noPassword", authRoutes, "POST", "/api/login", { body: {} });
  if (loginNoPassword) {
    assert.equal(loginNoPassword.noPassword, true);
    assert.equal(loginNoPassword.cookieName, requiredCookieName, "cookieName 应来自 prefix helper");
  }
  await callEndpoint("changePassword.first", authRoutes, "POST", "/api/change-password", { body: { password: "abcd" } });
  await callEndpoint("status.afterPassword", authRoutes, "GET", "/api/status");
  await callEndpoint("login.wrong", authRoutes, "POST", "/api/login", { body: { password: "bad" } }, 401);
  const loginOk = await callEndpoint("login.ok", authRoutes, "POST", "/api/login", { body: { password: "abcd" } });
  if (loginOk) assert.equal(loginOk.cookieName, requiredCookieName);
  await callEndpoint("changePassword.wrongOld", authRoutes, "POST", "/api/change-password", { body: { oldPassword: "bad", password: "abcde" } }, 403);
  await callEndpoint("logout", authRoutes, "POST", "/api/logout", { body: {} });

  // 配置有效的 GameBanana Cookie + UA（经真实设置接口），再验证 cred 与 login-status
  await callEndpoint("settings.cookie", settingsRoutes, "POST", "/api/settings", {
    body: { GameBananaCookie: "sess=abc; rmc=def", GameBananaUserAgent: "Mozilla/5.0 Test Browser" },
  });
  const credAfter = await callEndpoint("cred.after", credRoutes, "GET", "/api/cred");
  if (credAfter) {
    assert.equal(credAfter.cookie, "sess=abc; rmc=def");
    assert.equal(credAfter.userAgent, "Mozilla/5.0 Test Browser");
  }
  await callEndpoint("loginStatus.loggedIn", credRoutes, "GET", apiPath("login-status"));
  // 检测失败分支：仍 HTTP 200 + ok:true + loggedIn:false（warnLevel=err）
  loginStatusStubMode = "throw";
  const failedLoginStatus = await callEndpoint("loginStatus.fetchFailed", credRoutes, "GET", apiPath("login-status"));
  loginStatusStubMode = "ok";
  if (failedLoginStatus) {
    assert.equal(failedLoginStatus.ok, true);
    assert.equal(failedLoginStatus.loggedIn, false);
    assert.equal(failedLoginStatus.warnLevel, "err");
  }

  // ── B. 游戏 / 映射 ──
  await callEndpoint("games.get", gamesRoutes, "GET", "/api/games");
  const gamesPosted = await callEndpoint("games.post", gamesRoutes, "POST", "/api/games", {
    body: {
      games: {
        "Genshin Impact": { id: 8552, cn: "原神", downloadPath: path.join(SANDBOX, "Mods", "Genshin Impact") },
        "Wuthering Waves": { id: 20357, cn: "鸣潮", downloadPath: path.join(SANDBOX, "Mods", "Wuthering Waves") },
      },
    },
  });
  if (gamesPosted && gamesPosted.games) assert.equal(Object.keys(gamesPosted.games).length, 2);

  await callEndpoint("mapping.get", gamesRoutes, "GET", "/api/mapping");
  const mappingAdded = await callEndpoint("mapping.addRole", gamesRoutes, "POST", "/api/mapping/add-role", {
    body: { game: "Genshin Impact", en: "NewRole", zh: "新角色" },
  });
  if (mappingAdded) {
    assert.equal(mappingAdded.en, "NewRole");
    assert.equal(mappingAdded.zh, "新角色");
  }
  await callEndpoint("mapping.addRole.unknownGame", gamesRoutes, "POST", "/api/mapping/add-role", {
    body: { game: "No Such Game", en: "X", zh: "某角色" },
  }, 400);
  await callEndpoint("mapping.getAfterAdd", gamesRoutes, "GET", "/api/mapping");

  await callEndpoint("characters", gamesRoutes, "GET", apiPath("characters"), { query: { game: "Genshin Impact" } });
  await callEndpoint("searchGames", gamesRoutes, "GET", apiPath("search-games"), { query: { q: "Genshin" } });
  await callEndpoint("gameInfo", gamesRoutes, "GET", apiPath("game-info"), { query: { id: "8552" } });
  await callEndpoint("gameInfo.invalidId", gamesRoutes, "GET", apiPath("game-info"), { query: { id: "abc" } }, 400);
  await callEndpoint("warehouses", gamesRoutes, "GET", apiPath("warehouses"), { query: { game: "Genshin Impact" } });

  // ── C. 搜索 ──
  await callEndpoint("keywordSearch", searchRoutes, "GET", "/api/keyword-search", {
    query: { game: "Genshin Impact", q: "Furina" },
  });
  await callEndpoint("roleMods", searchRoutes, "GET", "/api/role-mods", {
    query: { game: "Genshin Impact", role: "Furina" },
  });
  // role-mods 无分类网址分支（404 + hint）
  const savedFetchRoleUrl = GameBananaApi.fetchRoleUrl;
  const savedFetchCharacters = GameBananaApi.fetchGameCharacterList;
  GameBananaApi.fetchRoleUrl = async () => null;
  GameBananaApi.fetchGameCharacterList = async () => [];
  await callEndpoint("roleMods.noCatUrl", searchRoutes, "GET", "/api/role-mods", {
    query: { game: "Genshin Impact", role: "UnknownRole" },
  }, 404);
  GameBananaApi.fetchRoleUrl = savedFetchRoleUrl;
  GameBananaApi.fetchGameCharacterList = savedFetchCharacters;

  // 按时间搜索：给一个不存在的游戏，走真实 startSearchTask 但不发网络请求（跳过 gameId 后直接 done）
  const searchTask = await callEndpoint("search.start", searchRoutes, "POST", "/api/search", {
    body: { games: ["NoSuchGame"], startDate: "2024-01-01", endDate: "2024-01-02", contentFilter: ["normal"] },
  });
  if (searchTask && searchTask.task) {
    assert.equal(searchTask.task.status, "done");
    assert.deepEqual(searchTask.task.skippedGames, ["NoSuchGame"]);
  }
  await callEndpoint("search.invalid", searchRoutes, "POST", "/api/search", { body: {} }, 400);
  await callEndpoint("searchStatus", searchRoutes, "GET", "/api/search-status");
  await callEndpoint("searchStop", searchRoutes, "POST", "/api/search/stop", { body: {} });

  await callEndpoint("searchCache.empty", searchRoutes, "GET", "/api/search/cache");
  const sampleRecord = {
    modId: "201", name: "Ni Hao", author: "A", game: "Genshin Impact",
    profileUrl: "https://gamebanana.com/mods/201",
    dateAdded: 0, dateModified: 0, dateUpdated: 0, isNsfw: false,
  };
  const imported = await callEndpoint("searchImport", searchRoutes, "POST", "/api/search/import", {
    body: { json: JSON.stringify([sampleRecord]) },
  });
  if (imported) assert.equal(imported.ok, true);
  await callEndpoint("searchImport.unrecognized", searchRoutes, "POST", "/api/search/import", { body: { json: "{}" } }, 400);
  await callEndpoint("searchImport.emptyArray", searchRoutes, "POST", "/api/search/import", { body: { json: "[]" } });
  await callEndpoint("searchSave", searchRoutes, "POST", "/api/search/save", {
    body: { results: [sampleRecord] },
  });
  await callEndpoint("searchCache.filled", searchRoutes, "GET", "/api/search/cache");
  await callEndpoint("searchExport", searchRoutes, "GET", "/api/search/export");
  await callEndpoint("searchClear", searchRoutes, "POST", "/api/search/clear", { body: {} });
  await callEndpoint("searchCache.cleared", searchRoutes, "GET", "/api/search/cache");

  // ── D. 下载/任务（无任务分支） ──
  await callEndpoint("task.none", downloadRoutes, "GET", "/api/task");
  await callEndpoint("taskItems.none", downloadRoutes, "GET", "/api/task/items");
  await callEndpoint("taskDone.none", downloadRoutes, "GET", "/api/task/done");
  await callEndpoint("taskPause.none", downloadRoutes, "POST", "/api/task/pause", { body: {} });
  await callEndpoint("taskResume.none", downloadRoutes, "POST", "/api/task/resume", { body: {} });
  await callEndpoint("taskStop.none", downloadRoutes, "POST", "/api/task/stop", { body: {} });
  await callEndpoint("taskRetry.none", downloadRoutes, "POST", "/api/task/retry-failed", { body: {} });
  await callEndpoint("taskSkip.none", downloadRoutes, "POST", "/api/skip", { body: { path: "/x" } });
  await callEndpoint("taskSkipAll.none", downloadRoutes, "POST", "/api/skip-all-failed", { body: {} });
  await callEndpoint("download.bad", downloadRoutes, "POST", "/api/download", { body: { links: [] } }, 400);
  await callEndpoint("receive.bad", downloadRoutes, "POST", "/api/receive", { body: {} }, 400);
  await callEndpoint("downloadSelected.bad", downloadRoutes, "POST", "/api/download-selected", { body: {} }, 400);
  await callEndpoint("taskImport.bad", downloadRoutes, "POST", "/api/task/import", { body: { json: "{}" } }, 400);
  await callEndpoint("scanIncompleteDownload.bad", downloadRoutes, "POST", "/api/scan-incomplete/download", { body: { links: [] } }, 400);
  await callEndpoint("restoreMode.get", downloadRoutes, "GET", "/api/task/restore-mode");
  const restoreModeSet = await callEndpoint("restoreMode.post", downloadRoutes, "POST", "/api/task/restore-mode", { body: { enabled: true } });
  if (restoreModeSet) assert.equal(restoreModeSet.restoreOnly, true);
  await callEndpoint("restoreMode.getAfter", downloadRoutes, "GET", "/api/task/restore-mode");
  const concurrencySet = await callEndpoint("concurrency", downloadRoutes, "POST", "/api/task/concurrency", { body: { concurrency: 99 } });
  if (concurrencySet) assert.equal(concurrencySet.concurrency, 32);
  await callEndpoint("taskExport.none", downloadRoutes, "GET", "/api/task/export");
  await callEndpoint("scanIncomplete", downloadRoutes, "POST", "/api/scan-incomplete", { body: {} });

  // ── E. 注入真实任务夹具：让 TaskSummary / TaskItem / TaskResult / TaskItemsResponse 真机校验 ──
  const fixtureTask = {
    status: "paused",
    pendingMods: [{ profileUrl: "https://gamebanana.com/mods/201", name: "Ni Hao" }],
    buildIndex: 0,
    items: [
      {
        type: "image", url: "https://example.invalid/a.jpg", path: "/GameBananaMods/Genshin Impact/Mod A/a.jpg",
        displayName: "a.jpg", targetDir: "/GameBananaMods/Genshin Impact/Mod A", modId: "101", modName: "Mod A",
        modUrl: "https://gamebanana.com/mods/101", author: "Author", game: "Genshin Impact",
      },
      {
        type: "file", url: "https://example.invalid/a.zip", path: "/GameBananaMods/Genshin Impact/Mod A/a.zip",
        displayName: "a.zip", targetDir: "/GameBananaMods/Genshin Impact/Mod A", modId: "101", modName: "Mod A",
        modUrl: "https://gamebanana.com/mods/101", author: "Author", game: "Genshin Impact",
        GameBananaMd5: "abc", size: 10,
      },
      {
        type: "error", displayName: "Bad", modName: "Bad", modUrl: "https://gamebanana.com/mods/999",
        path: "", url: "https://gamebanana.com/mods/999", buildError: "boom",
      },
    ],
    currentIndex: 0,
    results: [],
    resultsMap: { "0": { path: "/GameBananaMods/Genshin Impact/Mod A/a.jpg", ok: true, skipped: true, skipReason: "已跳过" } },
    doneCount: 1,
    currentItem: null,
    activeItems: [],
    preparingItem: null,
    concurrency: 4,
    message: "已暂停",
    startedAt: 1,
    updatedAt: 2,
    abort: false,
    pause: true,
  };
  writeSandboxFile("json/download_task.json", JSON.stringify(fixtureTask));
  downloader.restorePendingTask();

  const taskLoaded = await callEndpoint("task.loaded", downloadRoutes, "GET", "/api/task");
  if (taskLoaded && taskLoaded.task) {
    assert.equal(taskLoaded.task.status, "paused");
    assert.equal(taskLoaded.task.itemsTotal, 3);
    assert.equal(taskLoaded.task.pendingModsCount, 1);
  }
  await callEndpoint("taskItems.all", downloadRoutes, "GET", "/api/task/items", { query: { filter: "all", limit: "100" } });
  await callEndpoint("taskItems.open", downloadRoutes, "GET", "/api/task/items", { query: { filter: "open", offset: "0", limit: "10" } });
  await callEndpoint("taskDone.loaded", downloadRoutes, "GET", "/api/task/done", { query: { limit: "100" } });
  const exportLoaded = await callEndpoint("taskExport.loaded", downloadRoutes, "GET", "/api/task/export");
  if (exportLoaded && exportLoaded.taskJson) {
    assert.equal(exportLoaded.taskJson.schema, prefixed("tasks-v1"));
    assert.ok(exportLoaded.taskJson.count >= 2);
  }
  await callEndpoint("skip.loaded", downloadRoutes, "POST", "/api/skip", { body: { url: "https://gamebanana.com/mods/999" } });
  await callEndpoint("skipAll.loaded", downloadRoutes, "POST", "/api/skip-all-failed", { body: {} });
  await callEndpoint("taskPause.loaded", downloadRoutes, "POST", "/api/task/pause", { body: {} });
  const retryNoMatch = await callEndpoint("taskRetry.noMatch", downloadRoutes, "POST", "/api/task/retry-failed", { body: { path: "/no/such/path" } });
  if (retryNoMatch) assert.equal(retryNoMatch.retried, 0);

  // 启动类接口（桩掉真正的下载启动，只验证路由响应外壳 + 从真实 getTaskSummary 读到的摘要）
  const savedStartDownloadTask = downloader.startDownloadTask;
  let stubStartCalls = [];
  downloader.startDownloadTask = async (options) => { stubStartCalls.push(options); return null; };
  try {
    const downloaded = await callEndpoint("download.ok", downloadRoutes, "POST", "/api/download", {
      body: { links: ["https://gamebanana.com/mods/201", "not-a-link"] },
    });
    if (downloaded) assert.equal(downloaded.started, true);
    assert.equal(stubStartCalls.length, 1);
    assert.equal(stubStartCalls[0].mods.length, 1);

    const received = await callEndpoint("receive.ok", downloadRoutes, "POST", "/api/receive", {
      body: { url: "https://gamebanana.com/mods/202" },
    });
    if (received) assert.equal(received.received, 1);

    const selected = await callEndpoint("downloadSelected.ok", downloadRoutes, "POST", "/api/download-selected", {
      body: { items: [{ profileUrl: "https://gamebanana.com/mods/203" }, { modId: 204 }] },
    });
    if (selected) assert.equal(selected.started, true);
    assert.equal(stubStartCalls[stubStartCalls.length - 1].mods.length, 2);

    const importedTask = await callEndpoint("taskImport.ok", downloadRoutes, "POST", "/api/task/import", {
      body: { json: JSON.stringify({ schema: prefixed("tasks-v1"), tasks: [{ url: "https://gamebanana.com/mods/205", modId: "205", name: "X" }] }) },
    });
    if (importedTask) assert.equal(importedTask.imported, 1);

    const scannedDownload = await callEndpoint("scanIncompleteDownload.ok", downloadRoutes, "POST", "/api/scan-incomplete/download", {
      body: { links: ["https://gamebanana.com/mods/206"] },
    });
    if (scannedDownload) assert.equal(scannedDownload.count, 1);
  } finally {
    downloader.startDownloadTask = savedStartDownloadTask;
  }

  await callEndpoint("taskStop.loaded", downloadRoutes, "POST", "/api/task/stop", { body: {} });

  // ── F. 哈希索引 ──
  await callEndpoint("hashQuery.hit", hashRoutes, "GET", "/api/hash-query", { query: { hash: "abc" } });
  await callEndpoint("hashQuery.missing", hashRoutes, "GET", "/api/hash-query", {}, 400);
  const savedQueryByHash = hashIndex.queryByHash;
  hashIndex.queryByHash = () => null;
  await callEndpoint("hashQuery.notFound", hashRoutes, "GET", "/api/hash-query", { query: { hash: "zzz" } });
  hashIndex.queryByHash = savedQueryByHash;
  await callEndpoint("hashIndexStatus", hashRoutes, "GET", "/api/hash-index-status");
  await callEndpoint("hashRebuild", hashRoutes, "POST", "/api/hash-rebuild", { body: {} });
  await callEndpoint("hashIndexSearch.results", hashRoutes, "GET", "/api/hash-index-search", { query: { q: "Mod" } });
  await callEndpoint("hashIndexSearch.short", hashRoutes, "GET", "/api/hash-index-search", { query: { q: "a" } });

  // ── G. 目录浏览 / 图片 ──
  await callEndpoint("browse", browseRoutes, "GET", "/api/browse", { query: { path: SANDBOX_BROWSE } });
  await callEndpoint("browse.blocked", browseRoutes, "GET", "/api/browse", { query: { path: "/etc" } }, 403);
  await callEndpoint("browse.missing", browseRoutes, "GET", "/api/browse", { query: { path: path.join(SANDBOX, "no-such-dir") } }, 400);
  const imagePath = path.join(SANDBOX_BROWSE, "ModsA", "a.png");
  await callEndpoint("image.ok", browseRoutes, "GET", "/api/image", { query: { path: imagePath } });
  await callEndpoint("image.notImage", browseRoutes, "GET", "/api/image", { query: { path: path.join(SANDBOX_BROWSE, "ModsB", "readme.txt") } }, 403);
  await callEndpoint("image.blocked", browseRoutes, "GET", "/api/image", { query: { path: "/etc/secret.png" } }, 403);
  await callEndpoint("image.notFound", browseRoutes, "GET", "/api/image", { query: { path: path.join(SANDBOX_BROWSE, "missing.png") } }, 404);
  await callEndpoint("image.badRequest", browseRoutes, "GET", "/api/image", {}, 400);

  // ── H. 数据备份 / 恢复 ──
  await callEndpoint("dataExport", dataRoutes, "GET", "/api/data/export");
  await callEndpoint("dataImport.bad", dataRoutes, "POST", "/api/data/import", { body: {} }, 400);
  if (process.platform !== "win32") {
    const importedData = await callEndpoint("dataImport.ok", dataRoutes, "POST", "/api/data/import", {
      body: { data: Buffer.from("fake-zip-payload").toString("base64") },
    });
    if (importedData && Array.isArray(importedData.restored) && Array.isArray(importedData.skipped)) {
      assert.ok(importedData.restored.some((rel) => rel.includes("import-test.json")), "白名单内文件应恢复");
      assert.ok(importedData.skipped.includes("rogue.txt"), "清单外文件应跳过");
    }
  }

  // ── I. 合并 / 清理（dryRun 预览，不需要真实目录） ──
  await callEndpoint("mergeRoles", mergeRoutes, "POST", "/api/merge-roles", { body: { game: "Genshin Impact" } });
  await callEndpoint("mergeRoles.bad", mergeRoutes, "POST", "/api/merge-roles", { body: { game: "Nope" } }, 400);
  await callEndpoint("cleanupEmptyDirs", mergeRoutes, "POST", "/api/cleanup-empty-dirs", { body: { game: "Genshin Impact" } });
  await callEndpoint("cleanupEmptyDirs.bad", mergeRoutes, "POST", "/api/cleanup-empty-dirs", { body: { game: "Nope" } }, 400);

  // ── J. 自动更新 ──
  await callEndpoint("autoUpdate.status.before", autoUpdateRoutes, "GET", "/api/auto-update/status");
  const autoConfig = await callEndpoint("autoUpdate.config", autoUpdateRoutes, "POST", "/api/auto-update/config", {
    body: { enabled: false, mode: "watch", interval: 60 },
  });
  if (autoConfig) assert.equal(autoConfig.autoUpdate.interval, 60);
  await callEndpoint("autoUpdate.status.after", autoUpdateRoutes, "GET", "/api/auto-update/status");
  await callEndpoint("autoUpdate.check.rejected", autoUpdateRoutes, "POST", "/api/auto-update/check", { body: {} }, 400);
  await callEndpoint("autoUpdate.apply.rejected", autoUpdateRoutes, "POST", "/api/auto-update/apply", { body: {} }, 400);
  await callEndpoint("autoUpdate.restart", autoUpdateRoutes, "POST", "/api/auto-update/restart", { body: {} });

  // ── 汇总断言：响应契约失败清零 + 契约端点全部打到 ──
  const summaryProblems = contractFailures.slice();
  try {
    assertCoverage(exercisedEndpoints);
  } catch (error) {
    summaryProblems.push(error.message);
  }
  log.info(`覆盖门禁：exercised=${exercisedEndpoints.size}/${contractKeys.length}，失败累计=${contractFailures.length}`);
  assert.deepEqual(summaryProblems, [], `API 契约门禁失败 ${summaryProblems.length} 项：\n\n${summaryProblems.join("\n\n")}`);
});

// 测试结束：还原 fs 包装并清理临时沙箱
after(() => {
  for (const { target, name, original } of originalFs.values()) target[name] = original;
  try { fs.rmSync(SANDBOX, { recursive: true, force: true }); } catch (_) { /* 清理失败不影响门禁结论 */ }
});

// 递归找 settings 响应里的凭据类字段名（应永远为空）。
function collectSecretKeyHits(value, pathPrefix = "", depth = 0) {
  const SECRET = new Set(["githubtoken", "token", "accesstoken", "secret", "password", "passwordhash",
    "passwordsalt", "credential", "credentials", "privatekey", "apikey"]);
  const hits = [];
  if (depth > 4 || value === null || typeof value !== "object") return hits;
  for (const [key, item] of Object.entries(value)) {
    const p = pathPrefix ? `${pathPrefix}.${key}` : key;
    if (SECRET.has(String(key).toLowerCase())) hits.push(p);
    hits.push(...collectSecretKeyHits(item, p, depth + 1));
  }
  return hits;
}
