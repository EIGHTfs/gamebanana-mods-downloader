/* eslint-disable */
// ============================================================
// ⚠️ 自动生成，勿手改：node scripts/gen-api-types.mjs
// 来源：shared/api-contract.json（契约是唯一事实源；改字段请改契约再重新生成）
// 本文件是 TS 声明（无运行时代码），供 // @ts-check 的 JS 通过 JSDoc import("../shared/api-types") 引用。
// ============================================================

// ─── 共享结构（$defs） ───

/** GameBananaCookie 的元数据（只回统计量，绝不回传 Cookie 明文）：cookieChars 字符数（原始整串 trim 后长度）、cookieItems 以分号切出的项数、hasSess 是否含 sess= 项、hasRmc 是否含 rmc= 项。 */
export interface CredInfo {
  /** Cookie 整串字符数（不是单个值长度） */
  cookieChars: number;
  /** 分号切分后的 Cookie 项数 */
  cookieItems: number;
  /** 是否含 sess= 项（sess 才是登录票据；rmc 只是记住设备） */
  hasSess: boolean;
  /** 是否含 rmc= 项（记住设备标记） */
  hasRmc: boolean;
}

/** 下载内容开关：只认 files/images 两个布尔；缺省或非 false 视为 true（旧 config 缺字段时行为不变：全下）。 */
export interface DownloadToggles {
  /** 是否下载压缩包/文件（false 才关闭） */
  files: boolean;
  /** 是否下载预览图与 gif（false 才关闭） */
  images: boolean;
}

/** 脱敏后的站点配置（GET/POST /api/settings 的 settings 字段）。**不含凭据类字段**（passwordHash/passwordSalt/GameBananaCookie 明文，以及嵌套对象里的凭据键）；hasGameBananaCookie 只表示是否已配置 Cookie 明文；不含 autoUpdate 块。 */
export interface PublicSettings {
  /** HTTP 监听端口（配置文件里的值；实际生效端口以启动参数/请求 socket 为准） */
  port: number;
  /** 与 GameBananaCookie 成对保存的浏览器 UA；GameBanana 会话绑定登录浏览器 UA，改 UA 会让现有 Cookie 失效 */
  GameBananaUserAgent: string;
  /** 不勾选「记住此设备」时的会话时长（小时，默认 72） */
  sessionHours: number;
  /** 勾选「记住此设备」时的会话时长（小时，默认 720 = 30 天） */
  sessionRememberHours: number;
  /** 下载并发数（1..32，默认 4） */
  downloadConcurrency: number;
  /** 找回模式：不实际下载，只归位/找回/生成 HTML */
  restoreOnly: boolean;
  /** 自动整理开关（把外部文件移出；默认 false） */
  autoOrganize: boolean;
  /** 默认下载位置：未配置 downloadPath 的游戏落到 <默认位置>/<游戏名>；空串=未设置 */
  defaultDownloadPath: string;
  downloadToggles: DownloadToggles;
  /** 进度列表移除方式：group=该 mod 整组完成后才一起移除（默认）；file=每个文件完成即移除 */
  taskListRemoval: "group" | "file";
  /** 是否已保存非空 GameBananaCookie（只回布尔，不回明文） */
  hasGameBananaCookie: boolean;
}

/** json/gamebanana.com.json 里单个游戏的配置（键是 GameBanana 英文游戏名）：id=GameBanana 游戏 id、cn=中文显示名、downloadPath=该游戏下载根目录。 */
export interface GameEntry {
  /** GameBanana 游戏 id（用于官方 apiv11/13 接口；不是本机序号） */
  id: number;
  /** 中文显示名（设置页下拉显示为「中文名（英文名）」） */
  cn: string;
  /** 该游戏下载根目录（空串表示未配置，走 defaultDownloadPath 回退） */
  downloadPath: string;
}

/** mapping/<游戏名>.json 的内容：warehouses=香蕉网根分类到本地仓库目录的映射；roles=英文角色名→中文名；variants=中文名→变体数组（旧格式可能是单个英文字符串）。用户可手工增删键，当前已知键如下。 */
export interface MappingFile {
  /** 根分类名（小写）→ 本地目录/子目录映射 */
  warehouses?: {
    [key: string]: string;
  };
  /** 英文角色名 → 中文名 */
  roles?: {
    [key: string]: string;
  };
  /** 中文名 → 搜索/文件夹合并用的别名集合 */
  variants?: {
    [key: string]: string | string[];
  };
}

/** 搜索结果里的单项（keyword-search / role-mods / search 任务共用）。**dateAdded/dateModified/dateUpdated 恒为 0 占位**，真实日期不在这里返回；modId 来自 GameBanana _idRow（数字）。 */
export interface ModListItem {
  /** GameBanana mod id */
  modId: number;
  /** mod 标题 */
  name: string;
  /** 作者名（可能空串） */
  author: string;
  /** mod 页面 URL */
  profileUrl: string;
  /** 所属游戏名（请求里传的游戏名） */
  game: string;
  /** 是否 NSFW */
  isNsfw: boolean;
  /** 占位恒 0 */
  dateAdded: number;
  /** 占位恒 0 */
  dateModified: number;
  /** 占位恒 0 */
  dateUpdated: number;
}

/** search_cache.json 里的一条搜索记录（导入/保存经规范化后 modId 为字符串；直接落盘搜索任务结果时可能保留 GameBanana 数字 id）。 */
export interface SearchRecord {
  /** mod id（规范化后是字符串） */
  modId: string | number;
  name: string;
  author: string;
  game: string;
  profileUrl: string;
  dateAdded: number;
  dateModified: number;
  dateUpdated: number;
  isNsfw: boolean;
}

/** json/search_cache.json 的缓存对象。importedAt 只在手动导入后出现；count/updatedAt 视写入路径可选。 */
export interface SearchCache {
  /** 搜索记录数组 */
  results: SearchRecord[];
  /** 搜索起始日期 YYYY-MM-DD（可能空串） */
  startDate: string;
  /** 搜索结束日期 YYYY-MM-DD（可能空串） */
  endDate: string;
  /** 内容过滤：normal / nsfw 的数组 */
  contentFilter: string[];
  /** 时间戳 ms */
  queryTime: number;
  /** 最近一次手动导入的时间戳 ms（导入后才有） */
  importedAt?: number;
  /** 导出/元信息里可选的条数 */
  count?: number;
  /** 更新时间戳 ms（可选） */
  updatedAt?: number;
}

/** 按时间搜索的后台任务对象（内存态；GET /api/search-status 返回）。status=running 时前端轮询；results 里 modId 来自 GameBanana 数字 id。 */
export interface SearchTask {
  /** running / done / error */
  status: "running" | "done" | "error";
  /** 要搜索的游戏名列表（缺 gameId 的会被跳过） */
  games: string[];
  /** 当前处理到第几个游戏 */
  gameIndex: number;
  /** 当前游戏的 GameBanana id（0=未定位） */
  gameId: number;
  /** 当前游戏翻到第几页（1 起） */
  page: number;
  /** 解析后的起始日期 YYYY-MM-DD */
  startDate: string;
  /** 解析后的结束日期 YYYY-MM-DD */
  endDate: string;
  /** 内容过滤 normal/nsfw */
  contentFilter: string[];
  /** 起始时间戳（秒） */
  startTs: number;
  /** 结束时间戳（秒，次日 0 点） */
  endTs: number;
  /** 已命中的记录 */
  results: ModListItem[];
  /** 找不到 gameId 被跳过的游戏名 */
  skippedGames: string[];
  /** 进度/结果文案 */
  message: string;
  /** 开始时间戳 ms */
  startedAt: number;
  /** 更新时间戳 ms */
  updatedAt: number;
  /** 运行中用于中断在途请求的 AbortController（JSON 序列化后通常为空对象；非契约消费字段） */
  abortCtl?: {
    [key: string]: unknown;
  } | null;
}

/** 正在下载的活跃项（任务摘要 activeItems/currentItem 的元素）。received/total 是当前文件已收/总字节，speed 由后端按 0.5s 窗口估算。 */
export interface ActiveItem {
  /** 去重键（path || url || idxN） */
  key: string;
  /** 在 task.items 里的下标 */
  idx: number;
  /** 显示名（displayName || path || url） */
  name: string;
  /** 所属 mod 名 */
  modName: string;
  /** 条目类型（image/file/error/skipped） */
  type?: string;
  /** 已接收字节 */
  received: number;
  /** 总字节（未知时为 0） */
  total: number;
  /** 瞬时速度（字节/秒，至少采样一次后才出现） */
  speed?: number;
  /** 内部：上次速度采样时间戳 ms */
  _spT?: number;
  /** 内部：上次采样时的 received */
  _spLast?: number;
}

/** 任务摘要（GET /api/task 的 task、启动/导入接口返回的 task）。**不含** items/resultsMap/results/pendingMods（列表请用 /api/task/items 或 /api/task/done 分页拉），itemsIncluded 恒 false。计数来自 resultsMap：okCount=ok:true 且未 skipped；skippedCount=skipped；failCount=ok:false 且非 GameBananaUnavailable；GameBananaUnavailableCount=源站 CDN 不可用的失败（单列、不计入 failCount）。 */
export interface TaskSummary {
  /** 任务状态：preparing/running/paused/done/stopped */
  status: "preparing" | "running" | "paused" | "done" | "stopped";
  /** 已处理（解析+构建）的 pendingMods 数 */
  buildIndex: number;
  /** 旧兼容字段（当前处理下标） */
  currentIndex: number;
  /** resultsMap 里的原始条数（含跳过；不一定等于 okCount） */
  doneCount: number;
  currentItem: ActiveItem | null;
  /** 正在下载的活跃项 */
  activeItems: ActiveItem[];
  preparingItem: {
    name: string;
    /** 固定 preparing */
    type: "preparing";
  } | null;
  /** 当前并发数 */
  concurrency: number;
  /** 当前状态文案 */
  message: string;
  /** 任务开始时间戳 ms */
  startedAt: number;
  /** 最近更新时间戳 ms */
  updatedAt: number;
  /** 已请求终止 */
  abort: boolean;
  /** 已请求暂停 */
  pause: boolean;
  /** 所有活跃项 speed 之和（字节/秒） */
  totalSpeed: number;
  /** 已构建的下载项总数（task.items.length） */
  itemsTotal: number;
  /** 成功项数（不含 skipped） */
  okCount: number;
  /** 跳过项数 */
  skippedCount: number;
  /** 失败项数（不含 GameBanana 侧不可用） */
  failCount: number;
  /** GameBanana 侧 CDN 不可用的失败项数 */
  GameBananaUnavailableCount: number;
  /** 待解析的 mod 数 */
  pendingModsCount: number;
  /** 固定 false —— 摘要不带 items */
  itemsIncluded: false;
  /** 完成时间戳 ms（写盘后可能出现） */
  doneAt?: number;
  /** 任务级错误信息（出现时才有） */
  error?: string;
  /** 内部：生产者等待追加（运行态可能出现） */
  waitingAppend?: boolean;
}

/** 任务下载项（task.items 元素）。image=预览图/gif，file=压缩包，skipped=已跳过（不可达图床 gif / 去重跳过 / 无根目录），error=mod 解析失败（无 path）。_hash/_size/_skip 为后端内部字段，会随任务 JSON 一起序列化。 */
export interface TaskItem {
  /** image / file / skipped / error */
  type: "image" | "file" | "skipped" | "error";
  /** 源文件 URL（error 项可能是 mod 页 URL 或空串） */
  url?: string;
  /** 目标文件绝对路径（error/skipped 可能为空串） */
  path?: string;
  /** 显示名 */
  displayName?: string;
  /** 所属 mod 的目标目录（整组筛选/移除的键） */
  targetDir?: string;
  /** 所属 mod id */
  modId?: string | number;
  /** 所属 mod 名 */
  modName?: string;
  /** 所属 mod 页面 URL */
  modUrl?: string;
  /** 作者 */
  author?: string;
  /** 游戏名 */
  game?: string;
  /** 文件大小（已知时） */
  size?: number;
  /** 是否 gif（走图片下载逻辑，失败自动跳过） */
  isGif?: boolean;
  /** 跳过原因 */
  skipReason?: string;
  /** HTML 索引记录的 GameBanana 侧 md5（不是本地文件 md5） */
  GameBananaMd5?: string;
  /** error 项的解析/构建失败原因 */
  buildError?: string;
  /** 内部：旧错误项已重新入队，标记跳过避免重复显示 */
  _skip?: boolean;
  /** 内部：下载完成后的本地文件 md5 */
  _hash?: string;
  /** 内部：下载完成后的文件字节数 */
  _size?: number;
}

/** 单个下载项的执行结果（task.resultsMap[idx]）。成功成功项 {path, ok:true, size, hash, item}；跳过项带 skipped:true + skipReason；失败项 ok:false + error，源站 CDN 不可用时另有 GameBananaUnavailable:true。 */
export interface TaskResult {
  /** 目标文件路径（可能空串） */
  path: string;
  /** 成功（skipped 也 ok:true） */
  ok: boolean;
  /** 标记为跳过 */
  skipped?: boolean;
  /** 跳过原因 */
  skipReason?: string;
  /** 跳过时附带：文件是否已存在 */
  exists?: boolean;
  /** 失败原因 */
  error?: string;
  /** 失败且属 GameBanana 侧 CDN 不可用（批量重试会跳过） */
  GameBananaUnavailable?: boolean;
  /** 成功时文件字节数 */
  size?: number;
  /** 成功时本地 md5 */
  hash?: string;
  /** 成功时附带的原始下载项副本 */
  item?: TaskItem;
}

export interface TaskItemEntry {
  /** 在 task.items 里的下标（稀疏数组的空位不会出现） */
  idx: number;
  item: TaskItem;
  result: TaskResult | null;
}

/** GET /api/task/items 与 /api/task/done 的分页响应。**注意**：没有当前任务时 getTaskItems 提前返回 {items:[],total:0,offset:0,limit:0,filter:"open"}——即使请求的是 done。 */
export interface TaskItemsResponse {
  ok: true;
  items: TaskItemEntry[];
  /** 筛选后的全量条数（不是本页条数） */
  total: number;
  /** 请求的 offset（默认 0） */
  offset: number;
  /** 分页大小（任务存在时 1..2000 默认 500；任务为 null 时提前返回 0） */
  limit: number;
  /** 实际采用的筛选：open/done/all/group（无任务时提前返回恒 open） */
  filter: "open" | "done" | "all" | "group";
}

export interface ExportTaskItem {
  /** mod 链接 */
  url: string;
  /** 从 url 提取的数字 id */
  modId: string;
  /** mod 名（可能空串） */
  name: string;
}

/** GET /api/task/export 导出的任务文件（按 modId 去重）。 */
export interface ExportTaskJson {
  /** 固定为 <前缀>-tasks-v1（由 prefix helper prefixed('tasks-v1') 生成） */
  schema: string;
  /** ISO 导出时间 */
  exportedAt: string;
  /** tasks 条数 */
  count: number;
  tasks: ExportTaskItem[];
}

export interface ScanTaskItem {
  /** mod 链接 */
  url: string;
  /** mod id（来自 HTML 索引或 url） */
  modId: string;
  /** mod 名 */
  name: string;
  /** 作者 */
  author: string;
  /** 游戏名 */
  game: string;
  /** 本地 mod 目录绝对路径 */
  modDir: string;
  /** 残留的 .part 文件名 */
  partFiles: string[];
  /** HTML 记录但本地缺失的文件名 */
  missingFiles: string[];
}

/** 未完成任务扫描整理出的任务文件；可直接 POST /api/task/import 导入。 */
export interface ScanTaskJson {
  /** 固定为 <前缀>-tasks-v1 */
  schema: string;
  /** ISO 导出时间 */
  exportedAt: string;
  /** tasks 条数 */
  count: number;
  tasks: ScanTaskItem[];
}

export interface Character {
  /** 角色名（香蕉网分类名） */
  name: string;
  /** 该角色的香蕉网分类网址（可能空串表示未采集到） */
  url: string;
}

export interface SearchCandidate {
  /** GameBanana 游戏 id */
  id: number;
  /** 游戏英文名 */
  name: string;
  /** 缩写（可能空串） */
  abbr: string;
  /** 游戏页面 URL */
  profileUrl: string;
}

export interface RootInfo {
  /** 根分类 id */
  id: number;
  /** 根分类名（如 Skins / Characters） */
  name: string;
  /** 条目数 */
  itemCount: number;
  /** 子分类数 */
  categoryCount: number;
}

export interface GameInfo {
  /** 游戏 id */
  id: number;
  /** 游戏名 */
  name: string;
  roots: RootInfo[];
}

export interface Warehouse {
  /** 根分类 id */
  id: number;
  /** 根分类名 */
  name: string;
  /** 条目数 */
  itemCount: number;
  /** 本地 mapping.warehouses[小写分类名] 的映射值；未映射为 null */
  local: string | null;
}

export interface HashHitMod {
  /** mod 名 */
  name: string;
  /** mod 链接 */
  url: string;
  /** 作者 */
  author: string;
  /** 游戏名 */
  game: string;
  /** mod id（字符串） */
  modId: string;
}

export interface HashHitFile {
  /** 文件名 */
  name: string;
  /** HTML 索引记录的 GameBanana 侧 md5 */
  GameBananaMd5: string;
  /** 本次命中的 hash（本地内容 md5 或索引键） */
  hash: string;
  /** file / image（默认 file） */
  kind: string;
}

export interface HashSearchResult {
  /** mod id */
  modId: string;
  /** mod 名 */
  modName: string;
  /** 作者 */
  author: string;
  /** 游戏名 */
  game: string;
  /** mod 链接 */
  url: string;
  /** 该 mod 在 GameBanana 索引里的文件条数 */
  fileCount: number;
  /** 是否任一文件 hash 命中本地表（即本机已有下载） */
  hasLocal: boolean;
}

export interface HashGameCounts {
  GameBanana: number;
  local: number;
  name: number;
}

export interface HashIndexStatus {
  ok: true;
  /** 是否正在重建 */
  running: boolean;
  /** 上次重建完成时间戳 ms（未跑过 0） */
  lastAt: number;
  /** 上次重建耗时 ms */
  lastMs: number;
  /** 上次重建错误（无则空串） */
  error: string;
  /** 上次带 html 选项重建时重写的 description.html 数（没跑过 0） */
  htmlRewritten: number;
  /** 上次重写 HTML 失败数 */
  htmlFailed: number;
  /** 上次带 md5 选项重建时补算的图片 md5 数 */
  md5Filled: number;
  /** GameBanana 表条数 */
  GameBanana: number;
  /** 本地表条数 */
  local: number;
  /** 名称表条数 */
  name: number;
  /** 按游戏的三表大小 */
  games: {
    [key: string]: HashGameCounts;
  };
  /** GameBanana + local 表总条数 */
  total: number;
  /** 存储压缩次数（运行中可能累积出现） */
  compacted?: number;
}

/** 自动更新配置对外形态（独立 server/shared/update/auto-update-config.json）。**githubToken 永不出现在响应里**，只以 hasGithubToken 布尔告知；githubRepo/githubBranch 可能出现但前端不能通过 POST config 修改。 */
export interface AutoUpdateConfig {
  /** 是否启用自动更新 */
  enabled: boolean;
  /** 模式：watch（文件变更重启）/ git / github */
  mode: "watch" | "git" | "github";
  /** 检查间隔秒（github 模式用，默认 300/3600） */
  interval: number;
  /** 是否已配置 githubToken（明文不回传） */
  hasGithubToken: boolean;
  /** GitHub 仓库 owner/repo（仅配置文件里有，前端不提交） */
  githubRepo?: string;
  /** GitHub 分支（可空，留空探测默认分支） */
  githubBranch?: string;
}

export interface LastCheck {
  /** 检查时间戳 ms */
  time: number;
  /** 结果：skip/error/baseline/latest/available/applying/updated 等 */
  result: string;
  /** 人读文案 */
  message: string;
  /** 远端最新提交 sha（出现时） */
  latestSha?: string;
  /** 远端最新提交时间（出现时） */
  latestCommitDate?: number;
}

export interface AutoUpdateStatus {
  /** 当前是否有监控在运行（watcher/git/github interval 任一） */
  enabled: boolean;
  /** 当前运行模式：watch/git/github/none */
  mode: "watch" | "git" | "github" | "none";
  /** 是否正在重启流程中 */
  restarting: boolean;
  /** 是否有待触发的防抖重启定时器 */
  hasDebounce: boolean;
  /** 上次已应用提交 sha */
  lastSha: string;
  /** 上次已应用提交时间 */
  lastCommitDate: string;
  /** 状态文件更新时间戳 ms */
  lastUpdatedAt: number;
  lastCheck: LastCheck | null;
}

export interface IoLabelEntry {
  /** 读写归因标签 */
  label: string;
  /** 累计字节 */
  bytes: number;
  /** 人读大小 */
  human: string;
}

export interface IoSiteEntry {
  /** 读写归因标签 */
  label: string;
  /** 调用点/站点 */
  site: string;
  /** 累计字节 */
  bytes: number;
  /** 调用次数 */
  calls: number;
  /** 人读大小 */
  human: string;
}

/** GET /api/io 的 IO 监测快照；self/selfHuman 仅在能读 /proc/self/io 时出现，rate 只在至少有两个采样点时出现。 */
export interface IoSnapshot {
  ok: true;
  /** 是否采到过 /proc/self/io（Linux 才有） */
  enabled: boolean;
  /** 采样间隔 ms */
  intervalMs: number;
  /** 监测已启动时长 ms（未启动 0） */
  uptimeMs: number;
  /** 按标签累计读写字节（降序） */
  byLabel: IoLabelEntry[];
  /** 按调用点归因表（降序） */
  bySite: IoSiteEntry[];
  self?: {
    readBytes: number;
    writeBytes: number;
    syscr: number;
    syscw: number;
  };
  selfHuman?: {
    read: string;
    write: string;
  };
  rate?: {
    readMBps: number;
    writeMBps: number;
    windowSec: number;
  };
}

/** 合并条目：dryRun=true 时是 {from,to,dryRun:true}；执行时是 {from,to,files,trash}；被跳过时 {from,to,reason}。 */
export interface MergeItem {
  /** 源目录 */
  from: string;
  /** 目标（标准）目录 */
  to: string;
  /** 仅 dryRun 分支出现：true */
  dryRun?: boolean;
  /** 实际移动的文件数（执行分支） */
  files?: number;
  /** 源目录被移入的回收站路径（空串表示源目录未清空/未移） */
  trash?: string;
  /** 跳过/失败原因（skipped 分支） */
  reason?: string;
}

export interface CleanupCleared {
  /** 被清空目录 */
  dir: string;
  /** 移入的回收站路径 */
  trash: string;
  /** 仅 dryRun 分支出现：true */
  dryRun?: boolean;
}

export interface CleanupSkipped {
  /** 目录 */
  dir: string;
  /** 跳过原因（如执行时已非空壳） */
  reason: string;
}

// ─── 端点 200 响应 ───

/** POST /api/change-password → 200 */
export type ApiPostChangePasswordResponse = {
  ok: true;
};

/** POST /api/login → 200 */
export type ApiPostLoginResponse = {
  ok: true;
  /** 会话 token（同值已写入 Set-Cookie） */
  token: string;
  /** 会话 cookie 名（prefix helper cookieName('session') 生成） */
  cookieName: string;
  /** 仅未设密码分支出现：true（此时附 message） */
  noPassword?: boolean;
  /** 仅未设密码分支的提示文案 */
  message?: string;
};

/** POST /api/logout → 200 */
export type ApiPostLogoutResponse = {
  ok: true;
};

/** GET /api/settings → 200 */
export type ApiGetSettingsResponse = {
  ok: true;
  settings: PublicSettings;
};

/** POST /api/settings → 200 */
export type ApiPostSettingsResponse = {
  ok: true;
  settings: PublicSettings;
};

/** GET /api/io → 200 */
export type ApiGetIoResponse = IoSnapshot;

/** GET /api/status → 200 */
export type ApiGetStatusResponse = {
  ok: true;
  /** 尚未设置访问密码（true 时首次使用应先设置密码） */
  needsSetup: boolean;
  /** **只表示已设置访问密码**（!!passwordHash），不等于当前请求已登录（登录态看 authed） */
  needsAuth: boolean;
  /** 当前请求是否已登录（服务端按会话判定）；needsAuth 只是已设密码，别拿它当登录态 */
  authed: boolean;
  /** 实际监听端口（取自本次请求 socket.localPort；取不到回落配置 port） */
  port: number;
  /** 进程已运行秒数 */
  uptimeSec: number;
  /** 项目 package.json 的版本号；读不到时为空串 */
  version: string;
};

/** POST /api/status → 200 */
export type ApiPostStatusResponse = {
  ok: true;
  /** 尚未设置访问密码（true 时首次使用应先设置密码） */
  needsSetup: boolean;
  /** **只表示已设置访问密码**（!!passwordHash），不等于当前请求已登录（登录态看 authed） */
  needsAuth: boolean;
  /** 当前请求是否已登录（服务端按会话判定）；needsAuth 只是已设密码，别拿它当登录态 */
  authed: boolean;
  /** 实际监听端口（取自本次请求 socket.localPort；取不到回落配置 port） */
  port: number;
  /** 进程已运行秒数 */
  uptimeSec: number;
  /** 项目 package.json 的版本号；读不到时为空串 */
  version: string;
};

/** GET /api/GameBanana-login-status → 200 */
export type ApiGetGameBananaLoginStatusResponse = {
  ok: true;
  /** 是否已配置非空 GameBananaCookie */
  configured: boolean;
  /** 香蕉网 UiConfig._bIsLoggedIn 判定为已登录 */
  loggedIn: boolean;
  /** 当前生效的 Cookie 非空（与 configured 分支对应） */
  cookieSet: boolean;
  /** 已登录时的用户名（ProfilePage._sName；空串=查不到） */
  username?: string;
  /** 已登录时的香蕉网用户 id */
  idRow?: number;
  /** 已登录时的个人页 URL */
  profileUrl?: string;
  /** rmc 的 Expires 时间戳 ms（无 rmc 或解析不到为 0） */
  expiresAt?: number;
  /** 距 rmc 到期的剩余天数（向上取整）；无到期信息为 null；已过期可能为负 */
  remainingDays?: number | null;
  /** ok / warn（剩 ≤7 天）/ expired（已过期）/ err（未配置或检测失败） */
  warnLevel: "ok" | "warn" | "expired" | "err";
  cred: CredInfo;
  /** 人读说明 */
  detail: string;
};

/** GET /api/cred → 200 */
export type ApiGetCredResponse = {
  ok: true;
  /** 清洗后的 Cookie 整串（明文） */
  cookie: string;
  /** 保存的浏览器 UA */
  userAgent: string;
};

/** GET /api/games → 200 */
export type ApiGetGamesResponse = {
  ok: true;
  /** 键=GameBanana 英文游戏名；空配置为 {} */
  games: {
    [key: string]: GameEntry;
  };
};

/** POST /api/games → 200 */
export type ApiPostGamesResponse = {
  ok: true;
  /** 键=GameBanana 英文游戏名；空配置为 {} */
  games: {
    [key: string]: GameEntry;
  };
};

/** GET /api/mapping → 200 */
export type ApiGetMappingResponse = {
  ok: true;
  /** 键=游戏名；mapping/<游戏名>.json 不存在时值为 null */
  mapping: {
    [key: string]: MappingFile | null;
  };
};

/** POST /api/mapping/add-role → 200 */
export type ApiPostMappingAddRoleResponse = {
  ok: true;
  game: string;
  en: string;
  zh: string;
};

/** GET /api/GameBanana-characters → 200 */
export type ApiGetGameBananaCharactersResponse = {
  ok: true;
  count: number;
  characters: Character[];
  /** false 表示本次是强制刷新结果 */
  fromCache: boolean;
};

/** GET /api/GameBanana-search-games → 200 */
export type ApiGetGameBananaSearchGamesResponse = {
  ok: true;
  count: number;
  candidates: SearchCandidate[];
};

/** GET /api/GameBanana-game-info → 200 */
export type ApiGetGameBananaGameInfoResponse = {
  ok: true;
  info: GameInfo;
};

/** GET /api/GameBanana-warehouses → 200 */
export type ApiGetGameBananaWarehousesResponse = {
  ok: true;
  /** 香蕉网返回的游戏名 */
  game: string;
  warehouses: Warehouse[];
};

/** GET /api/keyword-search → 200 */
export type ApiGetKeywordSearchResponse = {
  ok: true;
  count: number;
  results: ModListItem[];
  /** 是否已达 maxResults 上限 */
  pages: boolean;
  normalized?: {
    /** 原词 */
    from: string;
    /** 归一后词 */
    to: string;
  };
  /** 参与合并搜索的变体列表（>1 个才出现） */
  variants?: string[];
};

/** GET /api/role-mods → 200 */
export type ApiGetRoleModsResponse = {
  ok: true;
  count: number;
  results: ModListItem[];
  /** 最近一页是否还有下一页（达到 max 提前停止时也可能 true） */
  pages: boolean;
  /** 固定 category */
  mode: "category";
  /** 角色名 */
  role: string;
  /** 分类 id */
  catId: number;
  /** 分类网址 */
  catUrl: string;
  /** 该分类下总数 */
  total: number;
};

/** POST /api/search → 200 */
export type ApiPostSearchResponse = {
  ok: true;
  /** 固定 true */
  started: boolean;
  task: SearchTask;
};

/** GET /api/search-status → 200 */
export type ApiGetSearchStatusResponse = {
  ok: true;
  task: SearchTask | null;
};

/** POST /api/search/stop → 200 */
export type ApiPostSearchStopResponse = {
  ok: true;
};

/** GET /api/search/cache → 200 */
export type ApiGetSearchCacheResponse = {
  ok: true;
  cache: SearchCache | null;
};

/** POST /api/search/clear → 200 */
export type ApiPostSearchClearResponse = {
  ok: true;
};

/** POST /api/search/import → 200 */
export type ApiPostSearchImportResponse = {
  /** true=导入成功；false=没有有效记录（仍 200） */
  ok: boolean;
  /** 新增条数 */
  added?: number;
  /** 覆盖已有条数 */
  replaced?: number;
  /** 合并后总条数 */
  total?: number;
  /** 仅 ok:false 时出现 */
  error?: string;
};

/** POST /api/search/save → 200 */
export type ApiPostSearchSaveResponse = {
  ok: true;
  /** 写入后的有效记录数 */
  total: number;
};

/** GET /api/search/export → 200：ndjson 文本，逐行 JSON.parse 后为数组元素类型（响应本身不是 JSON 数组） */
export type ApiGetSearchExportResponse = {
  /** meta 标记（仅首行） */
  _?: string;
  /** 2（仅首行） */
  schema?: number;
  /** search-records（仅首行） */
  kind?: string;
  startDate?: string;
  endDate?: string;
  contentFilter?: string[];
  queryTime?: number;
  count?: number;
  updatedAt?: number;
  modId?: string | number;
  name?: string;
  author?: string;
  game?: string;
  profileUrl?: string;
  dateAdded?: number;
  dateModified?: number;
  dateUpdated?: number;
  isNsfw?: boolean;
}[];

/** POST /api/download → 200 */
export type ApiPostDownloadResponse = {
  ok: true;
  /** 固定 true */
  started: boolean;
  task: TaskSummary;
};

/** POST /api/receive → 200 */
export type ApiPostReceiveResponse = {
  ok: true;
  /** 固定 true */
  started: boolean;
  task: TaskSummary;
  /** 本次接收的有效链接数 */
  received: number;
};

/** POST /api/download-selected → 200 */
export type ApiPostDownloadSelectedResponse = {
  ok: true;
  /** 固定 true */
  started: boolean;
  task: TaskSummary;
};

/** GET /api/task → 200 */
export type ApiGetTaskResponse = {
  ok: true;
  task: TaskSummary | null;
};

/** GET /api/task/items → 200 */
export type ApiGetTaskItemsResponse = TaskItemsResponse;

/** GET /api/task/done → 200 */
export type ApiGetTaskDoneResponse = TaskItemsResponse;

/** POST /api/task/pause → 200 */
export type ApiPostTaskPauseResponse = {
  ok: boolean;
  /** 失败原因（成功时不出现） */
  error?: string;
};

/** POST /api/task/resume → 200 */
export type ApiPostTaskResumeResponse = {
  ok: boolean;
  /** 失败原因（成功时不出现） */
  error?: string;
};

/** POST /api/task/stop → 200 */
export type ApiPostTaskStopResponse = {
  ok: boolean;
  /** 失败原因（成功时不出现） */
  error?: string;
};

/** POST /api/task/retry-failed → 200 */
export type ApiPostTaskRetryFailedResponse = {
  ok: boolean;
  /** 失败原因（成功时不出现） */
  error?: string;
  /** 重新入队的项数 */
  retried?: number;
  /** 结果文案（成功分支） */
  message?: string;
};

/** POST /api/task/concurrency → 200 */
export type ApiPostTaskConcurrencyResponse = {
  ok: true;
  /** 归一后实际并发 1..32 */
  concurrency: number;
};

/** POST /api/task/restore-mode → 200 */
export type ApiPostTaskRestoreModeResponse = {
  ok: true;
  /** 写入后的生效值 */
  restoreOnly: boolean;
};

/** GET /api/task/restore-mode → 200 */
export type ApiGetTaskRestoreModeResponse = {
  ok: true;
  restoreOnly: boolean;
};

/** GET /api/task/export → 200 */
export type ApiGetTaskExportResponse = {
  ok: true;
  taskJson: ExportTaskJson;
};

/** POST /api/task/import → 200 */
export type ApiPostTaskImportResponse = {
  ok: true;
  /** 导入的有效链接数 */
  imported: number;
  /** 固定 true */
  started: boolean;
  task: TaskSummary;
};

/** POST /api/skip → 200 */
export type ApiPostSkipResponse = {
  ok: boolean;
  /** 失败原因（成功时不出现） */
  error?: string;
  /** 被标记跳过的项数 */
  skipped?: number;
  /** 结果文案 */
  message?: string;
};

/** POST /api/skip-all-failed → 200 */
export type ApiPostSkipAllFailedResponse = {
  ok: boolean;
  /** 失败原因（成功时不出现） */
  error?: string;
  /** 被清除的失败项数 */
  skipped?: number;
  /** 结果文案 */
  message?: string;
};

/** POST /api/scan-incomplete → 200 */
export type ApiPostScanIncompleteResponse = {
  ok: true;
  /** 命中的未完成 mod 数 */
  count: number;
  links: string[];
  taskJson: ScanTaskJson;
};

/** POST /api/scan-incomplete/download → 200 */
export type ApiPostScanIncompleteDownloadResponse = {
  ok: true;
  /** 固定 true */
  started: boolean;
  /** 有效链接数 */
  count: number;
  task: TaskSummary;
};

/** GET /api/hash-query → 200 */
export type ApiGetHashQueryResponse = {
  ok: true;
  /** 是否命中 */
  found: boolean;
  /** 查询的 hash（小写） */
  hash: string;
  /** 命中来源：local / GameBanana / html（仅 found=true） */
  source?: "local" | "GameBanana" | "html";
  /** 命中时出现 */
  mod?: HashHitMod;
  /** 命中时出现 */
  file?: HashHitFile;
  /** 命中时出现；仅 local 非空 */
  modDir?: string;
};

/** GET /api/hash-index-status → 200 */
export type ApiGetHashIndexStatusResponse = HashIndexStatus;

/** POST /api/hash-rebuild → 200 */
export type ApiPostHashRebuildResponse = {
  ok: true;
  /** 固定 true：已调度后台重建 */
  running: true;
  /** 生效游戏名；未指定时为字符串 all */
  game: string;
  html: boolean;
  md5: boolean;
};

/** GET /api/hash-index-search → 200 */
export type ApiGetHashIndexSearchResponse = {
  ok: true;
  results: HashSearchResult[];
  /** 命中条数（正常搜索分支才出现） */
  count?: number;
  /** 提示「关键词至少 2 个字符」（短词分支才出现） */
  hint?: string;
};

/** GET /api/browse → 200 */
export type ApiGetBrowseResponse = {
  ok: true;
  /** 实际浏览的绝对目录 */
  path: string;
  parent: string | null;
  dirs: string[];
};

/** POST /api/data/import → 200 */
export type ApiPostDataImportResponse = {
  ok: true;
  restored: string[];
  skipped: string[];
};

/** POST /api/merge-roles → 200 */
export type ApiPostMergeRolesResponse = {
  ok: true;
  /** 本次实际是否预览 */
  dryRun: boolean;
  game: string;
  /** 游戏下载根目录 */
  root: string;
  /** 重复角色组数 */
  groups: number;
  /** 合并条目（dryRun 预览或实际执行） */
  merged: MergeItem[];
  /** 跳过/失败条目 */
  skipped: MergeItem[];
  /** 实际移入 .trash 的回收站路径 */
  trashed: string[];
};

/** POST /api/cleanup-empty-dirs → 200 */
export type ApiPostCleanupEmptyDirsResponse = {
  ok: true;
  dryRun: boolean;
  game: string;
  root: string;
  /** 扫描到的空壳目录总数 */
  count: number;
  /** 预览或实际清理的目录 */
  cleared: CleanupCleared[];
  /** 执行时已非空壳等被跳过项 */
  skipped: CleanupSkipped[];
};

/** GET /api/auto-update/status → 200 */
export type ApiGetAutoUpdateStatusResponse = {
  ok: true;
  config: AutoUpdateConfig;
  status: AutoUpdateStatus;
};

/** POST /api/auto-update/config → 200 */
export type ApiPostAutoUpdateConfigResponse = {
  ok: true;
  autoUpdate: AutoUpdateConfig;
};

/** POST /api/auto-update/check → 200 */
export type ApiPostAutoUpdateCheckResponse = {
  ok: true;
  check: LastCheck | null;
};

/** POST /api/auto-update/apply → 200 */
export type ApiPostAutoUpdateApplyResponse = {
  ok: true;
  check: LastCheck | null;
};

/** POST /api/auto-update/restart → 200 */
export type ApiPostAutoUpdateRestartResponse = {
  ok: true;
  /** 「2 秒后重启」 */
  message: string;
};

// ─── 路由表（供 web 端 api() 泛型收窄；非 JSON 响应端点不入表） ───
export interface ApiRoutes {
  "/api/change-password": {
    POST: ApiPostChangePasswordResponse;
  };
  "/api/login": {
    POST: ApiPostLoginResponse;
  };
  "/api/logout": {
    POST: ApiPostLogoutResponse;
  };
  "/api/settings": {
    GET: ApiGetSettingsResponse;
    POST: ApiPostSettingsResponse;
  };
  "/api/io": {
    GET: ApiGetIoResponse;
  };
  "/api/status": {
    GET: ApiGetStatusResponse;
    POST: ApiPostStatusResponse;
  };
  "/api/GameBanana-login-status": {
    GET: ApiGetGameBananaLoginStatusResponse;
  };
  "/api/cred": {
    GET: ApiGetCredResponse;
  };
  "/api/games": {
    GET: ApiGetGamesResponse;
    POST: ApiPostGamesResponse;
  };
  "/api/mapping": {
    GET: ApiGetMappingResponse;
  };
  "/api/mapping/add-role": {
    POST: ApiPostMappingAddRoleResponse;
  };
  "/api/GameBanana-characters": {
    GET: ApiGetGameBananaCharactersResponse;
  };
  "/api/GameBanana-search-games": {
    GET: ApiGetGameBananaSearchGamesResponse;
  };
  "/api/GameBanana-game-info": {
    GET: ApiGetGameBananaGameInfoResponse;
  };
  "/api/GameBanana-warehouses": {
    GET: ApiGetGameBananaWarehousesResponse;
  };
  "/api/keyword-search": {
    GET: ApiGetKeywordSearchResponse;
  };
  "/api/role-mods": {
    GET: ApiGetRoleModsResponse;
  };
  "/api/search": {
    POST: ApiPostSearchResponse;
  };
  "/api/search-status": {
    GET: ApiGetSearchStatusResponse;
  };
  "/api/search/stop": {
    POST: ApiPostSearchStopResponse;
  };
  "/api/search/cache": {
    GET: ApiGetSearchCacheResponse;
  };
  "/api/search/clear": {
    POST: ApiPostSearchClearResponse;
  };
  "/api/search/import": {
    POST: ApiPostSearchImportResponse;
  };
  "/api/search/save": {
    POST: ApiPostSearchSaveResponse;
  };
  "/api/download": {
    POST: ApiPostDownloadResponse;
  };
  "/api/receive": {
    POST: ApiPostReceiveResponse;
  };
  "/api/download-selected": {
    POST: ApiPostDownloadSelectedResponse;
  };
  "/api/task": {
    GET: ApiGetTaskResponse;
  };
  "/api/task/items": {
    GET: ApiGetTaskItemsResponse;
  };
  "/api/task/done": {
    GET: ApiGetTaskDoneResponse;
  };
  "/api/task/pause": {
    POST: ApiPostTaskPauseResponse;
  };
  "/api/task/resume": {
    POST: ApiPostTaskResumeResponse;
  };
  "/api/task/stop": {
    POST: ApiPostTaskStopResponse;
  };
  "/api/task/retry-failed": {
    POST: ApiPostTaskRetryFailedResponse;
  };
  "/api/task/concurrency": {
    POST: ApiPostTaskConcurrencyResponse;
  };
  "/api/task/restore-mode": {
    POST: ApiPostTaskRestoreModeResponse;
    GET: ApiGetTaskRestoreModeResponse;
  };
  "/api/task/export": {
    GET: ApiGetTaskExportResponse;
  };
  "/api/task/import": {
    POST: ApiPostTaskImportResponse;
  };
  "/api/skip": {
    POST: ApiPostSkipResponse;
  };
  "/api/skip-all-failed": {
    POST: ApiPostSkipAllFailedResponse;
  };
  "/api/scan-incomplete": {
    POST: ApiPostScanIncompleteResponse;
  };
  "/api/scan-incomplete/download": {
    POST: ApiPostScanIncompleteDownloadResponse;
  };
  "/api/hash-query": {
    GET: ApiGetHashQueryResponse;
  };
  "/api/hash-index-status": {
    GET: ApiGetHashIndexStatusResponse;
  };
  "/api/hash-rebuild": {
    POST: ApiPostHashRebuildResponse;
  };
  "/api/hash-index-search": {
    GET: ApiGetHashIndexSearchResponse;
  };
  "/api/browse": {
    GET: ApiGetBrowseResponse;
  };
  "/api/data/import": {
    POST: ApiPostDataImportResponse;
  };
  "/api/merge-roles": {
    POST: ApiPostMergeRolesResponse;
  };
  "/api/cleanup-empty-dirs": {
    POST: ApiPostCleanupEmptyDirsResponse;
  };
  "/api/auto-update/status": {
    GET: ApiGetAutoUpdateStatusResponse;
  };
  "/api/auto-update/config": {
    POST: ApiPostAutoUpdateConfigResponse;
  };
  "/api/auto-update/check": {
    POST: ApiPostAutoUpdateCheckResponse;
  };
  "/api/auto-update/apply": {
    POST: ApiPostAutoUpdateApplyResponse;
  };
  "/api/auto-update/restart": {
    POST: ApiPostAutoUpdateRestartResponse;
  };
}

// 以上：$defs 38 个 + 端点 200 响应 60 个 + 路由 55 条
