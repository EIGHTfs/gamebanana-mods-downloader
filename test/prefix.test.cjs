// test/prefix.test.cjs —— 前缀集中在一处（2026-12-21，参照 nexus-mods-plus-userscript 的 brand 门禁）
//
// 规则：品牌前缀只在 server/config/prefix.ts 里出现一次（PREFIX 常量）；
//   其余位置一律通过 domId() / storageKey() / cookieName() / envName() / apiPath() / prefixed() 取名，
//   **不许在源码里写死带前缀的字面量**（写死了改前缀就得全仓找，漏一处就撞 id / 撞存储键）。
//   RETIRED_PREFIXES（gbmd / gb）是改名前的旧前缀，门禁同样禁止它们出现在字符串字面量里。
//
// 判定范围（与 nexus 的差异，这里写清）：只扫「字符串字面量」里的字面量前缀。
//   - 标识符 / 属性访问（如 map.GameBanana.size）不算 —— 那不是前缀型命名。
//   - 注释不参与（注释里的历史文字不构成运行期命名冲突）。
//   - server/public/** 与 scripts/*.user.js 是浏览器直跑/静态文件，无法 require 本模块：
//     它们的字面前缀在 Phase 1 前端迁到 web/（TS 可 import）后再收 —— 当前不扫。
const { makeLog, loggedTest } = require("./helpers/test-log.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const log = makeLog("prefix");

const ROOT = path.join(__dirname, "..");
const PREFIX_MODULE = path.join(ROOT, "server", "config", "prefix.ts");
const { PREFIX, RETIRED_PREFIXES, domId, storageKey, className, cookieName, envName, scriptTagId, apiPath, prefixed } = require(PREFIX_MODULE);

const STR = /"([^"\\]|\\.)*"|'([^'\\]|\\.)*'|`([^`\\]|\\.)*`/gs;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// 2026-12-23：补上大写形态（env 名那种 GBMD_XXX / GAMEBANANA_XXX）——
//   之前只查小写 gbmd/gb，改名时大小写敏感的正则漏掉了 GBMD_DATA_DIR 等一批。
const BAD = new RegExp(
  `(?:${esc(PREFIX)}[-._]` +
  `|(?<![A-Za-z0-9_])(?:${RETIRED_PREFIXES.map(esc).join("|")})(?![A-Za-z0-9_])` +
  `|${esc(PREFIX.toUpperCase())}_` +
  `|(?<![A-Za-z0-9_])(?:${RETIRED_PREFIXES.map((s) => esc(s.toUpperCase())).join("|")})_)`
);

/** 逐个文件：去掉 // 行注释 → 取出字符串字面量 → 匹配前缀字面量，返回命中的位置 */
function findViolations() {
  const hits = [];
  function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === "node_modules" || e.name === ".git" || e.name === ".trash") continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (p === path.join(ROOT, "server", "public")) continue; // 静态/浏览器直跑，见文件头注释
        walk(p);
        continue;
      }
      if (!/\.(js|ts|cjs)$/.test(e.name)) continue;
      if (path.resolve(p) === path.resolve(PREFIX_MODULE)) continue;
      const src = fs.readFileSync(p, "utf8");
      const code = src.split("\n").map((ln) => ln.split("//")[0]).join("\n");
      for (const m of code.matchAll(STR)) {
        if (BAD.test(m[0])) hits.push(`${path.relative(ROOT, p)}: ${m[0].slice(0, 120).replace(/\n/g, "\\n")}`);
      }
    }
  }
  walk(path.join(ROOT, "server"));
  return hits;
}

loggedTest(log, "helper 生成的名字都带同一前缀", () => {
  assert.equal(domId("login-status"), `${PREFIX}-login-status`);
  assert.equal(storageKey("theme"), `${PREFIX}-theme`);
  assert.equal(className("user-ok"), `${PREFIX}-user-ok`);
  assert.equal(cookieName("session"), `${PREFIX}_session`);
  assert.equal(envName("MIN_INTERVAL_MS"), "GAMEBANANA_MIN_INTERVAL_MS");
  assert.equal(scriptTagId("index"), `${PREFIX}-index`);
  assert.equal(apiPath("login-status"), `/api/${PREFIX}-login-status`);
  assert.equal(prefixed("tasks-v1"), `${PREFIX}-tasks-v1`);
});

loggedTest(log, "server 源码（除 prefix.ts 外）字符串里没有前缀字面量", () => {
  const v = findViolations();
  assert.deepEqual(v, [], "前缀写死在字符串里了，应改用 server/config/prefix.ts 的 helper：\n" + v.join("\n"));
});
