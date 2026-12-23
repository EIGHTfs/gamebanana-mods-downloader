# GameBanana Mods Downloader API 契约（自动生成，勿手改）

> 本文件由 `node scripts/gen-api-doc.mjs --out docs/API字段表.md` 从 `shared/api-contract.json` 生成；改字段请改契约并重新生成，不要在这里手改。
> 契约 formatVersion：1 ｜ 端点数：62

## 端点总览

| 端点 | 鉴权 | 状态码 | 说明（首句） |
|---|---|---|---|
| `POST /api/change-password` | login（需会话 Cookie） | 200 / 400 / 403 | 设置/修改访问密码（至少 4 位） |
| `POST /api/login` | public（无需登录） | 200 / 401 | 登录 |
| `POST /api/logout` | public（无需登录） | 200 | 登出：销毁当前 token 对应的会话并下发清空 Cookie 的 Set-Cookie |
| `GET /api/settings` | login（需会话 Cookie） | 200 | 读取脱敏后的站点配置：**不返回凭据类字段**（passwordHash/passwordSalt/GameBananaCookie 明文，以及任意嵌套对象里的凭据键如 autoUpdate |
| `POST /api/settings` | login（需会话 Cookie） | 200 / 400 | 保存站点配置（白名单字段；未出现的字段不动） |
| `GET /api/io` | login（需会话 Cookie） | 200 | IO 监测快照：真实读写速率（/proc/self/io）+ 按来源标签/调用点归因 |
| `GET /api/status` | public（无需登录） | 200 | 公开状态：是否需要首次设密码 + 当前会话是否已登录 |
| `POST /api/status` | public（无需登录） | 200 | 同 GET /api/status（框架 routePublic("*") 注册，任意方法返回同一状态） |
| `GET /api/GameBanana-login-status` | login（需会话 Cookie） | 200 | 检测当前保存的 GameBanana Cookie 是否已登录：用保存的 Cookie+UA 请求香蕉网 apiv13 Member/UiConfig（并读 Set-Cookie 里 rmc 的 Expires 算剩余天数），登录后再查 ProfilePage 取用户名 |
| `GET /api/cred` | login（需会话 Cookie） | 200 | 明文回传当前 GameBananaCookie（读时经 cleanCookie 清洗）与保存的 UserAgent，供油猴脚本「注入登录态到浏览器」 |
| `GET /api/games` | login（需会话 Cookie） | 200 | 读取 json/gamebanana |
| `POST /api/games` | login（需会话 Cookie） | 200 | 整体覆盖写回游戏列表 |
| `GET /api/mapping` | login（需会话 Cookie） | 200 | 读取所有游戏（gamebanana |
| `POST /api/mapping/add-role` | login（需会话 Cookie） | 200 / 400 | 给已有 mapping/<游戏名> |
| `GET /api/GameBanana-characters` | login（需会话 Cookie） | 200 / 400 | 获取某游戏的角色列表（角色名+分类网址） |
| `GET /api/GameBanana-search-games` | login（需会话 Cookie） | 200 / 400 | 按关键词搜香蕉网游戏，返回候选 id（设置页「搜索游戏」用） |
| `GET /api/GameBanana-game-info` | login（需会话 Cookie） | 200 / 400 / 404 | 按 GameBanana 游戏 id 取游戏信息（游戏名 + 根分类列表） |
| `GET /api/GameBanana-warehouses` | login（需会话 Cookie） | 200 / 400 | 取某游戏的香蕉网根分类（仓库）列表，并给每个分类附上本地 mapping |
| `GET /api/keyword-search` | login（需会话 Cookie） | 200 / 400 | 关键词搜索：归一关键词（中文/变体→英文）+ 自动补搜变体（短名/中文），逐页合并去重；归一后无结果时回退原词再搜一次 |
| `GET /api/role-mods` | login（需会话 Cookie） | 200 / 400 / 404 | 按角色分类抓取该角色**全部** mod（角色名→角色分类网址→catId→Index 接口翻页，最多 max 条） |
| `POST /api/search` | login（需会话 Cookie） | 200 / 400 | 解析日期范围后启动后台按时间搜索任务（三个时间字段 OR，1 页/秒） |
| `GET /api/search-status` | login（需会话 Cookie） | 200 | 读内存里当前搜索任务对象；从未启动或已清空时为 null |
| `POST /api/search/stop` | login（需会话 Cookie） | 200 | 停止正在跑的搜索任务：置 done、中断在途请求并落盘 |
| `GET /api/search/cache` | login（需会话 Cookie） | 200 | 读取 json/search_cache |
| `POST /api/search/clear` | login（需会话 Cookie） | 200 | 删除搜索缓存文件 json/search_cache |
| `POST /api/search/import` | login（需会话 Cookie） | 200 / 400 | 手动导入搜索记录：接受 JSONL（导出格式）、JSON 数组或 {results:[…]}；body 可为 {json:"<文本>"} / {records:[…]} / 直接文本 |
| `POST /api/search/save` | login（需会话 Cookie） | 200 | 把前端当前搜索结果**覆盖写入** search_cache |
| `GET /api/search/export` | login（需会话 Cookie） | 200 | 导出搜索缓存为 JSONL 附件：第一行 meta（{_:"meta",schema:2,kind:"search-records",可选 startDate/endDate/contentFilter/queryTime/count/updatedAt}），之后一行一条记录；缓存形状异常时整份放一行 |
| `POST /api/download` | login（需会话 Cookie） | 200 / 400 | 启动/追加下载任务：body |
| `POST /api/receive` | login（需会话 Cookie） | 200 / 400 | 油猴脚本专用接收口，与 /api/download 共用同一套启动逻辑：除 links 外还接受单 url 字符串、urls 数组或 text（按行拆分） |
| `POST /api/download-selected` | login（需会话 Cookie） | 200 / 400 | 「勾选下载」：body |
| `GET /api/task` | login（需会话 Cookie） | 200 | 读取当前任务**摘要**（不含 items/resultsMap/results/pendingMods；itemsIncluded 恒 false） |
| `GET /api/task/items` | login（需会话 Cookie） | 200 | 分页读取任务项+结果 |
| `GET /api/task/done` | login（需会话 Cookie） | 200 | 已完成项分页：与 /api/task/items 同一实现但 filter 固定为 done（忽略 query |
| `POST /api/task/pause` | login（需会话 Cookie） | 200 | 暂停当前任务（置 pause=true、status=paused 并立即落盘）；没有任务返回 ok:false+error（HTTP 仍 200） |
| `POST /api/task/resume` | login（需会话 Cookie） | 200 | 继续下载：**只对 status=paused 的任务生效**（其它状态/没有任务返回 ok:false+error，HTTP 200）——正向语义避免误放行；成功则置 running 并启动下载循环 |
| `POST /api/task/stop` | login（需会话 Cookie） | 200 | 终止当前任务：置 abort/stopped、清空 pendingMods/buildIndex/preparingItem，并删除任务存储（取消节流写盘防「复活」） |
| `POST /api/task/retry-failed` | login（需会话 Cookie） | 200 | 重试失败项（空 body=全量；传 url 或 path=只重试匹配项） |
| `POST /api/task/concurrency` | login（需会话 Cookie） | 200 | 设置下载并发：parseInt 后夹到 1 |
| `POST /api/task/restore-mode` | login（需会话 Cookie） | 200 | 设置「找回模式」开关：开启后不实际下载，只做归位/找回/生成 HTML；写入 config |
| `GET /api/task/restore-mode` | login（需会话 Cookie） | 200 | 读取找回模式当前值（config |
| `GET /api/task/export` | login（需会话 Cookie） | 200 / 500 | 导出当前任务/待解析 mod（含 pendingMods）为 <前缀>-tasks-v1 JSON：按 modId 去重，tasks 为 [{url,modId,name}]，可直接 POST /api/task/import 导回 |
| `POST /api/task/import` | login（需会话 Cookie） | 200 / 400 | 导入任务 JSON 并启动下载：body 可直接是任务 JSON（{tasks:[…]} / 数组）、{json:"<文本>"} 或 {taskJson:{…}}；提取其中带 http(s) url 或 modId 的条目，过滤有效链接后启动下载任务 |
| `POST /api/skip` | login（需会话 Cookie） | 200 | 跳过单条失败项：按 path 或 url 匹配（已成功/已跳过/正在下载的项不跳），把它标记为 skipped 写入结果表（下次重新发起下载仍可再下载） |
| `POST /api/skip-all-failed` | login（需会话 Cookie） | 200 | 一键清除所有失败项：把所有非活跃且非成功的项标记为 skipped（含 path 为空的 type=error 项） |
| `POST /api/scan-incomplete` | login（需会话 Cookie） | 200 / 500 | 扫描所有游戏下载根目录里的未完成 mod（有 description |
| `POST /api/scan-incomplete/download` | login（需会话 Cookie） | 200 / 400 / 500 | 把未完成扫描结果直接加入下载任务：body |
| `GET /api/hash-query` | login（需会话 Cookie） | 200 / 400 | 按 md5 反查 HTML 索引：本地表 → GameBanana 表 → HTML 名称表（含去后缀 stem） |
| `GET /api/hash-index-status` | login（需会话 Cookie） | 200 | 索引双表状态与上次重建结果（计数、耗时、按游戏三表大小、可选动作计数） |
| `POST /api/hash-rebuild` | login（需会话 Cookie） | 200 | **后台异步**重建哈希索引（立即返回 running:true，不等完成；进度轮询 /api/hash-index-status） |
| `GET /api/hash-index-search` | login（需会话 Cookie） | 200 | 在 GameBanana 索引表里按 mod 名/作者模糊搜索（按 modId 聚合），可限定游戏 |
| `GET /api/browse` | login（需会话 Cookie） | 200 / 400 / 403 | 本地目录浏览（设置页选下载路径）：只返回子目录名（过滤 @eaDir/#recycle/ |
| `GET /api/image` | login（需会话 Cookie） | 200 / 400 / 403 / 404 | 本地图片预览代理：按扩展名判类型（ |
| `GET /api/data/export` | login（需会话 Cookie） | 200 / 500 | 导出用户数据 zip（按源码里的 //userdata-manifest |
| `POST /api/data/import` | login（需会话 Cookie） | 200 / 400 | 导入用户数据备份 zip：body |
| `POST /api/merge-roles` | login（需会话 Cookie） | 200 / 400 | 按 mapping 合并角色重复目录：**默认 dryRun（只有 body |
| `POST /api/cleanup-empty-dirs` | login（需会话 Cookie） | 200 / 400 | 清空空壳目录（完全空或仅含 |
| `GET /api/auto-update/status` | login（需会话 Cookie） | 200 | 自动更新配置（脱敏，githubToken 不返回只给 hasGithubToken）与运行状态 |
| `POST /api/auto-update/config` | login（需会话 Cookie） | 200 | 写入自动更新独立配置（server/shared/update/auto-update-config |
| `POST /api/auto-update/check` | login（需会话 Cookie） | 200 / 400 | 手动触发一次 GitHub 更新检查：**仅 enabled=true 且 mode=github 支持**（否则 400）；发现新版本只记 lastCheck |
| `POST /api/auto-update/apply` | login（需会话 Cookie） | 200 / 400 | 应用已检测到的新版本：**仅 github 模式且 lastCheck |
| `POST /api/auto-update/restart` | login（需会话 Cookie） | 200 | 手动触发重启（不依赖文件变更检测）：计划 2 秒后重启，响应 message 固定提示 |

## POST /api/change-password

- 鉴权：`login`（login（需会话 Cookie））
- 说明：设置/修改访问密码（至少 4 位）。**已设密码时改密必须带正确的 oldPassword（否则 403）**；未设密码首次设置无需旧密码。成功后只写 scrypt 哈希+盐，不改动/不吊销现有会话。

**请求体**

| 请求体字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `password` | string | 是 | 新密码（至少 4 位） |
| `oldPassword` | string | 否 | 旧密码：已设过密码时必填，否则 403 |

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |

#### 400

- 类型：`object`
- 说明：密码少于 4 位

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `error` | string | 是 | 失败原因（中文文案） |

#### 403

- 类型：`object`
- 说明：已设密码但 oldPassword 不对：旧密码错误

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `error` | string | 是 | 失败原因（中文文案） |

---

## POST /api/login

- 鉴权：`public`（public（无需登录））
- 说明：登录。**未设密码时直接放行**（noPassword:true，仍签发会话）；已设密码则校验 scrypt 哈希，错误返回 401。**响应体同时回传 token 与 cookieName**（HttpOnly cookie 之外再给一份）：油猴脚本等拿不到 Set-Cookie 的调用方需手动把它拼进 Cookie 头。remember=true 用 sessionRememberHours（默认 720h），否则 sessionHours（默认 72h）。

**请求体**

| 请求体字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `password` | string | 否 | 访问密码（未设密码时忽略） |
| `remember` | boolean | 否 | 勾选「记住此设备」→ 用 sessionRememberHours |

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `token` | string | 是 | 会话 token（同值已写入 Set-Cookie） |
| `cookieName` | string | 是 | 会话 cookie 名（prefix helper cookieName('session') 生成） |
| `noPassword` | boolean | 否 | 仅未设密码分支出现：true（此时附 message） |
| `message` | string | 否 | 仅未设密码分支的提示文案 |

#### 401

- 类型：`object`
- 说明：密码错误

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `error` | string | 是 | 失败原因（中文文案） |

---

## POST /api/logout

- 鉴权：`public`（public（无需登录））
- 说明：登出：销毁当前 token 对应的会话并下发清空 Cookie 的 Set-Cookie。请求带不带有效会话都返回 ok:true。

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |

---

## GET /api/settings

- 鉴权：`login`（login（需会话 Cookie））
- 说明：读取脱敏后的站点配置：**不返回凭据类字段**（passwordHash/passwordSalt/GameBananaCookie 明文，以及任意嵌套对象里的凭据键如 autoUpdate.githubToken）——按键名（githubtoken/token/accesstoken/secret/password/passwordhash/passwordsalt/credential(s)/privatekey/apikey）递归剥离；只以 hasGameBananaCookie 表示是否已配置 Cookie；autoUpdate 块整体不下发（其对外视图走 /api/auto-update/status 的 hasGithubToken）。

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `settings` | → PublicSettings | 是 |  |

---

## POST /api/settings

- 鉴权：`login`（login（需会话 Cookie））
- 说明：保存站点配置（白名单字段；未出现的字段不动）。隐藏语义：① GameBananaCookie 为空串时跳过不覆盖（留空=不改）；② 非空 Cookie 必须含**非空 sess** 项（HttpOnly 登录票据），否则 400 并带 hasSess:false——防止普通脚本读到的残缺 Cookie 覆盖掉原本完整的凭证；③ 单独改 GameBananaUserAgent 时，若新 UA 与已存 UA 跨「桌面↔移动」类别且本次没同时提交 Cookie 则忽略该 UA（会话绑定 UA，跨类覆盖必失效）；④ downloadToggles 归一成 {files,images} 布尔；⑤ taskListRemoval 只认 group/file，非法值归 group。

**请求体**

| 请求体字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `GameBananaCookie` | string | 否 | 香蕉网 Cookie 整串（必须含 sess=...；空串跳过不改） |
| `GameBananaUserAgent` | string | 否 | 与 Cookie 匹配的登录浏览器 UA |
| `downloadConcurrency` | number | 否 | 下载并发数 |
| `sessionHours` | number | 否 | 普通会话时长（小时） |
| `sessionRememberHours` | number | 否 | 记住设备会话时长（小时） |
| `port` | number | 否 | 监听端口（写配置，重启后生效） |
| `defaultDownloadPath` | string | 否 | 默认下载位置 |
| `downloadToggles` | → DownloadToggles | 否 |  |
| `taskListRemoval` | "group" \| "file" | 否 | group / file |

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `settings` | → PublicSettings | 是 |  |

#### 400

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `error` | string | 是 | 拒绝原因（Cookie 不含 sess 等） |
| `hasSess` | boolean | 是 | 固定 false：提交的 Cookie 缺非空 sess 项 |

---

## GET /api/io

- 鉴权：`login`（login（需会话 Cookie））
- 说明：IO 监测快照：真实读写速率（/proc/self/io）+ 按来源标签/调用点归因。**不是实时流**：rate 需至少两个采样点才出现；enabled=false 表示当前环境读不到 /proc/self/io（非 Linux）。

**响应**

#### 200

- 类型：`object`
- 结构：→ `IoSnapshot`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `enabled` | boolean | 是 | 是否采到过 /proc/self/io（Linux 才有） |
| `intervalMs` | number | 是 | 采样间隔 ms |
| `uptimeMs` | number | 是 | 监测已启动时长 ms（未启动 0） |
| `byLabel` | array<→ IoLabelEntry> | 是 | 按标签累计读写字节（降序） |
| `bySite` | array<→ IoSiteEntry> | 是 | 按调用点归因表（降序） |
| `self` | object | 否 |  |
| `selfHuman` | object | 否 |  |
| `rate` | object | 否 |  |

---

## GET /api/status

- 鉴权：`public`（public（无需登录））
- 说明：公开状态：是否需要首次设密码 + 当前会话是否已登录。**needsAuth 只是『已设密码』**；登录态看 authed（服务端按 session 判定）。

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `needsSetup` | boolean | 是 | 尚未设置访问密码（true 时首次使用应先设置密码） |
| `needsAuth` | boolean | 是 | **只表示已设置访问密码**（!!passwordHash），不等于当前请求已登录（登录态看 authed） |
| `authed` | boolean | 是 | 当前请求是否已登录（服务端按会话判定）；needsAuth 只是已设密码，别拿它当登录态 |
| `port` | number | 是 | 实际监听端口（取自本次请求 socket.localPort；取不到回落配置 port） |
| `uptimeSec` | number | 是 | 进程已运行秒数 |
| `version` | string | 是 | 项目 package.json 的版本号；读不到时为空串 |

---

## POST /api/status

- 鉴权：`public`（public（无需登录））
- 说明：同 GET /api/status（框架 routePublic("*") 注册，任意方法返回同一状态）。

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `needsSetup` | boolean | 是 | 尚未设置访问密码（true 时首次使用应先设置密码） |
| `needsAuth` | boolean | 是 | **只表示已设置访问密码**（!!passwordHash），不等于当前请求已登录（登录态看 authed） |
| `authed` | boolean | 是 | 当前请求是否已登录（服务端按会话判定）；needsAuth 只是已设密码，别拿它当登录态 |
| `port` | number | 是 | 实际监听端口（取自本次请求 socket.localPort；取不到回落配置 port） |
| `uptimeSec` | number | 是 | 进程已运行秒数 |
| `version` | string | 是 | 项目 package.json 的版本号；读不到时为空串 |

---

## GET /api/GameBanana-login-status

- 鉴权：`login`（login（需会话 Cookie））
- 说明：检测当前保存的 GameBanana Cookie 是否已登录：用保存的 Cookie+UA 请求香蕉网 apiv13 Member/UiConfig（并读 Set-Cookie 里 rmc 的 Expires 算剩余天数），登录后再查 ProfilePage 取用户名。**会话绑定浏览器 UA**，UA 不匹配会判未登录；sess 是 HttpOnly，普通脚本拿不到。检测失败仍返回 200 且 ok:true/loggedIn:false（看 warnLevel/detail）。

**响应**

#### 200

- 类型：`object`
- 说明：GameBanana 登录态检测结果。**检测失败/网络异常仍返回 HTTP 200 + ok:true + loggedIn:false**（warnLevel=err，detail 含原因）；未配置 Cookie 时 configured=false,cookieSet=false。expiresAt/remainingDays/username/idRow/profileUrl 只在对应分支出现。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `configured` | boolean | 是 | 是否已配置非空 GameBananaCookie |
| `loggedIn` | boolean | 是 | 香蕉网 UiConfig._bIsLoggedIn 判定为已登录 |
| `cookieSet` | boolean | 是 | 当前生效的 Cookie 非空（与 configured 分支对应） |
| `username` | string | 否 | 已登录时的用户名（ProfilePage._sName；空串=查不到） |
| `idRow` | number | 否 | 已登录时的香蕉网用户 id |
| `profileUrl` | string | 否 | 已登录时的个人页 URL |
| `expiresAt` | number | 否 | rmc 的 Expires 时间戳 ms（无 rmc 或解析不到为 0） |
| `remainingDays` | number? | 否 | 距 rmc 到期的剩余天数（向上取整）；无到期信息为 null；已过期可能为负 |
| `warnLevel` | "ok" \| "warn" \| "expired" \| "err" | 是 | ok / warn（剩 ≤7 天）/ expired（已过期）/ err（未配置或检测失败） |
| `cred` | → CredInfo | 是 |  |
| `detail` | string | 是 | 人读说明 |

---

## GET /api/cred

- 鉴权：`login`（login（需会话 Cookie））
- 说明：明文回传当前 GameBananaCookie（读时经 cleanCookie 清洗）与保存的 UserAgent，供油猴脚本「注入登录态到浏览器」。**只给已登录的网页会话调用**，网页前端不使用。

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `cookie` | string | 是 | 清洗后的 Cookie 整串（明文） |
| `userAgent` | string | 是 | 保存的浏览器 UA |

---

## GET /api/games

- 鉴权：`login`（login（需会话 Cookie））
- 说明：读取 json/gamebanana.com.json 的游戏列表（键=英文游戏名，值含 id/cn/downloadPath）。

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `games` | object<string, → GameEntry> | 是 | 键=GameBanana 英文游戏名；空配置为 {} |

---

## POST /api/games

- 鉴权：`login`（login（需会话 Cookie））
- 说明：整体覆盖写回游戏列表。**body.games 必须是对象才写入；缺省/非对象时不报错而是原样回写当前列表（no-op）**。响应回读后的全量游戏列表。

**请求体**

| 请求体字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `games` | object<string, → GameEntry> | 否 | 要整体写入的游戏列表 |

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `games` | object<string, → GameEntry> | 是 | 键=GameBanana 英文游戏名；空配置为 {} |

---

## GET /api/mapping

- 鉴权：`login`（login（需会话 Cookie））
- 说明：读取所有游戏（gamebanana.com.json 的键）对应的 mapping/<游戏名>.json；**没有映射文件时该游戏值为 null**（代码内部默认映射并未展开到这里）。

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `mapping` | object<string, → MappingFile（可 null）> | 是 | 键=游戏名；mapping/<游戏名>.json 不存在时值为 null |

---

## POST /api/mapping/add-role

- 鉴权：`login`（login（需会话 Cookie））
- 说明：给已有 mapping/<游戏名>.json 手动添加/覆盖角色映射：roles[en]=zh，并更新 variants[zh]（数组规范：前置 zh、追加 en；旧字符串规范：直接写 en）。**没有该游戏映射文件时抛错→400**；只改映射文件，不触发下载。

**请求体**

| 请求体字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `game` | string | 是 | 游戏名（必须已有 mapping/<游戏>.json） |
| `en` | string | 是 | 英文名 |
| `zh` | string | 是 | 中文名 |

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `game` | string | 是 |  |
| `en` | string | 是 |  |
| `zh` | string | 是 |  |

#### 400

- 类型：`object`
- 说明：参数缺失或没有该游戏的映射文件

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `error` | string | 是 | 失败原因（中文文案） |

---

## GET /api/GameBanana-characters

- 鉴权：`login`（login（需会话 Cookie））
- 说明：获取某游戏的角色列表（角色名+分类网址）。默认读持久化角色缓存，refresh=1/true 强制重新抓取（此时 fromCache=false）。**未知游戏 400**。结果会并入本地 mapping.roles 里已有但香蕉网没返回的角色（url 为空串）。

**查询参数**

| 查询参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `game` | string | 是 | 游戏名（必填，需在游戏列表里） |
| `refresh` | string | 否 | 1/true = 强制刷新缓存 |

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `count` | number | 是 |  |
| `characters` | array<→ Character> | 是 |  |
| `fromCache` | boolean | 是 | false 表示本次是强制刷新结果 |

#### 400

- 类型：`object`
- 说明：missing game / unknown game / 抓取失败

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `error` | string | 是 | 失败原因（中文文案） |

---

## GET /api/GameBanana-search-games

- 鉴权：`login`（login（需会话 Cookie））
- 说明：按关键词搜香蕉网游戏，返回候选 id（设置页「搜索游戏」用）。只返回 id 与 name 都有的记录；**候选不含条目数**。perpage 默认 10，上限 30。q 缺失 400。

**查询参数**

| 查询参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `q` | string | 是 | 搜索词（必填） |
| `perpage` | string | 否 | 每页条数（数字字符串，默认 10，上限 30） |

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `count` | number | 是 |  |
| `candidates` | array<→ SearchCandidate> | 是 |  |

#### 400

- 类型：`object`
- 说明：missing q / 搜索失败

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `error` | string | 是 | 失败原因（中文文案） |

---

## GET /api/GameBanana-game-info

- 鉴权：`login`（login（需会话 Cookie））
- 说明：按 GameBanana 游戏 id 取游戏信息（游戏名 + 根分类列表）。id 非正整数 → 400；查到但无 name → 404。

**查询参数**

| 查询参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | string | 是 | GameBanana 游戏 id（正整数） |

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `info` | → GameInfo | 是 |  |

#### 400

- 类型：`object`
- 说明：无效 id / 抓取失败

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `error` | string | 是 | 失败原因（中文文案） |

#### 404

- 类型：`object`
- 说明：未找到该游戏

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `error` | string | 是 | 失败原因（中文文案） |

---

## GET /api/GameBanana-warehouses

- 鉴权：`login`（login（需会话 Cookie））
- 说明：取某游戏的香蕉网根分类（仓库）列表，并给每个分类附上本地 mapping.warehouses[小写分类名] 的映射值（无映射为 null）。响应里的 game 是香蕉网返回的游戏名；未知游戏 400。

**查询参数**

| 查询参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `game` | string | 是 | 游戏名（必填，需在游戏列表里） |

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `game` | string | 是 | 香蕉网返回的游戏名 |
| `warehouses` | array<→ Warehouse> | 是 |  |

#### 400

- 类型：`object`
- 说明：unknown game / 抓取失败

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `error` | string | 是 | 失败原因（中文文案） |

---

## GET /api/keyword-search

- 鉴权：`login`（login（需会话 Cookie））
- 说明：关键词搜索：归一关键词（中文/变体→英文）+ 自动补搜变体（短名/中文），逐页合并去重；归一后无结果时回退原词再搜一次。**normalized 只在原词与归一后不同才出现；variants 只在变体多于 1 个时出现**；pages=true 表示结果数达到 maxResults 上限（可能还有更多）。

**查询参数**

| 查询参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `q` | string | 是 | 关键词（必填） |
| `game` | string | 是 | 游戏名（必填） |
| `perpage` | string | 否 | 每页条数（默认 50，上限 100） |
| `max` | string | 否 | 最多返回条数（默认 100，上限 500） |

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `count` | number | 是 |  |
| `results` | array<→ ModListItem> | 是 |  |
| `pages` | boolean | 是 | 是否已达 maxResults 上限 |
| `normalized` | object | 否 |  |
| `variants` | array<string> | 否 | 参与合并搜索的变体列表（>1 个才出现） |

#### 400

- 类型：`object`
- 说明：missing q or game / unknown game id / 搜索失败

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `error` | string | 是 | 失败原因（中文文案） |

---

## GET /api/role-mods

- 鉴权：`login`（login（需会话 Cookie））
- 说明：按角色分类抓取该角色**全部** mod（角色名→角色分类网址→catId→Index 接口翻页，最多 max 条）。**拿不到分类网址时不回退关键词搜索**，返回 404 并带 hint 指引。响应结构可与关键词搜索共用（results 同形）。mode 恒为 category（即使 404 响应也带 mode）。

**查询参数**

| 查询参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `game` | string | 是 | 游戏名（必填） |
| `role` | string | 否 | 角色名（与 url 至少给一个） |
| `url` | string | 否 | 直接给分类网址（可替代 role） |
| `perpage` | string | 否 | 每页条数（默认 50，上限 50） |
| `page` | string | 否 | 起始页（默认 1） |
| `max` | string | 否 | 最多条数（默认 200，上限 500） |

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `count` | number | 是 |  |
| `results` | array<→ ModListItem> | 是 |  |
| `pages` | boolean | 是 | 最近一页是否还有下一页（达到 max 提前停止时也可能 true） |
| `mode` | "category" | 是 | 固定 category |
| `role` | string | 是 | 角色名 |
| `catId` | number | 是 | 分类 id |
| `catUrl` | string | 是 | 分类网址 |
| `total` | number | 是 | 该分类下总数 |

#### 400

- 类型：`object`
- 说明：missing game or role / unknown game / 抓取失败

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `error` | string | 是 | 失败原因（中文文案） |

#### 404

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `mode` | "category" | 是 | 固定 category |
| `role` | string | 是 | 角色名 |
| `error` | string | 是 | 该角色暂无香蕉网分类网址 |
| `hint` | string | 是 | 补全分类网址/改用关键词搜索的指引 |

---

## POST /api/search

- 鉴权：`login`（login（需会话 Cookie））
- 说明：解析日期范围后启动后台按时间搜索任务（三个时间字段 OR，1 页/秒）。**body.games 必须非空**；contentFilter 缺省 normal+nsfw；startDate/endDate 可缺省（起始默认 2000-01-01，结束默认今天）。任务立即返回，进度轮询 GET /api/search-status。已有 running 任务时内部抛错→400。

**请求体**

| 请求体字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `startDate` | string | 否 | 起始日期 YYYY-MM-DD |
| `endDate` | string | 否 | 结束日期 YYYY-MM-DD（>今天会被夹到今天；早于开始日会跟开始日一致） |
| `contentFilter` | array<string> | 否 |  |
| `games` | array<string> | 是 | 要搜索的游戏 |

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `started` | boolean | 是 | 固定 true |
| `task` | → SearchTask | 是 |  |

#### 400

- 类型：`object`
- 说明：日期格式无效 / 未指定要搜索的游戏 / 已有任务在执行

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `error` | string | 是 | 失败原因（中文文案） |

---

## GET /api/search-status

- 鉴权：`login`（login（需会话 Cookie））
- 说明：读内存里当前搜索任务对象；从未启动或已清空时为 null。

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `task` | → SearchTask（可 null） | 是 |  |

---

## POST /api/search/stop

- 鉴权：`login`（login（需会话 Cookie））
- 说明：停止正在跑的搜索任务：置 done、中断在途请求并落盘。没有任务或任务已结束也返回 ok:true（幂等）。

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |

---

## GET /api/search/cache

- 鉴权：`login`（login（需会话 Cookie））
- 说明：读取 json/search_cache.json 的缓存对象；文件不存在/损坏返回 null。

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `cache` | → SearchCache（可 null） | 是 |  |

---

## POST /api/search/clear

- 鉴权：`login`（login（需会话 Cookie））
- 说明：删除搜索缓存文件 json/search_cache.json（不删内存查询任务）。恒 ok:true。

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |

---

## POST /api/search/import

- 鉴权：`login`（login（需会话 Cookie））
- 说明：手动导入搜索记录：接受 JSONL（导出格式）、JSON 数组或 {results:[…]}；body 可为 {json:"<文本>"} / {records:[…]} / 直接文本。按 modId 合并进 search_cache.json（导入的覆盖原有，新 id 追加）。**隐藏语义**：无法识别出记录数组 → HTTP 400；能解析出数组但无有效记录（如空数组/全缺 modId）→ 仍是 200 但 ok:false+error。

**请求体**

请求体：对象 {json} / {records} 或直接上传的 JSON/JSONL 文本

| 请求体字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `json` | string | 否 | JSON/JSONL 文本 |
| `records` | array<object（开放）> | 否 | 记录数组 |

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | boolean | 是 | true=导入成功；false=没有有效记录（仍 200） |
| `added` | number | 否 | 新增条数 |
| `replaced` | number | 否 | 覆盖已有条数 |
| `total` | number | 否 | 合并后总条数 |
| `error` | string | 否 | 仅 ok:false 时出现 |

#### 400

- 类型：`object`
- 说明：找不到记录数组（格式不支持）

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `error` | string | 是 | 失败原因（中文文案） |

---

## POST /api/search/save

- 鉴权：`login`（login（需会话 Cookie））
- 说明：把前端当前搜索结果**覆盖写入** search_cache.json（结果项按 modId 规范化，无 modId 的丢弃；body.results 非数组按空处理）。返回有效规范化后的总数。

**请求体**

| 请求体字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `results` | array<object（开放）> | 否 | 当前搜索结果数组（缺 modId 的项被忽略） |

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `total` | number | 是 | 写入后的有效记录数 |

---

## GET /api/search/export

- 鉴权：`login`（login（需会话 Cookie））
- 说明：导出搜索缓存为 JSONL 附件：第一行 meta（{_:"meta",schema:2,kind:"search-records",可选 startDate/endDate/contentFilter/queryTime/count/updatedAt}），之后一行一条记录；缓存形状异常时整份放一行。Content-Type: application/x-ndjson; charset=utf-8；Content-Disposition: attachment; filename="<前缀>-search-records-YYYY-MM-DD.jsonl"。

**响应**

#### 200

- 类型：`ndjson`
- Content-Type：`application/x-ndjson; charset=utf-8`
- 说明：逐行 JSON：meta 行 + 记录行（或单行兜底缓存）

每行一个 JSON：

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `_` | string | 否 | meta 标记（仅首行） |
| `schema` | number | 否 | 2（仅首行） |
| `kind` | string | 否 | search-records（仅首行） |
| `startDate` | string | 否 |  |
| `endDate` | string | 否 |  |
| `contentFilter` | array<string> | 否 |  |
| `queryTime` | number | 否 |  |
| `count` | number | 否 |  |
| `updatedAt` | number | 否 |  |
| `modId` | string\|number | 否 |  |
| `name` | string | 否 |  |
| `author` | string | 否 |  |
| `game` | string | 否 |  |
| `profileUrl` | string | 否 |  |
| `dateAdded` | number | 否 |  |
| `dateModified` | number | 否 |  |
| `dateUpdated` | number | 否 |  |
| `isNsfw` | boolean | 否 |  |

---

## POST /api/download

- 鉴权：`login`（login（需会话 Cookie））
- 说明：启动/追加下载任务：body.links 过滤出有效链接（含 gamebanana.com 或纯数字 id）后走 startDownloadTask（相同 mod 去重；任务已 done/stopped 时先清空旧批次再追加；paused 时追加会自动恢复下载）。没有有效链接 400。响应 task 为**新任务摘要**。

**请求体**

| 请求体字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `links` | array<string> | 否 | 只保留含 gamebanana.com 或纯数字的字符串 |

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `started` | boolean | 是 | 固定 true |
| `task` | → TaskSummary | 是 |  |

#### 400

- 类型：`object`
- 说明：没有有效的链接

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `error` | string | 是 | 失败原因（中文文案） |

---

## POST /api/receive

- 鉴权：`login`（login（需会话 Cookie））
- 说明：油猴脚本专用接收口，与 /api/download 共用同一套启动逻辑：除 links 外还接受单 url 字符串、urls 数组或 text（按行拆分）。响应额外带 received=过滤后的有效链接数。无有效链接 400。

**请求体**

| 请求体字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `links` | array<string> | 否 |  |
| `url` | string | 否 | 单个 mod 链接 |
| `urls` | array<string> | 否 |  |
| `text` | string | 否 | 按行分隔的链接文本 |

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `started` | boolean | 是 | 固定 true |
| `task` | → TaskSummary | 是 |  |
| `received` | number | 是 | 本次接收的有效链接数 |

#### 400

- 类型：`object`
- 说明：没有有效的链接

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `error` | string | 是 | 失败原因（中文文案） |

---

## POST /api/download-selected

- 鉴权：`login`（login（需会话 Cookie））
- 说明：「勾选下载」：body.items 中每项提供 profileUrl 或 modId（modId 转字符串作 profileUrl 传给下载任务）；没有任何有效项 400。响应 task 为新任务摘要。

**请求体**

| 请求体字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `items` | array<object> | 否 | 勾选列表 |

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `started` | boolean | 是 | 固定 true |
| `task` | → TaskSummary | 是 |  |

#### 400

- 类型：`object`
- 说明：没有勾选要下载的 mod

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `error` | string | 是 | 失败原因（中文文案） |

---

## GET /api/task

- 鉴权：`login`（login（需会话 Cookie））
- 说明：读取当前任务**摘要**（不含 items/resultsMap/results/pendingMods；itemsIncluded 恒 false）。没有任务时 task=null。列表请用 /api/task/items 或 /api/task/done 分页拉。

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `task` | → TaskSummary（可 null） | 是 |  |

---

## GET /api/task/items

- 鉴权：`login`（login（需会话 Cookie））
- 说明：分页读取任务项+结果。filter：open（默认，仅未完成）/done/all/group（整组保留：同一 targetDir 还有未完成项时，该组已完成的项也一起返回——整组移除模式用）；offset 默认 0；limit 1..2000 默认 500。**无任务时提前返回 {items:[],total:0,offset:0,limit:0,filter:"open"}**（忽略请求的 filter/limit）。

**查询参数**

| 查询参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `filter` | string | 否 | open（默认）/done/all/group |
| `offset` | string | 否 | 跳过条数（默认 0） |
| `limit` | string | 否 | 本页条数（1..2000，默认 500） |

**响应**

#### 200

- 类型：`object`
- 结构：→ `TaskItemsResponse`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `items` | array<→ TaskItemEntry> | 是 |  |
| `total` | number | 是 | 筛选后的全量条数（不是本页条数） |
| `offset` | number | 是 | 请求的 offset（默认 0） |
| `limit` | number | 是 | 分页大小（任务存在时 1..2000 默认 500；任务为 null 时提前返回 0） |
| `filter` | "open" \| "done" \| "all" \| "group" | 是 | 实际采用的筛选：open/done/all/group（无任务时提前返回恒 open） |

---

## GET /api/task/done

- 鉴权：`login`（login（需会话 Cookie））
- 说明：已完成项分页：与 /api/task/items 同一实现但 filter 固定为 done（忽略 query.filter）；offset/limit 同上。无任务时同样提前返回 filter="open" 的空结果。

**查询参数**

| 查询参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `offset` | string | 否 | 跳过条数 |
| `limit` | string | 否 | 本页条数（1..2000，默认 500） |

**响应**

#### 200

- 类型：`object`
- 结构：→ `TaskItemsResponse`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `items` | array<→ TaskItemEntry> | 是 |  |
| `total` | number | 是 | 筛选后的全量条数（不是本页条数） |
| `offset` | number | 是 | 请求的 offset（默认 0） |
| `limit` | number | 是 | 分页大小（任务存在时 1..2000 默认 500；任务为 null 时提前返回 0） |
| `filter` | "open" \| "done" \| "all" \| "group" | 是 | 实际采用的筛选：open/done/all/group（无任务时提前返回恒 open） |

---

## POST /api/task/pause

- 鉴权：`login`（login（需会话 Cookie））
- 说明：暂停当前任务（置 pause=true、status=paused 并立即落盘）；没有任务返回 ok:false+error（HTTP 仍 200）。

**响应**

#### 200

- 类型：`object`
- 说明：成功 {ok:true}；没有任务 {ok:false,error:"没有任务"}（均 HTTP 200）

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | boolean | 是 |  |
| `error` | string | 否 | 失败原因（成功时不出现） |

---

## POST /api/task/resume

- 鉴权：`login`（login（需会话 Cookie））
- 说明：继续下载：**只对 status=paused 的任务生效**（其它状态/没有任务返回 ok:false+error，HTTP 200）——正向语义避免误放行；成功则置 running 并启动下载循环。

**响应**

#### 200

- 类型：`object`
- 说明：成功 {ok:true}；不可继续 {ok:false,error:"没有可继续的任务"}（均 HTTP 200）

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | boolean | 是 |  |
| `error` | string | 否 | 失败原因（成功时不出现） |

---

## POST /api/task/stop

- 鉴权：`login`（login（需会话 Cookie））
- 说明：终止当前任务：置 abort/stopped、清空 pendingMods/buildIndex/preparingItem，并删除任务存储（取消节流写盘防「复活」）。**不立即把任务对象置 null**——由下载循环收尾清理。没有任务返回 ok:false+error。

**响应**

#### 200

- 类型：`object`
- 说明：成功 {ok:true}；没有任务 {ok:false,error:"没有任务"}（均 HTTP 200）

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | boolean | 是 |  |
| `error` | string | 否 | 失败原因（成功时不出现） |

---

## POST /api/task/retry-failed

- 鉴权：`login`（login（需会话 Cookie））
- 说明：重试失败项（空 body=全量；传 url 或 path=只重试匹配项）。只重试「在下载列表且确实失败/卡住」的项：排除 type=error/skipped、正在下载、已成功/已跳过；**任务 paused 不算已结束**（未结束任务里无结果的项不重试）；type=error 项会重新放回 pendingMods 重新解析；全量重试跳过 GameBananaUnavailable 项；有重试时任务转 running 并重新启动下载循环。

**请求体**

| 请求体字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `path` | string | 否 | 单项重试：目标文件路径 |
| `url` | string | 否 | 单项重试：mod/文件 URL |

**响应**

#### 200

- 类型：`object`
- 说明：成功 {ok:true,retried,message}；无任务 {ok:false,error:"无下载任务"}（均 HTTP 200）

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | boolean | 是 |  |
| `error` | string | 否 | 失败原因（成功时不出现） |
| `retried` | number | 否 | 重新入队的项数 |
| `message` | string | 否 | 结果文案（成功分支） |

---

## POST /api/task/concurrency

- 鉴权：`login`（login（需会话 Cookie））
- 说明：设置下载并发：parseInt 后夹到 1..32（非法或 <1 归 1），同时写回当前任务与 config.downloadConcurrency。响应 concurrency 是**归一后**的实际值。

**请求体**

| 请求体字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `concurrency` | number\|string | 否 | 期望并发（数字或数字字符串） |

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `concurrency` | number | 是 | 归一后实际并发 1..32 |

---

## POST /api/task/restore-mode

- 鉴权：`login`（login（需会话 Cookie））
- 说明：设置「找回模式」开关：开启后不实际下载，只做归位/找回/生成 HTML；写入 config.restoreOnly 并返回生效值。

**请求体**

| 请求体字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `enabled` | boolean | 否 | true=开启找回模式 |

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `restoreOnly` | boolean | 是 | 写入后的生效值 |

---

## GET /api/task/restore-mode

- 鉴权：`login`（login（需会话 Cookie））
- 说明：读取找回模式当前值（config.restoreOnly）。

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `restoreOnly` | boolean | 是 |  |

---

## GET /api/task/export

- 鉴权：`login`（login（需会话 Cookie））
- 说明：导出当前任务/待解析 mod（含 pendingMods）为 <前缀>-tasks-v1 JSON：按 modId 去重，tasks 为 [{url,modId,name}]，可直接 POST /api/task/import 导回。无任务时导出空 tasks（count 0）。

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `taskJson` | → ExportTaskJson | 是 |  |

#### 500

- 类型：`object`
- 说明：导出异常

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `error` | string | 是 | 失败原因（中文文案） |

---

## POST /api/task/import

- 鉴权：`login`（login（需会话 Cookie））
- 说明：导入任务 JSON 并启动下载：body 可直接是任务 JSON（{tasks:[…]} / 数组）、{json:"<文本>"} 或 {taskJson:{…}}；提取其中带 http(s) url 或 modId 的条目，过滤有效链接后启动下载任务。解析失败或无有效链接 → 400。

**请求体**

请求体：任务 JSON 本身，或 {json: 文本} / {taskJson: 对象}

请求体允许额外字段（契约 `additionalProperties: true`）。

| 请求体字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `json` | string | 否 | 任务 JSON 文本 |
| `taskJson` | object（开放） | 否 | 任务 JSON 对象 |

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `imported` | number | 是 | 导入的有效链接数 |
| `started` | boolean | 是 | 固定 true |
| `task` | → TaskSummary | 是 |  |

#### 400

- 类型：`object`
- 说明：任务 json 解析失败 / 没有有效链接

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `error` | string | 是 | 失败原因（中文文案） |

---

## POST /api/skip

- 鉴权：`login`（login（需会话 Cookie））
- 说明：跳过单条失败项：按 path 或 url 匹配（已成功/已跳过/正在下载的项不跳），把它标记为 skipped 写入结果表（下次重新发起下载仍可再下载）。无匹配也 ok:true 且 skipped:0；强 port 匹配 url 可用于无 path 的错误项。没有任务返回 ok:false+error。

**请求体**

| 请求体字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `path` | string | 否 | 目标文件路径 |
| `url` | string | 否 | mod/文件 URL |

**响应**

#### 200

- 类型：`object`
- 说明：成功 {ok:true,skipped,message}；无任务 {ok:false,error:"无下载任务"}（均 HTTP 200）

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | boolean | 是 |  |
| `error` | string | 否 | 失败原因（成功时不出现） |
| `skipped` | number | 否 | 被标记跳过的项数 |
| `message` | string | 否 | 结果文案 |

---

## POST /api/skip-all-failed

- 鉴权：`login`（login（需会话 Cookie））
- 说明：一键清除所有失败项：把所有非活跃且非成功的项标记为 skipped（含 path 为空的 type=error 项）。没有任务返回 ok:false+error。

**响应**

#### 200

- 类型：`object`
- 说明：成功 {ok:true,skipped,message}；无任务 {ok:false,error:"无下载任务"}（均 HTTP 200）

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | boolean | 是 |  |
| `error` | string | 否 | 失败原因（成功时不出现） |
| `skipped` | number | 否 | 被清除的失败项数 |
| `message` | string | 否 | 结果文案 |

---

## POST /api/scan-incomplete

- 鉴权：`login`（login（需会话 Cookie））
- 说明：扫描所有游戏下载根目录里的未完成 mod（有 description.html 且存在 .part 残留或 HTML 记录的文件本地缺失），整理成任务 json（含 modDir/partFiles/missingFiles）。links 可直接 POST /api/scan-incomplete/download。

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `count` | number | 是 | 命中的未完成 mod 数 |
| `links` | array<string> | 是 |  |
| `taskJson` | → ScanTaskJson | 是 |  |

#### 500

- 类型：`object`
- 说明：扫描异常

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `error` | string | 是 | 失败原因（中文文案） |

---

## POST /api/scan-incomplete/download

- 鉴权：`login`（login（需会话 Cookie））
- 说明：把未完成扫描结果直接加入下载任务：body.links 过滤有效链接（含 gamebanana.com 或纯数字）后启动下载任务；没有有效链接 400。

**请求体**

| 请求体字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `links` | array<string> | 是 |  |

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `started` | boolean | 是 | 固定 true |
| `count` | number | 是 | 有效链接数 |
| `task` | → TaskSummary | 是 |  |

#### 400

- 类型：`object`
- 说明：没有有效的链接

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `error` | string | 是 | 失败原因（中文文案） |

#### 500

- 类型：`object`
- 说明：启动异常

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `error` | string | 是 | 失败原因（中文文案） |

---

## GET /api/hash-query

- 鉴权：`login`（login（需会话 Cookie））
- 说明：按 md5 反查 HTML 索引：本地表 → GameBanana 表 → HTML 名称表（含去后缀 stem）。**source 决定含义**：local 有实际落盘 modDir，GameBanana 只是线上记录，html 是 HTML 索引里的文件名匹配。缺 hash 参数 400。

**查询参数**

| 查询参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `hash` | string | 是 | 要查的 md5/文件名（必填） |

**响应**

#### 200

- 类型：`object`
- 说明：未命中：{ok:true,found:false,hash}；命中：在未命中基础上带 source/mod/file/modDir（见远端描述）。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `found` | boolean | 是 | 是否命中 |
| `hash` | string | 是 | 查询的 hash（小写） |
| `source` | "local" \| "GameBanana" \| "html" | 否 | 命中来源：local / GameBanana / html（仅 found=true） |
| `mod` | → HashHitMod | 否 | 命中时出现 |
| `file` | → HashHitFile | 否 | 命中时出现 |
| `modDir` | string | 否 | 命中时出现；仅 local 非空 |

#### 400

- 类型：`object`
- 说明：缺 hash 参数

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `error` | string | 是 | 失败原因（中文文案） |

---

## GET /api/hash-index-status

- 鉴权：`login`（login（需会话 Cookie））
- 说明：索引双表状态与上次重建结果（计数、耗时、按游戏三表大小、可选动作计数）。未跑过/未加载时计数为 0。

**响应**

#### 200

- 类型：`object`
- 结构：→ `HashIndexStatus`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `running` | boolean | 是 | 是否正在重建 |
| `lastAt` | number | 是 | 上次重建完成时间戳 ms（未跑过 0） |
| `lastMs` | number | 是 | 上次重建耗时 ms |
| `error` | string | 是 | 上次重建错误（无则空串） |
| `htmlRewritten` | number | 是 | 上次带 html 选项重建时重写的 description.html 数（没跑过 0） |
| `htmlFailed` | number | 是 | 上次重写 HTML 失败数 |
| `md5Filled` | number | 是 | 上次带 md5 选项重建时补算的图片 md5 数 |
| `GameBanana` | number | 是 | GameBanana 表条数 |
| `local` | number | 是 | 本地表条数 |
| `name` | number | 是 | 名称表条数 |
| `games` | object<string, → HashGameCounts> | 是 | 按游戏的三表大小 |
| `total` | number | 是 | GameBanana + local 表总条数 |
| `compacted` | number | 否 | 存储压缩次数（运行中可能累积出现） |

---

## POST /api/hash-rebuild

- 鉴权：`login`（login（需会话 Cookie））
- 说明：**后台异步**重建哈希索引（立即返回 running:true，不等完成；进度轮询 /api/hash-index-status）。body.game 可只重建该游戏（不传/空=全部）；html=true 顺带重写存量 description.html；md5=true 顺带补算图片内容 md5（重活）；resume=true 复用重写进度文件。重建单飞，正在重建时内部会忽略/返回。

**请求体**

| 请求体字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `game` | string | 否 | 只重建该游戏（空=全部） |
| `html` | boolean | 否 | 顺带重写 description.html |
| `md5` | boolean | 否 | 顺带补算图片 md5（重活） |
| `resume` | boolean | 否 | 复用重写进度文件 |

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `running` | true | 是 | 固定 true：已调度后台重建 |
| `game` | string | 是 | 生效游戏名；未指定时为字符串 all |
| `html` | boolean | 是 |  |
| `md5` | boolean | 是 |  |

---

## GET /api/hash-index-search

- 鉴权：`login`（login（需会话 Cookie））
- 说明：在 GameBanana 索引表里按 mod 名/作者模糊搜索（按 modId 聚合），可限定游戏。**q 少于 2 个字符不搜索**，返回 200 {ok:true,results:[],hint}（没有 count 字段）。hasLocal 表示该 mod 任一文件 hash 命中本地表。

**查询参数**

| 查询参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `q` | string | 是 | 关键词（>=2 字符才搜索） |
| `game` | string | 否 | 限定游戏名（可选） |

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `results` | array<→ HashSearchResult> | 是 |  |
| `count` | number | 否 | 命中条数（正常搜索分支才出现） |
| `hint` | string | 否 | 提示「关键词至少 2 个字符」（短词分支才出现） |

---

## GET /api/browse

- 鉴权：`login`（login（需会话 Cookie））
- 说明：本地目录浏览（设置页选下载路径）：只返回子目录名（过滤 @eaDir/#recycle/.git 及黑名单内的目录），不返回文件。**黑名单是系统关键目录**（/etc /proc /sys /dev /var /boot /root /run /sbin /bin /lib /lib64 /usr、macOS 系统目录、Windows 各盘系统目录）——命中 403；默认 path=/；相对路径也按 / 处理；不存在或非目录 400。parent 在根目录时为 null。

**查询参数**

| 查询参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `path` | string | 否 | 要浏览的绝对目录（缺省或非绝对路径按 /） |

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `path` | string | 是 | 实际浏览的绝对目录 |
| `parent` | string? | 是 |  |
| `dirs` | array<string> | 是 |  |

#### 400

- 类型：`object`
- 说明：目录不存在或不是目录

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `error` | string | 是 | 失败原因（中文文案） |

#### 403

- 类型：`object`
- 说明：命中系统目录黑名单

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `error` | string | 是 | 失败原因（中文文案） |

---

## GET /api/image

- 鉴权：`login`（login（需会话 Cookie））
- 说明：本地图片预览代理：按扩展名判类型（.jpg/.jpeg/.png/.gif/.webp），命中则 200 二进制流（Cache-Control: public, max-age=3600）；非图片扩展 403；命中系统目录黑名单 403；文件不存在 404；缺 path 或非字符串 400。**错误分支返回纯文本（非 JSON）**。

**查询参数**

| 查询参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `path` | string | 是 | 本地图片绝对路径（必填） |

**响应**

#### 200

- 类型：`binary`
- Content-Type：`image/*`
- 说明：图片二进制（Content-Type 按扩展名给出：image/jpeg、image/png、image/gif、image/webp）

#### 400

- 类型：`text`
- 说明：纯文本 bad request（缺 path 或非字符串）

#### 403

- 类型：`text`
- 说明：纯文本 not an image / forbidden

#### 404

- 类型：`text`
- 说明：纯文本 not found

---

## GET /api/data/export

- 鉴权：`login`（login（需会话 Cookie））
- 说明：导出用户数据 zip（按源码里的 //userdata-manifest.json 注释扫描出的白名单：profile 配置/mapping/json 等用户数据，不含代码）。Content-Type: application/zip；Content-Disposition 附件名 <前缀>-userdata-YYYY-MM-DD.zip。打包失败（缺 zip 工具等）→ 500。

**响应**

#### 200

- 类型：`binary`
- Content-Type：`application/zip`
- 说明：用户数据 zip 二进制

#### 500

- 类型：`object`
- 说明：备份失败: <原因>

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `error` | string | 是 | 失败原因（中文文案） |

---

## POST /api/data/import

- 鉴权：`login`（login（需会话 Cookie））
- 说明：导入用户数据备份 zip：body.data（或别名 body.zip）为 base64 编码 zip；落临时文件→异步解压→按本地清单白名单校验（未声明的文件/目录一律 skipped，不写）→写回并返回 restored/skipped。缺 data/zip 或 base64 解码失败/导入失败 → 400。

**请求体**

| 请求体字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `data` | string | 否 | base64 编码的 zip（与 zip 二选一） |
| `zip` | string | 否 | data 的别名 |

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `restored` | array<string> | 是 |  |
| `skipped` | array<string> | 是 |  |

#### 400

- 类型：`object`
- 说明：缺少 zip 数据 / 解码失败 / 导入失败

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `error` | string | 是 | 失败原因（中文文案） |

---

## POST /api/merge-roles

- 鉴权：`login`（login（需会话 Cookie））
- 说明：按 mapping 合并角色重复目录：**默认 dryRun（只有 body.dryRun === false 才真正执行）**，先返回重复组预览（groups 是重复组数）；执行时把英文/变体目录里的文件移入「英文 – 中文」规范目录（重名跳过，空源目录移入游戏根/.trash 并保留相对层级）。游戏不存在/未配置下载路径 400。

**请求体**

| 请求体字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `game` | string | 是 | 游戏名（必填） |
| `dryRun` | boolean | 否 | 默认 true 仅预览；只有显式 false 才执行 |

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `dryRun` | boolean | 是 | 本次实际是否预览 |
| `game` | string | 是 |  |
| `root` | string | 是 | 游戏下载根目录 |
| `groups` | number | 是 | 重复角色组数 |
| `merged` | array<→ MergeItem> | 是 | 合并条目（dryRun 预览或实际执行） |
| `skipped` | array<→ MergeItem> | 是 | 跳过/失败条目 |
| `trashed` | array<string> | 是 | 实际移入 .trash 的回收站路径 |

#### 400

- 类型：`object`
- 说明：游戏未配置下载路径 / 合并异常

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `error` | string | 是 | 失败原因（中文文案） |

---

## POST /api/cleanup-empty-dirs

- 鉴权：`login`（login（需会话 Cookie））
- 说明：清空空壳目录（完全空或仅含 .html/.htm）：**默认 dryRun（只有 body.dryRun === false 才真正执行）**；执行时先复核仍为空壳，再整体 rename 进游戏根/.trash 并保留相对 root 层级（不直接删，可恢复）。游戏未配置下载路径 400。

**请求体**

| 请求体字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `game` | string | 是 | 游戏名（必填） |
| `dryRun` | boolean | 否 | 默认 true 仅预览；只有显式 false 才执行 |

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `dryRun` | boolean | 是 |  |
| `game` | string | 是 |  |
| `root` | string | 是 |  |
| `count` | number | 是 | 扫描到的空壳目录总数 |
| `cleared` | array<→ CleanupCleared> | 是 | 预览或实际清理的目录 |
| `skipped` | array<→ CleanupSkipped> | 是 | 执行时已非空壳等被跳过项 |

#### 400

- 类型：`object`
- 说明：游戏未配置下载路径 / 清理异常

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `error` | string | 是 | 失败原因（中文文案） |

---

## GET /api/auto-update/status

- 鉴权：`login`（login（需会话 Cookie））
- 说明：自动更新配置（脱敏，githubToken 不返回只给 hasGithubToken）与运行状态。status.enabled 表示当前真的有监控在跑；mode=none 表示未启用。lastCheck 可能为 null。

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `config` | → AutoUpdateConfig | 是 |  |
| `status` | → AutoUpdateStatus | 是 |  |

---

## POST /api/auto-update/config

- 鉴权：`login`（login（需会话 Cookie））
- 说明：写入自动更新独立配置（server/shared/update/auto-update-config.json）并重启监控。**只认 enabled/mode/interval 三个字段**；githubRepo/githubBranch/githubToken 从已有配置继承，前端提交也不覆盖。interval 缺省沿用旧值或 3600；mode 缺省沿用旧值或 watch。响应 autoUpdate 为脱敏后的新配置。

**请求体**

| 请求体字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `enabled` | boolean | 否 |  |
| `mode` | string | 否 | watch / git / github |
| `interval` | number\|string | 否 | 检查间隔秒（数字/数字字符串） |

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `autoUpdate` | → AutoUpdateConfig | 是 |  |

---

## POST /api/auto-update/check

- 鉴权：`login`（login（需会话 Cookie））
- 说明：手动触发一次 GitHub 更新检查：**仅 enabled=true 且 mode=github 支持**（否则 400）；发现新版本只记 lastCheck.result=available（带 latestSha），不下载不应用。返回 {check: lastCheck\| null}。

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `check` | → LastCheck（可 null） | 是 |  |

#### 400

- 类型：`object`
- 说明：仅 github 模式支持手动检查

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `error` | string | 是 | 失败原因（中文文案） |

---

## POST /api/auto-update/apply

- 鉴权：`login`（login（需会话 Cookie））
- 说明：应用已检测到的新版本：**仅 github 模式且 lastCheck.result==="available" 且有 latestSha** 才执行（否则 400，不擅自重新检测）。updated 时 2 秒后自动重启。返回 {check: lastCheck\|null}。

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `check` | → LastCheck（可 null） | 是 |  |

#### 400

- 类型：`object`
- 说明：仅 github 模式支持手动更新 / 没有已检测到的新版本（请先检查）

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | false | 是 |  |
| `error` | string | 是 | 失败原因（中文文案） |

---

## POST /api/auto-update/restart

- 鉴权：`login`（login（需会话 Cookie））
- 说明：手动触发重启（不依赖文件变更检测）：计划 2 秒后重启，响应 message 固定提示。

**响应**

#### 200

- 类型：`object`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `message` | string | 是 | 「2 秒后重启」 |

---

## 共享结构（$defs）

### CredInfo

GameBananaCookie 的元数据（只回统计量，绝不回传 Cookie 明文）：cookieChars 字符数（原始整串 trim 后长度）、cookieItems 以分号切出的项数、hasSess 是否含 sess= 项、hasRmc 是否含 rmc= 项。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `cookieChars` | number | 是 | Cookie 整串字符数（不是单个值长度） |
| `cookieItems` | number | 是 | 分号切分后的 Cookie 项数 |
| `hasSess` | boolean | 是 | 是否含 sess= 项（sess 才是登录票据；rmc 只是记住设备） |
| `hasRmc` | boolean | 是 | 是否含 rmc= 项（记住设备标记） |

### DownloadToggles

下载内容开关：只认 files/images 两个布尔；缺省或非 false 视为 true（旧 config 缺字段时行为不变：全下）。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `files` | boolean | 是 | 是否下载压缩包/文件（false 才关闭） |
| `images` | boolean | 是 | 是否下载预览图与 gif（false 才关闭） |

### PublicSettings

脱敏后的站点配置（GET/POST /api/settings 的 settings 字段）。**不含凭据类字段**（passwordHash/passwordSalt/GameBananaCookie 明文，以及嵌套对象里的凭据键）；hasGameBananaCookie 只表示是否已配置 Cookie 明文；不含 autoUpdate 块。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `port` | number | 是 | HTTP 监听端口（配置文件里的值；实际生效端口以启动参数/请求 socket 为准） |
| `GameBananaUserAgent` | string | 是 | 与 GameBananaCookie 成对保存的浏览器 UA；GameBanana 会话绑定登录浏览器 UA，改 UA 会让现有 Cookie 失效 |
| `sessionHours` | number | 是 | 不勾选「记住此设备」时的会话时长（小时，默认 72） |
| `sessionRememberHours` | number | 是 | 勾选「记住此设备」时的会话时长（小时，默认 720 = 30 天） |
| `downloadConcurrency` | number | 是 | 下载并发数（1..32，默认 4） |
| `restoreOnly` | boolean | 是 | 找回模式：不实际下载，只归位/找回/生成 HTML |
| `autoOrganize` | boolean | 是 | 自动整理开关（把外部文件移出；默认 false） |
| `defaultDownloadPath` | string | 是 | 默认下载位置：未配置 downloadPath 的游戏落到 <默认位置>/<游戏名>；空串=未设置 |
| `downloadToggles` | → DownloadToggles | 是 |  |
| `taskListRemoval` | "group" \| "file" | 是 | 进度列表移除方式：group=该 mod 整组完成后才一起移除（默认）；file=每个文件完成即移除 |
| `hasGameBananaCookie` | boolean | 是 | 是否已保存非空 GameBananaCookie（只回布尔，不回明文） |

### GameEntry

json/gamebanana.com.json 里单个游戏的配置（键是 GameBanana 英文游戏名）：id=GameBanana 游戏 id、cn=中文显示名、downloadPath=该游戏下载根目录。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | number | 是 | GameBanana 游戏 id（用于官方 apiv11/13 接口；不是本机序号） |
| `cn` | string | 是 | 中文显示名（设置页下拉显示为「中文名（英文名）」） |
| `downloadPath` | string | 是 | 该游戏下载根目录（空串表示未配置，走 defaultDownloadPath 回退） |

### MappingFile

mapping/<游戏名>.json 的内容：warehouses=香蕉网根分类到本地仓库目录的映射；roles=英文角色名→中文名；variants=中文名→变体数组（旧格式可能是单个英文字符串）。用户可手工增删键，当前已知键如下。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `warehouses` | object<string, string> | 否 | 根分类名（小写）→ 本地目录/子目录映射 |
| `roles` | object<string, string> | 否 | 英文角色名 → 中文名 |
| `variants` | object<string, string\|array> | 否 | 中文名 → 搜索/文件夹合并用的别名集合 |

### ModListItem

搜索结果里的单项（keyword-search / role-mods / search 任务共用）。**dateAdded/dateModified/dateUpdated 恒为 0 占位**，真实日期不在这里返回；modId 来自 GameBanana _idRow（数字）。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `modId` | number | 是 | GameBanana mod id |
| `name` | string | 是 | mod 标题 |
| `author` | string | 是 | 作者名（可能空串） |
| `profileUrl` | string | 是 | mod 页面 URL |
| `game` | string | 是 | 所属游戏名（请求里传的游戏名） |
| `isNsfw` | boolean | 是 | 是否 NSFW |
| `dateAdded` | number | 是 | 占位恒 0 |
| `dateModified` | number | 是 | 占位恒 0 |
| `dateUpdated` | number | 是 | 占位恒 0 |

### SearchRecord

search_cache.json 里的一条搜索记录（导入/保存经规范化后 modId 为字符串；直接落盘搜索任务结果时可能保留 GameBanana 数字 id）。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `modId` | string\|number | 是 | mod id（规范化后是字符串） |
| `name` | string | 是 |  |
| `author` | string | 是 |  |
| `game` | string | 是 |  |
| `profileUrl` | string | 是 |  |
| `dateAdded` | number | 是 |  |
| `dateModified` | number | 是 |  |
| `dateUpdated` | number | 是 |  |
| `isNsfw` | boolean | 是 |  |

### SearchCache

json/search_cache.json 的缓存对象。importedAt 只在手动导入后出现；count/updatedAt 视写入路径可选。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `results` | array<→ SearchRecord> | 是 | 搜索记录数组 |
| `startDate` | string | 是 | 搜索起始日期 YYYY-MM-DD（可能空串） |
| `endDate` | string | 是 | 搜索结束日期 YYYY-MM-DD（可能空串） |
| `contentFilter` | array<string> | 是 | 内容过滤：normal / nsfw 的数组 |
| `queryTime` | number | 是 | 时间戳 ms |
| `importedAt` | number | 否 | 最近一次手动导入的时间戳 ms（导入后才有） |
| `count` | number | 否 | 导出/元信息里可选的条数 |
| `updatedAt` | number | 否 | 更新时间戳 ms（可选） |

### SearchTask

按时间搜索的后台任务对象（内存态；GET /api/search-status 返回）。status=running 时前端轮询；results 里 modId 来自 GameBanana 数字 id。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `status` | "running" \| "done" \| "error" | 是 | running / done / error |
| `games` | array<string> | 是 | 要搜索的游戏名列表（缺 gameId 的会被跳过） |
| `gameIndex` | number | 是 | 当前处理到第几个游戏 |
| `gameId` | number | 是 | 当前游戏的 GameBanana id（0=未定位） |
| `page` | number | 是 | 当前游戏翻到第几页（1 起） |
| `startDate` | string | 是 | 解析后的起始日期 YYYY-MM-DD |
| `endDate` | string | 是 | 解析后的结束日期 YYYY-MM-DD |
| `contentFilter` | array<string> | 是 | 内容过滤 normal/nsfw |
| `startTs` | number | 是 | 起始时间戳（秒） |
| `endTs` | number | 是 | 结束时间戳（秒，次日 0 点） |
| `results` | array<→ ModListItem> | 是 | 已命中的记录 |
| `skippedGames` | array<string> | 是 | 找不到 gameId 被跳过的游戏名 |
| `message` | string | 是 | 进度/结果文案 |
| `startedAt` | number | 是 | 开始时间戳 ms |
| `updatedAt` | number | 是 | 更新时间戳 ms |
| `abortCtl` | object（开放）? | 否 | 运行中用于中断在途请求的 AbortController（JSON 序列化后通常为空对象；非契约消费字段） |

### ActiveItem

正在下载的活跃项（任务摘要 activeItems/currentItem 的元素）。received/total 是当前文件已收/总字节，speed 由后端按 0.5s 窗口估算。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `key` | string | 是 | 去重键（path \|\| url \|\| idxN） |
| `idx` | number | 是 | 在 task.items 里的下标 |
| `name` | string | 是 | 显示名（displayName \|\| path \|\| url） |
| `modName` | string | 是 | 所属 mod 名 |
| `type` | string | 否 | 条目类型（image/file/error/skipped） |
| `received` | number | 是 | 已接收字节 |
| `total` | number | 是 | 总字节（未知时为 0） |
| `speed` | number | 否 | 瞬时速度（字节/秒，至少采样一次后才出现） |
| `_spT` | number | 否 | 内部：上次速度采样时间戳 ms |
| `_spLast` | number | 否 | 内部：上次采样时的 received |

### TaskSummary

任务摘要（GET /api/task 的 task、启动/导入接口返回的 task）。**不含** items/resultsMap/results/pendingMods（列表请用 /api/task/items 或 /api/task/done 分页拉），itemsIncluded 恒 false。计数来自 resultsMap：okCount=ok:true 且未 skipped；skippedCount=skipped；failCount=ok:false 且非 GameBananaUnavailable；GameBananaUnavailableCount=源站 CDN 不可用的失败（单列、不计入 failCount）。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `status` | "preparing" \| "running" \| "paused" \| "done" \| "stopped" | 是 | 任务状态：preparing/running/paused/done/stopped |
| `buildIndex` | number | 是 | 已处理（解析+构建）的 pendingMods 数 |
| `currentIndex` | number | 是 | 旧兼容字段（当前处理下标） |
| `doneCount` | number | 是 | resultsMap 里的原始条数（含跳过；不一定等于 okCount） |
| `currentItem` | → ActiveItem（可 null） | 是 |  |
| `activeItems` | array<→ ActiveItem> | 是 | 正在下载的活跃项 |
| `preparingItem` | object? | 是 |  |
| `concurrency` | number | 是 | 当前并发数 |
| `message` | string | 是 | 当前状态文案 |
| `startedAt` | number | 是 | 任务开始时间戳 ms |
| `updatedAt` | number | 是 | 最近更新时间戳 ms |
| `abort` | boolean | 是 | 已请求终止 |
| `pause` | boolean | 是 | 已请求暂停 |
| `totalSpeed` | number | 是 | 所有活跃项 speed 之和（字节/秒） |
| `itemsTotal` | number | 是 | 已构建的下载项总数（task.items.length） |
| `okCount` | number | 是 | 成功项数（不含 skipped） |
| `skippedCount` | number | 是 | 跳过项数 |
| `failCount` | number | 是 | 失败项数（不含 GameBanana 侧不可用） |
| `GameBananaUnavailableCount` | number | 是 | GameBanana 侧 CDN 不可用的失败项数 |
| `pendingModsCount` | number | 是 | 待解析的 mod 数 |
| `itemsIncluded` | false | 是 | 固定 false —— 摘要不带 items |
| `doneAt` | number | 否 | 完成时间戳 ms（写盘后可能出现） |
| `error` | string | 否 | 任务级错误信息（出现时才有） |
| `waitingAppend` | boolean | 否 | 内部：生产者等待追加（运行态可能出现） |

### TaskItem

任务下载项（task.items 元素）。image=预览图/gif，file=压缩包，skipped=已跳过（不可达图床 gif / 去重跳过 / 无根目录），error=mod 解析失败（无 path）。_hash/_size/_skip 为后端内部字段，会随任务 JSON 一起序列化。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `type` | "image" \| "file" \| "skipped" \| "error" | 是 | image / file / skipped / error |
| `url` | string | 否 | 源文件 URL（error 项可能是 mod 页 URL 或空串） |
| `path` | string | 否 | 目标文件绝对路径（error/skipped 可能为空串） |
| `displayName` | string | 否 | 显示名 |
| `targetDir` | string | 否 | 所属 mod 的目标目录（整组筛选/移除的键） |
| `modId` | string\|number | 否 | 所属 mod id |
| `modName` | string | 否 | 所属 mod 名 |
| `modUrl` | string | 否 | 所属 mod 页面 URL |
| `author` | string | 否 | 作者 |
| `game` | string | 否 | 游戏名 |
| `size` | number | 否 | 文件大小（已知时） |
| `isGif` | boolean | 否 | 是否 gif（走图片下载逻辑，失败自动跳过） |
| `skipReason` | string | 否 | 跳过原因 |
| `GameBananaMd5` | string | 否 | HTML 索引记录的 GameBanana 侧 md5（不是本地文件 md5） |
| `buildError` | string | 否 | error 项的解析/构建失败原因 |
| `_skip` | boolean | 否 | 内部：旧错误项已重新入队，标记跳过避免重复显示 |
| `_hash` | string | 否 | 内部：下载完成后的本地文件 md5 |
| `_size` | number | 否 | 内部：下载完成后的文件字节数 |

### TaskResult

单个下载项的执行结果（task.resultsMap[idx]）。成功成功项 {path, ok:true, size, hash, item}；跳过项带 skipped:true + skipReason；失败项 ok:false + error，源站 CDN 不可用时另有 GameBananaUnavailable:true。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `path` | string | 是 | 目标文件路径（可能空串） |
| `ok` | boolean | 是 | 成功（skipped 也 ok:true） |
| `skipped` | boolean | 否 | 标记为跳过 |
| `skipReason` | string | 否 | 跳过原因 |
| `exists` | boolean | 否 | 跳过时附带：文件是否已存在 |
| `error` | string | 否 | 失败原因 |
| `GameBananaUnavailable` | boolean | 否 | 失败且属 GameBanana 侧 CDN 不可用（批量重试会跳过） |
| `size` | number | 否 | 成功时文件字节数 |
| `hash` | string | 否 | 成功时本地 md5 |
| `item` | → TaskItem | 否 | 成功时附带的原始下载项副本 |

### TaskItemEntry

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `idx` | number | 是 | 在 task.items 里的下标（稀疏数组的空位不会出现） |
| `item` | → TaskItem | 是 |  |
| `result` | → TaskResult（可 null） | 是 |  |

### TaskItemsResponse

GET /api/task/items 与 /api/task/done 的分页响应。**注意**：没有当前任务时 getTaskItems 提前返回 {items:[],total:0,offset:0,limit:0,filter:"open"}——即使请求的是 done。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `items` | array<→ TaskItemEntry> | 是 |  |
| `total` | number | 是 | 筛选后的全量条数（不是本页条数） |
| `offset` | number | 是 | 请求的 offset（默认 0） |
| `limit` | number | 是 | 分页大小（任务存在时 1..2000 默认 500；任务为 null 时提前返回 0） |
| `filter` | "open" \| "done" \| "all" \| "group" | 是 | 实际采用的筛选：open/done/all/group（无任务时提前返回恒 open） |

### ExportTaskItem

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `url` | string | 是 | mod 链接 |
| `modId` | string | 是 | 从 url 提取的数字 id |
| `name` | string | 是 | mod 名（可能空串） |

### ExportTaskJson

GET /api/task/export 导出的任务文件（按 modId 去重）。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `schema` | string | 是 | 固定为 <前缀>-tasks-v1（由 prefix helper prefixed('tasks-v1') 生成） |
| `exportedAt` | string | 是 | ISO 导出时间 |
| `count` | number | 是 | tasks 条数 |
| `tasks` | array<→ ExportTaskItem> | 是 |  |

### ScanTaskItem

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `url` | string | 是 | mod 链接 |
| `modId` | string | 是 | mod id（来自 HTML 索引或 url） |
| `name` | string | 是 | mod 名 |
| `author` | string | 是 | 作者 |
| `game` | string | 是 | 游戏名 |
| `modDir` | string | 是 | 本地 mod 目录绝对路径 |
| `partFiles` | array<string> | 是 | 残留的 .part 文件名 |
| `missingFiles` | array<string> | 是 | HTML 记录但本地缺失的文件名 |

### ScanTaskJson

未完成任务扫描整理出的任务文件；可直接 POST /api/task/import 导入。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `schema` | string | 是 | 固定为 <前缀>-tasks-v1 |
| `exportedAt` | string | 是 | ISO 导出时间 |
| `count` | number | 是 | tasks 条数 |
| `tasks` | array<→ ScanTaskItem> | 是 |  |

### Character

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `name` | string | 是 | 角色名（香蕉网分类名） |
| `url` | string | 是 | 该角色的香蕉网分类网址（可能空串表示未采集到） |

### SearchCandidate

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | number | 是 | GameBanana 游戏 id |
| `name` | string | 是 | 游戏英文名 |
| `abbr` | string | 是 | 缩写（可能空串） |
| `profileUrl` | string | 是 | 游戏页面 URL |

### RootInfo

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | number | 是 | 根分类 id |
| `name` | string | 是 | 根分类名（如 Skins / Characters） |
| `itemCount` | number | 是 | 条目数 |
| `categoryCount` | number | 是 | 子分类数 |

### GameInfo

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | number | 是 | 游戏 id |
| `name` | string | 是 | 游戏名 |
| `roots` | array<→ RootInfo> | 是 |  |

### Warehouse

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | number | 是 | 根分类 id |
| `name` | string | 是 | 根分类名 |
| `itemCount` | number | 是 | 条目数 |
| `local` | string? | 是 | 本地 mapping.warehouses[小写分类名] 的映射值；未映射为 null |

### HashHitMod

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `name` | string | 是 | mod 名 |
| `url` | string | 是 | mod 链接 |
| `author` | string | 是 | 作者 |
| `game` | string | 是 | 游戏名 |
| `modId` | string | 是 | mod id（字符串） |

### HashHitFile

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `name` | string | 是 | 文件名 |
| `GameBananaMd5` | string | 是 | HTML 索引记录的 GameBanana 侧 md5 |
| `hash` | string | 是 | 本次命中的 hash（本地内容 md5 或索引键） |
| `kind` | string | 是 | file / image（默认 file） |

### HashSearchResult

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `modId` | string | 是 | mod id |
| `modName` | string | 是 | mod 名 |
| `author` | string | 是 | 作者 |
| `game` | string | 是 | 游戏名 |
| `url` | string | 是 | mod 链接 |
| `fileCount` | number | 是 | 该 mod 在 GameBanana 索引里的文件条数 |
| `hasLocal` | boolean | 是 | 是否任一文件 hash 命中本地表（即本机已有下载） |

### HashGameCounts

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `GameBanana` | number | 是 |  |
| `local` | number | 是 |  |
| `name` | number | 是 |  |

### HashIndexStatus

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `running` | boolean | 是 | 是否正在重建 |
| `lastAt` | number | 是 | 上次重建完成时间戳 ms（未跑过 0） |
| `lastMs` | number | 是 | 上次重建耗时 ms |
| `error` | string | 是 | 上次重建错误（无则空串） |
| `htmlRewritten` | number | 是 | 上次带 html 选项重建时重写的 description.html 数（没跑过 0） |
| `htmlFailed` | number | 是 | 上次重写 HTML 失败数 |
| `md5Filled` | number | 是 | 上次带 md5 选项重建时补算的图片 md5 数 |
| `GameBanana` | number | 是 | GameBanana 表条数 |
| `local` | number | 是 | 本地表条数 |
| `name` | number | 是 | 名称表条数 |
| `games` | object<string, → HashGameCounts> | 是 | 按游戏的三表大小 |
| `total` | number | 是 | GameBanana + local 表总条数 |
| `compacted` | number | 否 | 存储压缩次数（运行中可能累积出现） |

### AutoUpdateConfig

自动更新配置对外形态（独立 server/shared/update/auto-update-config.json）。**githubToken 永不出现在响应里**，只以 hasGithubToken 布尔告知；githubRepo/githubBranch 可能出现但前端不能通过 POST config 修改。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `enabled` | boolean | 是 | 是否启用自动更新 |
| `mode` | "watch" \| "git" \| "github" | 是 | 模式：watch（文件变更重启）/ git / github |
| `interval` | number | 是 | 检查间隔秒（github 模式用，默认 300/3600） |
| `hasGithubToken` | boolean | 是 | 是否已配置 githubToken（明文不回传） |
| `githubRepo` | string | 否 | GitHub 仓库 owner/repo（仅配置文件里有，前端不提交） |
| `githubBranch` | string | 否 | GitHub 分支（可空，留空探测默认分支） |

### LastCheck

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `time` | number | 是 | 检查时间戳 ms |
| `result` | string | 是 | 结果：skip/error/baseline/latest/available/applying/updated 等 |
| `message` | string | 是 | 人读文案 |
| `latestSha` | string | 否 | 远端最新提交 sha（出现时） |
| `latestCommitDate` | number | 否 | 远端最新提交时间（出现时） |

### AutoUpdateStatus

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `enabled` | boolean | 是 | 当前是否有监控在运行（watcher/git/github interval 任一） |
| `mode` | "watch" \| "git" \| "github" \| "none" | 是 | 当前运行模式：watch/git/github/none |
| `restarting` | boolean | 是 | 是否正在重启流程中 |
| `hasDebounce` | boolean | 是 | 是否有待触发的防抖重启定时器 |
| `lastSha` | string | 是 | 上次已应用提交 sha |
| `lastCommitDate` | string | 是 | 上次已应用提交时间 |
| `lastUpdatedAt` | number | 是 | 状态文件更新时间戳 ms |
| `lastCheck` | → LastCheck（可 null） | 是 |  |

### IoLabelEntry

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `label` | string | 是 | 读写归因标签 |
| `bytes` | number | 是 | 累计字节 |
| `human` | string | 是 | 人读大小 |

### IoSiteEntry

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `label` | string | 是 | 读写归因标签 |
| `site` | string | 是 | 调用点/站点 |
| `bytes` | number | 是 | 累计字节 |
| `calls` | number | 是 | 调用次数 |
| `human` | string | 是 | 人读大小 |

### IoSnapshot

GET /api/io 的 IO 监测快照；self/selfHuman 仅在能读 /proc/self/io 时出现，rate 只在至少有两个采样点时出现。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `ok` | true | 是 |  |
| `enabled` | boolean | 是 | 是否采到过 /proc/self/io（Linux 才有） |
| `intervalMs` | number | 是 | 采样间隔 ms |
| `uptimeMs` | number | 是 | 监测已启动时长 ms（未启动 0） |
| `byLabel` | array<→ IoLabelEntry> | 是 | 按标签累计读写字节（降序） |
| `bySite` | array<→ IoSiteEntry> | 是 | 按调用点归因表（降序） |
| `self` | object | 否 |  |
| `selfHuman` | object | 否 |  |
| `rate` | object | 否 |  |

### MergeItem

合并条目：dryRun=true 时是 {from,to,dryRun:true}；执行时是 {from,to,files,trash}；被跳过时 {from,to,reason}。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `from` | string | 是 | 源目录 |
| `to` | string | 是 | 目标（标准）目录 |
| `dryRun` | boolean | 否 | 仅 dryRun 分支出现：true |
| `files` | number | 否 | 实际移动的文件数（执行分支） |
| `trash` | string | 否 | 源目录被移入的回收站路径（空串表示源目录未清空/未移） |
| `reason` | string | 否 | 跳过/失败原因（skipped 分支） |

### CleanupCleared

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `dir` | string | 是 | 被清空目录 |
| `trash` | string | 是 | 移入的回收站路径 |
| `dryRun` | boolean | 否 | 仅 dryRun 分支出现：true |

### CleanupSkipped

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `dir` | string | 是 | 目录 |
| `reason` | string | 是 | 跳过原因（如执行时已非空壳） |

