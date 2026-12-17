const manifest = {"name":"Achiever"};
const API_VERSION = 3;
const internalAPIConnection = window.__DECKY_SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED_deckyLoaderAPIInit;
if (!internalAPIConnection) {
    throw new Error('[@decky/api]: Failed to connect to the loader as as the loader API was not initialized. This is likely a bug in Decky Loader.');
}
let api;
try {
    api = internalAPIConnection.connect(API_VERSION, manifest.name);
}
catch {
    api = internalAPIConnection.connect(1, manifest.name);
    console.warn(`[@decky/api] Requested API version ${API_VERSION} but the running loader only supports version 1. Some features may not work.`);
}
if (api._version != API_VERSION) {
    console.warn(`[@decky/api] Requested API version ${API_VERSION} but the running loader only supports version ${api._version}. Some features may not work.`);
}
const callable = api.callable;
const routerHook = api.routerHook;
const definePlugin = (fn) => {
    return (...args) => {
        return fn(...args);
    };
};

// Adds Steam's native-looking "Completed" ribbon bar under finished games in
// the Big Picture library grid, even when the library is not sorted by
// achievement completion.
const BAR_ATTR = "data-dcr-bar";
const STYLE_ID = "dcr-style";
const COMPLETED_LABEL_TOKEN = "#Library_SortByPctAchievementsComplete_Tag";
const COMPLETED_SHORT_LABEL_TOKEN = "#Library_SortByPctAchievementsComplete_ShortTag";
const RIBBON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 24" fill="none" aria-hidden="true">' +
    '<path fill-rule="evenodd" clip-rule="evenodd" d="M13.48 23.2439V23.8926H2.23582V23.2439H13.48ZM12.637 22.3516H3.07869V23.2439H12.637V22.3516ZM9.24241 21.1553H11.0107L13.0475 16.1082H11.3176L9.24241 17.4056L9.24348 21.1553L9.24241 21.1553Z"/>' +
    '<path d="M6.47385 21.1553H4.70556L2.66825 16.1082H4.80856L6.47385 17.4056V21.1553Z"/>' +
    '<path fill-rule="evenodd" clip-rule="evenodd" d="M10.0846 2.33648H13.3393V5.59121L15.5688 7.89135L13.3393 10.1915V13.4462H10.0846L7.78442 15.6758L5.48428 13.4462H2.22955V10.1915L0 7.89135L2.22955 5.59121V2.33648H5.48428L7.78442 0.106934L10.0846 2.33648ZM9.06155 4.80929C8.45205 4.55683 7.78095 4.49061 7.1339 4.61924C6.48675 4.74797 5.89221 5.066 5.42563 5.53257C4.95906 5.99914 4.64104 6.59368 4.51231 7.24084C4.38367 7.88789 4.4499 8.55898 4.70236 9.16848C4.95484 9.77777 5.38229 10.2985 5.93062 10.665C6.47925 11.0316 7.12458 11.2275 7.78442 11.2275C8.2228 11.2285 8.65743 11.1429 9.06263 10.9756C9.46772 10.8083 9.83546 10.5622 10.1454 10.2523C10.4553 9.94239 10.7013 9.57465 10.8686 9.16957C11.036 8.76436 11.1216 8.32974 11.1206 7.89135C11.1206 7.23152 10.9246 6.58619 10.558 6.03756C10.1916 5.48922 9.67084 5.06177 9.06155 4.80929Z"/>' +
    "</svg>";
// Mirrors the computed styles Steam uses when the library is sorted by
// achievement completion in Gamepad UI.
const CSS$1 = `
.dcr-bar{box-sizing:border-box;font-family:"Motiva Sans",Helvetica,sans-serif;font-weight:400;font-size:12px;line-height:16px;text-align:center;color:#fff;display:flex;align-items:center;justify-content:center;gap:8px;background-color:#3d4450;box-shadow:0 0 5px rgba(0,0,0,.6);border-radius:0 0 2px 2px;padding:4px 8px;width:100%;margin:0;position:relative;z-index:0;pointer-events:none}
.BasicUI .dcr-bar{background-color:hsla(0,0%,100%,.15)}
.dcr-bar.dcr-all{background-color:#1a9fff}
.dcr-bar .dcr-full{display:inline;white-space:nowrap}
.dcr-bar .dcr-short{display:none}
.LibraryDisplaySizeSmall .dcr-bar .dcr-full{display:none}
.LibraryDisplaySizeSmall .dcr-bar .dcr-short{display:inline}
.dcr-awards{display:inline-flex;align-items:center;position:relative;isolation:isolate;--award-base:calc(1.4em - 2px)}
.dcr-ribbon{--award-h:var(--award-base);--award-w:calc(var(--award-h) * 16 / 24);display:inline-block;position:relative;flex-shrink:0;width:var(--award-w);height:var(--award-h);z-index:3;color:var(--dcr-base-color,#1A9FFF)}
.dcr-bar.dcr-all .dcr-ribbon{--dcr-base-color:#0063ad;--dcr-dlc-color:#b555d7b8}
.dcr-ribbon.dcr-dlc{color:var(--dcr-dlc-color,#B658C4)}
.dcr-ribbon>svg{display:block;width:100%;height:100%}
.dcr-ribbon svg path{fill:currentColor}
.dcr-ribbon.dcr-stacked{--award-h:calc(var(--award-base) * .875);--prev-h:var(--award-base);--prev-w:calc(var(--prev-h) * 16 / 24);margin-left:calc(var(--prev-w) * -.3);z-index:2;filter:brightness(.8)}
.dcr-ribbon.dcr-stacked+.dcr-ribbon.dcr-stacked{--award-h:calc(var(--award-base) * .75);--prev-h:calc(var(--award-base) * .875);z-index:1;filter:brightness(.65)}
`;
function localize(token, pct, fallback) {
    try {
        const raw = window.LocalizationManager?.LocalizeString?.(token);
        if (raw)
            return raw.replace("%1$s", String(pct));
    }
    catch {
        /* use fallback */
    }
    return fallback;
}
function appIdFromImageSrc(src) {
    const patterns = [
        /\/assets\/(\d+)\//,
        /\/customimages\/(\d+)(?:[a-z_]*)?\.(?:jpg|jpeg|png|webp)/i,
        /\/apps\/(\d+)\//,
    ];
    for (const pattern of patterns) {
        const match = src.match(pattern);
        if (match) {
            const id = parseInt(match[1], 10);
            if (Number.isFinite(id) && id > 0)
                return id;
        }
    }
    return null;
}
function appIdFromFiber(element) {
    try {
        const keys = Object.keys(element).filter((key) => key.startsWith("__reactFiber$") || key.startsWith("__reactInternalInstance$"));
        for (const key of keys) {
            let fiber = element[key];
            for (let depth = 0; fiber && depth < 10; depth++, fiber = fiber.return) {
                const props = fiber.memoizedProps;
                const candidates = [
                    props?.app?.appid,
                    props?.appid,
                    props?.appId,
                    props?.overview?.appid,
                    props?.appOverview?.appid,
                ];
                for (const candidate of candidates) {
                    const id = Number(candidate);
                    if (Number.isInteger(id) && id > 0)
                        return id;
                }
            }
        }
    }
    catch {
        /* ignore */
    }
    return null;
}
function tileAppId(tile) {
    const img = tile.querySelector("img");
    if (img) {
        const fromSrc = appIdFromImageSrc(img.getAttribute("src") || img.src || "");
        if (fromSrc !== null)
            return fromSrc;
    }
    return appIdFromFiber(tile);
}
class CompletedRibbonController {
    constructor(enabled) {
        this.disposed = false;
        this.scanTimer = null;
        this.intervalId = null;
        this.loadRetryTimer = null;
        this.observers = new Map();
        this.styled = new Set();
        this.enabled = enabled;
    }
    start() {
        this.scan();
        this.intervalId = window.setInterval(() => this.scan(), 1500);
        void this.loadProgress();
    }
    setEnabled(enabled) {
        this.enabled = enabled;
        this.scan();
    }
    dispose() {
        this.disposed = true;
        if (this.intervalId !== null)
            clearInterval(this.intervalId);
        if (this.scanTimer !== null)
            clearTimeout(this.scanTimer);
        if (this.loadRetryTimer !== null)
            clearTimeout(this.loadRetryTimer);
        this.intervalId = null;
        this.scanTimer = null;
        this.loadRetryTimer = null;
        for (const observer of this.observers.values()) {
            try {
                observer.disconnect();
            }
            catch {
                /* ignore */
            }
        }
        this.observers.clear();
        for (const doc of this.styled) {
            try {
                doc.querySelectorAll(`[${BAR_ATTR}]`).forEach((node) => node.remove());
                doc.getElementById(STYLE_ID)?.remove();
            }
            catch {
                /* ignore */
            }
        }
        this.styled.clear();
    }
    scheduleScan(delay = 60) {
        if (this.disposed || this.scanTimer !== null)
            return;
        this.scanTimer = window.setTimeout(() => {
            this.scanTimer = null;
            this.scan();
        }, delay);
    }
    getDocuments() {
        const docs = new Set();
        try {
            const trees = window.DFL?.getGamepadNavigationTrees?.() ?? [];
            for (const tree of trees) {
                const doc = tree?.m_window?.document;
                if (doc?.documentElement)
                    docs.add(doc);
            }
        }
        catch {
            /* Steam UI may not be ready yet; the interval will retry */
        }
        return [...docs];
    }
    ensureStyle(doc) {
        if (this.styled.has(doc) && doc.getElementById(STYLE_ID))
            return;
        if (!doc.head)
            return;
        let style = doc.getElementById(STYLE_ID);
        if (!style) {
            style = doc.createElement("style");
            style.id = STYLE_ID;
            doc.head.appendChild(style);
        }
        style.textContent = CSS$1;
        this.styled.add(doc);
    }
    ensureObserver(doc) {
        if (this.observers.has(doc))
            return;
        const body = doc.body;
        if (!body)
            return;
        try {
            const observer = new MutationObserver((mutations) => {
                if (mutations.some((m) => m.addedNodes.length > 0 || m.removedNodes.length > 0)) {
                    this.scheduleScan();
                }
            });
            observer.observe(body, { childList: true, subtree: true });
            this.observers.set(doc, observer);
        }
        catch {
            /* ignore */
        }
    }
    scan() {
        if (this.disposed)
            return;
        const docs = new Set(this.getDocuments());
        for (const doc of this.styled)
            docs.add(doc);
        for (const doc of docs) {
            if (!doc.documentElement)
                continue;
            if (!this.enabled) {
                doc.querySelectorAll(`[${BAR_ATTR}]`).forEach((node) => node.remove());
                continue;
            }
            if (!doc.body)
                continue;
            try {
                this.ensureObserver(doc);
            }
            catch {
                /* ignore */
            }
            const tiles = doc.querySelectorAll('[role="gridcell"] [role="link"]');
            if (tiles.length === 0)
                continue;
            try {
                this.ensureStyle(doc);
            }
            catch {
                /* ignore */
            }
            for (const tile of tiles)
                this.processTile(tile, doc);
        }
    }
    processTile(tile, doc) {
        const existing = tile.querySelector(`:scope > [${BAR_ATTR}]`);
        const appid = tileAppId(tile);
        const info = appid !== null ? this.getInfo(appid) : null;
        // When Steam already shows its own achievement ribbon (library sorted by
        // achievement completion), leave the native bar alone.
        if (!info || this.hasNativeRibbon(tile)) {
            existing?.remove();
            return;
        }
        const signature = `${appid}:${info.pct}:${info.all ? 1 : 0}:${info.base}:${info.dlc}`;
        if (existing) {
            if (existing.getAttribute("data-dcr-sig") !== signature) {
                existing.replaceWith(this.createBar(doc, info, signature, appid));
            }
            else if (tile.lastElementChild !== existing) {
                // Keep our bar below any native subscript bar (e.g. "Hours Played").
                tile.appendChild(existing);
            }
            return;
        }
        tile.appendChild(this.createBar(doc, info, signature, appid));
    }
    hasNativeRibbon(tile) {
        for (const svg of tile.querySelectorAll("svg")) {
            if (svg.closest(`[${BAR_ATTR}]`))
                continue;
            if (svg.getAttribute("viewBox") === "0 0 16 24")
                return true;
        }
        return false;
    }
    getInfo(appid) {
        const cache = window.appAchievementProgressCache;
        const entry = cache?.m_achievementProgress?.mapCache?.get?.(appid);
        if (!entry || !(Number(entry.total) > 0))
            return null;
        const base = Number(entry.groups_completed_base) || 0;
        const dlc = Number(entry.groups_completed_dlc) || 0;
        const total = base + dlc;
        const rawPercentage = Number(entry.percentage);
        const pct = Math.max(0, Math.min(100, Math.floor(Number.isFinite(rawPercentage) ? rawPercentage : entry.all_unlocked ? 100 : 0)));
        const all = entry.all_unlocked === true || pct >= 100;
        if (total <= 0 && !all)
            return null;
        return {
            pct,
            all,
            base: total > 0 ? base : 1,
            dlc: total > 0 ? dlc : 0,
        };
    }
    createBar(doc, info, signature, appid) {
        const bar = doc.createElement("div");
        bar.className = "dcr-bar" + (info.all ? " dcr-all" : "");
        bar.setAttribute(BAR_ATTR, "1");
        bar.setAttribute("data-dcr-sig", signature);
        bar.setAttribute("data-dcr-appid", String(appid));
        const totalRibbons = Math.min(info.base + info.dlc, 3);
        const baseCount = Math.max(0, Math.min(info.base, totalRibbons - (info.dlc > 0 ? 1 : 0)));
        if (totalRibbons > 0) {
            const stack = doc.createElement("span");
            stack.className = "dcr-awards";
            for (let i = 0; i < totalRibbons; i++) {
                const ribbon = doc.createElement("span");
                ribbon.className =
                    "dcr-ribbon" + (i > 0 ? " dcr-stacked" : "") + (i >= baseCount ? " dcr-dlc" : "");
                ribbon.style.setProperty("--shine-index", String(i));
                ribbon.innerHTML = RIBBON_SVG;
                stack.appendChild(ribbon);
            }
            bar.appendChild(stack);
        }
        const full = doc.createElement("span");
        full.className = "dcr-full";
        full.textContent = localize(COMPLETED_LABEL_TOKEN, info.pct, `${info.pct}% Complete`);
        const short = doc.createElement("span");
        short.className = "dcr-short";
        short.textContent = localize(COMPLETED_SHORT_LABEL_TOKEN, info.pct, `${info.pct}%`);
        bar.append(full, short);
        return bar;
    }
    async loadProgress() {
        if (this.disposed)
            return;
        const sp = window;
        const cache = sp.appAchievementProgressCache;
        const appStore = sp.appStore;
        if (!cache || typeof cache.QueueCacheUpdate !== "function" || !appStore?.allApps) {
            this.retryLoad();
            return;
        }
        try {
            const map = cache.m_achievementProgress?.mapCache;
            for (const app of appStore.allApps) {
                const appid = Number(app?.appid);
                if (!Number.isInteger(appid) || appid <= 0 || appid >= 0x80000000)
                    continue;
                const entry = map?.get(appid);
                const lastPlayed = Number(app?.rt_last_time_played) || 0;
                const stale = !!entry && Number(entry.cache_time ?? 0) < lastPlayed;
                if (!entry || stale)
                    cache.QueueCacheUpdate(appid);
            }
        }
        catch {
            this.retryLoad();
            return;
        }
        // Wait for Steam to finish the batched progress request, then refresh bars.
        const started = Date.now();
        while (!this.disposed && Date.now() - started < 15000) {
            await new Promise((resolve) => setTimeout(resolve, 250));
            const current = sp.appAchievementProgressCache;
            if ((current?.m_mapQueuedCacheMisses?.size ?? 0) === 0 &&
                current?.m_achievementProgress?.mapCache) {
                break;
            }
        }
        if (this.disposed)
            return;
        this.scan();
        if (!sp.appAchievementProgressCache?.m_achievementProgress?.mapCache) {
            this.retryLoad();
        }
    }
    retryLoad() {
        if (this.disposed || this.loadRetryTimer !== null)
            return;
        this.loadRetryTimer = window.setTimeout(() => {
            this.loadRetryTimer = null;
            void this.loadProgress();
        }, 3000);
    }
}

const C$1 = {
    background: "#0a0f17",
    surface: "#111927",
    surfaceRaised: "#182231",
    text: "#f3f7fc",
    textSoft: "#cbd5e1",
    muted: "#8fa3bb",
    border: "#223044",
    primary: "#38bdf8",
    onPrimary: "#04121f",
    primaryBg: "#38bdf824",
    accent: "#a78bfa",
    accentBg: "#a78bfa24",
    warning: "#fbbf24",
    warningBg: "#fbbf2424",
    success: "#34d399",
    successBg: "#34d39924",
    danger: "#f87171",
    dangerBg: "#f8717124",
    gradStart: "#075985",
    gradEnd: "#6d28d9",
};
const SHARED_CSS = `
.dc-shell, .dc-shell *, .dc-fullscreen, .dc-fullscreen * { box-sizing: border-box; }
.dc-shell {
  background: ${C$1.background};
  color: ${C$1.text};
  font-family: "Inter", "Inter Tight", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  padding: 6px 0 24px;
  min-height: 100%;
  -webkit-font-smoothing: antialiased;
}
.dc-tabs { display: flex; align-items: center; gap: 5px; padding: 4px 10px 8px; }
.dc-tab { flex: 1 1 0; padding: 8px 6px; border-radius: 10px; font-size: 12px; line-height: 1.15; font-weight: 700; color: ${C$1.textSoft}; background: ${C$1.surface}; border: 1px solid ${C$1.border}; cursor: pointer; text-align: center; transition: background 120ms ease, color 120ms ease, border-color 120ms ease; }
.dc-tab:hover { background: ${C$1.surfaceRaised}; }
.dc-tab-active { background: ${C$1.primary}; border-color: ${C$1.primary}; color: ${C$1.onPrimary}; }
.dc-tab-active:hover { background: #5cc9f9; }
.dc-tab:focus { outline: 2px solid ${C$1.accent}; outline-offset: 2px; }
.dc-info-btn { flex: 0 0 34px; width: 34px; height: 34px; border-radius: 17px; display: inline-flex; align-items: center; justify-content: center; font-size: 14px; line-height: 1; font-weight: 700; color: ${C$1.textSoft}; background: ${C$1.surface}; border: 1px solid ${C$1.border}; cursor: pointer; transition: background 120ms ease, color 120ms ease, border-color 120ms ease; }
.dc-info-btn:hover { background: ${C$1.surfaceRaised}; }
.dc-info-btn-active { background: ${C$1.accentBg}; border-color: ${C$1.accent}66; color: ${C$1.accent}; }
.dc-info-btn:focus { outline: 2px solid ${C$1.accent}; outline-offset: 2px; }
.dc-desc { margin: 0 10px 8px; padding: 8px 10px; border-radius: 12px; background: ${C$1.surface}; border: 1px solid ${C$1.border}; }
.dc-desc-text { font-size: 11.5px; line-height: 1.35; color: ${C$1.textSoft}; margin: 0; }
.dc-tab-body { padding: 0 10px; display: flex; flex-direction: column; gap: 8px; }
.dc-fullscreen { height: 100vh; max-height: 100vh; width: 100%; padding: 44px 0 46px; background: ${C$1.background}; color: ${C$1.text}; overflow: hidden; font-family: "Inter", "Inter Tight", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; }
.dc-fullscreen-scroll { height: 100%; max-height: 100%; overflow-y: auto; overscroll-behavior: contain; padding: 8px 24px 28px; box-sizing: border-box; scroll-padding-top: 12px; scroll-padding-bottom: 28px; }
.dc-fullscreen-page { max-width: 920px; margin: 0 auto; }
.dc-fullscreen .dc-tab-body { padding: 0; }
.dc-header { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.dc-title { font-family: "Inter Tight", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: 24px; line-height: 1.05; font-weight: 800; letter-spacing: -0.02em; color: ${C$1.text}; margin: 0; }
.dc-sub { font-size: 11.5px; line-height: 1.35; color: ${C$1.muted}; margin-top: 3px; }
.dc-card { display: flex; flex-direction: column; gap: 7px; padding: 10px; background: ${C$1.surface}; border: 1px solid ${C$1.border}; border-radius: 14px; min-width: 0; }
.dc-item-row, .dc-section-head, .dc-row, .dc-chip, .dc-tab, .dc-info-btn, .dc-btn-primary, .dc-btn-ghost, .dc-btn-danger { scroll-margin-top: 28px; scroll-margin-bottom: 40px; }
.dc-fullscreen .dc-item-row, .dc-fullscreen .dc-section-head, .dc-fullscreen .dc-row, .dc-fullscreen .dc-chip, .dc-fullscreen .dc-btn-ghost { scroll-margin-top: 0; scroll-margin-bottom: 0; }
.dc-card-raised { background: ${C$1.surfaceRaised}; }
.dc-section-title { font-size: 10.5px; line-height: 1.2; font-weight: 700; letter-spacing: 0.07em; text-transform: uppercase; color: ${C$1.muted}; margin: 0 0 1px 2px; }
.dc-row { display: flex; align-items: center; gap: 10px; padding: 8px 10px; background: ${C$1.surface}; border: 1px solid ${C$1.border}; border-radius: 14px; min-width: 0; width: 100%; text-align: left; cursor: pointer; transition: background 120ms ease, border-color 120ms ease; }
.dc-row:hover { background: #131d2c; border-color: #2a3a50; }
.dc-row:focus { outline: 2px solid ${C$1.accent}; outline-offset: 1px; }
.dc-focus { outline: 2px solid ${C$1.accent} !important; outline-offset: 2px; }
.dc-row.dc-focus, .dc-section-head.dc-focus, .dc-item-row.dc-focus { outline-offset: -2px !important; background: ${C$1.accentBg} !important; }
.dc-section-head.dc-focus { border-radius: 12px; }
.dc-btn-danger { display: inline-flex; align-items: center; justify-content: center; gap: 6px; width: 100%; padding: 9px 10px; border-radius: 10px; background: ${C$1.dangerBg}; color: ${C$1.danger}; border: 1px solid ${C$1.danger}55; font-size: 12.5px; line-height: 1.2; font-weight: 700; cursor: pointer; transition: background 120ms ease, border-color 120ms ease; }
.dc-btn-danger:hover { background: #f8717138; border-color: ${C$1.danger}88; }
.dc-btn-danger.dc-focus { outline-color: ${C$1.danger} !important; }
.dc-icon-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; }
.dc-sub-label { font-size: 11px; line-height: 1.3; color: ${C$1.muted}; }
.dc-actions { display: flex; flex-direction: column; gap: 6px; }
.dc-row-selected { border-color: ${C$1.primary}; background: ${C$1.primaryBg}; }
.dc-cover { width: 40px; height: 48px; flex: 0 0 40px; border-radius: 9px; display: flex; align-items: center; justify-content: center; color: rgba(255, 255, 255, 0.92); font-family: "Inter Tight", "Inter", sans-serif; font-size: 12px; line-height: 1; font-weight: 800; overflow: hidden; background: linear-gradient(140deg, #164e63 0%, #0f766e 100%); }
.dc-cover-locked { background: linear-gradient(140deg, #334155 0%, #1e293b 100%); }
.dc-row-mid { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1 1 auto; }
.dc-row-title { font-size: 13px; line-height: 1.25; font-weight: 600; color: ${C$1.text}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dc-row-meta { font-size: 11px; line-height: 1.25; color: ${C$1.muted}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dc-row-chip { flex: 0 0 auto; padding: 3px 7px; border-radius: 9px; font-size: 10.5px; line-height: 1.2; font-weight: 600; white-space: nowrap; }
.dc-chip-primary { background: ${C$1.primaryBg}; color: ${C$1.primary}; }
.dc-chip-success { background: ${C$1.successBg}; color: ${C$1.success}; }
.dc-chip-neutral { background: ${C$1.surfaceRaised}; color: ${C$1.muted}; }
.dc-chip-accent { background: ${C$1.accentBg}; color: ${C$1.accent}; }
.dc-chip-warning { background: ${C$1.warningBg}; color: ${C$1.warning}; }
.dc-chips { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.dc-chip-label { font-size: 11px; line-height: 1.2; color: ${C$1.muted}; margin-right: 2px; }
.dc-chip { padding: 7px 10px; border-radius: 20px; font-size: 12px; line-height: 1.15; font-weight: 600; color: ${C$1.textSoft}; background: ${C$1.surface}; border: 1px solid ${C$1.border}; cursor: pointer; white-space: nowrap; transition: background 120ms ease, color 120ms ease; }
.dc-chip:hover { background: ${C$1.surfaceRaised}; }
.dc-chip-active { background: ${C$1.primary}; border-color: ${C$1.primary}; color: ${C$1.onPrimary}; font-weight: 700; }
.dc-chip-active:hover { background: #5cc9f9; }
.dc-chip:focus { outline: 2px solid ${C$1.accent}; outline-offset: 2px; }
.dc-btn-primary { display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 8px 12px; border-radius: 10px; background: ${C$1.primary}; color: ${C$1.onPrimary}; font-size: 12.5px; line-height: 1.2; font-weight: 700; border: none; cursor: pointer; transition: background 120ms ease, transform 120ms ease; }
.dc-btn-primary:hover { background: #5cc9f9; }
.dc-btn-primary:active { transform: scale(0.98); }
.dc-btn-primary:focus { outline: 2px solid #ffffff; outline-offset: 2px; }
.dc-btn-ghost { display: inline-flex; align-items: center; justify-content: center; gap: 6px; width: 100%; padding: 9px 10px; border-radius: 10px; background: ${C$1.surface}; color: ${C$1.primary}; border: 1px solid ${C$1.border}; font-size: 12.5px; line-height: 1.2; font-weight: 700; cursor: pointer; transition: background 120ms ease, border-color 120ms ease; }
.dc-btn-ghost:hover { background: ${C$1.surfaceRaised}; border-color: #2f4159; }
.dc-btn-ghost:focus { outline: 2px solid ${C$1.accent}; outline-offset: 2px; }
.dc-hero { position: relative; overflow: hidden; display: flex; flex-direction: column; gap: 6px; padding: 11px 14px; border-radius: 16px; background: linear-gradient(140deg, ${C$1.gradStart} 0%, ${C$1.gradEnd} 100%); box-shadow: 0 12px 28px -12px rgba(14, 165, 233, 0.35); }
.dc-hero::after { content: ""; position: absolute; width: 180px; height: 180px; right: -50px; top: -60px; border-radius: 50%; background: rgba(255, 255, 255, 0.08); pointer-events: none; }
.dc-eyebrow { font-size: 10.5px; line-height: 1.2; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #f0f9ff; opacity: 0.85; position: relative; z-index: 1; }
.dc-hero-title { font-family: "Inter Tight", "Inter", sans-serif; font-size: 18px; line-height: 1.12; font-weight: 800; letter-spacing: -0.015em; color: #ffffff; margin: 0; position: relative; z-index: 1; }
.dc-hero-meta { font-size: 11.5px; line-height: 1.35; color: #f0f9ff; opacity: 0.86; margin: 0; position: relative; z-index: 1; }
.dc-hero-row { display: flex; align-items: center; gap: 10px; position: relative; z-index: 1; }
.dc-hero-percent { font-size: 16px; font-weight: 800; font-variant-numeric: tabular-nums; color: #ffffff; min-width: 38px; }
.dc-hero-bar { flex: 1 1 auto; height: 6px; border-radius: 99px; background: rgba(255, 255, 255, 0.22); overflow: hidden; }
.dc-hero-bar > div { height: 100%; border-radius: 99px; background: #ffffff; transition: width 180ms ease; }
.dc-hero-count { font-size: 11.5px; color: #ffffff; opacity: 0.9; font-variant-numeric: tabular-nums; }
.dc-hero-warning { position: relative; z-index: 1; padding: 7px 9px; border-radius: 10px; background: rgba(0, 0, 0, 0.22); font-size: 11px; line-height: 1.35; color: #fef3c7; }
.dc-section-card { background: ${C$1.surface}; border: 1px solid ${C$1.border}; border-radius: 14px; overflow: hidden; }
.dc-section-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 12px; width: 100%; background: ${C$1.surface}; border: none; color: ${C$1.text}; font-size: 13px; font-weight: 600; cursor: pointer; text-align: left; }
.dc-section-head:hover { background: #131d2c; }
.dc-section-head:focus { outline: 2px solid ${C$1.accent}; outline-offset: -2px; }
.dc-section-meta { display: flex; align-items: center; gap: 6px; flex: 0 0 auto; font-size: 11px; color: ${C$1.muted}; font-variant-numeric: tabular-nums; }
.dc-section-done { color: ${C$1.success}; }
.dc-section-items { border-top: 1px solid ${C$1.border}; display: flex; flex-direction: column; }
.dc-item { display: flex; flex-direction: column; width: 100%; border-bottom: 1px solid #172233; }
.dc-item:last-child { border-bottom: none; }
.dc-item-row { display: flex; align-items: flex-start; gap: 9px; padding: 8px 12px; width: 100%; background: transparent; border: none; color: ${C$1.text}; text-align: left; cursor: pointer; }
.dc-item-row:hover { background: #131d2c; }
.dc-item-row:focus { outline: 2px solid ${C$1.accent}; outline-offset: -2px; }
.dc-glyph { flex: 0 0 18px; width: 18px; height: 18px; margin-top: 1px; border-radius: 5px; border: 1px solid ${C$1.border}; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; line-height: 1; font-weight: 700; color: ${C$1.muted}; background: ${C$1.surfaceRaised}; }
.dc-glyph-done { border-color: ${C$1.success}66; background: ${C$1.successBg}; color: ${C$1.success}; }
.dc-glyph-na { border-color: transparent; background: transparent; color: ${C$1.muted}; }
.dc-item-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.dc-item-name { font-size: 12.5px; line-height: 1.3; font-weight: 500; color: ${C$1.text}; }
.dc-item-done .dc-item-name { color: ${C$1.textSoft}; text-decoration: line-through; }
.dc-item-na .dc-item-name { color: ${C$1.muted}; opacity: 0.65; }
.dc-item-right { flex: 0 0 auto; display: inline-flex; align-items: center; gap: 6px; font-size: 11px; color: ${C$1.muted}; font-variant-numeric: tabular-nums; }
.dc-item-value { opacity: 0.85; }
.dc-item-pencil { color: ${C$1.accent}; font-size: 12px; }
.dc-item-note { padding: 0 12px 9px 39px; font-size: 11px; line-height: 1.4; color: ${C$1.muted}; }
.dc-empty { padding: 14px; font-size: 12.5px; line-height: 1.4; color: ${C$1.textSoft}; background: ${C$1.surface}; border: 1px solid ${C$1.border}; border-radius: 14px; }
.dc-error { color: ${C$1.danger}; }
.dc-error-box { padding: 10px 12px; border-radius: 12px; background: ${C$1.dangerBg}; border: 1px solid ${C$1.danger}44; color: #fecaca; font-size: 12px; line-height: 1.4; }
.dc-warn-box { padding: 10px 12px; border-radius: 12px; background: ${C$1.warningBg}; border: 1px solid ${C$1.warning}44; color: #fde68a; font-size: 12px; line-height: 1.4; }
.dc-answer { white-space: pre-wrap; font-size: 12.5px; line-height: 1.45; color: ${C$1.textSoft}; }
.dc-note { font-size: 11px; line-height: 1.35; color: ${C$1.muted}; }
.dc-toast { padding: 8px 10px; border-radius: 10px; background: ${C$1.successBg}; border: 1px solid ${C$1.success}55; color: ${C$1.success}; font-size: 12px; line-height: 1.3; font-weight: 600; }
.dc-field-wrap { background: ${C$1.surface}; border: 1px solid ${C$1.border}; border-radius: 14px; padding: 10px; }
.dc-field-wrap input { width: 100%; }
.dc-settings-wrap { padding: 16px 12px 0; display: flex; flex-direction: column; gap: 6px; }
.dc-switch-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 2px 0; cursor: pointer; border-radius: 10px; }
.dc-switch-row:focus { outline: 2px solid ${C$1.accent}; outline-offset: 3px; }
.dc-switch-left { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.dc-switch-label { font-size: 13px; line-height: 1.25; font-weight: 600; color: ${C$1.text}; }
.dc-switch-desc { font-size: 11px; line-height: 1.35; color: ${C$1.muted}; }
.dc-switch { width: 36px; height: 20px; flex: 0 0 36px; border-radius: 10px; padding: 2px; background: ${C$1.surfaceRaised}; border: 1px solid ${C$1.border}; transition: background 140ms ease, border-color 140ms ease; display: flex; align-items: center; }
.dc-switch-on { background: ${C$1.primary}; border-color: ${C$1.primary}; }
.dc-switch-knob { width: 14px; height: 14px; border-radius: 50%; background: #dbe7f3; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35); transition: transform 140ms ease, background 140ms ease; transform: translateX(0); }
.dc-switch-on .dc-switch-knob { transform: translateX(16px); background: ${C$1.onPrimary}; }
`;
function focusIntoView(event) {
    try {
        const el = event?.currentTarget ?? event?.target;
        if (!el)
            return;
        const scroller = el.closest?.(".dc-fullscreen-scroll");
        if (scroller) {
            // Top controls sit below the hero. Show the whole page top for them.
            if (el.closest?.(".dc-fullscreen-top")) {
                scroller.scrollTop = 0;
                return;
            }
            const er = el.getBoundingClientRect();
            const sr = scroller.getBoundingClientRect();
            const top = sr.top + 12;
            const bottom = sr.bottom - 16;
            if (er.top < top || er.bottom > bottom) {
                let next = scroller.scrollTop;
                if (er.top < top)
                    next += er.top - top;
                else
                    next += er.bottom - bottom;
                const max = scroller.scrollHeight - scroller.clientHeight;
                scroller.scrollTop = Math.max(0, Math.min(next, max));
            }
            return;
        }
        el.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    }
    catch {
        /* scrolling is optional */
    }
}
function Pressable$1({ onPress, disabled, style, className, role, ariaChecked, ariaLabel, preferredFocus, children }) {
    const last = SP_REACT.useRef(0);
    const fire = () => {
        if (disabled)
            return;
        const now = Date.now();
        if (now - last.current < 150)
            return;
        last.current = now;
        onPress?.();
    };
    return (SP_JSX.jsx(DFL.Focusable, { onActivate: fire, onClick: fire, onGamepadFocus: focusIntoView, onFocus: focusIntoView, focusClassName: "dc-focus", preferredFocus: preferredFocus, style: style, className: className, role: role, "aria-checked": ariaChecked, "aria-label": ariaLabel, children: children }));
}
function FocusRow({ className, children }) {
    return (SP_JSX.jsx(DFL.Focusable, { className: className, "flow-children": "row", children: children }));
}
function ChipButton({ active, onClick, preferredFocus, children, }) {
    return (SP_JSX.jsx(Pressable$1, { onPress: onClick, preferredFocus: preferredFocus, className: `dc-chip${active ? " dc-chip-active" : ""}`, role: "button", children: children }));
}

const getState = callable("get_state");
const syncSteamApps = callable("sync_steam_apps");
const setStatusCall = callable("set_status");
const getExportCall = callable("get_export");
const exportNowCall = callable("export_now");
const C = {
    background: "#0a0f17",
    surface: "#111927",
    surfaceRaised: "#182231",
    text: "#f3f7fc",
    textSoft: "#cbd5e1",
    muted: "#8fa3bb",
    border: "#223044",
    primary: "#38bdf8",
    onPrimary: "#04121f",
    primaryBg: "#38bdf824",
    accent: "#a78bfa",
    accentBg: "#a78bfa24",
    warning: "#fbbf24",
    warningBg: "#fbbf2424",
    success: "#34d399",
    successBg: "#34d39924",
    nonsteam: "#fb923c",
    nonsteamBg: "#fb923c24",
    glassLight: "#ffffff1a",
    gradStart: "#075985",
    gradEnd: "#6d28d9",
};
const COVER_PALETTES$1 = [
    ["#7c2d12", "#db2777"],
    ["#164e63", "#0f766e"],
    ["#1e3a8a", "#b91c1c"],
    ["#4c1d95", "#0369a1"],
];
const NONSTEAM_PALETTE = ["#7c2d12", "#b45309"];
const ROM_PALETTE = ["#312e81", "#1e293b"];
const CHIP_STYLES = {
    primary: { background: C.primaryBg, color: C.primary },
    warning: { background: C.warningBg, color: C.warning },
    success: { background: C.successBg, color: C.success },
    nonsteam: { background: C.nonsteamBg, color: C.nonsteam },
    neutral: { background: C.surfaceRaised, color: C.muted },
    accent: { background: C.accentBg, color: C.accent },
};
const STATUSES = [
    { id: "not_played", label: "Not played", tone: "warning" },
    { id: "playing", label: "Playing", tone: "primary" },
    { id: "completed", label: "Completed", tone: "success" },
    { id: "backlog", label: "Backlog", tone: "accent" },
    { id: "on_hold", label: "On hold", tone: "warning" },
    { id: "dropped", label: "Dropped", tone: "neutral" },
];
const STATUS_META = STATUSES.reduce((acc, item) => {
    acc[item.id] = { label: item.label, tone: item.tone };
    return acc;
}, {});
const CSS = `
.bt-root, .bt-root * { box-sizing: border-box; }
.bt-root {
  background: ${C.background};
  color: ${C.text};
  font-family: "Inter", "Inter Tight", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  padding: 8px 0 28px;
  min-height: 100%;
  -webkit-font-smoothing: antialiased;
}
.bt-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 2px 12px 8px; }
.bt-header-actions { display: flex; align-items: center; gap: 6px; flex: 0 0 auto; }
.bt-btn-search { display: inline-flex; align-items: center; gap: 5px; height: 36px; padding: 0 10px; border-radius: 18px; background: ${C.surface}; border: 1px solid ${C.border}; color: ${C.textSoft}; font-size: 11.5px; line-height: 1.2; font-weight: 600; cursor: pointer; white-space: nowrap; transition: background 120ms ease, border-color 120ms ease, color 120ms ease; }
.bt-btn-search:hover { background: ${C.surfaceRaised}; border-color: #2f4159; }
.bt-btn-search:focus { outline: 2px solid ${C.accent}; outline-offset: 2px; }
.bt-btn-search-active { background: ${C.primary}; border-color: ${C.primary}; color: ${C.onPrimary}; font-weight: 700; }
.bt-btn-search-active:hover { background: #5cc9f9; }
.bt-search-wrap { padding: 0 12px 10px; }
.bt-search-wrap input { width: 100%; }
.bt-title { font-family: "Inter Tight", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: 20px; line-height: 1.05; font-weight: 800; letter-spacing: -0.02em; color: ${C.text}; margin: 0; }
.bt-sub { font-size: 11.5px; line-height: 1.35; color: ${C.muted}; margin-top: 3px; letter-spacing: -0.005em; }
.bt-round-btn { width: 36px; height: 36px; flex: 0 0 36px; border-radius: 18px; background: ${C.surface}; border: 1px solid ${C.border}; color: ${C.text}; display: flex; align-items: center; justify-content: center; cursor: pointer; transition: background 120ms ease, border-color 120ms ease; }
.bt-round-btn:hover { background: ${C.surfaceRaised}; border-color: #2f4159; }
.bt-round-btn:focus { outline: 2px solid ${C.accent}; outline-offset: 2px; }
.bt-round-btn[aria-disabled="true"] { opacity: 0.6; cursor: default; }
.bt-spin { animation: bt-spin 0.9s linear infinite; }
@keyframes bt-spin { to { transform: rotate(360deg); } }
.bt-tabs { display: flex; gap: 5px; padding: 0 12px 8px; }
.bt-tab { flex: 1 1 0; padding: 7px 8px; border-radius: 10px; font-size: 12px; line-height: 1.15; font-weight: 700; color: ${C.textSoft}; background: ${C.surface}; border: 1px solid ${C.border}; cursor: pointer; text-align: center; transition: background 120ms ease, color 120ms ease, border-color 120ms ease; }
.bt-tab:hover { background: ${C.surfaceRaised}; }
.bt-tab-active { background: ${C.primary}; border-color: ${C.primary}; color: ${C.onPrimary}; }
.bt-tab-active:hover { background: #5cc9f9; }
.bt-tab:focus { outline: 2px solid ${C.accent}; outline-offset: 2px; }
.bt-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 5px; padding: 0 12px; }
.bt-stat { background: ${C.surface}; border: 1px solid ${C.border}; border-radius: 12px; padding: 7px 8px; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.bt-stat-num { font-family: "Inter Tight", "Inter", sans-serif; font-size: 17px; line-height: 1.1; font-weight: 800; font-variant-numeric: tabular-nums; }
.bt-stat-label { font-size: 10.5px; line-height: 1.2; color: ${C.muted}; }
.bt-chips { display: flex; flex-wrap: wrap; gap: 5px; padding: 10px 12px 0; }
.bt-chip { padding: 6px 9px; border-radius: 18px; font-size: 11.5px; line-height: 1.15; font-weight: 600; color: ${C.textSoft}; background: ${C.surface}; border: 1px solid ${C.border}; cursor: pointer; white-space: nowrap; transition: background 120ms ease, color 120ms ease; }
.bt-chip:hover { background: ${C.surfaceRaised}; }
.bt-chip-active { background: ${C.primary}; border-color: ${C.primary}; color: ${C.onPrimary}; font-weight: 700; }
.bt-chip-active:hover { background: #5cc9f9; }
.bt-chip:focus { outline: 2px solid ${C.accent}; outline-offset: 2px; }
.bt-focus { outline: 2px solid ${C.accent} !important; outline-offset: 2px; }
.bt-row.bt-focus, .bt-status-btn.bt-focus { outline-offset: -2px !important; background: ${C.accentBg} !important; }
.bt-hero-wrap { padding: 12px 12px 0; }
.bt-hero { position: relative; overflow: hidden; display: flex; flex-direction: column; gap: 8px; padding: 18px; border-radius: 20px; background: linear-gradient(140deg, ${C.gradStart} 0%, ${C.gradEnd} 100%); box-shadow: 0 16px 40px -12px rgba(14, 165, 233, 0.35); }
.bt-hero::after { content: ""; position: absolute; width: 180px; height: 180px; right: -50px; top: -60px; border-radius: 50%; background: rgba(255, 255, 255, 0.08); pointer-events: none; }
.bt-hero-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; position: relative; z-index: 1; }
.bt-eyebrow { font-size: 11px; line-height: 1.2; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #f0f9ff; opacity: 0.85; }
.bt-hero-title { font-family: "Inter Tight", "Inter", sans-serif; font-size: 23px; line-height: 1.1; font-weight: 800; letter-spacing: -0.015em; color: #ffffff; margin: 0; position: relative; z-index: 1; }
.bt-hero-meta { font-size: 12px; line-height: 1.35; color: #f0f9ff; opacity: 0.85; margin: 0; position: relative; z-index: 1; }
.bt-hero-actions { display: flex; align-items: center; gap: 6px; margin-top: 2px; position: relative; z-index: 1; flex-wrap: wrap; }
.bt-btn-primary { display: inline-flex; align-items: center; gap: 6px; padding: 8px 12px; border-radius: 10px; background: ${C.primary}; color: ${C.onPrimary}; font-size: 13px; line-height: 1.2; font-weight: 700; border: none; cursor: pointer; transition: background 120ms ease, transform 120ms ease; }
.bt-btn-primary:hover { background: #5cc9f9; }
.bt-btn-primary:active { transform: scale(0.98); }
.bt-btn-primary:focus { outline: 2px solid #ffffff; outline-offset: 2px; }
.bt-btn-ghost { display: inline-flex; align-items: center; justify-content: center; gap: 6px; width: 100%; padding: 9px 10px; border-radius: 10px; background: ${C.surface}; color: ${C.primary}; border: 1px solid ${C.border}; font-size: 12.5px; line-height: 1.2; font-weight: 700; cursor: pointer; transition: background 120ms ease, border-color 120ms ease; }
.bt-btn-ghost:hover { background: ${C.surfaceRaised}; border-color: #2f4159; }
.bt-btn-ghost:focus { outline: 2px solid ${C.accent}; outline-offset: 2px; }
.bt-glass-pill { display: inline-flex; align-items: center; gap: 6px; padding: 8px 10px; border-radius: 10px; background: ${C.glassLight}; border: 1px solid rgba(255, 255, 255, 0.16); color: #ffffff; font-size: 11px; line-height: 1.2; font-weight: 600; white-space: nowrap; }
.bt-lib { padding: 16px 12px 0; display: flex; flex-direction: column; gap: 10px; }
.bt-lib-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
.bt-h3 { font-family: "Inter Tight", "Inter", sans-serif; font-size: 18px; line-height: 1.2; font-weight: 700; letter-spacing: -0.01em; color: ${C.text}; margin: 0; }
.bt-lib-count { font-size: 11px; line-height: 1.2; color: ${C.muted}; }
.bt-section { display: flex; flex-direction: column; gap: 6px; }
.bt-section + .bt-section { margin-top: 6px; }
.bt-section-title { font-size: 10.5px; line-height: 1.2; font-weight: 700; letter-spacing: 0.07em; text-transform: uppercase; color: ${C.muted}; margin: 0 0 1px 2px; }
.bt-rows { display: flex; flex-direction: column; gap: 6px; }
.bt-row { display: flex; align-items: center; gap: 10px; padding: 7px 10px 7px 7px; background: ${C.surface}; border: 1px solid ${C.border}; border-radius: 14px; min-width: 0; width: 100%; text-align: left; cursor: pointer; transition: background 120ms ease, border-color 120ms ease; }
.bt-row:hover { background: #131d2c; border-color: #2a3a50; }
.bt-row:focus { outline: 2px solid ${C.accent}; outline-offset: 1px; }
.bt-cover { width: 40px; height: 48px; flex: 0 0 40px; border-radius: 9px; display: flex; align-items: center; justify-content: center; color: rgba(255, 255, 255, 0.9); font-family: "Inter Tight", "Inter", sans-serif; font-size: 12px; line-height: 1; font-weight: 800; letter-spacing: 0.02em; overflow: hidden; }
.bt-row-mid { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1 1 auto; }
.bt-row-title { font-size: 13.5px; line-height: 1.25; font-weight: 600; color: ${C.text}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bt-row-meta { font-size: 11px; line-height: 1.25; color: ${C.muted}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bt-row-chip { flex: 0 0 auto; padding: 3px 7px; border-radius: 9px; font-size: 10.5px; line-height: 1.2; font-weight: 600; white-space: nowrap; }
.bt-rom-wrap { padding: 12px 12px 0; }
.bt-rombar { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 9px 10px; background: ${C.surface}; border: 1px solid ${C.border}; border-radius: 12px; cursor: pointer; width: 100%; transition: background 120ms ease, border-color 120ms ease; }
.bt-rombar:hover { background: #131d2c; border-color: #2a3a50; }
.bt-rombar:focus { outline: 2px solid ${C.accent}; outline-offset: 2px; }
.bt-rom-left { display: flex; align-items: center; gap: 6px; min-width: 0; }
.bt-rom-title { font-size: 12.5px; line-height: 1.2; font-weight: 600; color: ${C.textSoft}; white-space: nowrap; }
.bt-rom-right { display: flex; align-items: center; gap: 6px; flex: 0 0 auto; }
.bt-rom-count { font-size: 11px; line-height: 1.2; color: ${C.muted}; white-space: nowrap; }
.bt-switch { width: 36px; height: 20px; border-radius: 10px; padding: 2px; background: ${C.surfaceRaised}; border: 1px solid ${C.border}; transition: background 140ms ease, border-color 140ms ease; display: flex; align-items: center; }
.bt-switch-on { background: ${C.primary}; border-color: ${C.primary}; }
.bt-switch-knob { width: 14px; height: 14px; border-radius: 50%; background: #dbe7f3; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35); transition: transform 140ms ease, background 140ms ease; transform: translateX(0); }
.bt-switch-on .bt-switch-knob { transform: translateX(16px); background: ${C.onPrimary}; }
.bt-state-card { margin: 12px; padding: 16px; display: flex; flex-direction: column; gap: 10px; background: ${C.surface}; border: 1px solid ${C.border}; border-radius: 14px; }
.bt-state-text { font-size: 13px; line-height: 1.4; color: ${C.textSoft}; margin: 0; }
.bt-card { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; background: ${C.surface}; border: 1px solid ${C.border}; border-radius: 14px; min-width: 0; }
.bt-detail { padding: 12px 12px 0; display: flex; flex-direction: column; gap: 10px; }
.bt-back { display: inline-flex; align-items: center; gap: 4px; align-self: flex-start; padding: 7px 10px; border-radius: 10px; background: ${C.surface}; border: 1px solid ${C.border}; color: ${C.textSoft}; font-size: 12px; line-height: 1.2; font-weight: 600; cursor: pointer; }
.bt-back:hover { background: ${C.surfaceRaised}; }
.bt-back:focus { outline: 2px solid ${C.accent}; outline-offset: 2px; }
.bt-detail-head { display: flex; align-items: flex-start; gap: 10px; min-width: 0; }
.bt-detail-cover { width: 58px; height: 70px; flex: 0 0 58px; border-radius: 12px; display: flex; align-items: center; justify-content: center; color: rgba(255, 255, 255, 0.92); font-family: "Inter Tight", "Inter", sans-serif; font-size: 17px; line-height: 1; font-weight: 800; letter-spacing: 0.01em; }
.bt-detail-mid { min-width: 0; flex: 1 1 auto; display: flex; flex-direction: column; gap: 5px; padding-top: 2px; }
.bt-detail-title { font-family: "Inter Tight", "Inter", sans-serif; font-size: 18px; line-height: 1.15; font-weight: 800; letter-spacing: -0.01em; color: ${C.text}; margin: 0; word-break: break-word; }
.bt-status-current { align-self: flex-start; padding: 4px 8px; border-radius: 9px; font-size: 11.5px; line-height: 1.2; font-weight: 700; }
.bt-status-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.bt-status-btn { padding: 8px 6px; border-radius: 10px; background: ${C.surfaceRaised}; border: 1px solid ${C.border}; color: ${C.textSoft}; font-size: 12px; line-height: 1.2; font-weight: 600; cursor: pointer; text-align: center; }
.bt-status-btn:hover { border-color: #2f4159; color: ${C.text}; }
.bt-status-btn:focus { outline: 2px solid ${C.accent}; outline-offset: 1px; }
.bt-status-btn-active { background: ${C.primary}; border-color: ${C.primary}; color: ${C.onPrimary}; font-weight: 700; }
.bt-status-btn-active:hover { background: #5cc9f9; color: ${C.onPrimary}; }
.bt-kv { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; font-size: 12px; line-height: 1.3; }
.bt-kv-key { color: ${C.muted}; flex: 0 0 auto; }
.bt-kv-val { color: ${C.textSoft}; text-align: right; word-break: break-word; min-width: 0; }
.bt-format-row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.bt-path { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 10.5px; line-height: 1.35; color: ${C.primary}; word-break: break-all; background: #0b1220; border: 1px solid ${C.border}; border-radius: 9px; padding: 6px 8px; }
.bt-preview { margin: 0; max-height: 380px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 10px; line-height: 1.45; color: #dbe7f3; background: #0b1220; border: 1px solid ${C.border}; border-radius: 10px; padding: 8px; }
.bt-toast { margin: 0 12px 8px; padding: 8px 10px; border-radius: 10px; background: ${C.successBg}; border: 1px solid ${C.success}55; color: ${C.success}; font-size: 12px; line-height: 1.3; font-weight: 600; }
.bt-export-wrap { padding: 0 12px; display: flex; flex-direction: column; gap: 10px; }
`;
function formatSize(bytes) {
    if (!bytes)
        return "";
    const gb = bytes / 1000000000;
    return gb >= 1 ? `${gb.toFixed(1)} GB` : `${Math.round(bytes / 1000000)} MB`;
}
function formatPlaytime$1(minutes) {
    if (!minutes)
        return "Not played yet";
    const hours = minutes / 60;
    return hours >= 1 ? `${hours.toFixed(1)}h played` : `${minutes}m played`;
}
function formatDate(timestamp) {
    if (!timestamp)
        return "Never";
    const date = new Date(timestamp * 1000);
    if (Number.isNaN(date.getTime()))
        return "Never";
    return date.toLocaleDateString([], { year: "numeric", month: "short", day: "numeric" });
}
function initials$1(name) {
    const words = name.replace(/[^A-Za-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
    if (words.length >= 2)
        return words.slice(0, 3).map((w) => w[0]).join("").toUpperCase();
    const compact = name.replace(/[^A-Za-z0-9]/g, "");
    return (compact.slice(0, 2) || "?").toUpperCase();
}
function paletteFor$1(game) {
    if (game.source === "shortcut")
        return NONSTEAM_PALETTE;
    if (game.source === "rom")
        return ROM_PALETTE;
    return COVER_PALETTES$1[Math.abs(game.appid) % COVER_PALETTES$1.length];
}
function gameMeta(game) {
    const parts = [];
    if (game.source === "steam") {
        const kind = game.kind && game.kind !== "Game" ? `Steam · ${game.kind}` : "Steam";
        parts.push(kind);
        if (game.installed)
            parts.push("installed");
    }
    else if (game.source === "shortcut") {
        parts.push(game.kind || "Shortcut");
    }
    else {
        parts.push("ROM · romm-tender");
    }
    parts.push(game.playtime_minutes > 0 ? formatPlaytime$1(game.playtime_minutes) : "Not played yet");
    return parts.join(" · ");
}
function Icon({ name, size = 18, color = "currentColor" }) {
    const common = {
        width: size,
        height: size,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: color,
        strokeWidth: 2,
        strokeLinecap: "round",
        strokeLinejoin: "round",
        "aria-hidden": true,
    };
    if (name === "refresh") {
        return (SP_JSX.jsxs("svg", { ...common, children: [SP_JSX.jsx("path", { d: "M21 12a9 9 0 1 1-2.64-6.36" }), SP_JSX.jsx("polyline", { points: "21 3 21 9 15 9" })] }));
    }
    if (name === "search") {
        return (SP_JSX.jsxs("svg", { ...common, children: [SP_JSX.jsx("circle", { cx: "11", cy: "11", r: "7" }), SP_JSX.jsx("line", { x1: "21", y1: "21", x2: "16.65", y2: "16.65" })] }));
    }
    if (name === "layers") {
        return (SP_JSX.jsxs("svg", { ...common, children: [SP_JSX.jsx("path", { d: "M12 2 2 7l10 5 10-5-10-5z" }), SP_JSX.jsx("path", { d: "m2 17 10 5 10-5" }), SP_JSX.jsx("path", { d: "m2 12 10 5 10-5" })] }));
    }
    if (name === "download") {
        return (SP_JSX.jsxs("svg", { ...common, children: [SP_JSX.jsx("path", { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" }), SP_JSX.jsx("polyline", { points: "7 10 12 15 17 10" }), SP_JSX.jsx("line", { x1: "12", y1: "15", x2: "12", y2: "3" })] }));
    }
    return (SP_JSX.jsxs("svg", { ...common, children: [SP_JSX.jsx("path", { d: "M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3z" }), SP_JSX.jsx("path", { d: "M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z" })] }));
}
function Pressable({ onPress, style, className, role, ariaChecked, ariaLabel, children }) {
    const lastPress = SP_REACT.useRef(0);
    const fire = () => {
        const now = Date.now();
        if (now - lastPress.current < 150)
            return;
        lastPress.current = now;
        onPress();
    };
    return (SP_JSX.jsx(DFL.Focusable, { onActivate: fire, onClick: fire, onGamepadFocus: focusIntoView, onFocus: focusIntoView, focusClassName: "bt-focus", style: style, className: className, role: role, "aria-checked": ariaChecked, "aria-label": ariaLabel, children: children }));
}
function GameRow({ game, onPress }) {
    const label = initials$1(game.name);
    const cover = paletteFor$1(game);
    const status = STATUS_META[game.status];
    return (SP_JSX.jsxs(Pressable, { onPress: onPress, className: "bt-row", role: "button", ariaLabel: `${game.name}, ${status.label}`, children: [SP_JSX.jsx("div", { className: "bt-cover", style: { background: `linear-gradient(140deg, ${cover[0]} 0%, ${cover[1]} 100%)`, fontSize: label.length > 2 ? 11 : 14 }, children: label }), SP_JSX.jsxs("div", { className: "bt-row-mid", children: [SP_JSX.jsx("div", { className: "bt-row-title", children: game.name }), SP_JSX.jsx("div", { className: "bt-row-meta", children: gameMeta(game) })] }), SP_JSX.jsx("div", { className: "bt-row-chip", style: CHIP_STYLES[status.tone], children: status.label })] }));
}
/* ------------------------------------------------------------------ */
/* Steam client snapshot (complete "All games" list)                   */
/* ------------------------------------------------------------------ */
let lastSnapshotSig = "";
let watcherStarted = false;
const syncListeners = new Set();
function subscribeSync(listener) {
    syncListeners.add(listener);
    return () => {
        syncListeners.delete(listener);
    };
}
function collectSteamSnapshot() {
    try {
        const w = window;
        const cs = w.collectionStore;
        const appStore = w.appStore;
        if (!cs || !appStore || typeof appStore.GetAppOverviewByAppID !== "function")
            return null;
        const rawIds = cs.allAppsCollection && cs.allAppsCollection.m_rgApps;
        if (!rawIds)
            return null;
        const ids = Array.from(rawIds);
        if (!ids.length)
            return null;
        const apps = [];
        for (const rawId of ids) {
            try {
                const overview = appStore.GetAppOverviewByAppID(rawId);
                if (!overview)
                    continue;
                let shortcut = false;
                try {
                    shortcut = typeof overview.BIsShortcut === "function" ? !!overview.BIsShortcut() : !!overview.shortcut;
                }
                catch {
                    shortcut = false;
                }
                const appid = Number(overview.appid ?? rawId);
                if (!Number.isFinite(appid) || appid <= 0)
                    continue;
                apps.push({
                    appid,
                    name: String(overview.display_name ?? overview.name ?? `App ${appid}`),
                    app_type: Number(overview.app_type ?? 0) || 0,
                    canonical: Number(overview.canonicalAppType ?? 0) || 0,
                    playtime: Number(overview.minutes_playtime_forever ?? 0) || 0,
                    last_played: Number(overview.rt_last_time_played ?? 0) || 0,
                    shortcut,
                    size: Number(overview.size_on_disk ?? 0) || 0,
                });
            }
            catch {
                // Skip one broken overview and keep the rest of the list.
            }
        }
        let installedIds = [];
        try {
            const localRg = cs.localGamesCollection && cs.localGamesCollection.m_rgApps;
            if (localRg) {
                installedIds = Array.from(localRg)
                    .map((value) => Number(value))
                    .filter((value) => Number.isFinite(value) && value > 0);
            }
        }
        catch {
            installedIds = [];
        }
        return apps.length ? { apps, installedIds } : null;
    }
    catch {
        return null;
    }
}
function snapshotSignature(snap) {
    let playtimeSum = 0;
    let lastPlayedSum = 0;
    let appidSum = 0;
    for (const app of snap.apps) {
        playtimeSum += app.playtime;
        lastPlayedSum += app.last_played;
        appidSum += app.appid;
    }
    return `${snap.apps.length}:${snap.installedIds.length}:${appidSum}:${playtimeSum}:${lastPlayedSum}`;
}
async function pushSteamSnapshot(force = false) {
    const snap = collectSteamSnapshot();
    if (!snap)
        return false;
    const sig = snapshotSignature(snap);
    if (!force && sig === lastSnapshotSig)
        return false;
    try {
        const res = await syncSteamApps(snap.apps, snap.installedIds);
        if (!res.ok)
            return false;
        lastSnapshotSig = sig;
        if (res.data?.changed || force) {
            syncListeners.forEach((listener) => {
                try {
                    listener();
                }
                catch {
                    // Keep other listeners running.
                }
            });
        }
        return true;
    }
    catch {
        return false;
    }
}
function startSteamWatcher() {
    if (watcherStarted)
        return;
    watcherStarted = true;
    void pushSteamSnapshot(true);
    const timer = setInterval(() => {
        void pushSteamSnapshot(false);
    }, 12000);
    try {
        const w = window;
        if (w.__backlogTrackerWatcher)
            clearInterval(w.__backlogTrackerWatcher);
        w.__backlogTrackerWatcher = timer;
    }
    catch {
        // Window helper is optional.
    }
}
function Content$2({ ribbonEnabled = true, onToggleRibbon, } = {}) {
    const [data, setData] = SP_REACT.useState(null);
    const [error, setError] = SP_REACT.useState(null);
    const [loading, setLoading] = SP_REACT.useState(true);
    const [view, setView] = SP_REACT.useState("library");
    const [selectedId, setSelectedId] = SP_REACT.useState(null);
    const [format, setFormat] = SP_REACT.useState("markdown");
    const [preview, setPreview] = SP_REACT.useState(null);
    const [previewLoading, setPreviewLoading] = SP_REACT.useState(false);
    const [toast, setToast] = SP_REACT.useState(null);
    const [busy, setBusy] = SP_REACT.useState(false);
    const [showRoms, setShowRoms] = SP_REACT.useState(false);
    const [filter, setFilter] = SP_REACT.useState("all");
    const [expanded, setExpanded] = SP_REACT.useState(false);
    const [searchOpen, setSearchOpen] = SP_REACT.useState(false);
    const [query, setQuery] = SP_REACT.useState("");
    const viewRef = SP_REACT.useRef(view);
    const formatRef = SP_REACT.useRef(format);
    const loadingRef = SP_REACT.useRef(loading);
    viewRef.current = view;
    formatRef.current = format;
    loadingRef.current = loading;
    const refresh = async (silent = false, previewWanted = false) => {
        if (!silent)
            setLoading(true);
        setError(null);
        try {
            const res = await getState(formatRef.current, previewWanted);
            if (res.ok && res.data) {
                setData(res.data);
                if (previewWanted && res.data.preview.text !== undefined) {
                    setPreview(res.data.preview);
                }
            }
            else if (!silent) {
                setError(res.error ?? "Scan failed");
            }
        }
        catch (err) {
            if (!silent)
                setError(String(err));
        }
        finally {
            if (!silent)
                setLoading(false);
        }
    };
    const loadPreview = async (fmt) => {
        setPreviewLoading(true);
        try {
            const res = await getExportCall(fmt);
            if (res.ok && res.data)
                setPreview(res.data);
        }
        catch {
            // Keep the previous preview if the file cannot be read.
        }
        finally {
            setPreviewLoading(false);
        }
    };
    SP_REACT.useEffect(() => {
        let active = true;
        (async () => {
            await pushSteamSnapshot(true);
            if (active)
                await refresh(false, false);
        })();
        const unsubscribe = subscribeSync(() => {
            void refresh(true, viewRef.current === "export");
        });
        const timer = setInterval(() => {
            void pushSteamSnapshot(false);
            void refresh(true, viewRef.current === "export");
        }, 15000);
        return () => {
            active = false;
            unsubscribe();
            clearInterval(timer);
        };
    }, []);
    SP_REACT.useEffect(() => {
        if (!toast)
            return;
        const timer = setTimeout(() => setToast(null), 2400);
        return () => clearTimeout(timer);
    }, [toast]);
    const openExport = () => {
        setSelectedId(null);
        setView("export");
        void loadPreview(format);
    };
    const switchFormat = (fmt) => {
        setFormat(fmt);
        formatRef.current = fmt;
        void loadPreview(fmt);
    };
    const doExportNow = async () => {
        if (busy)
            return;
        setBusy(true);
        try {
            const res = await exportNowCall(format);
            if (res.ok && res.data) {
                setPreview(res.data);
                setToast(`Saved ${res.data.path}`);
            }
            else {
                setToast(res.error ?? "Export failed");
            }
        }
        catch (err) {
            setToast(String(err));
        }
        finally {
            setBusy(false);
        }
    };
    const changeStatus = async (appid, status) => {
        if (busy)
            return;
        setBusy(true);
        try {
            const res = await setStatusCall(appid, status);
            if (res.ok && res.data) {
                setData(res.data);
                setToast("Status saved");
            }
            else {
                setToast(res.error ?? "Could not save status");
            }
        }
        catch (err) {
            setToast(String(err));
        }
        finally {
            setBusy(false);
        }
    };
    const rescan = async () => {
        setBusy(true);
        await pushSteamSnapshot(true);
        await refresh(false, viewRef.current === "export");
        setBusy(false);
    };
    const s = data?.summary;
    const toggleSearch = () => {
        if (searchOpen)
            setQuery("");
        setSearchOpen((value) => !value);
    };
    const header = (subtitle) => (SP_JSX.jsxs("div", { className: "bt-header", children: [SP_JSX.jsxs("div", { children: [SP_JSX.jsx("h2", { className: "bt-title", children: "Backlog" }), SP_JSX.jsx("div", { className: "bt-sub", children: subtitle })] }), SP_JSX.jsxs("div", { className: "bt-header-actions", children: [view === "library" && selectedId == null ? (SP_JSX.jsxs(Pressable, { onPress: toggleSearch, className: `bt-btn-search${searchOpen ? " bt-btn-search-active" : ""}`, ariaLabel: searchOpen ? "Close search" : "Search games", role: "button", children: [SP_JSX.jsx(Icon, { name: "search", size: 14, color: searchOpen ? C.onPrimary : C.textSoft }), "Search"] })) : null, SP_JSX.jsx(Pressable, { onPress: () => void rescan(), className: "bt-round-btn", ariaLabel: "Rescan library", role: "button", children: SP_JSX.jsx("span", { className: loading || busy ? "bt-spin" : undefined, style: { display: "flex" }, children: SP_JSX.jsx(Icon, { name: "refresh", size: 18, color: C.text }) }) })] })] }));
    if (loading && !data) {
        return (SP_JSX.jsxs("div", { className: "bt-root", children: [SP_JSX.jsx("style", { children: CSS }), header("Reading Steam's game list…"), SP_JSX.jsx("div", { className: "bt-state-card", children: SP_JSX.jsx("p", { className: "bt-state-text", children: "Syncing the complete All games list from Steam\u2026" }) })] }));
    }
    if (error && !data) {
        return (SP_JSX.jsxs("div", { className: "bt-root", children: [SP_JSX.jsx("style", { children: CSS }), header("Could not read the library"), SP_JSX.jsxs("div", { className: "bt-state-card", children: [SP_JSX.jsxs("p", { className: "bt-state-text", children: ["Could not load: ", error] }), SP_JSX.jsxs(Pressable, { onPress: () => void rescan(), className: "bt-btn-primary", role: "button", children: [SP_JSX.jsx(Icon, { name: "refresh", size: 16, color: C.onPrimary }), "Try again"] })] })] }));
    }
    if (!data || !s)
        return null;
    const selected = selectedId == null ? null : [...data.games, ...data.roms].find((g) => g.appid === selectedId) ?? null;
    if (selected) {
        const cover = paletteFor$1(selected);
        const label = initials$1(selected.name);
        const status = STATUS_META[selected.status];
        const detailRows = [
            { key: "Status source", value: selected.status_auto ? "Automatic" : "Manual" },
            { key: "Playtime", value: formatPlaytime$1(selected.playtime_minutes) },
            { key: "Last played", value: formatDate(selected.last_played) },
            {
                key: "Source",
                value: selected.source === "steam" ? `Steam · ${selected.kind}` : selected.kind,
            },
            { key: "Installed", value: selected.installed ? "Yes" : "No" },
        ];
        const size = formatSize(selected.size_bytes);
        if (size)
            detailRows.push({ key: "Size", value: size });
        if (selected.library_label)
            detailRows.push({ key: "Library", value: selected.library_label });
        if (selected.tags.length)
            detailRows.push({ key: "Tags", value: selected.tags.join(", ") });
        detailRows.push({ key: "App ID", value: String(selected.appid) });
        return (SP_JSX.jsxs("div", { className: "bt-root", children: [SP_JSX.jsx("style", { children: CSS }), header("Game details"), toast ? SP_JSX.jsx("div", { className: "bt-toast", children: toast }) : null, SP_JSX.jsxs("div", { className: "bt-detail", children: [SP_JSX.jsx(Pressable, { onPress: () => setSelectedId(null), className: "bt-back", role: "button", ariaLabel: "Back to library", children: "\u2039 Library" }), SP_JSX.jsxs("div", { className: "bt-detail-head", children: [SP_JSX.jsx("div", { className: "bt-detail-cover", style: { background: `linear-gradient(140deg, ${cover[0]} 0%, ${cover[1]} 100%)` }, children: label }), SP_JSX.jsxs("div", { className: "bt-detail-mid", children: [SP_JSX.jsx("h3", { className: "bt-detail-title", children: selected.name }), SP_JSX.jsxs("div", { className: "bt-status-current", style: CHIP_STYLES[status.tone], children: [status.label, " \u00B7 ", selected.status_auto ? "Auto" : "Manual"] })] })] }), SP_JSX.jsxs("div", { className: "bt-card", children: [SP_JSX.jsx("div", { className: "bt-section-title", style: { marginLeft: 0 }, children: "Change status" }), SP_JSX.jsx("div", { className: "bt-status-grid", children: STATUSES.map((item) => (SP_JSX.jsx(Pressable, { onPress: () => void changeStatus(selected.appid, item.id), className: `bt-status-btn${selected.status === item.id && !selected.status_auto ? " bt-status-btn-active" : ""}`, role: "button", ariaLabel: `Set status ${item.label}`, children: item.label }, item.id))) }), !selected.status_auto ? (SP_JSX.jsx(Pressable, { onPress: () => void changeStatus(selected.appid, "auto"), className: "bt-btn-ghost", role: "button", ariaLabel: "Use automatic status", children: "Use automatic status" })) : null, SP_JSX.jsxs("div", { className: "bt-sub", style: { marginTop: 0 }, children: ["Automatic status: ", STATUS_META[selected.auto_status].label, ". Manual choices stay fixed until you change them."] })] }), SP_JSX.jsxs("div", { className: "bt-card", children: [SP_JSX.jsx("div", { className: "bt-section-title", style: { marginLeft: 0 }, children: "Details" }), detailRows.map((row) => (SP_JSX.jsxs("div", { className: "bt-kv", children: [SP_JSX.jsx("span", { className: "bt-kv-key", children: row.key }), SP_JSX.jsx("span", { className: "bt-kv-val", children: row.value })] }, row.key)))] }), SP_JSX.jsxs("div", { className: "bt-sub", style: { marginTop: 0 }, children: ["Changes save automatically and update ", data.preview.markdown_path, " and ", data.preview.csv_path, "."] })] })] }));
    }
    const tabs = (SP_JSX.jsxs(FocusRow, { className: "bt-tabs", children: [SP_JSX.jsx(Pressable, { onPress: () => setView("library"), className: `bt-tab${view === "library" ? " bt-tab-active" : ""}`, role: "button", ariaLabel: "Library tab", children: "Library" }), SP_JSX.jsx(Pressable, { onPress: openExport, className: `bt-tab${view === "export" ? " bt-tab-active" : ""}`, role: "button", ariaLabel: "Export tab", children: "Export file" })] }));
    if (view === "export") {
        const activePreview = preview;
        const path = activePreview?.path ?? data.preview.markdown_path;
        const exportedAt = activePreview?.exported_at ?? data.preview.exported_at;
        const ext = format === "csv" ? "csv" : "md";
        return (SP_JSX.jsxs("div", { className: "bt-root", children: [SP_JSX.jsx("style", { children: CSS }), header(`${s.all_games_total} games · export file`), toast ? SP_JSX.jsx("div", { className: "bt-toast", children: toast }) : null, tabs, SP_JSX.jsxs("div", { className: "bt-export-wrap", children: [SP_JSX.jsxs("div", { className: "bt-card", children: [SP_JSX.jsx("div", { className: "bt-section-title", style: { marginLeft: 0 }, children: "External file" }), SP_JSX.jsx("div", { className: "bt-path", children: path }), SP_JSX.jsxs("div", { className: "bt-format-row", children: [SP_JSX.jsx(Pressable, { onPress: () => switchFormat("markdown"), className: `bt-chip${format === "markdown" ? " bt-chip-active" : ""}`, role: "button", ariaLabel: "Markdown format", children: "Markdown" }), SP_JSX.jsx(Pressable, { onPress: () => switchFormat("csv"), className: `bt-chip${format === "csv" ? " bt-chip-active" : ""}`, role: "button", ariaLabel: "CSV format", children: "CSV" }), SP_JSX.jsxs("span", { className: "bt-rom-count", children: ["auto-saved ", exportedAt ? new Date(exportedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""] })] }), SP_JSX.jsxs("div", { className: "bt-format-row", children: [SP_JSX.jsxs(Pressable, { onPress: () => void doExportNow(), className: "bt-btn-primary", role: "button", children: [SP_JSX.jsx(Icon, { name: "download", size: 15, color: C.onPrimary }), busy ? "Saving…" : "Export now"] }), SP_JSX.jsxs("span", { className: "bt-rom-count", children: ["backlog.", ext] })] }), SP_JSX.jsx("div", { className: "bt-sub", style: { marginTop: 0 }, children: "Files update automatically when games, playtime or statuses change." })] }), SP_JSX.jsxs("div", { className: "bt-card", children: [SP_JSX.jsxs("div", { className: "bt-lib-head", children: [SP_JSX.jsxs("div", { className: "bt-section-title", style: { marginLeft: 0 }, children: ["Preview \u00B7 ", format === "csv" ? "CSV" : "Markdown"] }), SP_JSX.jsx("span", { className: "bt-lib-count", children: previewLoading ? "loading…" : `${s.all_games_total} games` })] }), SP_JSX.jsx("pre", { className: "bt-preview", children: activePreview?.text ?? "Loading preview…" }), SP_JSX.jsxs("div", { className: "bt-sub", style: { marginTop: 0 }, children: ["Saved to ", data.preview.export_dir, " as backlog.md and backlog.csv."] })] })] })] }));
    }
    const filters = [
        { id: "all", label: `All · ${s.all_games_total}` },
        { id: "not_played", label: `Not played · ${s.status_counts.not_played ?? 0}` },
        { id: "playing", label: `Playing · ${s.status_counts.playing ?? 0}` },
        { id: "completed", label: `Completed · ${s.status_counts.completed ?? 0}` },
        { id: "backlog", label: `Backlog · ${s.status_counts.backlog ?? 0}` },
        { id: "on_hold", label: `On hold · ${s.status_counts.on_hold ?? 0}` },
        { id: "dropped", label: `Dropped · ${s.status_counts.dropped ?? 0}` },
        { id: "shortcut", label: `Non-Steam · ${s.shortcuts_total}` },
    ];
    const baseFiltered = filter === "all"
        ? data.games
        : filter === "shortcut"
            ? data.games.filter((g) => g.source === "shortcut")
            : data.games.filter((g) => g.status === filter);
    const normalizedQuery = query.trim().toLowerCase();
    const searching = normalizedQuery.length > 0;
    const searchMatches = searching
        ? data.games.filter((g) => g.name.toLowerCase().includes(normalizedQuery) || String(g.appid) === normalizedQuery)
        : [];
    const recentGames = searching
        ? []
        : [...baseFiltered]
            .filter((g) => g.last_played > 0)
            .sort((a, b) => b.last_played - a.last_played || a.name.localeCompare(b.name))
            .slice(0, 10);
    const listGames = searching ? searchMatches : expanded ? baseFiltered : recentGames;
    const listTitle = searching ? "Search results" : expanded ? (filter === "all" ? "All games" : "Filtered games") : "Recently played";
    const listCountLabel = searching
        ? `${searchMatches.length} found`
        : expanded
            ? `${baseFiltered.length} games`
            : `${recentGames.length} of ${baseFiltered.length}`;
    const lastSync = (() => {
        const raw = data.last_synced_at ?? data.scanned_at;
        if (!raw)
            return "";
        const d = new Date(raw);
        if (Number.isNaN(d.getTime()))
            return "";
        return `Synced ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
    })();
    return (SP_JSX.jsxs("div", { className: "bt-root", children: [SP_JSX.jsx("style", { children: CSS }), header(`${s.steam_total} Steam · ${s.shortcuts_total} shortcuts · ${lastSync || "auto-sync on"}`), toast ? SP_JSX.jsx("div", { className: "bt-toast", children: toast }) : null, tabs, searchOpen ? (SP_JSX.jsx("div", { className: "bt-search-wrap", children: SP_JSX.jsx(DFL.TextField, { value: query, onChange: (event) => setQuery(event.target.value), placeholder: "Search games", focusOnMount: true, bShowClearAction: true }) })) : null, SP_JSX.jsxs("div", { className: "bt-stats", children: [SP_JSX.jsxs("div", { className: "bt-stat", children: [SP_JSX.jsx("div", { className: "bt-stat-num", style: { color: C.primary }, children: s.all_games_total }), SP_JSX.jsx("div", { className: "bt-stat-label", children: "All games" })] }), SP_JSX.jsxs("div", { className: "bt-stat", children: [SP_JSX.jsx("div", { className: "bt-stat-num", style: { color: C.success }, children: s.installed }), SP_JSX.jsx("div", { className: "bt-stat-label", children: "Installed" })] }), SP_JSX.jsxs("div", { className: "bt-stat", children: [SP_JSX.jsx("div", { className: "bt-stat-num", style: { color: C.nonsteam }, children: s.shortcuts_total }), SP_JSX.jsx("div", { className: "bt-stat-label", children: "Shortcuts" })] })] }), SP_JSX.jsxs("div", { className: "bt-rom-wrap", children: [SP_JSX.jsxs(Pressable, { onPress: () => onToggleRibbon?.(), className: "bt-rombar", role: "switch", ariaChecked: ribbonEnabled, ariaLabel: "Completed ribbon", children: [SP_JSX.jsxs("div", { className: "bt-rom-left", children: [SP_JSX.jsx(Icon, { name: "sparkles", size: 16, color: C.muted }), SP_JSX.jsx("span", { className: "bt-rom-title", children: "Completed ribbon" })] }), SP_JSX.jsxs("div", { className: "bt-rom-right", children: [SP_JSX.jsx("span", { className: "bt-rom-count", children: ribbonEnabled ? "Shown" : "Hidden" }), SP_JSX.jsx("span", { className: `bt-switch${ribbonEnabled ? " bt-switch-on" : ""}`, "aria-hidden": "true", children: SP_JSX.jsx("span", { className: "bt-switch-knob" }) })] })] }), SP_JSX.jsx("div", { className: "bt-sub", style: { margin: "4px 2px 0" }, children: "Shows the Completed ribbon under finished games in the Steam library grid." })] }), SP_JSX.jsx(FocusRow, { className: "bt-chips", children: filters.map((f) => (SP_JSX.jsx(Pressable, { onPress: () => {
                        setFilter(f.id);
                        setExpanded(false);
                        setQuery("");
                    }, className: `bt-chip${filter === f.id ? " bt-chip-active" : ""}`, role: "button", children: f.label }, f.id))) }), SP_JSX.jsxs("div", { className: "bt-lib", children: [SP_JSX.jsxs("div", { className: "bt-lib-head", children: [SP_JSX.jsx("h3", { className: "bt-h3", children: listTitle }), SP_JSX.jsx("span", { className: "bt-lib-count", children: listCountLabel })] }), SP_JSX.jsx("div", { className: "bt-rows", children: listGames.map((game) => (SP_JSX.jsx(GameRow, { game: game, onPress: () => setSelectedId(game.appid) }, `${game.source}:${game.appid}`))) }), searching && searchMatches.length === 0 ? (SP_JSX.jsx("div", { className: "bt-state-text", children: "No games match your search." })) : null, !searching && !expanded && recentGames.length === 0 && baseFiltered.length > 0 ? (SP_JSX.jsx("div", { className: "bt-state-text", children: "No recently played games in this filter. Use Show all to see every game." })) : null, !searching && !expanded && baseFiltered.length > recentGames.length ? (SP_JSX.jsxs(Pressable, { onPress: () => setExpanded(true), className: "bt-btn-ghost", role: "button", children: ["Show all ", baseFiltered.length, " games"] })) : null, !searching && expanded && baseFiltered.length > 10 ? (SP_JSX.jsx(Pressable, { onPress: () => setExpanded(false), className: "bt-btn-ghost", role: "button", children: "Show only recently played" })) : null, !searching && baseFiltered.length === 0 ? SP_JSX.jsx("div", { className: "bt-state-text", children: "No games match this filter." }) : null] }), SP_JSX.jsx("div", { className: "bt-rom-wrap", children: SP_JSX.jsxs(Pressable, { onPress: () => setShowRoms((v) => !v), className: "bt-rombar", role: "switch", ariaChecked: showRoms, ariaLabel: "Show ROM shortcuts", children: [SP_JSX.jsxs("div", { className: "bt-rom-left", children: [SP_JSX.jsx(Icon, { name: "layers", size: 16, color: C.muted }), SP_JSX.jsx("span", { className: "bt-rom-title", children: "ROM shortcuts" })] }), SP_JSX.jsxs("div", { className: "bt-rom-right", children: [SP_JSX.jsxs("span", { className: "bt-rom-count", children: [data.roms.length, " ", showRoms ? "shown" : "hidden"] }), SP_JSX.jsx("span", { className: `bt-switch${showRoms ? " bt-switch-on" : ""}`, "aria-hidden": "true", children: SP_JSX.jsx("span", { className: "bt-switch-knob" }) })] })] }) }), showRoms && data.roms.length > 0 ? (SP_JSX.jsxs("div", { className: "bt-lib", style: { paddingTop: 12 }, children: [SP_JSX.jsxs("div", { className: "bt-lib-head", children: [SP_JSX.jsx("h3", { className: "bt-h3", children: "ROM shortcuts" }), SP_JSX.jsxs("span", { className: "bt-lib-count", children: [data.roms.length, " hidden from All games"] })] }), SP_JSX.jsx("div", { className: "bt-rows", children: data.roms.map((rom) => (SP_JSX.jsx(GameRow, { game: rom, onPress: () => setSelectedId(rom.appid) }, `rom:${rom.appid}`))) })] })) : null] }));
}

var DefaultContext = {
  color: undefined,
  size: undefined,
  className: undefined,
  style: undefined,
  attr: undefined
};
var IconContext = SP_REACT.createContext && /*#__PURE__*/SP_REACT.createContext(DefaultContext);

var _excluded = ["attr", "size", "title"];
function _objectWithoutProperties(e, t) { if (null == e) return {}; var o, r, i = _objectWithoutPropertiesLoose(e, t); if (Object.getOwnPropertySymbols) { var n = Object.getOwnPropertySymbols(e); for (r = 0; r < n.length; r++) o = n[r], -1 === t.indexOf(o) && {}.propertyIsEnumerable.call(e, o) && (i[o] = e[o]); } return i; }
function _objectWithoutPropertiesLoose(r, e) { if (null == r) return {}; var t = {}; for (var n in r) if ({}.hasOwnProperty.call(r, n)) { if (-1 !== e.indexOf(n)) continue; t[n] = r[n]; } return t; }
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
function ownKeys(e, r) { var t = Object.keys(e); if (Object.getOwnPropertySymbols) { var o = Object.getOwnPropertySymbols(e); r && (o = o.filter(function (r) { return Object.getOwnPropertyDescriptor(e, r).enumerable; })), t.push.apply(t, o); } return t; }
function _objectSpread(e) { for (var r = 1; r < arguments.length; r++) { var t = null != arguments[r] ? arguments[r] : {}; r % 2 ? ownKeys(Object(t), true).forEach(function (r) { _defineProperty(e, r, t[r]); }) : Object.getOwnPropertyDescriptors ? Object.defineProperties(e, Object.getOwnPropertyDescriptors(t)) : ownKeys(Object(t)).forEach(function (r) { Object.defineProperty(e, r, Object.getOwnPropertyDescriptor(t, r)); }); } return e; }
function _defineProperty(e, r, t) { return (r = _toPropertyKey(r)) in e ? Object.defineProperty(e, r, { value: t, enumerable: true, configurable: true, writable: true }) : e[r] = t, e; }
function _toPropertyKey(t) { var i = _toPrimitive(t, "string"); return "symbol" == typeof i ? i : i + ""; }
function _toPrimitive(t, r) { if ("object" != typeof t || !t) return t; var e = t[Symbol.toPrimitive]; if (void 0 !== e) { var i = e.call(t, r); if ("object" != typeof i) return i; throw new TypeError("@@toPrimitive must return a primitive value."); } return ("string" === r ? String : Number)(t); }
function Tree2Element(tree) {
  return tree && tree.map((node, i) => /*#__PURE__*/SP_REACT.createElement(node.tag, _objectSpread({
    key: i
  }, node.attr), Tree2Element(node.child)));
}
function GenIcon(data) {
  return props => /*#__PURE__*/SP_REACT.createElement(IconBase, _extends({
    attr: _objectSpread({}, data.attr)
  }, props), Tree2Element(data.child));
}
function IconBase(props) {
  var elem = conf => {
    var attr = props.attr,
      size = props.size,
      title = props.title,
      svgProps = _objectWithoutProperties(props, _excluded);
    var computedSize = size || conf.size || "1em";
    var className;
    if (conf.className) className = conf.className;
    if (props.className) className = (className ? className + " " : "") + props.className;
    return /*#__PURE__*/SP_REACT.createElement("svg", _extends({
      stroke: "currentColor",
      fill: "currentColor",
      strokeWidth: "0"
    }, conf.attr, attr, svgProps, {
      className: className,
      style: _objectSpread(_objectSpread({
        color: props.color || conf.color
      }, conf.style), props.style),
      height: computedSize,
      width: computedSize,
      xmlns: "http://www.w3.org/2000/svg"
    }), title && /*#__PURE__*/SP_REACT.createElement("title", null, title), props.children);
  };
  return IconContext !== undefined ? /*#__PURE__*/SP_REACT.createElement(IconContext.Consumer, null, conf => elem(conf)) : elem(DefaultContext);
}

// THIS FILE IS AUTO GENERATED
function FaTrophy (props) {
  return GenIcon({"attr":{"viewBox":"0 0 576 512"},"child":[{"tag":"path","attr":{"d":"M552 64H448V24c0-13.3-10.7-24-24-24H152c-13.3 0-24 10.7-24 24v40H24C10.7 64 0 74.7 0 88v56c0 35.7 22.5 72.4 61.9 100.7 31.5 22.7 69.8 37.1 110 41.7C203.3 338.5 240 360 240 360v72h-48c-35.3 0-64 20.7-64 56v12c0 6.6 5.4 12 12 12h296c6.6 0 12-5.4 12-12v-12c0-35.3-28.7-56-64-56h-48v-72s36.7-21.5 68.1-73.6c40.3-4.6 78.6-19 110-41.7 39.3-28.3 61.9-65 61.9-100.7V88c0-13.3-10.7-24-24-24zM99.3 192.8C74.9 175.2 64 155.6 64 144v-16h64.2c1 32.6 5.8 61.2 12.8 86.2-15.1-5.2-29.2-12.4-41.7-21.4zM512 144c0 16.1-17.7 36.1-35.3 48.8-12.5 9-26.7 16.2-41.8 21.4 7-25 11.8-53.6 12.8-86.2H512v16z"},"child":[]}]})(props);
}function FaSync (props) {
  return GenIcon({"attr":{"viewBox":"0 0 512 512"},"child":[{"tag":"path","attr":{"d":"M440.65 12.57l4 82.77A247.16 247.16 0 0 0 255.83 8C134.73 8 33.91 94.92 12.29 209.82A12 12 0 0 0 24.09 224h49.05a12 12 0 0 0 11.67-9.26 175.91 175.91 0 0 1 317-56.94l-101.46-4.86a12 12 0 0 0-12.57 12v47.41a12 12 0 0 0 12 12H500a12 12 0 0 0 12-12V12a12 12 0 0 0-12-12h-47.37a12 12 0 0 0-11.98 12.57zM255.83 432a175.61 175.61 0 0 1-146-77.8l101.8 4.87a12 12 0 0 0 12.57-12v-47.4a12 12 0 0 0-12-12H12a12 12 0 0 0-12 12V500a12 12 0 0 0 12 12h47.35a12 12 0 0 0 12-12.6l-4.15-82.57A247.17 247.17 0 0 0 255.83 504c121.11 0 221.93-86.92 243.55-201.82a12 12 0 0 0-11.8-14.18h-49.05a12 12 0 0 0-11.67 9.26A175.86 175.86 0 0 1 255.83 432z"},"child":[]}]})(props);
}function FaLightbulb (props) {
  return GenIcon({"attr":{"viewBox":"0 0 352 512"},"child":[{"tag":"path","attr":{"d":"M96.06 454.35c.01 6.29 1.87 12.45 5.36 17.69l17.09 25.69a31.99 31.99 0 0 0 26.64 14.28h61.71a31.99 31.99 0 0 0 26.64-14.28l17.09-25.69a31.989 31.989 0 0 0 5.36-17.69l.04-38.35H96.01l.05 38.35zM0 176c0 44.37 16.45 84.85 43.56 115.78 16.52 18.85 42.36 58.23 52.21 91.45.04.26.07.52.11.78h160.24c.04-.26.07-.51.11-.78 9.85-33.22 35.69-72.6 52.21-91.45C335.55 260.85 352 220.37 352 176 352 78.61 272.91-.3 175.45 0 73.44.31 0 82.97 0 176zm176-80c-44.11 0-80 35.89-80 80 0 8.84-7.16 16-16 16s-16-7.16-16-16c0-61.76 50.24-112 112-112 8.84 0 16 7.16 16 16s-7.16 16-16 16z"},"child":[]}]})(props);
}

function isUnlocked(a) {
    const value = a.bAchieved;
    return value === true || value === 1 || value === "true" || value === "1";
}
const getSettings = callable("get_settings");
const saveSettings = callable("save_settings");
const askGuide = callable("ask_guide");
function getRunningGame() {
    try {
        const g = globalThis;
        const store = g.SteamUIStore;
        const apps = Array.isArray(store?.RunningApps) ? store.RunningApps : [];
        const app = apps.find((a) => typeof a?.appid === "number") ?? store?.MainRunningApp;
        if (!app || typeof app.appid !== "number")
            return null;
        const name = app.display_name ||
            g.appStore?.GetAppOverviewByAppID?.(app.appid)?.display_name ||
            `App ${app.appid}`;
        return { appid: app.appid, name };
    }
    catch (e) {
        console.error("Achievement Guide: could not read the running game", e);
        return null;
    }
}
const GAMEPAD_BUTTON_A = 0;
const GAMEPAD_BUTTON_B = 1;
const GAMEPAD_BUTTON_X = 2;
const GAMEPAD_BUTTON_DPAD_UP = 4;
const GAMEPAD_BUTTON_DPAD_DOWN = 6;
let guideModalOpen = false;
let lastGuideTrigger = 0;
let guideOverlay = null;
let guideOverlayRefresh = null;
function getGameName(appid) {
    try {
        const g = globalThis;
        return (g.appStore?.GetAppOverviewByAppID?.(appid)?.display_name ||
            g.SteamUIStore?.MainRunningApp?.display_name ||
            `App ${appid}`);
    }
    catch {
        return `App ${appid}`;
    }
}
function getActiveDocuments() {
    const docs = [];
    const add = (doc) => {
        if (doc && doc.activeElement !== undefined && !docs.includes(doc))
            docs.push(doc);
    };
    try {
        const g = globalThis;
        const controller = g.GamepadNavTree?.m_context?.m_controller || g.FocusNavController;
        for (const context of [controller?.m_ActiveContext, controller?.m_LastActiveContext]) {
            const trees = context?.m_rgGamepadNavigationTrees;
            if (!trees)
                continue;
            for (const tree of trees) {
                add(tree?.Root?.Element?.ownerDocument);
            }
        }
    }
    catch {
        // Ignore navigation tree lookup errors.
    }
    try {
        add(DFL.findSP()?.document);
    }
    catch {
        // Ignore findSP errors.
    }
    add(document);
    return docs;
}
function findFocusedAchievement() {
    try {
        for (const doc of getActiveDocuments()) {
            const win = doc.defaultView;
            const active = doc.activeElement;
            if (!active || !active.isConnected)
                continue;
            // Native Steam achievement rows are focusable elements with a table index.
            if (!active.hasAttribute("data-tableindex"))
                continue;
            const rect = active.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0)
                continue;
            let fiber = DFL.getReactInstance(active);
            while (fiber) {
                const props = fiber.memoizedProps;
                const ach = props?.achievement;
                if (ach && typeof ach === "object") {
                    const id = String(ach.api_name ?? ach.strID ?? "");
                    const name = String(ach.name ?? ach.strName ?? "");
                    if (id || name) {
                        let appid = Number(props.appid ?? 0);
                        if (!appid) {
                            const match = String(win?.location?.pathname || "").match(/\/app\/(\d+)/);
                            if (match)
                                appid = Number(match[1]);
                        }
                        if (appid > 0) {
                            return {
                                appid,
                                id: id || name,
                                name,
                                description: String(ach.description ?? ach.strDescription ?? ""),
                                hidden: Boolean(ach.hidden ?? ach.bHidden),
                                game: getGameName(appid),
                                ownerWindow: win,
                                anchor: active,
                            };
                        }
                    }
                    break;
                }
                fiber = fiber.return;
            }
        }
        return null;
    }
    catch (e) {
        console.error("Achievement Guide: could not read the focused achievement", e);
        return null;
    }
}
function closeGuideOverlay() {
    const overlay = guideOverlay;
    guideOverlay = null;
    guideOverlayRefresh = null;
    guideModalOpen = false;
    if (!overlay)
        return;
    try {
        overlay.doc.defaultView?.clearInterval(overlay.timer);
    }
    catch {
        // Ignore timer cleanup errors.
    }
    try {
        overlay.el.remove();
    }
    catch {
        // Ignore DOM cleanup errors.
    }
}
function openGuideModal(info) {
    if (guideModalOpen)
        return;
    try {
        const win = info.ownerWindow || DFL.findSP() || window;
        const doc = win?.document;
        if (!doc?.body)
            return;
        closeGuideOverlay();
        guideModalOpen = true;
        const make = (tag) => doc.createElement(tag);
        const overlay = make("div");
        overlay.setAttribute("data-achievement-guide-overlay", "true");
        Object.assign(overlay.style, {
            position: "fixed",
            inset: "0",
            zIndex: "2147483000",
            background: "rgba(4, 10, 18, 0.8)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "24px",
            boxSizing: "border-box",
            color: "#f3f7fc",
            fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        });
        const panel = make("div");
        Object.assign(panel.style, {
            width: "min(760px, 92vw)",
            maxHeight: "82vh",
            background: "#111927",
            border: "1px solid #223044",
            borderRadius: "20px",
            boxShadow: "0 24px 64px rgba(0, 0, 0, 0.65), 0 16px 40px -12px rgba(14, 165, 233, 0.35)",
            padding: "20px 24px",
            boxSizing: "border-box",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
        });
        const title = make("div");
        title.textContent = info.name;
        Object.assign(title.style, { fontWeight: "800", fontSize: "1.35em", lineHeight: "1.2", letterSpacing: "-0.01em" });
        const subtitle = make("div");
        subtitle.textContent = `${info.game}${info.hidden ? " - Hidden achievement" : info.description ? ` - ${info.description}` : ""}`;
        Object.assign(subtitle.style, { color: "#8fa3bb", fontSize: "0.9em" });
        const body = make("div");
        Object.assign(body.style, {
            whiteSpace: "pre-wrap",
            overflowY: "auto",
            lineHeight: "1.45",
            fontSize: "1em",
            color: "#cbd5e1",
            flex: "1 1 auto",
            minHeight: "60px",
            paddingRight: "4px",
        });
        const note = make("div");
        Object.assign(note.style, { fontSize: "0.8em", color: "#8fa3bb", minHeight: "1em" });
        const footer = make("div");
        Object.assign(footer.style, {
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "12px",
            marginTop: "4px",
            fontSize: "0.85em",
            opacity: "0.9",
        });
        const hint = make("div");
        hint.textContent = "A: Close   X: Ask again   D-pad: Scroll";
        Object.assign(hint.style, { color: "#8fa3bb", fontSize: "0.92em" });
        const buttons = make("div");
        Object.assign(buttons.style, { display: "flex", gap: "8px" });
        const buttonStyle = {
            background: "#38bdf8",
            color: "#04121f",
            border: "1px solid #38bdf8",
            borderRadius: "10px",
            padding: "7px 14px",
            cursor: "pointer",
            fontWeight: "700",
            font: "inherit",
        };
        const askButton = make("button");
        askButton.textContent = "Ask again";
        Object.assign(askButton.style, buttonStyle);
        const closeButton = make("button");
        closeButton.textContent = "Close";
        Object.assign(closeButton.style, {
            ...buttonStyle,
            background: "#182231",
            color: "#38bdf8",
            border: "1px solid #223044",
        });
        buttons.append(askButton, closeButton);
        footer.append(hint, buttons);
        panel.append(title, subtitle, body, note, footer);
        overlay.appendChild(panel);
        overlay.addEventListener("click", (event) => {
            if (event.target === overlay)
                closeGuideOverlay();
        });
        closeButton.addEventListener("click", () => closeGuideOverlay());
        let seq = 0;
        const run = async (refresh) => {
            const current = ++seq;
            body.textContent = "Asking Gemini...";
            body.style.color = "";
            note.textContent = "";
            askButton.disabled = true;
            askButton.style.opacity = "0.5";
            try {
                const res = await askGuide(info.appid, info.id, info.game, info.name, info.hidden ? "" : info.description, refresh);
                if (current !== seq || guideOverlay?.el !== overlay)
                    return;
                if (res.ok) {
                    body.textContent = res.answer || "Gemini returned an empty answer.";
                    note.textContent = `AI answer - may be wrong.${res.model ? ` Model: ${res.model}.` : ""}${res.cached ? " From cache." : ""}`;
                }
                else {
                    body.textContent = res.error || "Gemini did not answer.";
                    body.style.color = "#ff9a9a";
                }
            }
            catch (e) {
                if (current !== seq || guideOverlay?.el !== overlay)
                    return;
                body.textContent = e?.message || "Could not reach the plugin backend.";
                body.style.color = "#ff9a9a";
            }
            finally {
                if (current === seq) {
                    askButton.disabled = false;
                    askButton.style.opacity = "1";
                }
            }
        };
        askButton.addEventListener("click", () => void run(true));
        guideOverlayRefresh = () => void run(true);
        doc.body.appendChild(overlay);
        const timer = win.setInterval(() => {
            if (!guideOverlay || guideOverlay.el !== overlay)
                return;
            if (!doc.body.contains(overlay)) {
                closeGuideOverlay();
                return;
            }
            if (!doc.hasFocus()) {
                closeGuideOverlay();
                return;
            }
            if (info.anchor && !info.anchor.isConnected) {
                closeGuideOverlay();
            }
        }, 400);
        guideOverlay = { el: overlay, doc, anchor: info.anchor, body, timer };
        void run(false);
    }
    catch (e) {
        closeGuideOverlay();
        console.error("Achievement Guide: could not open the guide overlay", e);
    }
}
function handleSteamControllerInput(...args) {
    let button;
    let pressed = false;
    if (typeof args[1] === "number" && typeof args[2] === "boolean") {
        button = args[1];
        pressed = args[2];
    }
    else {
        const msg = Array.isArray(args[0]) ? args[0][0] : args[0];
        if (msg && typeof msg === "object") {
            button = msg.button ?? msg.gamepadButton ?? msg.eButton;
            const value = msg.pressed ?? msg.isButtonPressed ?? msg.bPressed;
            pressed = value === undefined ? true : Boolean(value);
        }
    }
    if (!pressed || button === undefined)
        return;
    if (guideModalOpen) {
        if (button === GAMEPAD_BUTTON_A || button === GAMEPAD_BUTTON_B) {
            closeGuideOverlay();
        }
        else if (button === GAMEPAD_BUTTON_X) {
            guideOverlayRefresh?.();
        }
        else if (button === GAMEPAD_BUTTON_DPAD_UP || button === GAMEPAD_BUTTON_DPAD_DOWN) {
            const body = guideOverlay?.body;
            if (body)
                body.scrollTop += button === GAMEPAD_BUTTON_DPAD_UP ? -90 : 90;
        }
        return;
    }
    if (button !== GAMEPAD_BUTTON_A)
        return;
    const now = Date.now();
    if (now - lastGuideTrigger < 350)
        return;
    const info = findFocusedAchievement();
    if (!info)
        return;
    lastGuideTrigger = now;
    openGuideModal(info);
}
function registerSteamAchievementHook() {
    try {
        const input = globalThis.SteamClient?.Input;
        const registration = input?.RegisterForControllerInputMessages?.(handleSteamControllerInput);
        if (registration?.unregister) {
            return () => registration.unregister();
        }
    }
    catch (e) {
        console.error("Achievement Guide: could not listen for controller input", e);
    }
    return () => { };
}
const hintElements = new Map();
function docHasAchievementRows(doc) {
    try {
        const rows = doc.querySelectorAll("[data-tableindex]");
        const limit = Math.min(rows.length, 8);
        for (let i = 0; i < limit; i++) {
            const el = rows[i];
            const rect = el.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0)
                continue;
            let fiber = DFL.getReactInstance(el);
            let depth = 0;
            while (fiber && depth < 8) {
                const ach = fiber.memoizedProps?.achievement;
                if (ach && typeof ach === "object")
                    return true;
                fiber = fiber.return;
                depth++;
            }
        }
    }
    catch {
        // Ignore DOM lookup errors.
    }
    return false;
}
function ensureHint(doc) {
    const existing = hintElements.get(doc);
    if (existing && doc.body?.contains(existing))
        return;
    if (!doc.body)
        return;
    const hint = doc.createElement("div");
    hint.setAttribute("data-achievement-guide-hint", "true");
    hint.textContent = "Press A on an achievement for How to get it";
    Object.assign(hint.style, {
        position: "fixed",
        right: "24px",
        bottom: "56px",
        zIndex: "2147482000",
        pointerEvents: "none",
        background: "rgba(17, 25, 39, 0.96)",
        border: "1px solid #223044",
        borderRadius: "12px",
        padding: "8px 14px",
        color: "#cbd5e1",
        fontSize: "0.9em",
        boxShadow: "0 12px 32px rgba(0, 0, 0, 0.5)",
    });
    doc.body.appendChild(hint);
    hintElements.set(doc, hint);
}
function removeHint(doc) {
    const el = hintElements.get(doc);
    if (!el)
        return;
    try {
        el.remove();
    }
    catch {
        // Ignore DOM cleanup errors.
    }
    hintElements.delete(doc);
}
function updateAchievementHints() {
    const wanted = new Set();
    for (const doc of getActiveDocuments()) {
        if (docHasAchievementRows(doc)) {
            wanted.add(doc);
            ensureHint(doc);
        }
    }
    for (const doc of [...hintElements.keys()]) {
        if (!wanted.has(doc))
            removeHint(doc);
    }
}
function startAchievementHintWatcher() {
    updateAchievementHints();
    const timer = window.setInterval(updateAchievementHints, 1000);
    return () => {
        window.clearInterval(timer);
        for (const doc of [...hintElements.keys()])
            removeHint(doc);
    };
}
async function fetchAchievements(appid) {
    const apps = globalThis.SteamClient?.Apps;
    if (!apps?.GetMyAchievementsForApp) {
        throw new Error("Steam's achievement API is not available.");
    }
    let response = await apps.GetMyAchievementsForApp(String(appid));
    if (typeof response === "string") {
        try {
            response = JSON.parse(response);
        }
        catch {
            throw new Error("Steam returned invalid achievement data.");
        }
    }
    const list = response?.data?.rgAchievements;
    if (!Array.isArray(list)) {
        throw new Error("Steam did not return an achievement list for this game.");
    }
    return list;
}

function Content$1() {
    const [settings, setSettings] = SP_REACT.useState(null);
    const [keyInput, setKeyInput] = SP_REACT.useState("");
    const [modelInput, setModelInput] = SP_REACT.useState("gemini-3.5-flash-lite");
    const [saveMsg, setSaveMsg] = SP_REACT.useState("");
    const [game, setGame] = SP_REACT.useState(null);
    const [achievements, setAchievements] = SP_REACT.useState(null);
    const [achError, setAchError] = SP_REACT.useState("");
    const [selectedId, setSelectedId] = SP_REACT.useState(null);
    const [query, setQuery] = SP_REACT.useState("");
    const [answer, setAnswer] = SP_REACT.useState(null);
    const [asking, setAsking] = SP_REACT.useState(false);
    const askSeq = SP_REACT.useRef(0);
    SP_REACT.useEffect(() => {
        getSettings()
            .then((s) => {
            setSettings(s);
            setModelInput(s.model);
        })
            .catch((e) => console.error("Achievement Guide: could not load settings", e));
    }, []);
    SP_REACT.useEffect(() => {
        const update = () => {
            const running = getRunningGame();
            setGame((prev) => prev?.appid === running?.appid && prev?.name === running?.name ? prev : running);
        };
        update();
        const timer = window.setInterval(update, 4000);
        return () => window.clearInterval(timer);
    }, []);
    SP_REACT.useEffect(() => {
        setAchievements(null);
        setAchError("");
        setSelectedId(null);
        setQuery("");
        setAnswer(null);
        setAsking(false);
        askSeq.current += 1;
        if (!game)
            return;
        let cancelled = false;
        fetchAchievements(game.appid)
            .then((list) => {
            if (!cancelled)
                setAchievements(list);
        })
            .catch((e) => {
            if (cancelled)
                return;
            setAchError(e?.message || "Could not load achievements.");
            setAchievements([]);
        });
        return () => {
            cancelled = true;
        };
    }, [game?.appid]);
    const sorted = SP_REACT.useMemo(() => {
        const list = achievements ?? [];
        const locked = list.filter((a) => !isUnlocked(a));
        const unlocked = list.filter(isUnlocked);
        return [...locked, ...unlocked];
    }, [achievements]);
    const filtered = SP_REACT.useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q)
            return sorted;
        return sorted.filter((a) => `${a.strName} ${a.strDescription ?? ""}`.toLowerCase().includes(q));
    }, [sorted, query]);
    const visible = filtered.slice(0, 60);
    const selected = SP_REACT.useMemo(() => sorted.find((a) => a.strID === selectedId) ?? null, [sorted, selectedId]);
    const unlockedCount = SP_REACT.useMemo(() => (achievements ?? []).filter(isUnlocked).length, [achievements]);
    const openGuide = (a) => {
        setSelectedId(a.strID);
        setAnswer(null);
        askSeq.current += 1;
        void ask(a, false);
    };
    const ask = async (a, refresh) => {
        if (!game)
            return;
        const seq = ++askSeq.current;
        setAsking(true);
        setAnswer(null);
        try {
            const res = await askGuide(game.appid, a.strID, game.name, a.strName, a.bHidden ? "" : a.strDescription || "", refresh);
            if (seq === askSeq.current)
                setAnswer(res);
        }
        catch (e) {
            if (seq === askSeq.current) {
                setAnswer({ ok: false, error: e?.message || "Could not reach the plugin backend." });
            }
        }
        finally {
            if (seq === askSeq.current)
                setAsking(false);
        }
    };
    const save = async () => {
        setSaveMsg("Saving...");
        try {
            const next = await saveSettings(keyInput.trim(), modelInput.trim());
            setSettings(next);
            setModelInput(next.model);
            setKeyInput("");
            setSaveMsg(next.has_key ? "Saved." : "Enter an API key first.");
        }
        catch (e) {
            setSaveMsg(e?.message || "Could not save settings.");
        }
    };
    return (SP_JSX.jsxs("div", { className: "dc-tab-body", children: [SP_JSX.jsxs("div", { className: "dc-hero", children: [SP_JSX.jsx("div", { className: "dc-eyebrow", children: "Achievement Guide" }), game ? (SP_JSX.jsxs(SP_JSX.Fragment, { children: [SP_JSX.jsx("h2", { className: "dc-hero-title", children: game.name }), SP_JSX.jsx("div", { className: "dc-hero-meta", children: achievements
                                    ? `${unlockedCount} of ${achievements.length} achievements unlocked`
                                    : "Loading achievements..." })] })) : (SP_JSX.jsxs(SP_JSX.Fragment, { children: [SP_JSX.jsx("h2", { className: "dc-hero-title", children: "No game running" }), SP_JSX.jsx("div", { className: "dc-hero-meta", children: "Start a game to see its achievements and ask how to unlock them." })] }))] }), game ? (SP_JSX.jsxs("div", { className: "dc-card", children: [SP_JSX.jsx("div", { className: "dc-section-title", children: "Achievements" }), achError ? (SP_JSX.jsx("div", { className: "dc-error-box", children: achError })) : achievements === null ? (SP_JSX.jsx("div", { className: "dc-note", children: "Loading achievements..." })) : achievements.length === 0 ? (SP_JSX.jsx("div", { className: "dc-note", children: "This game has no achievements, or Steam has not loaded them yet." })) : (SP_JSX.jsxs(SP_JSX.Fragment, { children: [SP_JSX.jsx("div", { className: "dc-field-wrap", children: SP_JSX.jsx(DFL.TextField, { value: query, onChange: (e) => setQuery(e.target.value), placeholder: "Search achievements", bShowClearAction: true }) }), visible.map((a, index) => {
                                const unlocked = isUnlocked(a);
                                const firstUnlocked = unlocked && (index === 0 || !isUnlocked(visible[index - 1]));
                                return (SP_JSX.jsxs(SP_REACT.Fragment, { children: [firstUnlocked ? (SP_JSX.jsx("div", { className: "dc-section-title", style: { marginTop: 4 }, children: "Unlocked" })) : null, SP_JSX.jsxs(Pressable$1, { className: `dc-row${selectedId === a.strID ? " dc-row-selected" : ""}`, role: "button", ariaLabel: `${a.strName}, ${unlocked ? "unlocked" : a.bHidden ? "hidden" : "locked"}`, onPress: () => openGuide(a), children: [SP_JSX.jsx("div", { className: `dc-cover${unlocked ? "" : " dc-cover-locked"}`, children: SP_JSX.jsx(FaTrophy, {}) }), SP_JSX.jsxs("div", { className: "dc-row-mid", children: [SP_JSX.jsx("div", { className: "dc-row-title", children: a.strName }), SP_JSX.jsx("div", { className: "dc-row-meta", children: unlocked
                                                                ? "Unlocked"
                                                                : a.bHidden
                                                                    ? "Hidden achievement"
                                                                    : a.strDescription || "No description" })] }), SP_JSX.jsx("div", { className: `dc-row-chip ${unlocked ? "dc-chip-success" : a.bHidden ? "dc-chip-neutral" : "dc-chip-primary"}`, children: unlocked ? "Unlocked" : a.bHidden ? "Hidden" : "Locked" })] })] }, a.strID));
                            }), filtered.length > visible.length ? (SP_JSX.jsxs("div", { className: "dc-note", children: ["Showing 60 of ", filtered.length, ". Type in the search box to find more."] })) : null] }))] })) : null, selected ? (SP_JSX.jsxs("div", { className: "dc-card", children: [SP_JSX.jsx("div", { className: "dc-section-title", children: "Selected achievement" }), SP_JSX.jsx("div", { className: "dc-row-title", style: { fontSize: 14.5, whiteSpace: "normal" }, children: selected.strName }), SP_JSX.jsxs("div", { className: "dc-note", children: [isUnlocked(selected) ? "Unlocked" : "Locked", typeof selected.flAchieved === "number" && selected.flAchieved > 0
                                ? ` · ${selected.flAchieved.toFixed(1)}% of players have this`
                                : "", selected.bHidden ? " · Hidden" : ""] }), SP_JSX.jsx("div", { className: "dc-answer", children: selected.bHidden
                            ? "Hidden achievement. Steam hides the description until you unlock it."
                            : selected.strDescription || "Steam has no description for this achievement." }), !answer && !asking ? (SP_JSX.jsxs(Pressable$1, { className: "dc-btn-primary", role: "button", onPress: () => void ask(selected, false), children: [SP_JSX.jsx(FaLightbulb, {}), "How to get it"] })) : null] })) : null, asking || answer ? (SP_JSX.jsxs("div", { className: "dc-card", children: [SP_JSX.jsx("div", { className: "dc-section-title", children: "Gemini answer" }), asking ? SP_JSX.jsx("div", { className: "dc-note", children: "Asking Gemini..." }) : null, answer && !asking ? (SP_JSX.jsxs(SP_JSX.Fragment, { children: [answer.ok ? (SP_JSX.jsxs(SP_JSX.Fragment, { children: [SP_JSX.jsx("div", { className: "dc-answer", children: answer.answer }), SP_JSX.jsx("div", { className: "dc-note", children: `AI answer - may be wrong.${answer.model ? ` Model: ${answer.model}.` : ""}${answer.cached ? " From cache." : ""}` })] })) : (SP_JSX.jsx("div", { className: "dc-error-box", children: answer.error || "Gemini did not answer." })), selected ? (SP_JSX.jsxs(Pressable$1, { className: "dc-btn-ghost", role: "button", disabled: asking, onPress: () => void ask(selected, true), children: [SP_JSX.jsx(FaSync, {}), answer.ok ? "Ask again" : "Try again"] })) : null] })) : null] })) : null, SP_JSX.jsxs("div", { className: "dc-card", children: [SP_JSX.jsx("div", { className: "dc-section-title", children: "Gemini settings" }), SP_JSX.jsx("div", { className: "dc-note", children: settings?.has_key
                            ? "Gemini API key: set. Enter a key only to replace it."
                            : "Gemini API key: not set. Add one to ask about achievements." }), SP_JSX.jsx("div", { className: "dc-field-wrap", children: SP_JSX.jsx(DFL.TextField, { label: "Gemini API key", bIsPassword: true, value: keyInput, onChange: (e) => setKeyInput(e.target.value), placeholder: settings?.has_key
                                ? "Enter a new key to replace the saved one"
                                : "Paste your Gemini API key" }) }), SP_JSX.jsx("div", { className: "dc-field-wrap", children: SP_JSX.jsx(DFL.TextField, { label: "Model", value: modelInput, onChange: (e) => setModelInput(e.target.value), placeholder: "gemini-3.5-flash-lite" }) }), SP_JSX.jsx(Pressable$1, { className: "dc-btn-primary", role: "button", onPress: () => void save(), children: saveMsg || "Save settings" })] })] }));
}

const getChecklist = callable("get_checklist");
const toggleCheck = callable("toggle_check");
const setSlotCall = callable("set_checklist_slot");
const updateLists = callable("update_checklist_lists");
const resetLists = callable("reset_checklist_lists");
const checkUpdates = callable("check_checklist_updates");
const searchGamesCall = callable("search_checklist_games");
const listStatusCall = callable("get_checklist_list_status");
const libraryGamesCall = callable("get_checklist_library");
const SEARCH_LIMIT = 20;
const SEARCH_DELAY_MS = 250;
const COVER_PALETTES = [
    ["#164e63", "#0f766e"],
    ["#4c1d95", "#0369a1"],
    ["#7c2d12", "#db2777"],
    ["#1e3a8a", "#b91c1c"],
];
function formatPlaytime(seconds) {
    if (!seconds || seconds <= 0)
        return "";
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    if (hours > 0)
        return `${hours}h ${minutes}m`;
    return `${minutes}m`;
}
function initials(name) {
    const words = name.replace(/[^A-Za-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
    if (words.length >= 2)
        return words.slice(0, 2).map((word) => word[0]).join("").toUpperCase();
    const compact = name.replace(/[^A-Za-z0-9]/g, "");
    return (compact.slice(0, 2) || "?").toUpperCase();
}
function paletteFor(appid) {
    return COVER_PALETTES[Math.abs(appid) % COVER_PALETTES.length];
}
function resetScrollToTop(node) {
    let current = node;
    for (let depth = 0; current && depth < 20; depth++, current = current.parentElement) {
        if (current.scrollTop)
            current.scrollTop = 0;
    }
}
function getLibraryAppids() {
    try {
        const map = window.appStore?.m_mapApps;
        if (!map || typeof map.values !== "function")
            return [];
        const ids = new Set();
        for (const app of Array.from(map.values())) {
            const id = Number(app?.appid ?? app?.m_nAppID ?? 0);
            if (Number.isFinite(id) && id > 0)
                ids.add(id);
        }
        return Array.from(ids);
    }
    catch {
        return [];
    }
}
function ListGameRow({ game, active, running, onPick, }) {
    const available = game.available !== false;
    const cover = paletteFor(game.appid);
    return (SP_JSX.jsxs(Pressable$1, { onPress: onPick, className: `dc-row${active ? " dc-row-selected" : ""}`, role: "button", ariaLabel: `${game.title}${running ? ", running" : ""}, ${available ? "list ready" : "list missing"}`, children: [SP_JSX.jsx("div", { className: "dc-cover", style: { background: `linear-gradient(140deg, ${cover[0]} 0%, ${cover[1]} 100%)` }, children: initials(game.title) }), SP_JSX.jsxs("div", { className: "dc-row-mid", children: [SP_JSX.jsxs("div", { className: "dc-row-title", children: [game.title, running ? " · Running" : ""] }), SP_JSX.jsxs("div", { className: "dc-row-meta", children: [game.collection ? `${game.collection} · ` : "", "Steam AppID ", game.appid] })] }), SP_JSX.jsx("span", { className: `dc-row-chip ${active ? "dc-chip-primary" : available ? "dc-chip-success" : "dc-chip-warning"}`, children: active ? "Open" : available ? "Ready" : "Missing" })] }));
}
function ItemRow({ item, busy, onToggle, }) {
    const [open, setOpen] = SP_REACT.useState(false);
    const hasNote = Boolean(item.note);
    const note = (item.note || "").replace(/Check this by hand:/g, "Check this with ✎:");
    const manual = Boolean(item.manual);
    const na = Boolean(item.na);
    const canPress = na ? hasNote : manual ? true : hasNote;
    const onPress = () => {
        if (na) {
            if (hasNote)
                setOpen((value) => !value);
            return;
        }
        if (manual) {
            if (!busy)
                onToggle(item.id);
            return;
        }
        if (hasNote)
            setOpen((value) => !value);
    };
    return (SP_JSX.jsxs("div", { className: `dc-item${item.done && !na ? " dc-item-done" : ""}${na ? " dc-item-na" : ""}`, children: [SP_JSX.jsxs(Pressable$1, { className: "dc-item-row", role: "button", disabled: !canPress || (manual && busy), ariaLabel: `${item.name}${na ? ", not available for this save" : item.done ? ", done" : ""}`, onPress: onPress, children: [SP_JSX.jsx("span", { className: `dc-glyph${na ? " dc-glyph-na" : item.done ? " dc-glyph-done" : ""}`, children: na ? "–" : item.done ? "✓" : "○" }), SP_JSX.jsx("span", { className: "dc-item-main", children: SP_JSX.jsx("span", { className: "dc-item-name", children: item.name }) }), SP_JSX.jsxs("span", { className: "dc-item-right", children: [manual ? (SP_JSX.jsx("span", { className: "dc-item-pencil", children: item.done ? "✕" : "✎" })) : na ? (SP_JSX.jsx("span", { className: "dc-item-value", children: "\u2014" })) : !item.done ? (SP_JSX.jsxs("span", { className: "dc-item-value", children: [item.value, "/", item.target] })) : null, hasNote && !manual ? SP_JSX.jsx("span", { children: open ? "▾" : "▸" }) : null] })] }), (open || manual) && hasNote ? SP_JSX.jsx("div", { className: "dc-item-note", children: note }) : null] }));
}
function Content({ fullScreen = false } = {}) {
    const [running, setRunning] = SP_REACT.useState(null);
    const [picked, setPicked] = SP_REACT.useState(null);
    const [data, setData] = SP_REACT.useState(null);
    const [loading, setLoading] = SP_REACT.useState(false);
    const [error, setError] = SP_REACT.useState("");
    const [openSections, setOpenSections] = SP_REACT.useState({});
    const [limits, setLimits] = SP_REACT.useState({});
    const [busyItem, setBusyItem] = SP_REACT.useState("");
    const [updating, setUpdating] = SP_REACT.useState(false);
    const [erasing, setErasing] = SP_REACT.useState(false);
    const [confirmReset, setConfirmReset] = SP_REACT.useState(false);
    const [notice, setNotice] = SP_REACT.useState(null);
    const [updateState, setUpdateState] = SP_REACT.useState({
        status: "checking",
    });
    const [status, setStatus] = SP_REACT.useState(null);
    const [statusFault, setStatusFault] = SP_REACT.useState("");
    const [library, setLibrary] = SP_REACT.useState([]);
    const [libraryLoaded, setLibraryLoaded] = SP_REACT.useState(false);
    const [libraryFault, setLibraryFault] = SP_REACT.useState("");
    const [libraryFallback, setLibraryFallback] = SP_REACT.useState(false);
    const [libraryExpanded, setLibraryExpanded] = SP_REACT.useState(false);
    const [query, setQuery] = SP_REACT.useState("");
    const [searchResults, setSearchResults] = SP_REACT.useState(null);
    const [searching, setSearching] = SP_REACT.useState(false);
    const [searchFault, setSearchFault] = SP_REACT.useState("");
    const [dataVersion, setDataVersion] = SP_REACT.useState(0);
    const seq = SP_REACT.useRef(0);
    const searchSeq = SP_REACT.useRef(0);
    const rootRef = SP_REACT.useRef(null);
    const lastRunningId = SP_REACT.useRef(null);
    const listRef = SP_REACT.useRef("");
    listRef.current = data?.listId ?? "";
    const activeGame = fullScreen
        ? running
            ? { appid: running.appid, name: running.name }
            : null
        : picked ?? (running ? { appid: running.appid, name: running.name } : null);
    const activeGameRef = SP_REACT.useRef(activeGame);
    activeGameRef.current = activeGame;
    SP_REACT.useEffect(() => {
        const update = () => {
            const next = getRunningGame();
            setRunning((prev) => prev?.appid === next?.appid && prev?.name === next?.name ? prev : next);
        };
        update();
        const timer = window.setInterval(update, 4000);
        return () => window.clearInterval(timer);
    }, []);
    SP_REACT.useEffect(() => {
        const id = running?.appid ?? 0;
        if (lastRunningId.current !== null && id !== lastRunningId.current) {
            setPicked(null);
            resetScrollToTop(rootRef.current);
        }
        lastRunningId.current = id;
    }, [running?.appid]);
    const load = async (appid, listId = "", silent = false) => {
        const current = ++seq.current;
        if (!silent)
            setLoading(true);
        setError("");
        try {
            const res = await getChecklist(appid, listId);
            if (current !== seq.current)
                return;
            if (res.ok && res.data) {
                setData(res.data);
            }
            else {
                setError(res.error ?? "Could not load the checklist.");
                setData(null);
            }
        }
        catch (err) {
            if (current !== seq.current)
                return;
            setError(err?.message || "Could not reach the plugin backend.");
            setData(null);
        }
        finally {
            if (current === seq.current && !silent)
                setLoading(false);
        }
    };
    SP_REACT.useEffect(() => {
        setData(null);
        setError("");
        setOpenSections({});
        setLimits({});
        if (!activeGame)
            return;
        void load(activeGame.appid, activeGame.listId ?? "");
    }, [activeGame?.appid, activeGame?.listId]);
    const loadStatus = async (appid) => {
        try {
            const next = await listStatusCall(appid);
            setStatus(next);
            setStatusFault("");
        }
        catch (err) {
            setStatus(null);
            setStatusFault(err?.message || "Could not read the list files.");
        }
    };
    SP_REACT.useEffect(() => {
        void loadStatus(activeGame?.appid ?? 0);
    }, [activeGame?.appid]);
    const loadLibrary = async () => {
        try {
            const ids = getLibraryAppids();
            const fallback = ids.length === 0;
            const next = fallback ? await libraryGamesCall() : await libraryGamesCall(ids);
            setLibrary(Array.isArray(next) ? next : []);
            setLibraryFallback(fallback);
            setLibraryFault("");
        }
        catch (err) {
            setLibrary([]);
            setLibraryFallback(false);
            setLibraryFault(err?.message || "Could not read your library.");
        }
        finally {
            setLibraryLoaded(true);
        }
    };
    const checkForUpdates = async (force = false) => {
        setUpdateState({ status: "checking" });
        try {
            const result = await checkUpdates(force);
            if (result?.error)
                setUpdateState({ status: "error" });
            else
                setUpdateState({ status: result?.available ? "available" : "current" });
        }
        catch {
            setUpdateState({ status: "error" });
        }
    };
    SP_REACT.useEffect(() => {
        void loadLibrary();
        void checkForUpdates(false);
    }, []);
    SP_REACT.useEffect(() => {
        const text = query.trim();
        const current = ++searchSeq.current;
        if (!text) {
            setSearchResults(null);
            setSearching(false);
            setSearchFault("");
            return;
        }
        setSearchResults(null);
        setSearching(true);
        setSearchFault("");
        const timer = window.setTimeout(() => {
            void (async () => {
                try {
                    const next = await searchGamesCall(text, SEARCH_LIMIT);
                    if (current === searchSeq.current)
                        setSearchResults(next);
                }
                catch (err) {
                    if (current === searchSeq.current) {
                        setSearchResults(null);
                        setSearchFault(err?.message || "Could not search the lists.");
                    }
                }
                finally {
                    if (current === searchSeq.current)
                        setSearching(false);
                }
            })();
        }, SEARCH_DELAY_MS);
        return () => window.clearTimeout(timer);
    }, [query, dataVersion]);
    const refreshMeta = async () => {
        await loadStatus(activeGameRef.current?.appid ?? 0);
        await loadLibrary();
        setDataVersion((value) => value + 1);
    };
    const pickGame = (game) => {
        if (updating || erasing)
            return;
        setConfirmReset(false);
        if (game.available === false) {
            setNotice({ text: `${game.title} has no list file.`, error: true, where: "manager" });
            return;
        }
        setNotice(null);
        setPicked({ appid: game.appid, name: game.title, listId: game.id });
        resetScrollToTop(rootRef.current);
    };
    const closePicked = () => {
        setPicked(null);
        setNotice(null);
        resetScrollToTop(rootRef.current);
    };
    const chooseList = (listId) => {
        if (!activeGame || listId === data?.listId)
            return;
        setOpenSections({});
        setLimits({});
        void load(activeGame.appid, listId);
    };
    const chooseSlot = async (slot) => {
        if (!activeGame || !data?.listId)
            return;
        const listId = data.listId;
        setBusyItem(`slot:${slot}`);
        setError("");
        try {
            const res = await setSlotCall(activeGame.appid, listId, slot);
            if (res.ok && res.data) {
                setData(res.data);
            }
            else {
                setError(res.error ?? "Could not read that save slot.");
            }
        }
        catch (err) {
            setError(err?.message || "Could not read that save slot.");
        }
        finally {
            setBusyItem("");
        }
    };
    const toggleItem = async (itemId) => {
        if (!activeGame || !data?.listId || busyItem)
            return;
        const listId = data.listId;
        setBusyItem(itemId);
        try {
            const res = await toggleCheck(listId, itemId);
            if (!res.ok) {
                setError(res.error ?? "Could not save the tick.");
                return;
            }
            await load(activeGame.appid, listId, true);
        }
        catch (err) {
            setError(err?.message || "Could not save the tick.");
        }
        finally {
            setBusyItem("");
        }
    };
    const downloadLists = async (where = "manager") => {
        if (updating || erasing)
            return;
        setUpdating(true);
        setConfirmReset(false);
        setNotice({ text: "Downloading game checklists...", where });
        try {
            const res = await updateLists();
            if (res.ok) {
                const count = res.count ?? 0;
                setNotice({
                    text: count === 1 ? "One list updated." : `${count} lists updated.`,
                    where,
                });
                setUpdateState({ status: "current" });
                await refreshMeta();
                const active = activeGameRef.current;
                if (active)
                    await load(active.appid, listRef.current, true);
            }
            else {
                setNotice({ text: res.error || "Could not update the game checklists.", error: true, where });
                void checkForUpdates(true);
            }
        }
        catch (err) {
            setNotice({
                text: err?.message || "Could not update the game checklists.",
                error: true,
                where,
            });
            void checkForUpdates(true);
        }
        finally {
            setUpdating(false);
        }
    };
    const eraseLists = async () => {
        if (updating || erasing)
            return;
        setErasing(true);
        setNotice(null);
        try {
            const res = await resetLists();
            if (res.ok) {
                const removed = res.removed ?? 0;
                setNotice({
                    text: removed > 0
                        ? `${removed} list file${removed === 1 ? "" : "s"} erased. No game lists are loaded.`
                        : "Lists erased. No game lists are loaded.",
                    where: "manager",
                });
                await refreshMeta();
                void checkForUpdates(true);
                const active = activeGameRef.current;
                if (active)
                    await load(active.appid, listRef.current, true);
            }
            else {
                setNotice({ text: res.error || "Could not erase the list files.", error: true, where: "manager" });
            }
        }
        catch (err) {
            setNotice({
                text: err?.message || "Could not erase the list files.",
                error: true,
                where: "manager",
            });
        }
        finally {
            setErasing(false);
            setConfirmReset(false);
        }
    };
    const onErase = () => {
        if (updating || erasing)
            return;
        if (!confirmReset) {
            setNotice(null);
            setConfirmReset(true);
            return;
        }
        void eraseLists();
    };
    const sections = data?.available ? data.sections ?? [] : [];
    const done = SP_REACT.useMemo(() => sections.reduce((sum, section) => sum + section.done, 0), [sections]);
    const total = SP_REACT.useMemo(() => sections.reduce((sum, section) => sum + section.total, 0), [sections]);
    const percent = total > 0 ? Math.round((done / total) * 100) : 0;
    const titles = data?.titles ?? [];
    const slots = data?.slots ?? 0;
    const searchText = query.trim();
    const searchInfo = searchResults
        ? searchResults.total > searchResults.games.length
            ? `Showing first ${searchResults.games.length} of ${searchResults.total} matches. Type more to narrow the search.`
            : searchResults.total === 1
                ? "1 match."
                : `${searchResults.total} matches.`
        : "";
    const totalLists = status?.total ?? 0;
    const readyLists = status?.ready ?? 0;
    const runningLists = status?.running ?? [];
    const runningAppid = running?.appid ?? 0;
    const statusSummary = statusFault
        ? "List files unavailable"
        : !status
            ? "Reading lists..."
            : totalLists === 0
                ? "No game lists loaded"
                : `${readyLists} of ${totalLists} list files ready`;
    const statusText = statusFault
        ? statusFault
        : !status
            ? "Reading list files..."
            : totalLists === 0
                ? "Press Update game checklists to load the lists."
                : !runningAppid
                    ? "Start a supported game, or pick one below."
                    : runningLists.length > 0
                        ? `${runningLists.length} ${runningLists.length === 1 ? "list is" : "lists are"} for the running game.`
                        : `The running game (AppID ${runningAppid}) has no list.`;
    const updateTitle = updating
        ? "Updating..."
        : updateState.status === "available"
            ? "Update available"
            : "Update game checklists";
    const updateDescription = updateState.status === "checking"
        ? "Checking for new game lists on the server."
        : updateState.status === "available"
            ? "New game checklists are ready. Press Update available."
            : updateState.status === "error"
                ? "Could not check for updates. Press to download the newest lists."
                : "Game checklists are up to date. Press to download them again.";
    const libraryTitle = libraryFallback ? "Installed games" : "My library";
    const isListActive = (game) => Boolean(activeGame &&
        activeGame.appid === game.appid &&
        (data?.listId ? data.listId === game.id : picked?.listId === game.id));
    const noticeBlock = (where) => notice && (notice.where === where || (!activeGame && where === "manager")) ? (SP_JSX.jsx("div", { className: notice.error ? "dc-error-box" : "dc-toast", children: notice.text })) : null;
    return (SP_JSX.jsxs("div", { className: "dc-tab-body", ref: rootRef, children: [!activeGame ? (SP_JSX.jsxs("div", { className: "dc-hero", children: [SP_JSX.jsx("div", { className: "dc-eyebrow", children: "Checklist" }), SP_JSX.jsx("h2", { className: "dc-hero-title", children: "No game running" }), SP_JSX.jsx("div", { className: "dc-hero-meta", children: fullScreen
                            ? "Start a supported game to see its checklist."
                            : "Start a game with a checklist, or pick one from Game lists below." })] })) : null, activeGame && error ? (SP_JSX.jsxs("div", { className: "dc-error-box", children: [error, SP_JSX.jsx("div", { style: { marginTop: 6 }, children: SP_JSX.jsx(Pressable$1, { className: "dc-btn-ghost", role: "button", onPress: () => void load(activeGame.appid, activeGame.listId ?? ""), children: "Try again" }) })] })) : null, activeGame && !data && loading ? (SP_JSX.jsxs("div", { className: "dc-empty", children: ["Reading save data for ", activeGame.name, "..."] })) : null, activeGame && data && !data.available ? (SP_JSX.jsxs("div", { className: "dc-empty", children: ["No checklist for ", activeGame.name, ".", totalLists === 0 ? " Press Update game checklists below to load the lists." : ""] })) : null, activeGame && data?.available ? (SP_JSX.jsxs(SP_JSX.Fragment, { children: [SP_JSX.jsxs("div", { className: "dc-hero", children: [data.collection ? SP_JSX.jsx("div", { className: "dc-eyebrow", children: data.collection }) : null, SP_JSX.jsx("h2", { className: "dc-hero-title", children: data.title || activeGame.name }), data.error ? (SP_JSX.jsx("div", { className: "dc-hero-meta", children: data.error })) : (SP_JSX.jsxs(SP_JSX.Fragment, { children: [SP_JSX.jsxs("div", { className: "dc-hero-row", children: [SP_JSX.jsxs("span", { className: "dc-hero-percent", children: [percent, "%"] }), SP_JSX.jsx("div", { className: "dc-hero-bar", children: SP_JSX.jsx("div", { style: { width: `${percent}%` } }) }), SP_JSX.jsxs("span", { className: "dc-hero-count", children: [done, "/", total] })] }), slots > 0 ? (SP_JSX.jsxs("div", { className: "dc-hero-meta", children: ["Slot ", data.slot, " of ", slots, data.playtime ? ` · ${formatPlaytime(data.playtime)}` : "", data.level ? ` · level ${data.level}` : ""] })) : null] })), data.warning ? SP_JSX.jsx("div", { className: "dc-hero-warning", children: data.warning }) : null] }), data.error ? (SP_JSX.jsxs("div", { className: "dc-error-box", children: [data.error, data.savePath ? SP_JSX.jsxs("div", { style: { marginTop: 4, opacity: 0.75 }, children: ["Save: ", data.savePath] }) : null] })) : null, SP_JSX.jsxs("div", { className: "dc-card dc-fullscreen-top", children: [SP_JSX.jsxs(FocusRow, { className: "dc-chips", children: [titles.length > 1 ? SP_JSX.jsx("span", { className: "dc-chip-label", children: "Game" }) : null, titles.length > 1
                                        ? titles.map((item) => (SP_JSX.jsx(ChipButton, { active: item.id === data.listId, onClick: () => chooseList(item.id), children: item.title }, item.id)))
                                        : null, SP_JSX.jsx(ChipButton, { onClick: () => void load(activeGame.appid, data.listId ?? "", true), children: loading ? "Reading..." : "Refresh" }), SP_JSX.jsx(ChipButton, { onClick: () => void downloadLists("top"), children: updating ? "Downloading..." : "Download lists" }), picked ? (SP_JSX.jsx(ChipButton, { onClick: closePicked, children: running ? "Back to running game" : "Close checklist" })) : null] }), slots > 1 ? (SP_JSX.jsxs(FocusRow, { className: "dc-chips", children: [SP_JSX.jsx("span", { className: "dc-chip-label", children: "Save slot" }), Array.from({ length: slots }, (_, index) => index + 1).map((slot) => (SP_JSX.jsxs(ChipButton, { active: slot === data.slot, onClick: () => void chooseSlot(slot), children: ["Slot ", slot] }, slot)))] })) : null] }), noticeBlock("top"), !data.error && sections.length === 0 ? (SP_JSX.jsx("div", { className: "dc-empty", children: "This list has no rows." })) : null, !data.error
                        ? sections.map((section, index) => {
                            const isOpen = Boolean(openSections[section.id]);
                            const limit = fullScreen ? Number.MAX_SAFE_INTEGER : limits[section.id] ?? 100;
                            const full = section.total > 0 && section.done === section.total;
                            return (SP_JSX.jsxs("div", { className: "dc-section-card", children: [SP_JSX.jsxs(Pressable$1, { className: "dc-section-head", role: "button", preferredFocus: fullScreen && index === 0, ariaLabel: `${section.title}, ${section.done} of ${section.total} done`, onPress: () => setOpenSections((prev) => ({ ...prev, [section.id]: !prev[section.id] })), children: [SP_JSX.jsx("span", { children: section.title }), SP_JSX.jsxs("span", { className: "dc-section-meta", children: [SP_JSX.jsxs("span", { className: full ? "dc-section-done" : undefined, children: [section.done, "/", section.total] }), section.manual > 0 ? (SP_JSX.jsxs("span", { className: "dc-row-chip dc-chip-accent", children: ["+", section.manual, " \u270E"] })) : null, SP_JSX.jsx("span", { children: isOpen ? "▾" : "▸" })] })] }), isOpen ? (SP_JSX.jsxs("div", { className: "dc-section-items", children: [section.items.slice(0, limit).map((item) => (SP_JSX.jsx(SP_REACT.Fragment, { children: SP_JSX.jsx(ItemRow, { item: item, busy: busyItem === item.id, onToggle: (id) => void toggleItem(id) }) }, item.id))), !fullScreen && section.items.length > limit ? (SP_JSX.jsx("div", { style: { padding: 8 }, children: SP_JSX.jsxs(Pressable$1, { className: "dc-btn-ghost", role: "button", onPress: () => setLimits((prev) => ({
                                                        ...prev,
                                                        [section.id]: (prev[section.id] ?? 100) + 100,
                                                    })), children: ["Show more (", section.items.length - limit, " left)"] }) })) : null] })) : null] }, section.id));
                        })
                        : null] })) : null, !fullScreen ? (SP_JSX.jsxs("div", { className: "dc-card", children: [SP_JSX.jsx("div", { className: "dc-section-title", style: { marginLeft: 0 }, children: "Game lists" }), SP_JSX.jsx("div", { className: "dc-field-wrap", children: SP_JSX.jsx(DFL.TextField, { value: query, onChange: (event) => setQuery(event.target.value), placeholder: "Search title, collection, or AppID", bShowClearAction: true }) }), searchText === "" ? (SP_JSX.jsx("div", { className: "dc-note", children: "Search all games that have a checklist, or pick one from your library." })) : searching ? (SP_JSX.jsx("div", { className: "dc-note", children: "Searching..." })) : searchFault ? (SP_JSX.jsx("div", { className: "dc-error-box", children: searchFault })) : searchResults && searchResults.games.length === 0 ? (SP_JSX.jsxs("div", { className: "dc-note", children: ["No games match \u201C", searchText, "\u201D."] })) : searchResults ? (SP_JSX.jsxs("div", { style: { display: "flex", flexDirection: "column", gap: 6 }, children: [SP_JSX.jsx("div", { className: "dc-note", children: searchInfo }), searchResults.games.map((game) => (SP_JSX.jsx(ListGameRow, { game: game, active: isListActive(game), running: runningAppid > 0 && game.appid === runningAppid, onPick: () => pickGame(game) }, game.id)))] })) : null, SP_JSX.jsxs("div", { className: "dc-card-raised dc-card", style: { padding: 10, gap: 4 }, children: [SP_JSX.jsx("div", { className: "dc-sub-label", style: { color: "#f3f7fc", fontWeight: 600 }, children: statusSummary }), SP_JSX.jsx("div", { className: "dc-note", children: statusText })] }), SP_JSX.jsxs("div", { className: "dc-actions", children: [SP_JSX.jsx(Pressable$1, { className: updateState.status === "available" ? "dc-btn-primary" : "dc-btn-ghost", role: "button", disabled: updating || erasing, onPress: () => void downloadLists("manager"), children: updateTitle }), SP_JSX.jsx("div", { className: "dc-note", children: updateDescription }), noticeBlock("manager"), SP_JSX.jsx(Pressable$1, { className: "dc-btn-danger", role: "button", disabled: updating || erasing, onPress: onErase, children: erasing
                                    ? "Erasing..."
                                    : confirmReset
                                        ? "Press again to erase"
                                        : "Erase downloaded lists" }), confirmReset ? (SP_JSX.jsxs(SP_JSX.Fragment, { children: [SP_JSX.jsx("div", { className: "dc-warn-box", children: "This hides all list files. The checklists stay hidden until you update again. Manual ticks stay." }), SP_JSX.jsx(Pressable$1, { className: "dc-btn-ghost", role: "button", disabled: updating || erasing, onPress: () => setConfirmReset(false), children: "Cancel" })] })) : (SP_JSX.jsx("div", { className: "dc-note", children: "Deletes downloaded list files. Manual ticks stay." }))] }), SP_JSX.jsx("div", { className: "dc-section-title", style: { margin: "6px 0 0 0" }, children: libraryTitle }), !libraryLoaded ? (SP_JSX.jsx("div", { className: "dc-note", children: "Reading your Steam library..." })) : libraryFault ? (SP_JSX.jsx("div", { className: "dc-error-box", children: libraryFault })) : library.length === 0 ? (SP_JSX.jsx("div", { className: "dc-note", children: status && status.total === 0
                            ? "No game lists found. Press Update game checklists."
                            : libraryFallback
                                ? "No installed games have a list yet."
                                : "No games in your library have a list yet." })) : (SP_JSX.jsxs(SP_JSX.Fragment, { children: [SP_JSX.jsx(Pressable$1, { className: "dc-btn-ghost", role: "button", onPress: () => setLibraryExpanded((value) => !value), children: libraryExpanded
                                    ? "Hide library games"
                                    : `Show ${library.length} game${library.length === 1 ? "" : "s"} with a list` }), libraryExpanded ? (SP_JSX.jsx("div", { style: { display: "flex", flexDirection: "column", gap: 6 }, children: library.map((game) => (SP_JSX.jsx(ListGameRow, { game: game, active: isListActive(game), running: runningAppid > 0 && game.appid === runningAppid, onPick: () => pickGame(game) }, game.id))) })) : null] }))] })) : null] }));
}
function FullPage() {
    return (SP_JSX.jsxs("div", { className: "dc-fullscreen", children: [SP_JSX.jsx("style", { children: SHARED_CSS }), SP_JSX.jsx("div", { className: "dc-fullscreen-scroll", children: SP_JSX.jsx("div", { className: "dc-fullscreen-page", children: SP_JSX.jsx(Content, { fullScreen: true }) }) })] }));
}

// Adds a "Checklist" row to the per-game list in the left Steam menu.
//
// Measured structure (see docs/qam-menu.md): the rows are elements with
// { text, onActivate }. They are built by the column component that receives
// { app, navRef, collapsible }. That component is not a module export, so the
// live fiber is wrapped: the wrapper calls the original, finds the row array in
// the output and pushes one cloned row into it. After render, a DOM sync keeps
// that row hidden or shown to match the lists that are ready, even when Steam
// rendered the menu while the lists were erased.
//
// Do not add React hooks to the wrapper. Its hook list must stay identical to
// the original component, or Steam throws React error #310.
//
// Rules: never break the Steam UI. Every step is guarded, and on any error the
// injection stops and the menu renders as Steam made it.


const listAppIds = callable("list_appids");
const ROUTE = "/checklist";
const RETRY_MS = 1000;
const HOST_ROOT = 3;
let listAppids = new Set();
let timer = null;
let patched = null;
let fused = false;
function setListAppids(appids) {
    listAppids = new Set(appids.map(Number));
    syncRenderedRows();
}
async function refreshMenuAppids() {
    try {
        setListAppids(await listAppIds());
    }
    catch {
        /* offline: keep the last set */
    }
}
function rootFiber() {
    try {
        for (const element of Array.from(document.querySelectorAll("*"))) {
            const key = Object.keys(element).find((name) => name.startsWith("__reactContainer") || name.startsWith("__reactFiber"));
            if (!key)
                continue;
            let fiber = element[key];
            if (fiber && fiber.current)
                fiber = fiber.current;
            for (let step = 0; fiber && fiber.return && step < 3000; step++)
                fiber = fiber.return;
            return fiber;
        }
    }
    catch {
        /* no root, nothing to do */
    }
    return null;
}
function findFiber(root, match, cap = 80000) {
    const stack = [root];
    let count = 0;
    while (stack.length && count++ < cap) {
        const fiber = stack.pop();
        if (!fiber)
            continue;
        try {
            if (match(fiber))
                return fiber;
        }
        catch {
            /* skip this node */
        }
        if (fiber.child)
            stack.push(fiber.child);
        if (fiber.sibling)
            stack.push(fiber.sibling);
    }
    return null;
}
function collectRowArrays(node, cap = 20000) {
    const found = [];
    const stack = [node];
    const seen = new Set();
    let count = 0;
    while (stack.length && count++ < cap) {
        const current = stack.pop();
        if (current == null)
            continue;
        if (Array.isArray(current)) {
            const rows = current.filter((item) => item && typeof item === "object" && item.props && typeof item.props.text === "string");
            if (rows.length >= 4)
                found.push(current);
            for (const item of current)
                stack.push(item);
            continue;
        }
        if (typeof current === "object") {
            if (seen.has(current))
                continue;
            seen.add(current);
            if (current.props && current.props.children != null)
                stack.push(current.props.children);
        }
    }
    return found;
}
function openChecklist() {
    try {
        DFL.Navigation.Navigate(ROUTE);
        DFL.Navigation.CloseSideMenus();
    }
    catch {
        /* the route may not exist yet */
    }
}
function isOurRow(props) {
    // The marker is on rows this build adds. The second check covers a row left
    // by an older build until the menu renders again.
    return !!props && (props.__khChecklistRow === true ||
        (props.text === "Checklist" && typeof props.onActivate === "function" &&
            props.onActivate.name === "openChecklist"));
}
// A rendered menu keeps its old row across list changes. Hide or show that row
// now so the Checklist entry follows the list state at once.
function syncRenderedRows() {
    try {
        const root = rootFiber();
        if (!root)
            return;
        const stack = [root];
        let count = 0;
        while (stack.length && count++ < 80000) {
            const fiber = stack.pop();
            if (!fiber)
                continue;
            try {
                if (isOurRow(fiber.memoizedProps)) {
                    let appid = 0;
                    let up = fiber.return;
                    for (let step = 0; up && step < 15; step++, up = up.return) {
                        const app = up.memoizedProps?.app;
                        if (app && app.appid != null) {
                            appid = Number(app.appid);
                            break;
                        }
                    }
                    let node = fiber;
                    while (node && !(node.stateNode && node.stateNode.nodeType === 1))
                        node = node.child;
                    const element = node?.stateNode;
                    if (element && element.style) {
                        element.style.display = appid && listAppids.has(appid) ? "" : "none";
                    }
                }
            }
            catch {
                /* skip this node */
            }
            if (fiber.child)
                stack.push(fiber.child);
            if (fiber.sibling)
                stack.push(fiber.sibling);
        }
    }
    catch {
        /* never touch the menu on a failed sync */
    }
}
function injectRows(output, props) {
    const appid = Number(props?.app?.appid ?? 0);
    if (!appid)
        return false;
    const arrays = collectRowArrays(output);
    if (!arrays.length)
        return false;
    arrays.sort((a, b) => b.length - a.length);
    const rows = arrays[0];
    if (rows.some((row) => isOurRow(row.props)))
        return false;
    const template = rows[0];
    const row = SP_REACT.cloneElement(template, {
        text: "Checklist",
        onActivate: openChecklist,
        active: false,
        disabled: false,
        __khChecklistRow: true,
    });
    // Put it under "Achievements". Fall back to just below the first row.
    const anchor = rows.findIndex((item) => item.props.text === "Achievements");
    rows.splice(anchor >= 0 ? anchor + 1 : 1, 0, row);
    return true;
}
function scheduleRowSync() {
    // Run after React commits the row. The animation frame hides it before the
    // next paint; the timeout is a fallback when frames are paused or missing.
    try {
        requestAnimationFrame(() => syncRenderedRows());
    }
    catch {
        /* no animation frame support */
    }
    try {
        setTimeout(syncRenderedRows, 0);
    }
    catch {
        /* a failed timer only delays the hide */
    }
}
function isColumn(fiber) {
    const props = fiber?.memoizedProps;
    return (!!props &&
        typeof props === "object" &&
        !!props.app &&
        "navRef" in props &&
        typeof fiber.type === "function" &&
        !fiber.type.prototype?.isReactComponent &&
        !fiber.type.__khChecklist);
}
function stillPatched() {
    const fiber = patched?.fiber;
    if (!fiber || !fiber.type?.__khChecklist)
        return false;
    for (let current = fiber, step = 0; current && step < 2000; current = current.return, step++) {
        if (current.tag === HOST_ROOT)
            return true;
    }
    return false;
}
function tryPatch() {
    if (fused)
        return;
    try {
        if (stillPatched())
            return;
        const root = rootFiber();
        if (!root)
            return;
        const column = findFiber(root, isColumn);
        if (!column)
            return;
        const original = column.type;
        const wrapped = function (props) {
            const output = original.call(this, props);
            let injected = false;
            try {
                injected = injectRows(output, props);
            }
            catch {
                /* a failed injection must not touch the menu */
            }
            // No extra hook here: adding a hook to a mounted Steam component throws
            // React error #310. Hide or show the row from the DOM after the commit.
            if (injected)
                scheduleRowSync();
            return output;
        };
        wrapped.__khChecklist = true;
        column.type = wrapped;
        if (column.alternate)
            column.alternate.type = wrapped;
        patched = { fiber: column, original };
    }
    catch {
        /* try again on the next tick */
    }
}
function enableMenuRow() {
    if (timer)
        return;
    fused = false;
    timer = setInterval(tryPatch, RETRY_MS);
    tryPatch();
}
function disableMenuRow() {
    fused = true;
    if (timer) {
        clearInterval(timer);
        timer = null;
    }
    try {
        if (patched) {
            patched.fiber.type = patched.original;
            if (patched.fiber.alternate)
                patched.fiber.alternate.type = patched.original;
        }
    }
    catch {
        /* the fiber is rebuilt anyway */
    }
    patched = null;
}

const RIBBON_STORAGE_KEY = "deck-companion.ribbon.v1";
function readRibbonEnabled() {
    try {
        const raw = localStorage.getItem(RIBBON_STORAGE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (typeof parsed?.enabled === "boolean")
                return parsed.enabled;
        }
    }
    catch {
        /* default to enabled */
    }
    return true;
}
function writeRibbonEnabled(enabled) {
    try {
        localStorage.setItem(RIBBON_STORAGE_KEY, JSON.stringify({ enabled }));
    }
    catch {
        /* ignore storage errors */
    }
}
let controller;
const TABS = [
    {
        id: "backlog",
        label: "Backlog",
        description: "Tracks your games and progress. Writes Markdown or CSV to Documents/Deck Companion. Has the Completed ribbon switch for the library grid.",
    },
    {
        id: "guide",
        label: "Guide",
        description: "Shows achievements of the running game. Pick one to ask Gemini how to unlock it. Also shows a small hint when an achievement unlocks.",
    },
    {
        id: "checklist",
        label: "Checklist",
        description: "Shows completion lists for any game with a list from github.com/manu0623/decky-achiever. Games with a save reader show live progress. Others use Steam achievements and ✎ manual ticks.",
    },
];
function Shell() {
    const [tab, setTab] = SP_REACT.useState("backlog");
    const [showDesc, setShowDesc] = SP_REACT.useState(false);
    const [ribbonEnabled, setRibbonEnabled] = SP_REACT.useState(() => readRibbonEnabled());
    const current = TABS.find((item) => item.id === tab) ?? TABS[0];
    const toggleRibbon = () => {
        const next = !ribbonEnabled;
        setRibbonEnabled(next);
        writeRibbonEnabled(next);
        controller?.setEnabled(next);
    };
    return (SP_JSX.jsxs("div", { className: "dc-shell", children: [SP_JSX.jsx("style", { children: SHARED_CSS }), SP_JSX.jsxs(FocusRow, { className: "dc-tabs", children: [TABS.map((item) => (SP_JSX.jsx(Pressable$1, { className: `dc-tab${tab === item.id ? " dc-tab-active" : ""}`, role: "tab", ariaChecked: tab === item.id, ariaLabel: item.label, preferredFocus: tab === item.id, onPress: () => {
                            setTab(item.id);
                            setShowDesc(false);
                        }, children: item.label }, item.id))), SP_JSX.jsx(Pressable$1, { className: `dc-info-btn${showDesc ? " dc-info-btn-active" : ""}`, role: "button", ariaLabel: showDesc ? "Hide tab help" : "Show tab help", onPress: () => setShowDesc((value) => !value), children: "i" })] }), showDesc ? (SP_JSX.jsx("div", { className: "dc-desc", children: SP_JSX.jsx("p", { className: "dc-desc-text", children: current.description }) })) : null, tab === "backlog" ? (SP_JSX.jsx(Content$2, { ribbonEnabled: ribbonEnabled, onToggleRibbon: toggleRibbon })) : null, tab === "guide" ? SP_JSX.jsx(Content$1, {}) : null, tab === "checklist" ? SP_JSX.jsx(Content, {}) : null] }));
}
const CompanionIcon = (SP_JSX.jsxs("svg", { width: "24", height: "24", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: [SP_JSX.jsx("path", { d: "M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z" }), SP_JSX.jsx("path", { d: "m9 9 2 2 4-4" })] }));
var index = definePlugin(() => {
    startSteamWatcher();
    controller = new CompletedRibbonController(readRibbonEnabled());
    controller.start();
    const unregisterSteamHook = registerSteamAchievementHook();
    const stopHintWatcher = startAchievementHintWatcher();
    routerHook.addRoute("/checklist", FullPage, { exact: true });
    refreshMenuAppids();
    const refreshMenuTimer = setInterval(refreshMenuAppids, 5 * 60 * 1000);
    enableMenuRow();
    return {
        name: "Achiever",
        icon: CompanionIcon,
        titleView: SP_JSX.jsx("div", { className: DFL.staticClasses.Title, children: "Achiever" }),
        content: SP_JSX.jsx(Shell, {}),
        onDismount() {
            clearInterval(refreshMenuTimer);
            disableMenuRow();
            routerHook.removeRoute("/checklist");
            controller?.dispose();
            controller = undefined;
            unregisterSteamHook();
            stopHintWatcher();
            closeGuideOverlay();
        },
    };
});

export { index as default };
//# sourceMappingURL=index.js.map
