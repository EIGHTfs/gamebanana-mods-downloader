/* 本文件由 scripts/build-web.mjs 从 web/src/ 生成，请勿手改。 */
var GameBananaWeb = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // web/product/main.ts
  var main_exports = {};
  __export(main_exports, {
    esc: () => esc,
    fmtSize: () => fmtSize,
    fmtSpeed: () => fmtSpeed,
    isTaskEnded: () => isTaskEnded,
    rowHtml: () => rowHtml,
    typeIcon: () => typeIcon
  });

  // web/shared/src/api.ts
  var AUTH_TOKEN_KEY = "auth-token";
  function readAuthToken() {
    try {
      return localStorage.getItem(AUTH_TOKEN_KEY) || "";
    } catch (_) {
      return "";
    }
  }
  function saveAuthToken(t) {
    try {
      t ? localStorage.setItem(AUTH_TOKEN_KEY, t) : localStorage.removeItem(AUTH_TOKEN_KEY);
    } catch (_) {
    }
  }
  function withAuth(opts) {
    const o = Object.assign({}, opts || {});
    const t = readAuthToken();
    if (t) o.headers = Object.assign({}, o.headers || {}, { Authorization: "Bearer " + t });
    return o;
  }
  function errorText(r, fallback) {
    const e = r?.error;
    return typeof e === "string" && e ? e : fallback;
  }
  async function api(path, method = "GET", body) {
    const opts = { method, headers: {}, credentials: "same-origin" };
    if (body !== void 0) {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body);
    }
    const r = await fetch(path, withAuth(opts));
    if (r.status === 401) {
      location.href = "/login.html";
      throw new Error("未登录");
    }
    return r.json();
  }
  (function wrapFetchForAuth() {
    const orig = window.fetch;
    if (typeof orig !== "function") return;
    window.fetch = function(input, init) {
      try {
        const url = typeof input === "string" ? input : input && input.url || "";
        const sameOrigin = url.startsWith("/") || url.startsWith(location.origin);
        if (sameOrigin && url.indexOf("/api/") !== -1) {
          const t = readAuthToken();
          if (t) {
            init = Object.assign({}, init || {});
            init.headers = Object.assign({}, init.headers || {}, { Authorization: "Bearer " + t });
          }
        }
      } catch (_) {
      }
      return orig.call(this, input, init);
    };
  })();

  // web/shared/src/state.ts
  var settings = null;
  var searchResults = [];
  var searchPollTimer = null;
  var taskPollTimer = null;
  var _toastTimer = null;
  var brand = null;
  function setSettings(value) {
    settings = value;
  }
  function setSearchResults(value) {
    searchResults = value;
  }
  function setSearchPollTimer(value) {
    searchPollTimer = value;
  }
  function setTaskPollTimer(value) {
    taskPollTimer = value;
  }
  function setToastTimer(value) {
    _toastTimer = value;
  }
  function setBrand(value) {
    brand = value;
  }

  // web/shared/src/utils.ts
  var $ = (sel) => document.querySelector(sel);
  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function setStatus(el, msg, type = "") {
    if (!el) return;
    if (!el.hasAttribute("aria-live")) el.setAttribute("aria-live", "polite");
    el.textContent = msg;
    el.className = type && type !== "status" ? "status " + type : "status";
  }
  function showToast(msg, type) {
    let el = $("#appToast");
    if (!el) {
      el = document.createElement("div");
      el.id = "appToast";
      el.className = "app-toast";
      el.setAttribute("role", "status");
      el.setAttribute("aria-live", "polite");
      el.setAttribute("aria-atomic", "true");
      document.body.appendChild(el);
    }
    el.setAttribute("aria-live", type === "err" ? "assertive" : "polite");
    el.setAttribute("role", type === "err" ? "alert" : "status");
    el.textContent = msg;
    el.className = "app-toast " + (type === "err" ? "err" : "ok") + " show";
    clearTimeout(_toastTimer);
    setToastTimer(setTimeout(() => {
      el.classList.remove("show");
    }, 3200));
  }
  function confirmDanger(msg) {
    return window.confirm(msg);
  }
  function fmtSpeed(s) {
    if (!s || s <= 0) return "";
    return s >= 1048576 ? (s / 1048576).toFixed(2) + " MB/s" : Math.round(s / 1024) + " KB/s";
  }
  function fmtSize(n) {
    const b = Number(n);
    if (!b || b < 0) return "";
    if (b < 1024) return Math.round(b) + " B";
    if (b < 1048576) return (b / 1024).toFixed(1) + " KB";
    if (b < 1073741824) return (b / 1048576).toFixed(1) + " MB";
    if (b < 1099511627776) return (b / 1073741824).toFixed(2) + " GB";
    return (b / 1099511627776).toFixed(2) + " TB";
  }
  function diffArrow(from, to) {
    return '<span class="diff-from">' + esc(from) + '</span> → <span class="diff-to">' + esc(to) + "</span>";
  }

  // web/shared/src/icons.ts
  var ICONS = {
    check: '<path d="m5 12 4 4L19 6"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    alert: '<path d="M12 3 2 20h20L12 3Z"/><path d="M12 9v5"/><path d="M12 17h.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/>',
    ban: '<circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/>',
    download: '<path d="M12 4v11M7 10l5 5 5-5"/><path d="M4 17v2a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-2"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/>',
    "folder-open": '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v1"/><path d="M3 10h18l-1.7 8.6a2 2 0 0 1-2 1.4H6.7a2 2 0 0 1-2-1.4L3 10Z"/>',
    code: '<path d="m8 8-4 4 4 4"/><path d="m16 8 4 4-4 4"/><path d="m13.5 4-3 16"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    chart: '<path d="M4 20h16"/><path d="M7 20v-8M12 20V4M17 20v-5"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06-2.83 2.83-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.04 1.56V21h-4v-.08A1.7 1.7 0 0 0 8.96 19.35a1.7 1.7 0 0 0-1.87.34l-.06.06-2.83-2.83.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.56-1.04H3v-4h.08A1.7 1.7 0 0 0 4.65 8.96a1.7 1.7 0 0 0-.34-1.87l-.06-.06 2.83-2.83.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1.04-1.56V3h4v.08A1.7 1.7 0 0 0 15.04 4.65a1.7 1.7 0 0 0 1.87-.34l.06-.06 2.83 2.83-.06.06A1.7 1.7 0 0 0 19.4 9a1.7 1.7 0 0 0 1.56 1.04H21v4h-.08A1.7 1.7 0 0 0 19.4 15Z"/>',
    save: '<path d="M5 3h11l4 4v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z"/><path d="M8 3v6h8V3"/><path d="M8 21v-7h8v7"/>',
    package: '<path d="M21 8 12 3 3 8v8l9 5 9-5V8Z"/><path d="m3 8 9 5 9-5"/><path d="M12 13v8"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1.2 1.2"/><path d="M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1.2-1.2"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/>',
    hourglass: '<path d="M7 3h10M7 21h10"/><path d="M8 3v3a4 4 0 0 0 1.6 3.2L12 11l2.4-1.8A4 4 0 0 0 16 6V3"/><path d="M8 21v-3a4 4 0 0 1 1.6-3.2L12 13l2.4 1.8A4 4 0 0 1 16 18v3"/>',
    zap: '<path d="M13 2 3 14h8l-1 8 10-12h-8l1-8Z"/>',
    "skip-forward": '<path d="M5 5l10 7-10 7V5Z"/><path d="M19 5v14"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    shuffle: '<path d="M16 3h5v5"/><path d="M4 20 21 3"/><path d="M21 16v5h-5"/><path d="m15 15 6 6"/><path d="m4 4 5 5"/>',
    eraser: '<path d="m7 21-4-4a2 2 0 0 1 0-2.8l9.2-9.2a2 2 0 0 1 2.8 0l4 4a2 2 0 0 1 0 2.8L11 21H7Z"/><path d="m14 8 5 5"/>',
    pencil: '<path d="M4 20h4l10-10-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
    heart: '<path d="M20.8 5.6a5 5 0 0 0-7.1 0L12 7.3l-1.7-1.7a5 5 0 1 0-7.1 7.1L12 21l8.8-8.3a5 5 0 0 0 0-7.1Z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 20a8 8 0 0 1 16 0"/>',
    id: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M13 10h5M13 14h3"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 16-5-5-8 8"/>',
    play: '<path d="M6 4l14 8-14 8V4Z"/>',
    pause: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
    stop: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
    "chevron-down": '<path d="m6 9 6 6 6-6"/>',
    dot: '<circle cx="12" cy="12" r="3"/>',
    banana: '<path d="M4 15c1 4 5 6 9 6 4 0 7-2 7-4"/><path d="M8 14c2 3 5 4 8 4"/><path d="M15 3c0 3-1 6-3 8"/>'
  };
  function icon(name) {
    const body = ICONS[name];
    if (!body) return "";
    return `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  }
  function paintIcons(root = document) {
    root.querySelectorAll("[data-icon]").forEach((el) => {
      el.innerHTML = icon(el.getAttribute("data-icon") || "");
    });
  }
  function setStatusIcon(el, name, text, type = "") {
    if (!el) return;
    el.innerHTML = icon(name) + " " + esc(text);
    el.className = type && type !== "status" ? "status " + type : "status";
  }
  function showToastIcon(name, text, type) {
    showToast("", type);
    const el = document.getElementById("appToast");
    if (el) el.innerHTML = icon(name) + " " + esc(text);
  }

  // web/shared/src/tabs.ts
  function activate(tab, focus) {
    const bar = tab.closest(".tabbars, .tabs-bar, #tabs") || tab.parentElement;
    const tabs = Array.from((bar || document).querySelectorAll(".tab"));
    if (bar instanceof HTMLElement) bar.style.setProperty("--active-index", String(Math.max(0, tabs.indexOf(tab))));
    tabs.forEach((t) => {
      const on = t === tab;
      t.classList.toggle("active", on);
      t.setAttribute("aria-selected", on ? "true" : "false");
      t.setAttribute("tabindex", on ? "0" : "-1");
    });
    document.querySelectorAll(".tab-panel").forEach((p) => {
      const on = "panel-" + (tab.dataset.tab || "") === p.id;
      p.classList.toggle("active", on);
      p.setAttribute("aria-hidden", on ? "false" : "true");
    });
    try {
      history.replaceState(null, "", "#" + tab.dataset.tab);
    } catch (_) {
    }
    if (focus) tab.focus();
  }
  function bindTabs() {
    document.querySelectorAll(".tab").forEach((tab) => {
      tab.addEventListener("click", () => activate(tab, false));
      tab.addEventListener("keydown", (e) => {
        const key = e.key;
        if (key !== "ArrowRight" && key !== "ArrowLeft" && key !== "Home" && key !== "End" && key !== "Enter" && key !== " ") return;
        const bar = tab.closest(".tabbars, .tabs-bar, #tabs") || tab.parentElement;
        const tabs = Array.from((bar || document).querySelectorAll(".tab"));
        const i = tabs.indexOf(tab);
        e.preventDefault();
        if (key === "Enter" || key === " ") {
          activate(tab, true);
          return;
        }
        let next = i;
        if (key === "ArrowRight") next = (i + 1) % tabs.length;
        else if (key === "ArrowLeft") next = (i - 1 + tabs.length) % tabs.length;
        else if (key === "Home") next = 0;
        else if (key === "End") next = tabs.length - 1;
        if (tabs[next]) activate(tabs[next], true);
      });
    });
    window.addEventListener("hashchange", () => {
      const name = location.hash.replace(/^#/, "");
      if (name && document.querySelector(`.tab[data-tab="${name}"]`)) switchTab(name);
    });
    const initial = location.hash.replace(/^#/, "");
    if (initial && document.querySelector(`.tab[data-tab="${initial}"]`)) switchTab(initial);
  }
  function switchTab(name) {
    const tab = document.querySelector(`.tab[data-tab="${name}"]`);
    if (tab) activate(tab, false);
  }
  function renderTabBar(tabs) {
    const bar = $("#tabs");
    if (!bar) return;
    bar.setAttribute("role", "tablist");
    bar.innerHTML = "";
    tabs.forEach((t, i) => {
      const el = document.createElement("div");
      el.className = "tab" + (i === 0 ? " active" : "");
      el.dataset.tab = t.id;
      el.id = "tab-" + t.id;
      el.setAttribute("role", "tab");
      el.setAttribute("aria-selected", i === 0 ? "true" : "false");
      el.setAttribute("aria-controls", "panel-" + t.id);
      el.setAttribute("tabindex", i === 0 ? "0" : "-1");
      el.innerHTML = t.label;
      bar.appendChild(el);
    });
  }
  function mountPanels(tabs) {
    const container = $(".container");
    if (!container) return;
    tabs.forEach((t, i) => {
      let panel = $("#panel-" + t.id);
      if (!panel) {
        panel = document.createElement("div");
        panel.className = "tab-panel" + (i === 0 ? " active" : "");
        panel.id = "panel-" + t.id;
        container.appendChild(panel);
      }
      panel.setAttribute("role", "tabpanel");
      panel.setAttribute("aria-labelledby", "tab-" + t.id);
      panel.setAttribute("aria-hidden", i === 0 ? "false" : "true");
      if (t.html !== void 0) panel.innerHTML = t.html;
    });
  }

  // web/shared/src/theme.ts
  function bindTheme(storageKey) {
    const btn = $("#themeBtn");
    const isNight = () => document.documentElement.getAttribute("data-theme") === "night";
    const apply = () => {
      const label = isNight() ? "切换到白天模式" : "切换到夜间模式";
      if (btn) {
        btn.innerHTML = icon(isNight() ? "sun" : "moon");
        btn.setAttribute("aria-label", label);
        btn.title = label;
      }
      try {
        localStorage.setItem(storageKey, isNight() ? "night" : "day");
      } catch (_) {
      }
    };
    if (btn) btn.addEventListener("click", () => {
      if (isNight()) document.documentElement.removeAttribute("data-theme");
      else document.documentElement.setAttribute("data-theme", "night");
      apply();
    });
    apply();
  }

  // web/shared/src/session.ts
  function bindLogout() {
    $("#logoutBtn").addEventListener("click", async () => {
      try {
        await api("/api/logout", "POST", {});
      } catch (_) {
      }
      saveAuthToken("");
      location.href = "/login.html";
    });
  }

  // web/shared/src/element-prefix.ts
  var ELEMENT_PREFIX = "app";
  function elementId(name) {
    return `${ELEMENT_PREFIX}-${name}`;
  }

  // web/shared/src/topbar-menu.ts
  var MOBILE_MEDIA_QUERY = "(max-width: 899px)";
  function bindTopbarMenu() {
    const moreButton = $("#" + elementId("more-button"));
    const menu = $("#" + elementId("bar-menu"));
    const backdrop = $("#" + elementId("bar-backdrop"));
    const barInfo = $("#" + elementId("bar-info"));
    if (!moreButton || !menu) return;
    const topbarRight = moreButton.parentElement;
    const topbar = menu.closest(".app-bar");
    const mobileQuery = window.matchMedia(MOBILE_MEDIA_QUERY);
    let opened = false;
    const placeBarInfo = () => {
      if (!barInfo || !topbarRight) return;
      if (mobileQuery.matches) {
        if (barInfo.parentElement !== menu) menu.insertBefore(barInfo, menu.firstElementChild);
      } else if (barInfo.parentElement !== topbarRight) {
        topbarRight.insertBefore(barInfo, topbarRight.firstElementChild);
      }
    };
    const setOpened = (nextOpened) => {
      if (nextOpened === opened) return;
      opened = nextOpened;
      menu.classList.toggle("open", nextOpened);
      if (topbar) topbar.classList.toggle("app-bar-menu-open", nextOpened);
      moreButton.setAttribute("aria-expanded", nextOpened ? "true" : "false");
      if (backdrop) backdrop.hidden = !(nextOpened && mobileQuery.matches);
      if (nextOpened) {
        const firstFocusable = menu.querySelector("a[href], button:not([disabled])");
        if (firstFocusable) firstFocusable.focus();
      } else {
        moreButton.focus();
      }
    };
    moreButton.addEventListener("click", () => setOpened(!opened));
    if (backdrop) backdrop.addEventListener("click", () => setOpened(false));
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && opened) setOpened(false);
    });
    document.addEventListener("click", (event) => {
      if (!opened || mobileQuery.matches) return;
      const target = event.target;
      if (!menu.contains(target) && !moreButton.contains(target)) setOpened(false);
    });
    mobileQuery.addEventListener("change", () => {
      if (opened) setOpened(false);
      placeBarInfo();
    });
    placeBarInfo();
  }

  // web/shared/src/settings-container.ts
  async function mountSettingsSections(sections, ctx) {
    const host = $("#panel-settings");
    if (host && sections.some((section) => section.html)) {
      host.innerHTML = "";
      let opened = false;
      for (const section of sections) {
        if (!section.html) continue;
        const group = document.createElement("details");
        group.className = "setting-group";
        if (!opened) {
          group.open = true;
          opened = true;
        }
        const summary = document.createElement("summary");
        summary.innerHTML = `<span class="setting-group-title">${section.title || section.id}</span>`;
        group.appendChild(summary);
        const body = document.createElement("div");
        body.className = "group-body";
        const content = document.createElement("div");
        content.innerHTML = section.html;
        const heading = content.querySelector("h2");
        if (heading) heading.remove();
        while (content.firstChild) body.appendChild(content.firstChild);
        group.appendChild(body);
        host.appendChild(group);
      }
    }
    for (const section of sections) {
      if (section.mount) await section.mount(ctx);
    }
  }

  // web/shared/src/index.ts
  async function boot(manifest2) {
    setBrand(manifest2.brand);
    window.api = api;
    window.esc = esc;
    window.icon = icon;
    paintIcons();
    const ctx = {
      api,
      toast: (msg, kind) => showToast(msg, kind),
      brand: manifest2.brand
    };
    try {
      const st = await api("/api/status");
      if (st.ok && st.needsSetup) {
        const w = $("#noPwdWarn");
        if (w) w.hidden = false;
        const lb = $("#logoutBtn");
        if (lb) lb.hidden = true;
      } else if (st.ok && st.needsAuth) {
        const s = await api("/api/settings");
        if (s.ok !== true) {
          location.href = "/login.html";
          return ctx;
        }
      }
    } catch (_) {
    }
    renderTabBar(manifest2.tabs);
    mountPanels(manifest2.tabs);
    bindTabs();
    bindTheme(manifest2.brand.themeKey || manifest2.brand.prefix + "-theme");
    bindLogout();
    bindTopbarMenu();
    document.addEventListener("click", (event) => {
      document.querySelectorAll("details.menu-details[open]").forEach((menu) => {
        if (!menu.contains(event.target)) menu.removeAttribute("open");
      });
    });
    for (const tab of manifest2.tabs) {
      if (tab.mount) await tab.mount(ctx);
    }
    await mountSettingsSections(manifest2.settings.sections, ctx);
    if (manifest2.afterInit) await manifest2.afterInit(ctx);
    return ctx;
  }

  // web/product/brand.ts
  var PREFIX = "GameBanana";
  var BRAND = {
    prefix: PREFIX,
    title: "GameBanana Mod Downloader",
    themeKey: `${PREFIX}-theme`
  };

  // web/src/state.ts
  var renderedIds = /* @__PURE__ */ new Set();
  var lightboxEl = null;
  var __renderTaskCache = { fingerprint: "", html: "" };
  var mergePlan = [];
  var emptyPlan = [];
  function setLightboxEl(value) {
    lightboxEl = value;
  }
  function setMergePlan(value) {
    mergePlan = value;
  }
  function setEmptyPlan(value) {
    emptyPlan = value;
  }

  // web/src/utils.ts
  function downloadJsonFile(obj, filename) {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename || "download.json";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 300);
  }
  function fmtTs(ts) {
    if (!ts) return "-";
    const d = new Date(ts * 1e3);
    return isNaN(d.getTime()) ? "-" : d.toLocaleString("zh-CN", { hour12: false });
  }
  function typeIcon(t) {
    switch (t) {
      case "file":
        return icon("package");
      case "image":
        return icon("image");
      case "blocked":
        return icon("ban");
      case "skipped":
        return icon("skip-forward");
      case "error":
        return icon("alert");
      default:
        return icon("dot");
    }
  }
  function typeLabel(t) {
    switch (t) {
      case "file":
        return "文件";
      case "image":
        return "图片";
      case "blocked":
        return "已屏蔽";
      case "skipped":
        return "已忽略";
      case "error":
        return "错误";
      default:
        return t;
    }
  }

  // web/shared/src/search-shell.ts
  function bindSearchShell(strategy) {
    bindSearchDates();
    bindSearchStopClear(strategy);
    bindSearchExportImport(strategy);
    bindSearchSelectAll(strategy);
    bindSearchSave();
  }
  function localDate(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  function bindSearchDates() {
    const today = window.SearchDateRange && SearchDateRange.todayYmd() || localDate(/* @__PURE__ */ new Date());
    if ($("#searchStart") && !$("#searchStart").value) $("#searchStart").value = today;
    if ($("#searchEnd") && !$("#searchEnd").value) $("#searchEnd").value = today;
    if (window.SearchDateRange && $("#searchStart") && $("#searchEnd")) {
      SearchDateRange.bindInputs($("#searchStart"), $("#searchEnd"), function() {
        setStatus($("#searchStatus"), "已自动修正日期范围");
      });
    }
    $("#earliestBtn").addEventListener("click", () => {
      $("#searchStart").value = window.SearchDateRange && SearchDateRange.EARLIEST || "2000-01-01";
      if (window.SearchDateRange && $("#searchEnd")) {
        const r = SearchDateRange.enforceDateRules($("#searchStart").value, $("#searchEnd").value);
        $("#searchStart").value = r.startDate;
        $("#searchEnd").value = r.endDate;
      }
      setStatus($("#searchStatus"), "开始日期已设为最早（2000-01-01）");
    });
  }
  function bindSearchStopClear(strategy) {
    $("#stopSearchBtn").addEventListener("click", async () => {
      await api("/api/search/stop", "POST", {});
      $("#stopSearchBtn").style.display = "none";
      $("#searchBtn").disabled = false;
      setStatus($("#searchStatus"), "已停止搜索（保留已找到的结果）");
    });
    $("#clearSearchBtn").addEventListener("click", async () => {
      if (!confirmDanger("清空搜索列表？当前结果会被删除，无法恢复。")) return;
      setSearchResults([]);
      strategy.renderResults(true);
      await api("/api/search/clear", "POST", {});
      setStatus($("#searchStatus"), "列表已清空");
    });
  }
  function bindSearchExportImport(strategy) {
    $("#exportSearchBtn").addEventListener("click", async () => {
      try {
        const r = await fetch("/api/search/export", withAuth({}));
        if (r.status === 401) {
          location.href = "/login.html";
          return;
        }
        const blob = await r.blob();
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `${brand.prefix}-search-records-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.jsonl`;
        a.click();
        URL.revokeObjectURL(a.href);
        setStatus($("#searchStatus"), "已导出搜索记录 JSONL", "ok");
      } catch (e) {
        setStatus($("#searchStatus"), "导出失败: " + e.message, "err");
      }
    });
    $("#importSearchBtn").addEventListener("click", () => {
      $("#importSearchFile").click();
    });
    $("#importSearchFile").addEventListener("change", async (ev) => {
      const file = ev.target.files && ev.target.files[0];
      if (!file) return;
      setStatus($("#searchStatus"), "正在导入 " + file.name + " …");
      try {
        const text = await file.text();
        if (!text.trim()) {
          setStatus($("#searchStatus"), "导入失败: 文件是空的", "err");
          ev.target.value = "";
          return;
        }
        const r = await api("/api/search/import", "POST", { json: text });
        if (r.ok !== true) throw new Error(r.error || "导入失败");
        const c = await api("/api/search/cache");
        if (c.ok && c.cache && c.cache.results) {
          setSearchResults(c.cache.results);
          strategy.renderResults(true);
        }
        setStatusIcon($("#searchStatus"), "check", `导入完成：新增 ${r.added} 条，覆盖 ${r.replaced} 条，当前共 ${r.total} 条`, "ok");
      } catch (e) {
        setStatus($("#searchStatus"), "导入失败: " + e.message, "err");
      } finally {
        ev.target.value = "";
      }
    });
  }
  function bindSearchSelectAll(strategy) {
    $("#selectAllBtn").addEventListener("click", () => strategy.selectAll());
    $("#selectNoneBtn").addEventListener("click", () => {
      document.querySelectorAll("#searchResultList input[type=checkbox]").forEach((cb) => cb.checked = false);
    });
  }
  function bindSearchSave() {
    $("#saveSearchBtn").addEventListener("click", async () => {
      try {
        const r = await api("/api/search/save", "POST", { results: searchResults });
        if (r.ok !== true) throw new Error(r.error || "保存失败");
        setStatusIcon($("#searchStatus"), "check", `已保存 ${r.total} 条到 search_cache.json`, "ok");
      } catch (e) {
        setStatus($("#searchStatus"), "保存失败: " + e.message, "err");
      }
    });
  }

  // web/src/download.ts
  function currentDownloadToggles() {
    const filesEl = $("#dlToggleFiles");
    const imagesEl = $("#dlToggleImages");
    return {
      files: filesEl ? filesEl.checked : true,
      images: imagesEl ? imagesEl.checked : true
    };
  }
  async function persistDownloadToggles() {
    const downloadToggles = currentDownloadToggles();
    try {
      const r = await api("/api/settings", "POST", { downloadToggles });
      if (r && r.ok && r.settings) setSettings(r.settings);
    } catch (_) {
    }
    return downloadToggles;
  }
  function bindDownloadToggles() {
    ["dlToggleFiles", "dlToggleImages"].forEach((id) => {
      const el = $("#" + id);
      if (!el) return;
      el.addEventListener("change", () => {
        persistDownloadToggles();
      });
    });
  }
  function bindBatch() {
    $("#batchBtn").addEventListener("click", async () => {
      const links = $("#batchInput").value.split("\n").map((s) => s.trim()).filter((s) => s);
      if (!links.length) {
        $("#batchStatus").textContent = "请输入链接";
        return;
      }
      $("#batchBtn").disabled = true;
      $("#batchStatus").textContent = "启动中…";
      try {
        await persistDownloadToggles();
        const r = await api("/api/download", "POST", { links });
        if (r.ok !== true) throw new Error(r.error || "启动失败");
        $("#batchStatus").textContent = `已启动后台下载（${links.length} 个 mod），进度见「下载进度」标签`;
        $("#batchStatus").className = "status ok";
        switchTab("progress");
      } catch (e) {
        $("#batchStatus").textContent = "启动失败：" + e.message;
        $("#batchStatus").className = "status err";
      } finally {
        $("#batchBtn").disabled = false;
      }
    });
    $("#clearBtn").addEventListener("click", () => {
      $("#batchInput").value = "";
      $("#batchStatus").textContent = "";
    });
  }
  function loadGameSelects() {
    api("/api/games").then((r) => {
      if (!(r && r.ok && r.games)) return;
      const opts = '<option value="">— 请选择游戏 —</option>' + Object.entries(r.games).map(([name, entry]) => `<option value="${esc(name)}">${esc(entry && entry.cn ? entry.cn + "（" + name + "）" : name)}</option>`).join("");
      $("#searchGameSelect").innerHTML = opts;
      const mm = $("#mmGameSelect");
      if (mm) mm.innerHTML = opts;
      const mmAdd = $("#mmAddGame");
      if (mmAdd) mmAdd.innerHTML = opts;
      const mmEmpty = $("#mmEmptyGame");
      if (mmEmpty) mmEmpty.innerHTML = opts;
      const hrg = $("#hashRebuildGame");
      if (hrg) {
        const saved = hrg.value;
        hrg.innerHTML = '<option value="">全部游戏</option>' + Object.entries(r.games).map(([name, entry]) => `<option value="${esc(name)}">${esc(entry && entry.cn ? entry.cn + "（" + name + "）" : name)}</option>`).join("");
        hrg.value = saved;
      }
    }).catch(() => {
    });
  }

  // web/src/search.ts
  function bindSearch() {
    bindSearchShell({
      renderResults: renderSearchResults,
      selectAll: selectAllByFilter
    });
    bindSearchStart();
    bindSearchDownloadSelected();
  }
  function selectAllByFilter() {
    const wantNormal = $("#filterNormal").checked;
    const wantNsfw = $("#filterNsfw").checked;
    const byId = new Map(searchResults.map((x) => [String(x.modId), x]));
    document.querySelectorAll("#searchResultList input[type=checkbox]").forEach((cb) => {
      const it = byId.get(cb.id.replace(/^cb-/, ""));
      cb.checked = !!it && (it.isNsfw ? wantNsfw : wantNormal);
    });
  }
  function bindSearchStart() {
    $("#searchBtn").addEventListener("click", async () => {
      const range = window.SearchDateRange ? SearchDateRange.enforceDateRules($("#searchStart").value, $("#searchEnd").value) : { startDate: $("#searchStart").value || "2000-01-01", endDate: $("#searchEnd").value };
      $("#searchStart").value = range.startDate;
      $("#searchEnd").value = range.endDate;
      const startDate = range.startDate || "2000-01-01";
      const endDate = range.endDate;
      if (!endDate) {
        $("#searchStatus").textContent = "请选择结束日期";
        return;
      }
      const game = $("#searchGameSelect").value;
      if (!game) {
        $("#searchStatus").textContent = "请选择要筛选的游戏";
        return;
      }
      const contentFilter = [];
      if ($("#filterNormal").checked) contentFilter.push("normal");
      if ($("#filterNsfw").checked) contentFilter.push("nsfw");
      if (!contentFilter.length) {
        $("#searchStatus").textContent = "请至少选择一个内容分级";
        return;
      }
      $("#searchBtn").disabled = true;
      $("#searchStatus").textContent = "启动搜索…";
      try {
        try {
          await api("/api/search/stop", "POST", {});
        } catch (_) {
        }
        setSearchResults([]);
        const resEl = $("#searchResult");
        if (resEl) resEl.innerHTML = "";
        const r = await api("/api/search", "POST", { startDate, endDate, contentFilter, games: [game] });
        if (r.ok !== true) throw new Error(r.error || "启动失败");
        $("#searchStatus").textContent = "搜索中…（后台运行，可切换标签）";
        $("#searchStatus").className = "status";
        $("#stopSearchBtn").style.display = "inline-block";
        startSearchPoll();
      } catch (e) {
        $("#searchStatus").textContent = "搜索失败：" + e.message;
        $("#searchStatus").className = "status err";
        $("#searchBtn").disabled = false;
      }
    });
  }
  function bindSearchDownloadSelected() {
    $("#downloadSelectedBtn").addEventListener("click", async () => {
      const checkedIds = new Set(
        Array.from(document.querySelectorAll("#searchResultList input[type=checkbox]")).filter((cb) => cb.checked).map((cb) => cb.id.replace(/^cb-/, ""))
      );
      const selected = searchResults.filter((it) => checkedIds.has(String(it.modId)));
      if (!selected.length) {
        $("#searchStatus").textContent = "请先勾选要下载的 mod";
        return;
      }
      $("#searchStatus").textContent = `正在启动 ${selected.length} 个 mod 的下载…`;
      try {
        await persistDownloadToggles();
        const r = await api("/api/download-selected", "POST", { items: selected });
        if (r.ok !== true) throw new Error(r.error || "启动失败");
        $("#searchStatus").textContent = `已启动后台下载（${selected.length} 个 mod），进度见「下载进度」标签`;
        $("#searchStatus").className = "status ok";
        switchTab("progress");
      } catch (e) {
        $("#searchStatus").textContent = "启动失败：" + e.message;
        $("#searchStatus").className = "status err";
      }
    });
  }
  async function keywordSearch() {
    const q = ($("#kwInput").value || "").trim();
    const game = $("#searchGameSelect").value;
    const st = $("#kwStatus");
    if (!q || !game) {
      if (st) setStatus(st, "请输入关键词并选择游戏", "err");
      return;
    }
    if (st) {
      setStatus(st, "搜索中…", "");
    }
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const r = await api("/api/keyword-search?q=" + encodeURIComponent(q) + "&game=" + encodeURIComponent(game) + "&perpage=50&max=100");
        if (r.ok !== true) throw new Error(r.error || "search failed");
        setSearchResults(r.results || []);
        const wantNormal = $("#filterNormal") ? $("#filterNormal").checked : true;
        const wantNsfw = $("#filterNsfw") ? $("#filterNsfw").checked : true;
        if (!(wantNormal && wantNsfw)) {
          setSearchResults(searchResults.filter((it) => it.isNsfw ? wantNsfw : wantNormal));
        }
        renderSearchResults(true);
        if (st) {
          const norm = r.normalized ? `（${r.normalized.from} → ${r.normalized.to}）` : "";
          st.textContent = `关键词「${q}」${norm}: ${searchResults.length} 个结果${wantNormal && wantNsfw ? "" : "（已按分级筛选）"}`;
          st.className = "status ok";
        }
        return;
      } catch (e) {
        if (attempt < 2) {
          if (st) {
            setStatus(st, "网络抖动，重试 " + (attempt + 1) + "/2…", "");
          }
          await new Promise((r2) => setTimeout(r2, 1500));
        } else {
          if (st) setStatus(st, "搜索失败: " + e.message, "err");
        }
      }
    }
  }
  function bindKeywordSearch() {
    $("#kwSearchBtn").addEventListener("click", keywordSearch);
    $("#kwInput").addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.isComposing) keywordSearch();
    });
    const roleInput = $("#kwRoleInput");
    const roleCombo = $("#kwRoleCombo");
    let kwRoleChars = [];
    $("#searchGameSelect").addEventListener("change", async () => {
      const game = $("#searchGameSelect").value;
      if (!game) {
        roleInput.disabled = true;
        roleInput.value = "";
        kwRoleChars = [];
        return;
      }
      roleInput.disabled = false;
      roleInput.placeholder = "加载角色…";
      const st = $("#kwStatus");
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const r = await api(`/api/${BRAND.prefix}-characters?game=` + encodeURIComponent(game));
          if (r.ok !== true) throw new Error(r.error || "获取失败");
          kwRoleChars = (r.characters || []).map((c) => typeof c === "string" ? c : c.name).filter(Boolean);
          roleInput.placeholder = "输入过滤";
          if (st) setStatus(st, `已加载 ${kwRoleChars.length} 个角色${r.fromCache ? "（缓存）" : ""}（选角色后自动搜索；设置页可手动刷新）`, "ok");
          return;
        } catch (e) {
          if (attempt === 0) {
            if (st) {
              setStatus(st, "获取角色列表失败，重试…", "");
            }
            await new Promise((r2) => setTimeout(r2, 1200));
          } else {
            if (st) setStatus(st, "获取角色列表失败: " + e.message, "err");
            roleInput.placeholder = "加载失败，可手动输入";
          }
        }
      }
    });
    function renderRoleCombo(filter) {
      const q = String(filter || "").trim().toLowerCase();
      const matched = q ? kwRoleChars.filter((c) => c.toLowerCase().includes(q)) : kwRoleChars;
      const shown = matched.slice(0, 20);
      if (!shown.length) {
        roleCombo.innerHTML = '<div class="combo-empty">无匹配角色</div>';
        roleCombo.style.display = "block";
        return;
      }
      roleCombo.innerHTML = shown.map((c) => `<div class="combo-item" data-v="${esc(c)}">${esc(c)}</div>`).join("");
      roleCombo.style.display = "block";
    }
    roleInput.addEventListener("focus", () => {
      if (!roleInput.disabled) renderRoleCombo(roleInput.value);
    });
    roleInput.addEventListener("input", () => renderRoleCombo(roleInput.value));
    roleInput.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        const items = document.querySelectorAll("#kwRoleCombo .combo-item");
        if (items.length) {
          e.preventDefault();
          const cur = document.querySelector("#kwRoleCombo .combo-item.hover") || items[0];
          cur.classList.remove("hover");
          (cur.nextElementSibling || items[0]).classList.add("hover");
        }
      } else if (e.key === "ArrowUp") {
        const items = document.querySelectorAll("#kwRoleCombo .combo-item");
        if (items.length) {
          e.preventDefault();
          const cur = document.querySelector("#kwRoleCombo .combo-item.hover") || items[0];
          cur.classList.remove("hover");
          (cur.previousElementSibling || items[items.length - 1]).classList.add("hover");
        }
      } else if (e.key === "Enter" && !e.isComposing) {
        const cur = document.querySelector("#kwRoleCombo .combo-item.hover");
        if (cur) {
          e.preventDefault();
          roleInput.value = cur.dataset.v;
          roleCombo.style.display = "none";
          pickRole(cur.dataset.v);
        }
      } else if (e.key === "Escape") {
        roleCombo.style.display = "none";
      }
    });
    document.addEventListener("click", (e) => {
      const item = e.target.closest && e.target.closest("#kwRoleCombo .combo-item");
      if (item) {
        roleInput.value = item.dataset.v;
        roleCombo.style.display = "none";
        pickRole(item.dataset.v);
        return;
      }
      if (!e.target.closest("#kwRoleInput") && !e.target.closest("#kwRoleCombo")) roleCombo.style.display = "none";
    });
    async function pickRole(name) {
      const game = $("#searchGameSelect").value;
      const st = $("#kwStatus");
      if (!game) {
        if (st) setStatus(st, "请先选择游戏", "err");
        return;
      }
      if (!name) {
        if (st) setStatus(st, "请先选择角色", "err");
        return;
      }
      if (st) setStatus(st, `按角色「${name}」的分类抓取…`, "");
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const r = await api("/api/role-mods?game=" + encodeURIComponent(game) + "&role=" + encodeURIComponent(name) + "&perpage=100");
          if (r.ok !== true) throw new Error(r.error || "抓取失败");
          setSearchResults(r.results || []);
          const wantNormal = $("#filterNormal") ? $("#filterNormal").checked : true;
          const wantNsfw = $("#filterNsfw") ? $("#filterNsfw").checked : true;
          if (!(wantNormal && wantNsfw)) {
            setSearchResults(searchResults.filter((it) => it.isNsfw ? wantNsfw : wantNormal));
          }
          renderSearchResults(true);
          if (st) {
            st.textContent = `角色「${name}」（分类 ${r.catId || "-"}）: ${searchResults.length} 个结果${wantNormal && wantNsfw ? "" : "（已按分级筛选）"}`;
            st.className = "status ok";
          }
          return;
        } catch (e) {
          if (attempt < 2) {
            if (st) {
              setStatus(st, "网络抖动，重试 " + (attempt + 1) + "/2…", "");
            }
            await new Promise((r2) => setTimeout(r2, 1500));
          } else {
            if (st) setStatus(st, "抓取失败: " + e.message, "err");
          }
        }
      }
    }
    $("#roleSearchBtn").addEventListener("click", () => pickRole(($("#kwRoleInput").value || "").trim()));
  }
  function startSearchPoll() {
    if (searchPollTimer) clearInterval(searchPollTimer);
    let inFlight = false;
    setSearchPollTimer(setInterval(async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const r = await api("/api/search-status");
        if (r.ok !== true) return;
        const t = r.task;
        if (!t) return;
        if (t.status === "running") {
          $("#searchStatus").textContent = t.message + "（后台运行中）";
        } else {
          clearInterval(searchPollTimer);
          setSearchPollTimer(null);
          $("#searchBtn").disabled = false;
          $("#stopSearchBtn").style.display = "none";
          $("#searchStatus").textContent = t.message;
          $("#searchStatus").className = "status ok";
        }
        if (t.results) {
          setSearchResults(t.results);
          renderSearchResults();
        }
      } catch (_) {
      } finally {
        inFlight = false;
      }
    }, 2e3));
  }
  function renderSearchResults(reset = false) {
    const list = $("#searchResultList");
    $("#resultCount").textContent = `共 ${searchResults.length} 个`;
    if (!searchResults.length) {
      list.innerHTML = '<div class="empty">暂无结果</div>';
      renderedIds.clear();
      return;
    }
    const firstKey = String(searchResults[0].modId);
    const needFull = reset === true || !list.querySelector(".result-item") || searchResults.length < renderedIds.size || !renderedIds.has(firstKey);
    if (needFull) {
      list.innerHTML = "";
      renderedIds.clear();
    }
    const rowHtml2 = (it) => `
    <div class="result-item">
      <input type="checkbox" id="cb-${it.modId}" aria-label="选择 ${esc(it.name)}">
      <span class="badge ${it.isNsfw ? "nsfw" : "normal"}">${it.isNsfw ? "NSFW" : "普通"}</span>
      <span class="name"><a href="${esc(it.profileUrl)}" target="_blank">${esc(it.name)}</a></span>
      <span class="meta">${esc(it.game)} · ${esc(it.author)}</span>
      <span class="meta">${(() => {
      const a = fmtTs(it.dateAdded);
      return a !== "-" ? a : fmtTs(it.dateUpdated);
    })()}</span>
    </div>`;
    const frag = document.createDocumentFragment();
    let added = 0;
    for (const it of searchResults) {
      const key = String(it.modId);
      if (renderedIds.has(key)) continue;
      const tmp = document.createElement("div");
      tmp.innerHTML = rowHtml2(it);
      frag.appendChild(tmp.firstElementChild);
      renderedIds.add(key);
      added++;
    }
    if (added) list.appendChild(frag);
  }

  // web/src/lightbox.ts
  var lastFocus = null;
  function closeLightbox() {
    if (!lightboxEl) return;
    lightboxEl.remove();
    setLightboxEl(null);
    document.removeEventListener("keydown", onLightboxKey);
    document.removeEventListener("wheel", onLightboxWheel);
    if (lastFocus && typeof lastFocus.focus === "function") lastFocus.focus();
    lastFocus = null;
  }
  function onLightboxKey(e) {
    if (e.key === "Escape") {
      closeLightbox();
      return;
    }
    if (e.key === "Tab" && lightboxEl) {
      const btn = lightboxEl.querySelector(".lightbox-close");
      if (btn) {
        e.preventDefault();
        btn.focus();
      }
    }
  }
  function onLightboxWheel() {
    closeLightbox();
  }
  function openLightbox(src, cap) {
    closeLightbox();
    lastFocus = document.activeElement;
    const mask = document.createElement("div");
    mask.className = "lightbox-mask";
    mask.setAttribute("role", "dialog");
    mask.setAttribute("aria-modal", "true");
    mask.setAttribute("aria-label", cap || "图片预览");
    mask.tabIndex = -1;
    const img = document.createElement("img");
    img.className = "lightbox-img";
    img.src = src;
    img.alt = cap || "";
    mask.appendChild(img);
    if (cap) {
      const c = document.createElement("div");
      c.className = "lightbox-cap";
      c.textContent = cap;
      mask.appendChild(c);
    }
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "lightbox-close";
    closeBtn.setAttribute("aria-label", "关闭预览");
    closeBtn.innerHTML = icon("x");
    closeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      closeLightbox();
    });
    mask.appendChild(closeBtn);
    mask.addEventListener("click", (e) => {
      if (e.target === mask) closeLightbox();
    });
    document.body.appendChild(mask);
    setLightboxEl(mask);
    document.addEventListener("keydown", onLightboxKey);
    document.addEventListener("wheel", onLightboxWheel);
    closeBtn.focus();
  }

  // web/src/interactions.ts
  function bindRowActionDelegation() {
    document.addEventListener("click", async (ev) => {
      const thumbEl = ev.target.closest && ev.target.closest(".row-thumb-clickable");
      if (thumbEl) {
        ev.preventDefault();
        openLightbox(thumbEl.dataset.full || thumbEl.src, thumbEl.dataset.cap || "");
        return;
      }
      const errCopy = ev.target.closest(".mm-err-copy");
      if (errCopy) {
        ev.preventDefault();
        const txt = errCopy.dataset.copy || errCopy.textContent || "";
        try {
          if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(txt);
          } else {
            const ta = document.createElement("textarea");
            ta.value = txt;
            ta.style.position = "fixed";
            ta.style.opacity = "0";
            document.body.appendChild(ta);
            ta.select();
            document.execCommand("copy");
            document.body.removeChild(ta);
          }
          showToast("已复制错误文本", "ok");
        } catch (_) {
          showToast("复制失败，请手动选中复制", "err");
        }
        return;
      }
      const retryBtn = ev.target.closest(".mm-retry-btn");
      if (retryBtn) {
        ev.preventDefault();
        const r = await api("/api/task/retry-failed", "POST", { url: retryBtn.dataset.url || "", path: retryBtn.dataset.path || "" });
        if (r && r.ok) {
          if (r.message) showFeedback(r.message, "ok");
          try {
            const t = await loadTaskView();
            if (t) renderTask(t);
          } catch (_) {
          }
        } else showFeedback(errorText(r, "重试失败"), "err");
        return;
      }
      const skipBtn = ev.target.closest(".mm-skip-btn");
      if (skipBtn) {
        ev.preventDefault();
        const r = await api("/api/skip", "POST", { url: skipBtn.dataset.url, path: skipBtn.dataset.path });
        if (r && r.ok) {
          try {
            const t = await loadTaskView();
            if (t) renderTask(t);
          } catch (_) {
          }
        } else showFeedback(errorText(r, "跳过失败"), "err");
        return;
      }
    });
  }
  function bindConcurrencyControl() {
    $("#concurrencyBtn").addEventListener("click", async () => {
      const btn = $("#concurrencyBtn");
      const input = $("#concurrencyInput");
      const st = $("#concurrencyStatus");
      const v = parseInt(input.value, 10);
      if (!v || v < 1) {
        if (st) setStatus(st, "并发数无效（至少 1）", "err");
        return;
      }
      btn.disabled = true;
      btn.textContent = "应用中…";
      if (st) {
        setStatus(st, "应用并发数…", "");
      }
      try {
        const r = await api("/api/task/concurrency", "POST", { concurrency: v });
        if (r && r.ok) {
          input.value = r.concurrency;
          if (st) setStatusIcon(st, "check", "并发数已设为 " + r.concurrency, "ok");
          try {
            const t = await api("/api/task");
            if (t.ok && t.task) renderTask(t.task);
          } catch (_) {
          }
        } else {
          if (st) setStatus(st, "应用失败：" + errorText(r, "未知错误"), "err");
        }
      } catch (e) {
        if (st) setStatus(st, "应用失败：" + (e.message || String(e)), "err");
      } finally {
        btn.disabled = false;
        btn.textContent = "应用";
      }
    });
  }
  function bindRestoreMode() {
    const rmToggle = $("#restoreModeToggle");
    if (!rmToggle) return;
    const rmHint = $("#restoreModeHint");
    window.__setRestoreModeDisabled = (task) => {
      const busy = task && (task.status === "running" || task.status === "paused" || task.status === "preparing" || task.status === "done");
      rmToggle.disabled = !!busy;
      if (rmHint) {
        if (rmToggle.disabled) rmHint.textContent = "有任务进行中/已暂停，停止或完成后才能修改";
        else rmHint.textContent = rmToggle.checked ? "当前开启：需下载的项会直接跳过（只找回/归位）" : "当前关闭：正常下载";
      }
    };
    const applyRm = (on) => {
      rmToggle.checked = on;
      if (rmHint) {
        rmHint.textContent = on ? "当前开启：需下载的项会直接跳过（只找回/归位）" : "当前关闭：正常下载";
        rmHint.style.color = on ? "#c62828" : "";
      }
    };
    api("/api/task/restore-mode").then((r) => {
      if (r && r.ok) applyRm(r.restoreOnly);
    }).catch(() => {
    });
    rmToggle.addEventListener("change", async () => {
      if (rmToggle.disabled) {
        rmToggle.checked = !rmToggle.checked;
        return;
      }
      const on = rmToggle.checked;
      try {
        const r = await api("/api/task/restore-mode", "POST", { enabled: on });
        if (r && r.ok) applyRm(r.restoreOnly);
        else {
          applyRm(!on);
          if (rmHint) rmHint.textContent = "保存失败：" + errorText(r, "未知错误");
        }
      } catch (e) {
        applyRm(!on);
        if (rmHint) rmHint.textContent = "保存失败：" + (e.message || String(e));
      }
    });
  }

  // web/src/progress.ts
  function bindProgress() {
    bindTaskControlButtons();
    bindRowActionDelegation();
    bindConcurrencyControl();
    bindRestoreMode();
    startTaskPoll();
  }
  async function loadTaskView() {
    const r = await api("/api/task");
    const t = r.ok ? r.task : null;
    if (!t) return null;
    const removalSel = $("#taskListRemoval");
    if (removalSel) {
      if (!removalSel._GameBananaBound) {
        removalSel._GameBananaBound = true;
        removalSel.addEventListener("change", async () => {
          try {
            await api("/api/settings", "POST", { taskListRemoval: removalSel.value });
          } catch (_) {
          }
        });
      }
      if (settings) removalSel.value = settings.taskListRemoval || "group";
    }
    const removalMode = (settings && settings.taskListRemoval) === "file" ? "file" : "group";
    const page = await api("/api/task/items?filter=" + (removalMode === "file" ? "open" : "group") + "&limit=2000");
    const merged = Object.assign({}, t, { items: [], resultsMap: {} });
    for (const row of page && page.items || []) {
      if (!row || row.idx == null) continue;
      merged.items[row.idx] = row.item;
      if (row.result) merged.resultsMap[row.idx] = row.result;
    }
    return merged;
  }
  async function refreshTaskView() {
    try {
      const t = await loadTaskView();
      if (t) renderTask(t);
    } catch (_) {
    }
  }
  function bindTaskControlButtons() {
    $("#pauseBtn").addEventListener("click", async () => {
      const r = await api("/api/task/pause", "POST", {});
      if (r && r.ok) refreshTaskView();
    });
    $("#resumeBtn").addEventListener("click", async () => {
      const r = await api("/api/task/resume", "POST", {});
      if (r && r.ok) refreshTaskView();
    });
    $("#stopBtn").addEventListener("click", async () => {
      if (!confirmDanger("终止当前下载任务？列表会被清空，已下载的文件保留。")) return;
      const r = await api("/api/task/stop", "POST", {});
      if (r && r.ok) {
        refreshTaskView();
      }
    });
    $("#retryBtn").addEventListener("click", async () => {
      const r = await api("/api/task/retry-failed", "POST", {});
      if (r && r.ok) {
        if (r.message) showFeedback(r.message, "ok");
        try {
          const t = await loadTaskView();
          if (t) renderTask(t);
        } catch (_) {
        }
      } else showFeedback(errorText(r, "重试失败"), "err");
    });
    $("#clearFailBtn").addEventListener("click", async () => {
      if (!confirmDanger("清除全部失败项？它们会从列表移除（文件保留）。")) return;
      const r = await api("/api/skip-all-failed", "POST", {});
      if (r && r.ok) {
        if (r.skipped > 0 && r.message) showFeedback(r.message, "ok");
        try {
          const t = await loadTaskView();
          if (t) renderTask(t);
        } catch (_) {
        }
      } else showFeedback(errorText(r, "清除失败失败"), "err");
    });
  }
  function showFeedback(msg, type) {
    showToast(msg, type === "ok" ? "ok" : "err");
  }
  function startTaskPoll() {
    if (taskPollTimer) clearInterval(taskPollTimer);
    let inFlight = false;
    setTaskPollTimer(setInterval(async () => {
      if (inFlight) return;
      const listEl = $("#taskList");
      if (!listEl || listEl.offsetParent === null) return;
      inFlight = true;
      try {
        const t = await loadTaskView();
        if (t) renderTask(t);
      } catch (_) {
      } finally {
        inFlight = false;
      }
    }, 2e3));
  }
  function updateSpeedHud(task) {
    const el = $("#speedHud");
    if (!el) return;
    const sp = task && task.totalSpeed ? task.totalSpeed : 0;
    if (sp > 0) {
      el.hidden = false;
      el.innerHTML = icon("download") + " " + fmtSpeed(sp);
    } else {
      el.hidden = true;
    }
  }
  function renderTask(task) {
    updateSpeedHud(task);
    const stateText = { running: "下载中", preparing: "准备中", done: "已完成", paused: "已暂停", stopped: "已终止", error: "出错" };
    $("#taskState").textContent = task ? stateText[task.status] || task.status : "无任务";
    if (window.__setRestoreModeDisabled) window.__setRestoreModeDisabled(task);
    if (!task) {
      renderEmptyTask();
      return;
    }
    const doneMap = task.resultsMap || {};
    const stats = taskStats(task, doneMap);
    renderProgressBar(task, stats);
    renderActiveArea(task);
    $("#pauseBtn").disabled = !(task.status === "running" || task.status === "preparing");
    $("#resumeBtn").disabled = !(task.status === "paused");
    $("#stopBtn").disabled = !(task.status === "running" || task.status === "preparing" || task.status === "paused");
    if (task.concurrency && document.activeElement !== $("#concurrencyInput")) $("#concurrencyInput").value = task.concurrency;
    if (task.status === "stopped") {
      $("#taskList").innerHTML = '<div class="empty">已终止</div>';
      return;
    }
    const fp = (task.items || []).length + ":" + Object.keys(task.resultsMap || {}).length + ":" + (task.doneCount || 0) + ":" + (task.status || "");
    if (__renderTaskCache.fingerprint === fp && __renderTaskCache.html !== "") {
      $("#taskList").innerHTML = __renderTaskCache.html;
      applyGroupCollapsedState();
      return;
    }
    const groups = buildTaskGroups(task, doneMap);
    const html12 = groups.map((g, gi) => {
      const rows = g.keptRows.map(({ item, idx }) => rowHtml(item, idx, task, doneMap));
      return groupHtml(g, gi, rows);
    }).join("");
    __renderTaskCache.fingerprint = fp;
    __renderTaskCache.html = html12 || '<div class="empty">暂无任务</div>';
    $("#taskList").innerHTML = html12 || '<div class="empty">暂无任务</div>';
    applyGroupCollapsedState();
  }
  function renderEmptyTask() {
    $("#progressFill").style.width = "0%";
    $("#taskMeta").textContent = "尚未开始下载";
    $("#activeList").innerHTML = "";
    $("#taskList").innerHTML = '<div class="empty">暂无任务</div>';
    $("#pauseBtn").disabled = true;
    $("#resumeBtn").disabled = true;
    $("#stopBtn").disabled = true;
    $("#retryBtn").disabled = true;
    if (settings && settings.downloadConcurrency) {
      const ci = $("#concurrencyInput");
      if (ci && document.activeElement !== ci) ci.value = settings.downloadConcurrency;
    }
  }
  function isTaskEnded(task) {
    return !!task && (task.status === "done" || task.status === "stopped" || task.status === "error");
  }
  function taskStats(task, doneMap) {
    const stuckOrFailed = (task.items || []).some((it, i) => {
      if (!it || !it.path) return false;
      const rr = doneMap[i];
      return rr && !rr.ok && !rr.skipped && !rr.GameBananaUnavailable || !rr && isTaskEnded(task);
    });
    $("#retryBtn").disabled = !stuckOrFailed;
    const itemsLen = (task.items || []).length;
    const rmKeys = Object.keys(task.resultsMap || {}).map(Number);
    const rmMax = rmKeys.length ? Math.max(...rmKeys) + 1 : 0;
    const total = Math.max(itemsLen, rmMax, task.doneCount || 0, (task.results || []).length);
    const done = task.doneCount != null ? task.doneCount : task.currentIndex || 0;
    const pct = total > 0 ? Math.round(done / total * 100) : 0;
    const doneValues = Object.values(task.resultsMap || {});
    const okCount = task.okCount != null ? task.okCount : doneValues.filter((r) => r && r.ok && !r.skipped).length;
    const skipCount = task.skippedCount != null ? task.skippedCount : doneValues.filter((r) => r && r.skipped).length;
    const GameBananaGoneCount = task.GameBananaUnavailableCount != null ? task.GameBananaUnavailableCount : doneValues.filter((r) => r && !r.ok && r.GameBananaUnavailable).length;
    const failCount = task.failCount != null ? task.failCount : doneValues.filter((r) => r && !r.ok && !r.GameBananaUnavailable).length;
    let metaText = `${done}/${total} 项 | 成功 ${okCount} | 失败 ${failCount}`;
    if (skipCount) metaText += ` | 跳过 ${skipCount}`;
    if (GameBananaGoneCount) metaText += ` | ${icon("globe")} GameBanana 侧不可用 ${GameBananaGoneCount}`;
    return { total, done, pct, metaText, okCount, skipCount, failCount, GameBananaGoneCount };
  }
  function renderProgressBar(task, stats) {
    $("#progressFill").style.width = stats.pct + "%";
    $("#taskMeta").innerHTML = stats.metaText + (task.message ? " ｜ " + esc(task.message) : "");
  }
  function renderActiveArea(task) {
    const activeEl = $("#activeList");
    if (task.status === "running" || task.status === "preparing") {
      const preparing = task.preparingItem;
      const active = task.activeItems || [];
      let html12 = "";
      if (preparing && preparing.name) {
        const prepCount = `${(task.buildIndex || 0) + 1}/${task.pendingModsCount != null ? task.pendingModsCount : (task.pendingMods || []).length}`;
        html12 += `<div class="item" style="padding:4px 8px;background:var(--card2)"><span class="icon">${icon("hourglass")}</span><span>准备 ${prepCount}: ${esc(preparing.name)}</span></div>`;
      } else if (task.status === "preparing" && (task.pendingModsCount != null ? task.pendingModsCount : (task.pendingMods || []).length)) {
        const prepCount = `${task.buildIndex || 0}/${task.pendingModsCount != null ? task.pendingModsCount : (task.pendingMods || []).length}`;
        html12 += `<div class="item" style="padding:4px 8px;background:var(--card2)"><span class="icon">${icon("hourglass")}</span><span>准备中（${prepCount}）…</span></div>`;
      }
      if (active.length) {
        html12 += `<div class="hint" style="margin:4px 0">${icon("download")} 进行中（${active.length} 线程）:</div>`;
        active.forEach((a) => {
          const fromHtml = a.modName ? ` <span class="hint">· 来自 ${esc(a.modName)}</span>` : "";
          const spd = a.speed ? ` <span class="status-text">${icon("zap")} ${fmtSpeed(a.speed)}</span>` : "";
          html12 += `<div class="item" style="padding:4px 8px;background:var(--tint-info-bg)"><span class="icon">${typeIcon(a.type)}</span><span>${esc(a.name)}${fromHtml}</span>${spd}</div>`;
        });
      }
      activeEl.innerHTML = html12 || "";
    } else {
      activeEl.innerHTML = "";
    }
  }
  function buildTaskGroups(task, doneMap) {
    const groups = [];
    const groupMap = /* @__PURE__ */ new Map();
    (task.items || []).forEach((item, idx) => {
      const key = item.modUrl || item.modName || item.targetDir || "(未知)";
      if (!groupMap.has(key)) {
        const g = { key, targetDir: item.targetDir || "", items: [] };
        groupMap.set(key, g);
        groups.push(g);
      }
      groupMap.get(key).items.push({ item, idx });
    });
    const resultOf = (idx) => doneMap[idx] != null ? doneMap[idx] : idx < (task.results || []).length ? task.results[idx] : null;
    return groups.filter((g) => {
      const hasPending = g.items.some(({ idx }) => resultOf(idx) == null);
      if (hasPending) {
        g.keptRows = g.items;
        return true;
      }
      const failed = g.items.filter(({ idx }) => {
        const r = resultOf(idx);
        return r && r.ok === false && !r.skipped;
      });
      if (failed.length) {
        g.keptRows = failed;
        return true;
      }
      return false;
    });
  }
  function rowActiveMap(task) {
    const activeMap = {};
    (task.activeItems || []).forEach((a) => {
      if (a && a.idx != null) activeMap[a.idx] = { received: a.received || 0, total: a.total || 0, speed: a.speed || 0 };
    });
    return activeMap;
  }
  function rowResultState(r) {
    if (!r) return null;
    if (r.skipped) return { cls: "ok", icon: icon("skip-forward"), statusText: r.exists ? "已存在（跳过）" : "已忽略" };
    if (r.ok) return { cls: "ok", icon: icon("check"), statusText: "成功" };
    if (r.GameBananaUnavailable) return { cls: "fail", icon: icon("globe"), statusText: "GameBanana 侧不可用（源站已取不到，重试无效）" };
    return { cls: "fail", icon: icon("x"), statusText: r.error || "失败" };
  }
  function rowAppendReason(item, statusText) {
    if (item.skipReason) return statusText + `（${item.skipReason}）`;
    if (item.buildError) return statusText + `（${item.buildError}）`;
    return statusText;
  }
  function rowActionButtons(item, canAct) {
    if (!canAct) return "";
    if (item.path) {
      return ` <button class="mm-retry-btn" data-url="${esc(item.url || "")}" data-path="${esc(item.path || "")}" title="重试下载此文件">${icon("refresh")} 重试</button> <button class="mm-skip-btn" data-url="${esc(item.url || "")}" data-path="${esc(item.path || "")}" title="跳过此文件（下次请求可再下载）">${icon("ban")} 跳过</button>`;
    }
    if (item.type === "error" && (item.url || item.displayName)) {
      return ` <button class="mm-retry-btn" data-url="${esc(item.url || "")}" data-path="" title="重新解析并下载此 mod">${icon("refresh")} 重试</button> <button class="mm-skip-btn" data-url="${esc(item.url || "")}" data-path="" title="清除此错误（下次请求可再尝试此 mod）">${icon("ban")} 清除</button>`;
    }
    return "";
  }
  function rowThumb(item, hasFile) {
    if (!(item.type === "image" && hasFile)) return "";
    const thumbSrc = `/api/image?path=${encodeURIComponent(item.path || "")}`;
    const img = `<img class="row-thumb row-thumb-clickable" src="${thumbSrc}" loading="lazy" alt="${esc(item.displayName || "")}" data-full="${thumbSrc}" data-cap="${esc(item.displayName || item.path || "")}" title="点击放大">`;
    return item.isGif ? `<span class="row-thumb-wrap">${img}<span class="row-thumb-badge">GIF</span></span>` : img;
  }
  function rowBarState(r, ap) {
    if (r) return { pct: 100, cls: r.ok ? "row-bar-ok" : "row-bar-fail" };
    if (ap) return { pct: ap.total > 0 ? Math.min(100, Math.round(ap.received / ap.total * 100)) : 0, cls: "row-bar-active" };
    return { pct: 0, cls: "row-bar-pending" };
  }
  function rowSizeText(item, r, ap) {
    if (ap) {
      const recv = fmtSize(ap.received);
      const tot = fmtSize(ap.total);
      return recv || tot ? (recv || "0 B") + " / " + (tot || "—") : "";
    }
    if (r && r.size) return fmtSize(r.size);
    if (item.size) return "0 B / " + fmtSize(item.size);
    return "";
  }
  function rowStatusHtml(cls, statusText) {
    return cls === "fail" && statusText && statusText !== "失败" && statusText !== "错误" ? `<span class="mm-err-copy" title="点击复制错误文本" data-copy="${esc(statusText)}">${esc(statusText)}</span>` : esc(statusText);
  }
  function rowHtml(item, idx, task, doneMap) {
    const resultOf = (idx2) => doneMap[idx2] != null ? doneMap[idx2] : idx2 < (task.results || []).length ? task.results[idx2] : null;
    const activeMap = rowActiveMap(task);
    const r = resultOf(idx);
    const st = rowResultState(r);
    const cls = st ? st.cls : "pending";
    const statusIcon = st ? st.icon : typeIcon(item.type);
    let statusText = rowAppendReason(item, st ? st.statusText : typeLabel(item.type));
    const canAct = r ? r.ok === false && !r.skipped : isTaskEnded(task);
    const actBtns = rowActionButtons(item, canAct);
    const hasFile = r && (r.ok || r.skipped && r.exists) && item.path;
    const thumb = rowThumb(item, hasFile);
    const ap = activeMap[idx];
    const bar = rowBarState(r, ap);
    const barHtml = `<span class="row-bar ${bar.cls}"><span class="row-bar-fill" style="width:${bar.pct}%"></span></span>`;
    const sizeText = rowSizeText(item, r, ap);
    const sizeHtml = sizeText ? `<span class="row-size" title="已下载 / 文件大小">${esc(sizeText)}</span>` : "";
    const speedText = ap && ap.speed ? fmtSpeed(ap.speed) : "";
    const speedHtml = speedText ? ` <span class="row-speed">${icon("zap")}${esc(speedText)}</span>` : "";
    const statusHtml = rowStatusHtml(cls, statusText);
    return `<div class="item ${cls}"><span class="icon">${statusIcon}</span><span class="item-name">${esc(item.displayName || item.path || item.url || "")}${barHtml}${sizeHtml}</span><span class="status-text">${statusHtml}${speedHtml}${actBtns}</span>${thumb}</div>`;
  }
  function groupHtml(g, gi, rows) {
    const key = g.key;
    return `<div class="mod-group">
    <div class="mod-group-head" data-group="${esc(key)}"><span><span class="mg-arrow">${icon("chevron-down")}</span><span class="group-num">${gi + 1}.</span><span>${esc(g.key)}</span></span><span class="mod-group-dir">${icon("folder")} ${esc(g.targetDir)}</span></div>
    <div class="mod-group-body">${rows}</div>
  </div>`;
  }
  var GROUP_COLLAPSE_KEY = "GameBanana_group_collapsed";
  function loadCollapsedGroups() {
    try {
      return new Set(JSON.parse(localStorage.getItem(GROUP_COLLAPSE_KEY) || "[]"));
    } catch (_) {
      return /* @__PURE__ */ new Set();
    }
  }
  function applyGroupCollapsedState() {
    const collapsed = loadCollapsedGroups();
    document.querySelectorAll("#taskList .mod-group").forEach((g) => {
      const head = g.querySelector(".mod-group-head");
      const key = head && head.dataset.group;
      g.classList.toggle("collapsed", !!key && collapsed.has(key));
    });
  }
  function bindTaskListCollapse() {
    const list = $("#taskList");
    if (!list || list.dataset.collapseBound) return;
    list.dataset.collapseBound = "1";
    list.addEventListener("click", (e) => {
      const head = e.target.closest && e.target.closest(".mod-group-head");
      if (!head || !head.dataset.group) return;
      const group = head.closest(".mod-group");
      if (!group) return;
      const collapsed = loadCollapsedGroups();
      const key = head.dataset.group;
      if (group.classList.contains("collapsed")) {
        group.classList.remove("collapsed");
        collapsed.delete(key);
      } else {
        group.classList.add("collapsed");
        collapsed.add(key);
      }
      try {
        localStorage.setItem(GROUP_COLLAPSE_KEY, JSON.stringify([...collapsed]));
      } catch (_) {
      }
    });
  }

  // web/shared/src/user-badge.ts
  function paintUserBadge(name, remain, tone) {
    const el = $("#UserBadge");
    if (!el) return null;
    const nameEl = $("#UserName");
    const remainEl = $("#UserRemain");
    if (nameEl) nameEl.innerHTML = name;
    else el.innerHTML = name;
    if (remainEl) remainEl.innerHTML = remain || "";
    el.className = "sub header-stack " + (tone ? `${brand.prefix}-user-${tone}` : "");
    return el;
  }

  // web/src/login.ts
  function fmtGameBananaLoginRemain(r) {
    if (!r || r.remainingDays == null) return "";
    const d = r.remainingDays;
    if (d <= 0) return "已过期";
    return "剩 " + Math.floor(d) + " 天";
  }
  function fmtGameBananaLoginBlock(r) {
    const L = [];
    const cred = r && r.cred || {};
    const name = r && r.username || "";
    if (!r || !r.cookieSet) {
      L.push(icon("x") + " 未配置 Cookie");
    } else if (r.warnLevel === "expired") {
      L.push(icon("x") + " 登录已过期" + (r.remainingDays != null ? "（" + esc(fmtGameBananaLoginRemain(r)) + "）" : ""));
    } else if (r.loggedIn) {
      const remain = fmtGameBananaLoginRemain(r);
      L.push((r.warnLevel === "warn" ? icon("alert") : icon("check")) + " 已登录" + (remain ? "（" + esc(remain) + "）" : ""));
      L.push(icon("user") + " 用户名: " + esc(name || "(未取到)"));
      if (r.idRow) L.push(icon("id") + " 用户 id: " + esc(r.idRow));
      if (r.profileUrl) L.push(icon("link") + " " + esc(r.profileUrl));
      if (r.warnLevel === "warn") L.push("请尽快更新凭证");
    } else {
      L.push(icon("x") + " 未登录");
      if (r.detail) L.push(esc(r.detail));
    }
    L.push("───");
    L.push("完整 Cookie: " + (cred.cookieChars || 0) + " 字符 / " + (cred.cookieItems || 0) + " 项 ｜ 存于服务器（不回传明文）");
    L.push("含 sess: " + (cred.hasSess ? icon("check") + " 有" : icon("x") + " 无"));
    L.push("含 rmc: " + (cred.hasRmc ? icon("check") + " 有" : icon("x") + " 无"));
    return L.join("\n");
  }
  async function checkGameBananaLoginStatus() {
    const el = $("#loginStatus");
    const btn = $("#loginCheckBtn");
    if (!el) return;
    el.className = "login-detect";
    el.textContent = "检测中…";
    if (btn) btn.disabled = true;
    try {
      const r = await api(`/api/${BRAND.prefix}-login-status`);
      updateGameBananaUserBadge(r);
      el.innerHTML = fmtGameBananaLoginBlock(r);
      el.className = "login-detect " + (r.ok && !(r.warnLevel === "expired" || !r.loggedIn || !r.cookieSet) ? r.warnLevel === "warn" ? "warn" : "ok" : "err");
    } catch (e) {
      el.innerHTML = icon("x") + " 检测失败: " + esc(e.message || String(e));
      el.className = "login-detect err";
    } finally {
      if (btn) btn.disabled = false;
    }
  }
  async function updateGameBananaUserBadge(r = null) {
    const el = $("#UserBadge");
    if (!el) return;
    try {
      if (!r) r = await api(`/api/${BRAND.prefix}-login-status`);
      const name = r.username || "";
      const remain = fmtGameBananaLoginRemain(r);
      if (!r || !r.cookieSet) {
        paintUserBadge("未配置凭证", "需粘贴 Cookie", "err");
        el.title = "设置页粘贴 GameBanana Cookie（sess+rmc）";
        return;
      }
      if (r.warnLevel === "expired" || !r.loggedIn) {
        paintUserBadge(r.warnLevel === "expired" ? "已过期" : "未登录", esc(remain), "err");
        el.title = r.detail || "GameBanana Cookie 已过期，请重新复制";
      } else if (r.warnLevel === "warn") {
        paintUserBadge(esc(name || "已登录"), icon("alert") + " " + esc(remain), "warn");
        el.title = r.profileUrl || "GameBanana 已登录用户";
      } else {
        paintUserBadge(esc(name || "已登录"), esc(remain), "ok");
        el.title = r.profileUrl || "GameBanana 已登录用户";
      }
    } catch (_) {
      paintUserBadge("", "", null);
    }
  }

  // web/src/settings.ts
  function makeRootRow(name, entry) {
    const div = document.createElement("div");
    div.className = "grid-map-row";
    const cn = entry && entry.cn || "";
    const id = entry && entry.id || "";
    const p = entry && entry.downloadPath || "";
    div.innerHTML = `
    <div class="grid-map-field">
      <span class="grid-map-label">游戏名</span>
      <input class="root-game" value="${esc(name)}" readonly aria-label="游戏名">
    </div>
    <div class="grid-map-field">
      <span class="grid-map-label">中文名</span>
      <input class="root-cn" value="${esc(cn)}" readonly aria-label="中文名">
    </div>
    <div class="grid-map-field">
      <span class="grid-map-label">游戏 ID</span>
      <input class="root-id" value="${esc(id)}" readonly aria-label="游戏 ID">
    </div>
    <div class="grid-map-field grid-map-path-field">
      <span class="grid-map-label">下载目录</span>
      <div class="grid-map-path">
        <input class="root-path" placeholder="下载路径根目录" value="${esc(p)}" aria-label="下载目录">
      </div>
    </div>`;
    PathPicker.attach(div.querySelector(".root-path"));
    return div;
  }
  function renderGamesRows() {
    const wrap = $("#rootMapRows");
    wrap.innerHTML = "";
    const games = typeof window.__games === "object" && window.__games || {};
    for (const [name, entry] of Object.entries(games)) {
      wrap.appendChild(makeRootRow(name, entry));
    }
  }
  function bindSettingsGames() {
    $("#saveGamesBtn").addEventListener("click", async () => {
      const games = {};
      document.querySelectorAll("#rootMapRows .grid-map-row").forEach((row) => {
        const name = row.querySelector(".root-game").value.trim();
        const cn = row.querySelector(".root-cn").value.trim();
        const id = row.querySelector(".root-id").value.trim();
        const p = row.querySelector(".root-path").value.trim();
        if (!name) return;
        games[name] = { cn, id: id ? Number(id) : 0, downloadPath: p };
      });
      try {
        const r = await api("/api/games", "POST", { games });
        if (r.ok !== true) throw new Error(r.error || "保存失败");
        window.__games = r.games;
        renderGamesRows();
        $("#gamesStatus").textContent = "已保存到 json/gamebanana.com.json";
        $("#gamesStatus").className = "status ok";
      } catch (e) {
        $("#gamesStatus").textContent = "保存失败：" + e.message;
        $("#gamesStatus").className = "status err";
      }
    });
    $("#searchGameBtn").addEventListener("click", async () => {
      const q = ($("#searchGameKw").value || "").trim();
      const st = $("#searchGameStatus");
      const box = $("#searchGameCandidates");
      if (!q) {
        setStatus(st, "请输入游戏名", "err");
        return;
      }
      setStatus(st, "搜索中…", "");
      box.style.display = "none";
      try {
        const r = await api(`/api/${BRAND.prefix}-search-games?q=` + encodeURIComponent(q) + "&perpage=10");
        if (r.ok !== true) throw new Error(r.error || "搜索失败");
        const list = r.candidates || [];
        if (!list.length) {
          setStatus(st, "没有匹配的游戏", "err");
          return;
        }
        box.innerHTML = list.map((c) => `<div class="cand-item" data-id="${c.id}" data-name="${esc(c.name)}" style="cursor:pointer;padding:4px 6px;border-radius:6px"><b>${c.id}</b> · ${esc(c.name)}${c.abbr ? ` <span class="sub">${esc(c.abbr)}</span>` : ""}</div>`).join("");
        box.style.display = "block";
        box.querySelectorAll(".cand-item").forEach((el) => el.addEventListener("click", () => {
          $("#addGameId").value = el.dataset.id;
          box.style.display = "none";
          setStatus(st, `已选「${el.dataset.name}」（id ${el.dataset.id}），正在获取游戏名…`, "ok");
          $("#fetchGameBtn").click();
        }));
        setStatus(st, `找到 ${list.length} 个候选，点一条填入`, "ok");
      } catch (e) {
        setStatus(st, "搜索失败: " + e.message, "err");
      }
    });
    $("#searchGameKw").addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.isComposing) $("#searchGameBtn").click();
    });
    $("#fetchGameBtn").addEventListener("click", async () => {
      const id = parseInt($("#addGameId").value, 10);
      const st = $("#addGameStatus");
      if (!id || id <= 0) {
        setStatus(st, "请输入香蕉网游戏 id", "err");
        return;
      }
      setStatus(st, "获取中…", "");
      try {
        const r = await api(`/api/${BRAND.prefix}-game-info?id=` + id);
        if (r.ok !== true) throw new Error(r.error || "获取失败");
        window.__addGameInfo = r.info;
        $("#addGameName").textContent = `游戏名：${r.info.name}（香蕉网 id ${id}）`;
        $("#addGamePreview").style.display = "flex";
        st.textContent = "";
      } catch (e) {
        st.textContent = "获取失败: " + e.message;
        st.className = "status err";
      }
    });
    $("#addGameConfirmBtn").addEventListener("click", async () => {
      const info = window.__addGameInfo;
      const st = $("#addGameStatus");
      if (!info) return;
      const games = { ...window.__games || {} };
      games[info.name] = { id: info.id, cn: info.name, downloadPath: "" };
      try {
        const r = await api("/api/games", "POST", { games });
        if (r.ok !== true) throw new Error(r.error || "添加失败");
        window.__games = r.games;
        renderGamesRows();
        st.textContent = `已添加「${info.name}」（下载路径请在下方填写后保存）`;
        st.className = "status ok";
        $("#addGamePreview").style.display = "none";
        $("#addGameId").value = "";
      } catch (e) {
        st.textContent = "添加失败: " + e.message;
        st.className = "status err";
      }
    });
  }
  function bindSettingsCookie() {
    const saveBtn = $("#saveCookieBtn");
    if (saveBtn) saveBtn.addEventListener("click", async () => {
      const payload = {
        GameBananaCookie: $("#cookieInput").value.trim(),
        GameBananaUserAgent: navigator.userAgent
      };
      try {
        const r = await api("/api/settings", "POST", payload);
        if (r.ok !== true) throw new Error(r.error || "保存失败");
        setSettings(r.settings);
        const cookieEl = $("#cookieInput");
        if (cookieEl) {
          cookieEl.value = "";
          cookieEl.placeholder = "已保存（再贴新凭证才会覆盖；留空不改）";
          cookieEl.dataset.filled = "1";
        }
        showToastIcon("check", "已保存设置", "ok");
        updateGameBananaUserBadge();
      } catch (e) {
        showToastIcon("x", "保存失败：" + e.message, "err");
      }
    });
    const saveDefPathBtn = $("#saveDefaultPathBtn");
    if (saveDefPathBtn) saveDefPathBtn.addEventListener("click", async () => {
      const st = $("#defaultPathStatus");
      const v = ($("#defaultDownloadPath").value || "").trim();
      try {
        const r = await api("/api/settings", "POST", { defaultDownloadPath: v });
        if (r.ok !== true) throw new Error(r.error || "保存失败");
        setSettings(r.settings);
        setStatus(st, "已保存默认下载位置" + (v ? `：${v}` : "（已清空，未配置游戏下载将报错提示）"), "ok");
      } catch (e) {
        setStatus(st, "保存失败: " + e.message, "err");
      }
    });
  }
  var lastScanTaskJson = null;
  async function runScanIncomplete() {
    const st = $("#scanIncompleteStatus");
    const out = $("#scanIncompleteResult");
    if (!st || !out) return;
    const dlBtn = $("#scanIncompleteDlBtn");
    const exBtn = $("#scanIncompleteExportBtn");
    if (dlBtn) dlBtn.disabled = true;
    if (exBtn) exBtn.disabled = true;
    lastScanTaskJson = null;
    setStatus(st, "扫描全部游戏根目录（.part 残留 / 文件缺失）…", "");
    out.innerHTML = "";
    try {
      const r = await api("/api/scan-incomplete", "POST", {});
      if (r.ok !== true) throw new Error(r.error || "扫描失败");
      lastScanTaskJson = r.taskJson;
      const list = r.taskJson && r.taskJson.tasks || [];
      setStatusIcon(st, "check", `发现 ${r.count} 个未完成任务（${r.links.length} 个可下载链接）`, "ok");
      if (exBtn && lastScanTaskJson) exBtn.disabled = false;
      if (dlBtn && r.links && r.links.length) dlBtn.disabled = false;
      out.innerHTML = list.length ? '<div style="max-height:260px;overflow:auto;border:1px solid var(--border);border-radius:6px;padding:6px">' + list.map((t) => {
        const miss = (t.missingFiles || []).slice(0, 3).map((m) => esc(m)).join("、");
        const parts = (t.partFiles || []).length ? `，part: ${esc((t.partFiles || [])[0])}` : "";
        return `<div style="padding:3px 4px;border-bottom:1px dashed var(--border)">${icon("package")} <b>${esc(t.name || t.modId || t.url)}</b>` + (t.game ? ` <span class="hint">(${esc(t.game)})</span>` : "") + `<br><span class="hint" style="font-size:12px">${esc(t.modDir || "")}</span>` + (miss ? `<br><span class="hint" style="font-size:12px;color:var(--warn)">缺: ${miss}</span>` : "") + parts + `</div>`;
      }).join("") + "</div>" : '<div class="hint">无未完成任务（全部 mod 下载完整）</div>';
    } catch (e) {
      setStatus(st, "扫描失败: " + e.message, "err");
    }
  }
  function bindSettingsScanIncomplete() {
    lastScanTaskJson = null;
    const scanDlBtn = $("#scanIncompleteDlBtn");
    if (scanDlBtn) scanDlBtn.addEventListener("click", async () => {
      const st = $("#scanIncompleteStatus");
      if (!lastScanTaskJson || !lastScanTaskJson.tasks || !lastScanTaskJson.tasks.length) return;
      const links = lastScanTaskJson.tasks.map((t) => t.url || t.modId).filter(Boolean);
      try {
        const rr = await api("/api/scan-incomplete/download", "POST", { links });
        if (rr.ok !== true) throw new Error(rr.error || "加入失败");
        setStatusIcon(st, "check", `已将 ${rr.count || links.length} 个未完成任务加入下载队列`, "ok");
        try {
          const t = await api("/api/task");
          if (t.ok && t.task) renderTask(t.task);
        } catch (_) {
        }
      } catch (e) {
        setStatus(st, "加入下载失败: " + e.message, "err");
      }
    });
    const scanExBtn = $("#scanIncompleteExportBtn");
    if (scanExBtn) scanExBtn.addEventListener("click", () => {
      if (!lastScanTaskJson) return;
      downloadJsonFile(lastScanTaskJson, `未完成任务-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.json`);
    });
  }
  function bindSettingsTaskIO() {
    const taskExportBtn = $("#taskExportBtn");
    if (taskExportBtn) taskExportBtn.addEventListener("click", async () => {
      const st = $("#taskJsonStatus");
      try {
        const r = await api("/api/task/export");
        if (r.ok !== true) throw new Error(r.error || "导出失败");
        downloadJsonFile(r.taskJson, `下载任务-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.json`);
        setStatusIcon(st, "check", `已导出 ${r.taskJson.count} 个任务链接`, "ok");
      } catch (e) {
        setStatus(st, "导出失败: " + e.message, "err");
      }
    });
    const taskImportBtn = $("#taskImportBtn");
    const taskImportFile = $("#taskImportFile");
    if (taskImportBtn && taskImportFile) {
      taskImportBtn.addEventListener("click", () => taskImportFile.click());
      taskImportFile.addEventListener("change", async () => {
        const st = $("#taskJsonStatus");
        const f = taskImportFile.files && taskImportFile.files[0];
        if (!f) return;
        try {
          const text = await f.text();
          const r = await api("/api/task/import", "POST", { json: text });
          if (r.ok !== true) throw new Error(r.error || "导入失败");
          setStatusIcon(st, "check", `已导入 ${r.imported} 个链接加入下载队列`, "ok");
          try {
            const t = await api("/api/task");
            if (t.ok && t.task) renderTask(t.task);
          } catch (_) {
          }
        } catch (e) {
          setStatus(st, "导入失败: " + e.message, "err");
        } finally {
          taskImportFile.value = "";
        }
      });
    }
  }
  function bindSettingsSecurity() {
    const GameBananaLoginBtn = $("#loginCheckBtn");
    if (GameBananaLoginBtn) GameBananaLoginBtn.addEventListener("click", checkGameBananaLoginStatus);
    checkGameBananaLoginStatus();
    $("#changePwdBtn").addEventListener("click", async () => {
      const pwd = $("#newPwd").value;
      const old = $("#oldPwd").value;
      if (pwd.length < 4) {
        $("#pwdStatus").textContent = "密码至少 4 位";
        return;
      }
      try {
        const r = await api("/api/change-password", "POST", { oldPassword: old, password: pwd });
        if (r.ok !== true) throw new Error(r.error || "修改失败");
        $("#pwdStatus").textContent = "密码已修改";
        $("#pwdStatus").className = "status ok";
        $("#newPwd").value = "";
        $("#oldPwd").value = "";
      } catch (e) {
        $("#pwdStatus").textContent = e.message;
        $("#pwdStatus").className = "status err";
      }
    });
    $("#exportDataBtn").addEventListener("click", async () => {
      const st = $("#dataStatus");
      st.textContent = "正在导出…";
      st.className = "status";
      try {
        const r = await fetch("/api/data/export", withAuth({}));
        if (r.status === 401) {
          location.href = "/login.html";
          return;
        }
        if (!r.ok) {
          const j = await r.json().catch(() => ({}));
          throw new Error(j.error || "导出失败");
        }
        const blob = await r.blob();
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `${BRAND.prefix}-userdata-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.zip`;
        a.click();
        URL.revokeObjectURL(a.href);
        setStatusIcon(st, "check", "已导出用户数据 zip（含全部清单文件）", "ok");
      } catch (e) {
        st.textContent = "导出失败: " + (e && e.message || e);
        st.className = "status err";
      }
    });
    $("#importDataBtn").addEventListener("click", () => {
      $("#importDataFile").click();
    });
    $("#importDataFile").addEventListener("change", async (ev) => {
      const file = ev.target.files && ev.target.files[0];
      const st = $("#dataStatus");
      if (!file) return;
      st.textContent = "正在导入 " + file.name + " …";
      st.className = "status";
      try {
        const b64 = await new Promise((resolve, reject) => {
          const fr = new FileReader();
          fr.onload = () => resolve(String(fr.result).split(",")[1] || "");
          fr.onerror = reject;
          fr.readAsDataURL(file);
        });
        if (!b64) throw new Error("读取文件失败");
        const r = await api("/api/data/import", "POST", { data: b64 });
        if (r.ok !== true) throw new Error(r.error || "导入失败");
        setStatusIcon(st, "check", `导入完成：恢复 ${r.restored.length} 个文件，跳过 ${r.skipped.length} 个`, "ok");
      } catch (e) {
        st.textContent = "导入失败: " + (e && e.message || e);
        st.className = "status err";
      } finally {
        ev.target.value = "";
      }
    });
  }
  function bindSettingsHashQuery() {
    async function hashQuery() {
      const h = String($("#hashInput").value || "").trim();
      const st = $("#hashStatus"), res = $("#hashResult");
      if (!h) {
        setStatus(st, "请输入 hash 或图片短名", "err");
        return;
      }
      st.className = "status";
      st.textContent = "查询中…";
      try {
        const r = await api("/api/hash-query?hash=" + encodeURIComponent(h));
        if (r.ok !== true) throw new Error(r.error || "查询失败");
        if (!r.found) {
          st.textContent = "未找到（试试：压缩包 GameBanana 页面 MD5 / 图片原始短名，或先「重建索引」）";
          st.className = "status err";
          res.innerHTML = "";
          return;
        }
        const isLocal = r.source === "local";
        const srcLabel = isLocal ? icon("check") + " 本地表命中" : r.source === "html" ? icon("info") + " HTML 表命中（按 GameBanana 原名反查）" : icon("info") + " GameBanana 表命中（此 mod 未在本机下载）";
        st.innerHTML = srcLabel + "（" + (r.file.kind === "image" ? "图片" : "文件") + "）";
        st.className = isLocal ? "status ok" : "status";
        const rel = (r.modDir || "").split("/").slice(-4).join("/");
        res.innerHTML = '<div class="mm-mis">' + icon("package") + " <b>" + esc(r.mod.name) + "</b> by " + esc(r.mod.author) + (r.mod.game ? "（" + esc(r.mod.game) + "）" : "") + (r.mod.modId ? " [mods/" + esc(r.mod.modId) + "]" : "") + '</div><div class="hint">' + icon("link") + ' <a href="' + esc(r.mod.url || "") + '" target="_blank">' + esc(r.mod.url || "") + "</a></div>" + (isLocal ? '<div class="hint">' + icon("folder") + " 本地目录：<code>" + esc(rel) + "</code></div>" : "") + '<div class="hint">文件：<code>' + esc(r.file.name || "") + "</code>" + (r.file.GameBananaMd5 ? "（MD5: <code>" + esc(r.file.GameBananaMd5) + "</code>）" : "") + "</div>" + (!isLocal && r.mod.url ? '<div class="row mt"><button id="hashDlBtn" type="button" class="primary">' + icon("download") + ' 下载此 mod</button><span class="hint" id="hashDlStatus"></span></div>' : "");
        const dlBtn = $("#hashDlBtn");
        if (dlBtn) {
          dlBtn.addEventListener("click", async () => {
            const ds = $("#hashDlStatus");
            if (ds) {
              setStatus(ds, "已提交下载…", "");
            }
            try {
              const rr = await api("/api/download", "POST", { links: [r.mod.url] });
              if (rr.ok !== true) throw new Error(rr.error || "提交失败");
              if (ds) {
                setStatusIcon(ds, "check", "已加入下载（见「下载进度」页）", "ok");
              }
              dlBtn.disabled = true;
            } catch (e) {
              if (ds) {
                setStatus(ds, "失败: " + e.message, "err");
              }
            }
          });
        }
      } catch (e) {
        st.textContent = "查询失败: " + e.message;
        st.className = "status err";
      }
    }
    const hq = $("#hashQueryBtn");
    if (hq) hq.addEventListener("click", hashQuery);
    const hi = $("#hashInput");
    if (hi) hi.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.isComposing) hashQuery();
    });
    const hr = $("#hashRebuildBtn");
    if (hr) hr.addEventListener("click", async () => {
      const st = $("#hashStatus");
      const gameSel = $("#hashRebuildGame");
      const game = gameSel ? gameSel.value : "";
      st.className = "status";
      st.textContent = game ? `后台重建「${game}」索引…（可继续查询旧索引）` : "后台重建全部游戏索引…（可继续查询旧索引）";
      try {
        const r = await api("/api/hash-rebuild", "POST", {
          game: game || "",
          // 2026-10-12：两个可选动作（面板上默认不勾）——重写存量 HTML / 补算图片内容 md5
          html: !!($("#hashRebuildHtml") && $("#hashRebuildHtml").checked),
          md5: !!($("#hashRebuildMd5") && $("#hashRebuildMd5").checked)
        });
        if (r.ok !== true) throw new Error(r.error || "启动失败");
        const doScan = !!($("#hashRebuildScan") && $("#hashRebuildScan").checked);
        const poll = async () => {
          const s = await api("/api/hash-index-status");
          if (s.ok && s.running) {
            setTimeout(poll, 1500);
            return;
          }
          const gInfo = s.ok && s.games && s.games[game] || null;
          st.innerHTML = game ? icon("check") + ` 「${esc(game)}」索引已重建：GameBanana 表 ${gInfo ? gInfo.GameBanana : "?"} 条，本地表 ${gInfo ? gInfo.local : "?"} 条` : icon("check") + " 索引已重建：GameBanana 表 " + (s.ok ? s.GameBanana : "?") + " 条，本地表 " + (s.ok ? s.local : "?") + " 条";
          st.className = "status ok";
          if (doScan) {
            try {
              await runScanIncomplete();
            } catch (_) {
            }
          }
        };
        setTimeout(poll, 1200);
      } catch (e) {
        st.textContent = "重建失败: " + e.message;
        st.className = "status err";
      }
    });
    api("/api/hash-index-status").then((s) => {
      if (s && s.ok) {
        const st = $("#hashStatus");
        if (st) {
          const gCount = s.games ? Object.keys(s.games).length : 0;
          st.textContent = "索引：GameBanana 表 " + (s.GameBanana || 0) + " 条 / 本地表 " + (s.local || 0) + " 条" + (gCount ? `（${gCount} 个游戏）` : "") + (s.running ? "，重建中…" : "");
          st.className = "status";
        }
      }
    }).catch(() => {
    });
  }
  function bindSettingsHashSearch() {
    async function hashSearch() {
      const q = String($("#hashSearchInput").value || "").trim();
      const st = $("#hashSearchStatus"), res = $("#hashSearchResult");
      if (q.length < 2) {
        setStatus(st, "关键词至少 2 个字符", "err");
        return;
      }
      st.className = "status";
      st.textContent = "搜索中…";
      try {
        const r = await api("/api/hash-index-search?q=" + encodeURIComponent(q));
        if (r.ok !== true) throw new Error(r.error || "搜索失败");
        if (!r.count) {
          st.textContent = "GameBanana 表中无匹配（试试其他关键词，或先「重建索引」覆盖全部已下载 mod）";
          st.className = "status";
          res.innerHTML = "";
          return;
        }
        st.innerHTML = icon("check") + " 命中 " + r.count + " 个 mod（GameBanana 表）";
        st.className = "status ok";
        res.innerHTML = r.results.map(
          (m) => '<div class="mm-mis">' + icon("package") + " <b>" + esc(m.modName) + "</b> by " + esc(m.author) + (m.game ? "（" + esc(m.game) + "）" : "") + (m.hasLocal ? ' <span class="badge badge-ok">已下载</span>' : ' <span class="badge badge-off">未下载</span>') + ' <span class="hint">' + m.fileCount + ' 个文件</span></div><div class="row" style="margin:2px 0 8px 0"><a class="hint" href="' + esc(m.url || "") + '" target="_blank">' + esc(m.url || "") + "</a>" + (!m.hasLocal && m.url ? '<button class="ghost" data-dl="' + esc(m.url) + '" style="margin-left:8px">' + icon("download") + " 下载</button>" : "") + "</div>"
        ).join("");
        res.querySelectorAll("button[data-dl]").forEach((btn) => {
          btn.addEventListener("click", async () => {
            btn.disabled = true;
            btn.textContent = "提交中…";
            try {
              const rr = await api("/api/download", "POST", { links: [btn.dataset.dl] });
              if (rr.ok !== true) throw new Error(rr.error || "提交失败");
              btn.innerHTML = icon("check") + " 已加入下载";
            } catch (e) {
              btn.textContent = "失败: " + e.message;
              btn.disabled = false;
            }
          });
        });
      } catch (e) {
        st.textContent = "搜索失败: " + e.message;
        st.className = "status err";
      }
    }
    const hss = $("#hashSearchBtn");
    if (hss) hss.addEventListener("click", hashSearch);
    const hsi = $("#hashSearchInput");
    if (hsi) hsi.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.isComposing) hashSearch();
    });
  }
  async function loadSettings() {
    try {
      const r = await api("/api/settings");
      if (r.ok !== true) throw new Error(r.error);
      setSettings(r.settings);
      const defPathEl = $("#defaultDownloadPath");
      if (defPathEl && settings.defaultDownloadPath) defPathEl.value = settings.defaultDownloadPath || "";
      if (defPathEl && window.PathPicker) PathPicker.attach(defPathEl);
      const cookieEl = $("#cookieInput");
      if (cookieEl && cookieEl.dataset.filled !== "1" && !cookieEl.value.trim()) {
        cookieEl.placeholder = settings.hasGameBananaCookie ? "已保存 Cookie（再贴新凭证才会覆盖；留空不改）" : "粘贴 Cookie 后点保存（sess=xxx; rmc=xxx）";
      }
      const t = settings.downloadToggles || { files: true, images: true };
      const filesEl = $("#dlToggleFiles");
      const imagesEl = $("#dlToggleImages");
      if (filesEl) filesEl.checked = t.files !== false;
      if (imagesEl) imagesEl.checked = t.images !== false;
    } catch (_) {
    }
    try {
      const g = await api("/api/games");
      if (g.ok && g.games) {
        window.__games = g.games;
        renderGamesRows();
      }
    } catch (_) {
    }
  }

  // web/product/panels/download.ts
  var html = `
<div class="card">
  <h2>下载 Mod</h2>
  <p class="hint">每行一个 Mod 链接或纯数字 id</p>
  <textarea id="batchInput" aria-label="Mod 链接或纯数字 id 列表" rows="8" placeholder="每行一个 Mod 链接或纯数字 id" style="width:100%"></textarea>
  <!-- 2026-09-03：「浏览器插件以前可以选择下载内容比如图片，压缩包，这两项我想给现在的server版本加回去」
       下载页勾选、写入 config.json 全局记住；gif 跟图片；HTML 始终生成不设开关。默认两项都开。 -->
  <div class="row mt">
    <label class="toggle-button"><input type="checkbox" id="dlToggleFiles" checked>压缩包（Mod 文件）</label>
    <label class="toggle-button"><input type="checkbox" id="dlToggleImages" checked>预览图（含 gif）</label>
  </div>
  <p class="hint">description.html 始终生成。关掉的一类本次不下；已有文件仍会查重归位。勾选会记住。</p>
  <div class="row mt">
    <button class="primary" id="batchBtn" type="button">开始下载</button>
    <button class="ghost" id="clearBtn" type="button">清空</button>
  </div>
  <div class="status" id="batchStatus"></div>
</div>
<div class="card">
  <h2>下载流程说明</h2>
  <p class="hint">① 根据香蕉网网页生成 HTML（作者/游戏/分类/文件 md5/图片名/gif），并计算下载路径（映射：Characters→角色、Weapons→武器、Skins→空；角色目录「英文 – 中文」；Characters/Skins → 角色/.角色）<br>
  ② 在整个游戏根目录搜索压缩包名/图片名，存在于其他文件夹则 mv 到计算出的完整下载路径，HTML 存入<br>
  ③ 整理：清理 .GameBanana.part（仅 part 存在则断点续传），图片重命名为 hash 值，重复图片进根目录垃圾桶<br>
  ④ 正式下载缺失文件（不改原始文件名，非法字符用空格替换）</p>
</div>
  
`;
  function mount() {
    bindDownloadToggles();
    bindBatch();
  }

  // web/product/panels/progress.ts
  var html2 = `
<div class="card">
  <h2>下载进度</h2>
  <div class="row">
    <span id="taskState" style="font-weight:600">无任务</span>
    <button id="pauseBtn" type="button" disabled>暂停</button>
    <button id="resumeBtn" type="button" disabled>继续</button>
    <button id="stopBtn" type="button" disabled class="danger">终止</button>
    <button id="retryBtn" type="button" disabled class="ghost">重试失败</button>
    <details class="menu-details">
      <summary class="text-button" aria-label="更多操作" title="更多操作">⋯</summary>
      <div class="menu-panel">
        <button class="text-button" id="clearFailBtn" type="button" title="一键移除当前下载失败的列表（一次性，不影响之后新出现的失败）">清除失败</button>
        <button class="text-button" id="taskExportBtn" type="button" title="导出当前下载任务为 json（含已排队的链接）">导出任务 json</button>
        <button class="text-button" id="taskImportBtn" type="button" title="从任务 json 导入链接加入下载队列">导入任务 json</button>
      </div>
    </details>
    <input type="file" id="taskImportFile" accept=".json,application/json" aria-label="导入任务 json" style="display:none">
  </div>
  <div class="status" id="taskJsonStatus"></div>
  <div class="progress-wrap mt">
    <div class="progress-bar"><div class="progress-fill" id="progressFill" style="width:0%"></div></div>
  </div>
  <div id="taskMeta"></div>
  <div id="activeList" style="margin-top:6px"></div>
  <div class="row mt">
    <label>并发数 <input type="number" id="concurrencyInput" min="1" max="32" value="4" class="input-concurrency"></label>
    <button class="ghost" id="concurrencyBtn" type="button">应用</button>
        
    <div class="status" id="concurrencyStatus"></div>
  </div>
  <div class="row mt">
    <label class="toggle-button" title="开启后下载任务不实际下载文件，只做垃圾桶找回/归位/生成 HTML，需下载的项直接跳过">
      <input type="checkbox" id="restoreModeToggle">找回模式（不下载，仅找回/归位）
    </label>
    <span class="hint" id="restoreModeHint"></span>
  </div>
  <div id="taskList" class="mt"></div>
</div>
  
`;
  function mount2() {
    bindProgress();
    bindTaskListCollapse();
  }

  // web/product/panels/search.ts
  var html3 = `
<!-- 三种搜索通道（关键词 / 按角色 / 按时间）共用游戏与分级筛选；segmented 三选一，一次只展开当前通道 -->
<div class="card">
  <h2>搜索 Mod</h2>
  <p class="hint">选通道后搜索，共用下方游戏与分级筛选：关键词走中英自动归一，按角色抓该角色全部分类，按时间按新增/修改/更新筛选</p>
  <div class="segmented" id="searchChannels" role="tablist" aria-label="搜索通道">
    <button type="button" role="tab" data-channel="keyword" aria-selected="true">关键词</button>
    <button type="button" role="tab" data-channel="role" aria-selected="false">按角色</button>
    <button type="button" role="tab" data-channel="time" aria-selected="false">按时间</button>
  </div>
  <div class="search-channel" data-channel="keyword">
    <div class="row mt">
      <label>关键词 <input type="text" id="kwInput" placeholder="输入关键词" class="input-keyword"></label>
      <button class="primary" id="kwSearchBtn" type="button">关键词搜索</button>
    </div>
  </div>
  <div class="search-channel" data-channel="role" hidden>
    <div class="row mt">
      <div class="combo-anchor">
        <label>按角色 <input type="text" id="kwRoleInput" placeholder="输入过滤" class="input-role" disabled autocomplete="off" title="从香蕉网获取该游戏角色列表；选中后按该角色的香蕉网分类抓取全部 mod"></label>
        <div class="combo-list" id="kwRoleCombo" style="display:none"></div>
      </div>
      <button class="primary" id="roleSearchBtn" type="button">按角色抓取</button>
    </div>
  </div>
  <div class="search-channel" data-channel="time" hidden>
    <div class="row mt">
      <label>开始 <input type="date" id="searchStart"></label>
      <button class="ghost" id="earliestBtn" type="button" title="设为最早（2000-01-01，从第一个 mod 开始搜）">最早</button>
      <label>结束 <input type="date" id="searchEnd"></label>
      <button class="primary" id="searchBtn" type="button">按时间查询</button>
      <button class="ghost" id="stopSearchBtn" type="button" style="display:none">停止搜索</button>
    </div>
  </div>
  <div class="row mt">
    <label>游戏
      <select id="searchGameSelect">
        <option value="">— 请选择游戏 —</option>
      </select>
    </label>
    <label class="toggle-button"><input type="checkbox" id="filterNormal" checked>普通</label>
    <label class="toggle-button"><input type="checkbox" id="filterNsfw" checked>NSFW</label>
  </div>
  <div class="status" id="kwStatus"></div>
  <div class="status" id="searchStatus"></div>
</div>

<div class="card">
  <h2>搜索结果 <span id="resultCount" class="sub"></span></h2>
  <div class="row" style="margin-bottom:8px">
    <button class="primary" id="downloadSelectedBtn" type="button">下载勾选项</button>
    <button class="ghost" id="selectAllBtn" type="button" title="只勾选符合上方「普通/NSFW 筛选」的结果">全选</button>
    <button class="text-button" id="selectNoneBtn" type="button">全不选</button>
    <details class="menu-details">
      <summary class="text-button" aria-label="更多操作" title="更多操作">⋯</summary>
      <div class="menu-panel">
        <button class="text-button" id="saveSearchBtn" type="button" title="把当前搜索结果覆盖写入 search_cache.json">保存</button>
        <button class="text-button" id="clearSearchBtn" type="button">清空列表</button>
        <button class="text-button" id="exportSearchBtn" type="button" title="导出当前搜索记录为 JSON 文件（备份/迁移用）">导出记录</button>
        <button class="text-button" id="importSearchBtn" type="button" title="上传 JSON 文件导入搜索记录（按 modId 合并，导入覆盖原有）">导入记录</button>
      </div>
    </details>
    <input type="file" id="importSearchFile" accept=".json,application/json" aria-label="导入搜索记录" style="display:none">
  </div>
  <div class="result-list" id="searchResultList"><div class="empty">尚未搜索</div></div>
</div>
`;
  function bindSearchChannels() {
    const bar = $("#searchChannels");
    if (!bar) return;
    const channels = Array.from(bar.querySelectorAll("[data-channel]"));
    const setChannel = (name) => {
      channels.forEach((tab) => tab.setAttribute("aria-selected", tab.dataset.channel === name ? "true" : "false"));
      document.querySelectorAll(".search-channel").forEach((section) => {
        section.hidden = section.dataset.channel !== name;
      });
    };
    channels.forEach((tab) => tab.addEventListener("click", () => setChannel(tab.dataset.channel || "keyword")));
  }
  function mount3() {
    bindSearch();
    bindKeywordSearch();
    bindSearchChannels();
  }

  // web/product/sections/games.ts
  var html4 = `
<div class="card">
      <h2>游戏下载路径（gamebanana.com.json）</h2>
      <p class="hint">网页设置读取 gamebanana.com.json：游戏名 + 香蕉网 id + 下载目录路径根目录；下载时自动找到游戏对应映射文件（mapping/&lt;游戏名&gt;.json）计算下载路径。${icon("folder-open")} 按钮 = 读取本地选择目录</p>
      <div class="grid-map-head" aria-hidden="true">
        <span>游戏名</span><span>中文名</span><span>游戏 ID</span><span>下载目录</span>
      </div>
      <div id="rootMapRows" class="grid-map-list"></div>
      <div class="row mt">
        <button class="primary" id="saveGamesBtn" type="button">保存下载路径</button>
        <button class="ghost" id="addGameOpenBtn" type="button">添加游戏</button>
        <span class="status" id="gamesStatus"></span>
      </div>
    </div>

<dialog class="app-dialog" id="addGameDialog" aria-labelledby="addGameDialogTitle">
  <div class="app-dialog-head">
    <h3 id="addGameDialogTitle">添加游戏</h3>
    <button class="app-icon-button" id="addGameCloseBtn" type="button" aria-label="关闭">×</button>
  </div>
  <div class="app-dialog-body">
    <!-- 按游戏名搜香蕉网游戏 → 返回 id 候选 → 点选填入下面的 id 框（不用再去网页查 id） -->
    <div class="row">
      <label>搜游戏 <input type="text" id="searchGameKw" placeholder="输入游戏名，如 Genshin / 原神" class="input-game-search"></label>
      <button class="ghost" id="searchGameBtn" type="button">搜索游戏</button>
      <span class="status" id="searchGameStatus"></span>
    </div>
    <div id="searchGameCandidates" style="display:none"></div>
    <div class="row">
      <label>香蕉网游戏 id <input type="number" id="addGameId" placeholder="8552（原神）" class="input-game-id"></label>
      <button class="primary" id="fetchGameBtn" type="button">获取游戏名</button>
      <span class="status" id="addGameStatus"></span>
    </div>
    <div class="row" id="addGamePreview" style="display:none">
      <span id="addGameName" style="font-weight:600"></span>
      <button class="success" id="addGameConfirmBtn" type="button">添加到游戏列表</button>
    </div>
  </div>
</dialog>
`;
  function mount4() {
    bindSettingsGames();
    const dialog = $("#addGameDialog");
    const openButton = $("#addGameOpenBtn");
    const closeButton = $("#addGameCloseBtn");
    if (openButton) openButton.addEventListener("click", () => dialog?.showModal());
    if (closeButton) closeButton.addEventListener("click", () => dialog?.close());
  }

  // web/product/sections/default-path.ts
  var html5 = `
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

  // web/src/merge.ts
  async function mergeRolesPreview() {
    const game = $("#mmGameSelect").value;
    const st = $("#mmMergeStatus");
    if (!game) {
      setStatus(st, "请先选择游戏", "err");
      return;
    }
    st.textContent = "扫描角色目录…";
    st.className = "status";
    const d = await api("/api/merge-roles", "POST", { dryRun: true, game });
    const el = $("#mmMergePlan");
    if (!d || d.ok !== true) {
      setStatus(st, "失败: " + errorText(d, "未知"), "err");
      return;
    }
    setMergePlan(d.merged || []);
    st.textContent = `发现 ${d.groups} 组可合并角色目录（${mergePlan.length} 个将归一到标准「英文 – 中文」，变体目录并入标准目录）`;
    st.className = "status ok";
    el.innerHTML = mergePlan.length ? mergePlan.map((m) => `<div class="mm-mis">${diffArrow(m.from.split("/Mods/")[1] || m.from, m.to.split("/Mods/")[1] || m.to)}</div>`).join("") : '<div class="hint">无需要合并的角色目录</div>';
  }
  async function mergeRolesRun() {
    if (!mergePlan.length) {
      showFeedback("请先「预览合并计划」", "err");
      return;
    }
    const game = $("#mmGameSelect").value;
    const st = $("#mmMergeStatus");
    st.textContent = "合并中…";
    st.className = "status";
    const d = await api("/api/merge-roles", "POST", { dryRun: false, game });
    if (!d || d.ok !== true) {
      setStatus(st, "失败: " + errorText(d, "未知"), "err");
      return;
    }
    st.textContent = `合并完成：${(d.merged || []).length} 个目录，${(d.skipped || []).length} 跳过，${(d.trashed || []).length} 进回收站`;
    st.className = "status ok";
    $("#mmMergePlan").innerHTML = "";
    setMergePlan([]);
  }
  async function emptyDirsPreview() {
    const game = $("#mmEmptyGame").value;
    const st = $("#mmEmptyStatus");
    if (!game) {
      setStatus(st, "请先选择游戏", "err");
      return;
    }
    st.textContent = "扫描空文件夹…";
    st.className = "status";
    const d = await api("/api/cleanup-empty-dirs", "POST", { dryRun: true, game });
    const el = $("#mmEmptyPlan");
    if (!d || d.ok !== true) {
      setStatus(st, "失败: " + errorText(d, "未知"), "err");
      return;
    }
    setEmptyPlan(d.cleared || []);
    st.textContent = `发现 ${emptyPlan.length} 个空文件夹（空壳/仅含HTML，预览见下）`;
    st.className = "status ok";
    el.innerHTML = emptyPlan.length ? emptyPlan.map((m) => {
      const from = (m.dir || "").split("/Mods/")[1] || m.dir || "";
      const to = (m.trash || "").split("/Mods/")[1] || m.trash || ".trash";
      return `<div class="mm-mis">${diffArrow(from, to)}</div>`;
    }).join("") : '<div class="hint">没有空文件夹</div>';
  }
  async function emptyDirsRun() {
    if (!emptyPlan.length) {
      showFeedback("请先「预览待清空」", "err");
      return;
    }
    const game = $("#mmEmptyGame").value;
    const st = $("#mmEmptyStatus");
    st.textContent = "清空中…";
    st.className = "status";
    const d = await api("/api/cleanup-empty-dirs", "POST", { dryRun: false, game });
    if (!d || d.ok !== true) {
      setStatus(st, "失败: " + errorText(d, "未知"), "err");
      return;
    }
    st.textContent = `已清空：${(d.cleared || []).length} 个，跳过 ${(d.skipped || []).length} 个（已进 .trash 可恢复）`;
    st.className = "status ok";
    $("#mmEmptyPlan").innerHTML = "";
    setEmptyPlan([]);
  }
  function bindMerge() {
    $("#mmMergeBtn").addEventListener("click", mergeRolesPreview);
    $("#mmMergeGoBtn").addEventListener("click", mergeRolesRun);
    $("#mmEmptyBtn").addEventListener("click", emptyDirsPreview);
    $("#mmEmptyGoBtn").addEventListener("click", emptyDirsRun);
    bindMergeMapping();
  }
  function bindMergeMapping() {
    bindMappingGameSelect();
    bindMappingWarehouseSelect();
    bindMappingCombo();
    bindMappingAdd();
  }
  function bindMappingGameSelect() {
    $("#mmAddGame").addEventListener("change", async () => {
      const game = $("#mmAddGame").value;
      const wh = $("#mmAddWarehouse");
      const en = $("#mmAddEn"), zh = $("#mmAddZh");
      if (!game) {
        wh.disabled = true;
        en.disabled = true;
        zh.disabled = true;
        wh.innerHTML = '<option value="">— 请先选择游戏 —</option>';
        en.value = "";
        zh.value = "";
        return;
      }
      wh.disabled = false;
      en.disabled = true;
      zh.disabled = true;
      en.value = "";
      zh.value = "";
      wh.innerHTML = '<option value="">— 加载中 —</option>';
      try {
        const r = await api(`/api/${BRAND.prefix}-warehouses?game=` + encodeURIComponent(game));
        if (r.ok !== true) throw new Error(r.error || "获取失败");
        wh.innerHTML = '<option value="">— 请选择仓库 —</option>' + (r.warehouses || []).map((w) => `<option value="${esc(w.name)}">${esc(w.name)}${w.type === "characters" && w.from ? "（来自" + esc(w.from) + "）" : ""}${w.local && w.type !== "characters" ? "（" + esc(w.local) + "）" : ""}</option>`).join("");
        loadGameBananaCharacters();
      } catch (e) {
        wh.innerHTML = '<option value="">— 获取失败 —</option>';
      }
    });
    $("#mmAddGame").addEventListener("change", () => {
      window.__GameBananaChars = [];
      $("#mmComboList").style.display = "none";
    });
  }
  function bindMappingWarehouseSelect() {
    $("#mmAddWarehouse").addEventListener("change", () => {
      const en = $("#mmAddEn"), zh = $("#mmAddZh");
      if (!$("#mmAddWarehouse").value) {
        en.disabled = true;
        zh.disabled = true;
        en.value = "";
        return;
      }
      en.disabled = false;
      zh.disabled = false;
      loadGameBananaCharacters();
    });
  }
  function bindMappingCombo() {
    $("#mmAddEn").addEventListener("focus", () => {
      if (!$("#mmAddEn").disabled) renderCombo($("#mmAddEn").value);
    });
    $("#mmAddEn").addEventListener("input", () => renderCombo($("#mmAddEn").value));
    $("#mmAddEn").addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        const items = document.querySelectorAll("#mmComboList .combo-item");
        if (items.length) {
          e.preventDefault();
          const cur = document.querySelector("#mmComboList .combo-item.hover") || items[0];
          cur.classList.remove("hover");
          (cur.nextElementSibling || items[0]).classList.add("hover");
        }
      } else if (e.key === "ArrowUp") {
        const items = document.querySelectorAll("#mmComboList .combo-item");
        if (items.length) {
          e.preventDefault();
          const cur = document.querySelector("#mmComboList .combo-item.hover") || items[0];
          cur.classList.remove("hover");
          (cur.previousElementSibling || items[items.length - 1]).classList.add("hover");
        }
      } else if (e.key === "Enter" && !e.isComposing) {
        const cur = document.querySelector("#mmComboList .combo-item.hover");
        if (cur) {
          e.preventDefault();
          $("#mmAddEn").value = cur.dataset.v;
          $("#mmComboList").style.display = "none";
        }
      } else if (e.key === "Escape") {
        $("#mmComboList").style.display = "none";
      }
    });
    document.addEventListener("click", (e) => {
      const item = e.target.closest && e.target.closest(".combo-item");
      if (item) {
        $("#mmAddEn").value = item.dataset.v;
        $("#mmComboList").style.display = "none";
        return;
      }
      if (!e.target.closest || !e.target.closest("#mmAddEn")) $("#mmComboList").style.display = "none";
    });
    $("#mmRefreshChars").addEventListener("click", () => {
      if (!$("#mmAddGame").value) {
        const st = $("#mmAddStatus");
        if (st) setStatus(st, "请先选择游戏", "err");
        return;
      }
      loadGameBananaCharacters(true);
    });
  }
  function bindMappingAdd() {
    $("#mmAddBtn").addEventListener("click", async () => {
      const game = $("#mmAddGame").value;
      const en = $("#mmAddEn").value.trim();
      const zh = $("#mmAddZh").value.trim();
      const st = $("#mmAddStatus");
      if (!game || !en || !zh) {
        if (st) setStatus(st, "请选择游戏并填写英文名/中文名", "err");
        return;
      }
      try {
        const r = await api("/api/mapping/add-role", "POST", { game, en, zh });
        if (r.ok !== true) throw new Error(r.error || "添加失败");
        if (st) setStatus(st, `已添加：${en} → ${zh}（已写入 mapping/${game}.json）`, "ok");
        $("#mmAddEn").value = "";
        $("#mmAddZh").value = "";
      } catch (e) {
        if (st) setStatus(st, "添加失败: " + e.message, "err");
      }
    });
  }
  async function loadGameBananaCharacters(force = false) {
    const game = $("#mmAddGame").value;
    const st = $("#mmAddStatus");
    if (!game) return;
    if (st) {
      setStatus(st, force ? "从香蕉网重新获取角色列表…" : "加载角色列表…", "");
    }
    const qs = `/api/${BRAND.prefix}-characters?game=` + encodeURIComponent(game) + (force ? "&refresh=1" : "");
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const r = await api(qs);
        if (r.ok !== true) throw new Error(r.error || "获取失败");
        window.__GameBananaChars = (r.characters || []).map((c) => typeof c === "string" ? c : c.name).filter(Boolean);
        if (st) {
          st.textContent = force ? `已重新获取并保存 ${window.__GameBananaChars.length} 个角色（json/role/<游戏名>.json，含分类网址）` : `已加载 ${window.__GameBananaChars.length} 个角色${r.fromCache ? "（缓存）" : "（新获取）"}（英文名输入时过滤选择）`;
          st.className = "status ok";
        }
        return;
      } catch (e) {
        if (attempt === 0) {
          if (st) {
            setStatus(st, "网络抖动，重试…", "");
          }
          await new Promise((r2) => setTimeout(r2, 1200));
        } else if (st) setStatus(st, "获取失败: " + e.message, "err");
      }
    }
  }
  function renderCombo(filter) {
    const list = window.__GameBananaChars || [];
    const el = $("#mmComboList");
    const q = String(filter || "").trim().toLowerCase();
    const matched = q ? list.filter((c) => c.toLowerCase().includes(q)) : list;
    const shown = matched.slice(0, 20);
    if (!shown.length) {
      el.innerHTML = '<div class="combo-empty">无匹配角色</div>';
      el.style.display = "block";
      return;
    }
    el.innerHTML = shown.map((c) => `<div class="combo-item" data-v="${esc(c)}">${esc(c)}</div>`).join("");
    el.style.display = "block";
  }

  // web/product/sections/merge.ts
  var html6 = `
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
        <div class="combo-anchor">
          <label>英文名 <input type="text" id="mmAddEn" placeholder="输入过滤" class="input-en" disabled autocomplete="off"></label>
          <div class="combo-list" id="mmComboList" style="display:none"></div>
        </div>
        <label>中文名 <input type="text" id="mmAddZh" placeholder="奥黛塔" class="input-zh" disabled></label>
        <button class="primary" id="mmAddBtn" type="button">添加映射</button>
        <button class="ghost" id="mmRefreshChars" type="button" title="从香蕉网重新获取角色列表并保存到 json/role-cache.json（搜索页选角色也用它）">${icon("refresh")} 重新获取角色</button>
        <span class="status" id="mmAddStatus"></span>
      </div>
    </div>
`;
  function mount5() {
    bindMerge();
  }

  // web/product/sections/cred.ts
  var html7 = `
<div class="card">
      <h2>登录凭证</h2>
      <p class="hint">粘贴油猴脚本复制的组合文本（<code>Cookie=</code> / <code>Token=</code> / <code>AccessToken=</code>），或只填 Cookie。留空保存 = 不改已存凭证。</p>
      <div class="row">
        <label style="flex:1">Cookie / 凭证文本
          <textarea id="cookieInput" rows="4" placeholder="粘贴新凭证后点保存；留空表示不改已保存的值" style="width:100%"></textarea>
        </label>
      </div>
      <div class="row mt">
        <button class="primary" id="saveCookieBtn" type="button">${icon("save")} 保存凭证</button>
        <span class="status" id="cookieStatus"></span>
      </div>
      <div class="row mt">
        <button id="loginCheckBtn" type="button">检测登录状态</button>
      </div>
      <pre id="loginStatus" class="login-detect"></pre>
    </div>
`;
  function mount6() {
    bindSettingsCookie();
  }

  // web/product/sections/hash.ts
  var html8 = `
<div class="card">
      <h2>HTML 反查</h2>
      <p class="hint">输入文件 hash（md5）<b>或图片原始短名</b>（GameBanana 原名），反查它属于哪个 mod。三索引：GameBanana 信息表（hash → 线上 mod 信息）+ 本地表（hash → 实际下载位置）+ HTML 表（GameBanana 原名短名 → mod，扫描全部 description.html）。</p>
      <div class="row">
        <input type="text" id="hashInput" placeholder="hash 或图片短名" aria-label="hash 或图片短名" class="input-hash">
        <button id="hashQueryBtn" type="button">查询</button>
        <!-- 2026-09-02：重建索引支持选游戏（索引按游戏分文件存 json/index/<游戏名>.json） -->
        <select id="hashRebuildGame" title="选择要重建索引的游戏（默认全部）" aria-label="要重建索引的游戏" class="select-game">
          <option value="">全部游戏</option>
        </select>
        <button id="hashRebuildBtn" type="button" class="ghost" title="下载了新 mod 后重建索引（启动时也会自动建）；选某游戏则只重建该游戏索引">重建索引</button>
      </div>
      <!-- 2026-09-02（#16）：未完成任务扫描并入重建索引——重建时顺带扫描，
           找出含 .part 残留 / html 记录文件本地缺失的未下载完 mod，整理成任务 json -->
      <div class="row" style="margin-top:6px">
        <label class="toggle-button">
          <input type="checkbox" id="hashRebuildScan" checked>
          重建时顺带扫描未完成任务（.part 残留 / 文件缺失 → 任务 json）
        </label>
        <span class="status" id="scanIncompleteStatus"></span>
      </div>
      <!-- 2026-10-12：重建索引新增两个可选动作（**都默认不勾**）——
           ① 重写 HTML：把「描述区 GameBanana 图片外链本地化」等生成侧修复应用到**存量** HTML
              （实测 ≈6.5ms/目录，16k 目录 ≈1 分 45 秒，轻活；与重建索引同一遍遍历完成，不二次走盘）
           ② 补算 md5：重活——会逐个读图片内容算内容 md5 写回索引（实测读盘 ≈7–8MB/s，
              曾把 /api/task 拖到无响应）⇒ 只在空闲、确实需要时勾 -->
      <div class="row" style="margin-top:6px">
        <label class="toggle-button">
          <input type="checkbox" id="hashRebuildHtml">
          重建时顺带重写 HTML（描述区图片外链本地化；≈6.5ms/目录）
        </label>
      </div>
      <div class="row" style="margin-top:6px">
        <label class="toggle-button">
          <input type="checkbox" id="hashRebuildMd5">
          重建时补算图片内容 md5（${icon("alert")} 重活：持续大量读盘 ≈7–8MB/s，建议空闲时用）
        </label>
        <span class="status" id="hashRebuildStatus"></span>
      </div>
      <!-- 2026-10-12：进度列表的移除方式 —— 默认「整组完成才一起移除」：
           该 mod 还有文件在下载时，已下完的预览图仍留在列表里可见；整组完成后才一起消失。 -->
      <div class="row" style="margin-top:6px">
        <label style="display:flex;align-items:center;gap:6px;cursor:pointer">
          <span>进度列表移除方式</span>
          <select id="taskListRemoval" title="下载列表里已完成的项什么时候消失" class="select-removal">
            <option value="group">整组完成才一起移除（预览图下完后仍可见）</option>
            <option value="file">每个文件完成即移除</option>
          </select>
        </label>
      </div>
      <!-- 2026-09-02：导出按钮固定放这儿，扫描出 json 数据后才可点击（无数据禁用） -->
      <div class="row" style="margin-top:6px">
        <button id="scanIncompleteDlBtn" type="button" class="ghost" disabled title="扫描出未完成任务后可一键加入下载队列">一键加入下载队列</button>
        <button id="scanIncompleteExportBtn" type="button" class="ghost" disabled title="扫描出任务 json 后可导出保存/换端迁移">导出任务 json</button>
      </div>
      <div id="scanIncompleteResult" style="margin-top:8px"></div>
      <div class="status" id="hashStatus"></div>
      <div id="hashResult"></div>
      <hr style="border:none;border-top:1px dashed var(--border);margin:12px 0">
      <div class="row">
        <input type="text" id="hashSearchInput" placeholder="按 mod 名 / 作者搜索" aria-label="按 mod 名或作者搜索索引" class="input-hash-search">
        <button id="hashSearchBtn" type="button">搜索</button>
      </div>
      <div class="status" id="hashSearchStatus"></div>
      <div id="hashSearchResult"></div>
    </div>
`;
  function mount7() {
    bindSettingsHashQuery();
    bindSettingsHashSearch();
    bindSettingsScanIncomplete();
  }

  // web/product/sections/update.ts
  var html9 = `
<auto-update-settings base-path="/api/auto-update"></auto-update-settings>
`;

  // web/product/sections/password.ts
  var html10 = `
<div class="card">
      <h2>修改密码</h2>
      <p class="hint">已设过密码时需先填旧密码；首次设置可留空。</p>
      <div class="row">
        <input type="password" id="oldPwd" placeholder="旧密码（已设密码时必填）" aria-label="旧密码" autocomplete="current-password" style="flex:1">
      </div>
      <div class="row mt">
        <input type="password" id="newPwd" placeholder="新密码（至少 4 位）" aria-label="新密码" autocomplete="new-password" style="flex:1">
        <button class="primary" id="changePwdBtn" type="button">修改</button>
      </div>
      <div class="status" id="pwdStatus"></div>
    </div>
`;
  function mount8() {
    bindSettingsSecurity();
  }

  // web/product/sections/data.ts
  var html11 = `
<div class="card">
      <h2>${icon("package")} 数据备份 / 恢复</h2>
      <p class="hint">导出为 zip：包含全部用户数据（配置、搜索记录、下载任务、索引/映射等，按 <code>userdata-manifest.json</code> 清单）。换机/重装后导入即可恢复。</p>
      <div class="row">
        <button class="primary" id="exportDataBtn" type="button">${icon("download")} 导出用户数据</button>
        <button class="ghost" id="importDataBtn" type="button">${icon("upload")} 导入用户数据</button>
        <input type="file" id="importDataFile" accept=".zip" aria-label="导入数据备份 zip" style="display:none">
      </div>
      <div class="status" id="dataStatus"></div>
    </div>
`;
  function mount9() {
    bindSettingsTaskIO();
  }

  // web/product/manifest.ts
  var manifest = {
    id: "gamebanana",
    brand: BRAND,
    tabs: [
      { id: "download", label: icon("download") + " 下载", html, mount },
      { id: "progress", label: icon("chart") + " 下载进度", html: html2, mount: mount2 },
      { id: "search", label: icon("search") + " 搜索", html: html3, mount: mount3 },
      { id: "settings", label: icon("gear") + " 设置", mount: () => {
        if (window.PathPicker) PathPicker.bindEvents();
      } }
    ],
    settings: {
      sections: [
        { id: "games", title: "游戏下载路径（gamebanana.com.json）", html: html4, mount: mount4 },
        { id: "default-path", title: "默认下载位置", html: html5 },
        { id: "merge", title: "角色合并 / 空文件夹清理", html: html6, mount: mount5 },
        { id: "cred", title: "登录凭证", html: html7, mount: mount6 },
        { id: "hash", title: "HTML 反查", html: html8, mount: mount7 },
        { id: "update", title: "自动更新", html: html9 },
        { id: "password", title: "修改密码", html: html10, mount: mount8 },
        { id: "data", title: icon("package") + " 数据备份 / 恢复", html: html11, mount: mount9 }
      ]
    },
    afterInit: async () => {
      try {
        const sr = await api("/api/settings");
        if (sr && sr.ok && sr.settings && sr.settings.downloadConcurrency) {
          const ci = $("#concurrencyInput");
          if (ci && document.activeElement !== ci) ci.value = sr.settings.downloadConcurrency;
        }
      } catch (_) {
      }
      loadGameSelects();
      await loadSettings();
      updateGameBananaUserBadge();
      try {
        const c = await api("/api/search/cache");
        if (c.ok && c.cache && c.cache.results && c.cache.results.length) {
          setSearchResults(c.cache.results);
          renderSearchResults(true);
        }
        const st = await api("/api/search-status");
        if (st.ok && st.task && st.task.status === "running") {
          $("#searchBtn").disabled = true;
          $("#stopSearchBtn").style.display = "inline-block";
          startSearchPoll();
        }
      } catch (_) {
      }
      function updServerTime() {
        const t = /* @__PURE__ */ new Date();
        const dateEl = $("#serverDate");
        const clockEl = $("#serverClock");
        const el = $("#serverTime");
        if (dateEl) dateEl.textContent = t.toLocaleDateString("zh-CN");
        if (clockEl) clockEl.textContent = t.toLocaleTimeString("zh-CN", { hour12: false });
        if (!dateEl && el) el.textContent = t.toLocaleDateString("zh-CN") + " " + t.toLocaleTimeString("zh-CN", { hour12: false });
      }
      updServerTime();
      setInterval(updServerTime, 1e3);
    }
  };

  // web/product/main.ts
  boot(manifest);
  return __toCommonJS(main_exports);
})();
