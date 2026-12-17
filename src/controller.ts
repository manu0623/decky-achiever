// Adds Steam's native-looking "Completed" ribbon bar under finished games in
// the Big Picture library grid, even when the library is not sorted by
// achievement completion.

export const BAR_ATTR = "data-dcr-bar";
const STYLE_ID = "dcr-style";

const COMPLETED_LABEL_TOKEN = "#Library_SortByPctAchievementsComplete_Tag";
const COMPLETED_SHORT_LABEL_TOKEN = "#Library_SortByPctAchievementsComplete_ShortTag";

interface ProgressEntry {
  appid?: number;
  total?: number;
  percentage?: number;
  all_unlocked?: boolean;
  cache_time?: number;
  groups_completed_base?: number;
  groups_completed_dlc?: number;
}

interface AppOverview {
  appid?: number;
  rt_last_time_played?: number;
}

interface AchievementProgressCache {
  m_achievementProgress?: { mapCache?: Map<number, ProgressEntry> };
  m_mapQueuedCacheMisses?: Map<number, boolean>;
  QueueCacheUpdate?: (appid: number) => void;
}

interface SteamGlobals {
  appAchievementProgressCache?: AchievementProgressCache;
  appStore?: { allApps?: Iterable<AppOverview> };
  LocalizationManager?: {
    LocalizeString?: (token: string, ...args: unknown[]) => string | undefined;
  };
  DFL?: {
    getGamepadNavigationTrees?: () => Array<{ m_window?: Window }>;
  };
}

interface RibbonInfo {
  pct: number;
  all: boolean;
  base: number;
  dlc: number;
}

const RIBBON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 24" fill="none" aria-hidden="true">' +
  '<path fill-rule="evenodd" clip-rule="evenodd" d="M13.48 23.2439V23.8926H2.23582V23.2439H13.48ZM12.637 22.3516H3.07869V23.2439H12.637V22.3516ZM9.24241 21.1553H11.0107L13.0475 16.1082H11.3176L9.24241 17.4056L9.24348 21.1553L9.24241 21.1553Z"/>' +
  '<path d="M6.47385 21.1553H4.70556L2.66825 16.1082H4.80856L6.47385 17.4056V21.1553Z"/>' +
  '<path fill-rule="evenodd" clip-rule="evenodd" d="M10.0846 2.33648H13.3393V5.59121L15.5688 7.89135L13.3393 10.1915V13.4462H10.0846L7.78442 15.6758L5.48428 13.4462H2.22955V10.1915L0 7.89135L2.22955 5.59121V2.33648H5.48428L7.78442 0.106934L10.0846 2.33648ZM9.06155 4.80929C8.45205 4.55683 7.78095 4.49061 7.1339 4.61924C6.48675 4.74797 5.89221 5.066 5.42563 5.53257C4.95906 5.99914 4.64104 6.59368 4.51231 7.24084C4.38367 7.88789 4.4499 8.55898 4.70236 9.16848C4.95484 9.77777 5.38229 10.2985 5.93062 10.665C6.47925 11.0316 7.12458 11.2275 7.78442 11.2275C8.2228 11.2285 8.65743 11.1429 9.06263 10.9756C9.46772 10.8083 9.83546 10.5622 10.1454 10.2523C10.4553 9.94239 10.7013 9.57465 10.8686 9.16957C11.036 8.76436 11.1216 8.32974 11.1206 7.89135C11.1206 7.23152 10.9246 6.58619 10.558 6.03756C10.1916 5.48922 9.67084 5.06177 9.06155 4.80929Z"/>' +
  "</svg>";

// Mirrors the computed styles Steam uses when the library is sorted by
// achievement completion in Gamepad UI.
const CSS = `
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

function localize(token: string, pct: number, fallback: string): string {
  try {
    const raw = (window as unknown as SteamGlobals).LocalizationManager?.LocalizeString?.(token);
    if (raw) return raw.replace("%1$s", String(pct));
  } catch {
    /* use fallback */
  }
  return fallback;
}

function appIdFromImageSrc(src: string): number | null {
  const patterns = [
    /\/assets\/(\d+)\//,
    /\/customimages\/(\d+)(?:[a-z_]*)?\.(?:jpg|jpeg|png|webp)/i,
    /\/apps\/(\d+)\//,
  ];
  for (const pattern of patterns) {
    const match = src.match(pattern);
    if (match) {
      const id = parseInt(match[1], 10);
      if (Number.isFinite(id) && id > 0) return id;
    }
  }
  return null;
}

function appIdFromFiber(element: Element): number | null {
  try {
    const keys = Object.keys(element).filter(
      (key) => key.startsWith("__reactFiber$") || key.startsWith("__reactInternalInstance$"),
    );
    for (const key of keys) {
      let fiber = (element as unknown as Record<string, any>)[key];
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
          if (Number.isInteger(id) && id > 0) return id;
        }
      }
    }
  } catch {
    /* ignore */
  }
  return null;
}

function tileAppId(tile: HTMLElement): number | null {
  const img = tile.querySelector<HTMLImageElement>("img");
  if (img) {
    const fromSrc = appIdFromImageSrc(img.getAttribute("src") || img.src || "");
    if (fromSrc !== null) return fromSrc;
  }
  return appIdFromFiber(tile);
}

export class CompletedRibbonController {
  private enabled: boolean;
  private disposed = false;
  private scanTimer: number | null = null;
  private intervalId: number | null = null;
  private loadRetryTimer: number | null = null;
  private observers = new Map<Document, MutationObserver>();
  private styled = new Set<Document>();

  constructor(enabled: boolean) {
    this.enabled = enabled;
  }

  start(): void {
    this.scan();
    this.intervalId = window.setInterval(() => this.scan(), 1500);
    void this.loadProgress();
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.scan();
  }

  dispose(): void {
    this.disposed = true;
    if (this.intervalId !== null) clearInterval(this.intervalId);
    if (this.scanTimer !== null) clearTimeout(this.scanTimer);
    if (this.loadRetryTimer !== null) clearTimeout(this.loadRetryTimer);
    this.intervalId = null;
    this.scanTimer = null;
    this.loadRetryTimer = null;

    for (const observer of this.observers.values()) {
      try {
        observer.disconnect();
      } catch {
        /* ignore */
      }
    }
    this.observers.clear();

    for (const doc of this.styled) {
      try {
        doc.querySelectorAll(`[${BAR_ATTR}]`).forEach((node) => node.remove());
        doc.getElementById(STYLE_ID)?.remove();
      } catch {
        /* ignore */
      }
    }
    this.styled.clear();
  }

  private scheduleScan(delay = 60): void {
    if (this.disposed || this.scanTimer !== null) return;
    this.scanTimer = window.setTimeout(() => {
      this.scanTimer = null;
      this.scan();
    }, delay);
  }

  private getDocuments(): Document[] {
    const docs = new Set<Document>();
    try {
      const trees = (window as unknown as SteamGlobals).DFL?.getGamepadNavigationTrees?.() ?? [];
      for (const tree of trees) {
        const doc = tree?.m_window?.document;
        if (doc?.documentElement) docs.add(doc);
      }
    } catch {
      /* Steam UI may not be ready yet; the interval will retry */
    }
    return [...docs];
  }

  private ensureStyle(doc: Document): void {
    if (this.styled.has(doc) && doc.getElementById(STYLE_ID)) return;
    if (!doc.head) return;
    let style = doc.getElementById(STYLE_ID) as HTMLStyleElement | null;
    if (!style) {
      style = doc.createElement("style");
      style.id = STYLE_ID;
      doc.head.appendChild(style);
    }
    style.textContent = CSS;
    this.styled.add(doc);
  }

  private ensureObserver(doc: Document): void {
    if (this.observers.has(doc)) return;
    const body = doc.body;
    if (!body) return;
    try {
      const observer = new MutationObserver((mutations) => {
        if (mutations.some((m) => m.addedNodes.length > 0 || m.removedNodes.length > 0)) {
          this.scheduleScan();
        }
      });
      observer.observe(body, { childList: true, subtree: true });
      this.observers.set(doc, observer);
    } catch {
      /* ignore */
    }
  }

  private scan(): void {
    if (this.disposed) return;
    const docs = new Set<Document>(this.getDocuments());
    for (const doc of this.styled) docs.add(doc);

    for (const doc of docs) {
      if (!doc.documentElement) continue;
      if (!this.enabled) {
        doc.querySelectorAll(`[${BAR_ATTR}]`).forEach((node) => node.remove());
        continue;
      }
      if (!doc.body) continue;
      try {
        this.ensureObserver(doc);
      } catch {
        /* ignore */
      }
      const tiles = doc.querySelectorAll<HTMLElement>('[role="gridcell"] [role="link"]');
      if (tiles.length === 0) continue;
      try {
        this.ensureStyle(doc);
      } catch {
        /* ignore */
      }
      for (const tile of tiles) this.processTile(tile, doc);
    }
  }

  private processTile(tile: HTMLElement, doc: Document): void {
    const existing = tile.querySelector<HTMLElement>(`:scope > [${BAR_ATTR}]`);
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
        existing.replaceWith(this.createBar(doc, info, signature, appid as number));
      } else if (tile.lastElementChild !== existing) {
        // Keep our bar below any native subscript bar (e.g. "Hours Played").
        tile.appendChild(existing);
      }
      return;
    }
    tile.appendChild(this.createBar(doc, info, signature, appid as number));
  }

  private hasNativeRibbon(tile: HTMLElement): boolean {
    for (const svg of tile.querySelectorAll("svg")) {
      if (svg.closest(`[${BAR_ATTR}]`)) continue;
      if (svg.getAttribute("viewBox") === "0 0 16 24") return true;
    }
    return false;
  }

  private getInfo(appid: number): RibbonInfo | null {
    const cache = (window as unknown as SteamGlobals).appAchievementProgressCache;
    const entry = cache?.m_achievementProgress?.mapCache?.get?.(appid);
    if (!entry || !(Number(entry.total) > 0)) return null;

    const base = Number(entry.groups_completed_base) || 0;
    const dlc = Number(entry.groups_completed_dlc) || 0;
    const total = base + dlc;
    const rawPercentage = Number(entry.percentage);
    const pct = Math.max(
      0,
      Math.min(
        100,
        Math.floor(Number.isFinite(rawPercentage) ? rawPercentage : entry.all_unlocked ? 100 : 0),
      ),
    );
    const all = entry.all_unlocked === true || pct >= 100;
    if (total <= 0 && !all) return null;

    return {
      pct,
      all,
      base: total > 0 ? base : 1,
      dlc: total > 0 ? dlc : 0,
    };
  }

  private createBar(doc: Document, info: RibbonInfo, signature: string, appid: number): HTMLElement {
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
    full.textContent = localize(
      COMPLETED_LABEL_TOKEN,
      info.pct,
      `${info.pct}% Complete`,
    );
    const short = doc.createElement("span");
    short.className = "dcr-short";
    short.textContent = localize(COMPLETED_SHORT_LABEL_TOKEN, info.pct, `${info.pct}%`);
    bar.append(full, short);

    return bar;
  }

  private async loadProgress(): Promise<void> {
    if (this.disposed) return;
    const sp = window as unknown as SteamGlobals;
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
        if (!Number.isInteger(appid) || appid <= 0 || appid >= 0x80000000) continue;
        const entry = map?.get(appid);
        const lastPlayed = Number(app?.rt_last_time_played) || 0;
        const stale = !!entry && Number(entry.cache_time ?? 0) < lastPlayed;
        if (!entry || stale) cache.QueueCacheUpdate(appid);
      }
    } catch {
      this.retryLoad();
      return;
    }

    // Wait for Steam to finish the batched progress request, then refresh bars.
    const started = Date.now();
    while (!this.disposed && Date.now() - started < 15000) {
      await new Promise<void>((resolve) => setTimeout(resolve, 250));
      const current = sp.appAchievementProgressCache;
      if (
        (current?.m_mapQueuedCacheMisses?.size ?? 0) === 0 &&
        current?.m_achievementProgress?.mapCache
      ) {
        break;
      }
    }
    if (this.disposed) return;
    this.scan();

    if (!sp.appAchievementProgressCache?.m_achievementProgress?.mapCache) {
      this.retryLoad();
    }
  }

  private retryLoad(): void {
    if (this.disposed || this.loadRetryTimer !== null) return;
    this.loadRetryTimer = window.setTimeout(() => {
      this.loadRetryTimer = null;
      void this.loadProgress();
    }, 3000);
  }
}
