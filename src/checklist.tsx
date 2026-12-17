import { callable } from "@decky/api";
import { TextField } from "@decky/ui";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { getRunningGame } from "./guide";
import { ChipButton, FocusRow, Pressable, SHARED_CSS } from "./ui";

interface ChecklistItem {
  id: string;
  name: string;
  note: string;
  value: number;
  target: number;
  done: boolean;
  manual?: boolean;
  na?: boolean;
}

interface ChecklistSection {
  id: string;
  title: string;
  items: ChecklistItem[];
  done: number;
  total: number;
  manual: number;
}

interface ChecklistTitle {
  id: string;
  title: string;
}

interface ChecklistData {
  available: boolean;
  listId?: string;
  titles?: ChecklistTitle[];
  title?: string;
  collection?: string;
  sections?: ChecklistSection[];
  error?: string | null;
  savePath?: string | null;
  slot?: number;
  slots?: number;
  playtime?: number | null;
  level?: number | null;
  munny?: number | null;
  warning?: string;
}

interface ApiRes<T> {
  ok: boolean;
  data?: T;
  error?: string;
}

interface ToggleRes {
  ok: boolean;
  checked?: boolean;
  error?: string;
}

interface SyncResult {
  ok: boolean;
  count?: number;
  error?: string;
}

interface ResetResult {
  ok: boolean;
  removed?: number;
  games?: number;
  error?: string;
}

interface UpdateCheck {
  available: boolean;
  error?: string;
  reason?: string;
}

interface ListGame {
  id: string;
  title: string;
  appid: number;
  collection?: string;
  file?: string;
  available?: boolean;
}

interface ListStatus {
  total: number;
  ready: number;
  running: ListGame[];
}

interface SearchResult {
  games: ListGame[];
  total: number;
}

type ActiveGame = { appid: number; name: string; listId?: string };
type Notice = { text: string; error?: boolean; where: "top" | "manager" };

const getChecklist = callable<[number, string], ApiRes<ChecklistData>>("get_checklist");
const toggleCheck = callable<[string, string], ToggleRes>("toggle_check");
const setSlotCall = callable<[number, string, number], ApiRes<ChecklistData>>("set_checklist_slot");
const updateLists = callable<[], SyncResult>("update_checklist_lists");
const resetLists = callable<[], ResetResult>("reset_checklist_lists");
const checkUpdates = callable<[force?: boolean], UpdateCheck>("check_checklist_updates");
const searchGamesCall = callable<[query: string, limit?: number], SearchResult>("search_checklist_games");
const listStatusCall = callable<[appid?: number], ListStatus>("get_checklist_list_status");
const libraryGamesCall = callable<[appids?: number[]], ListGame[]>("get_checklist_library");

const SEARCH_LIMIT = 20;
const SEARCH_DELAY_MS = 250;
const COVER_PALETTES: [string, string][] = [
  ["#164e63", "#0f766e"],
  ["#4c1d95", "#0369a1"],
  ["#7c2d12", "#db2777"],
  ["#1e3a8a", "#b91c1c"],
];

function formatPlaytime(seconds: number): string {
  if (!seconds || seconds <= 0) return "";
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function initials(name: string): string {
  const words = name.replace(/[^A-Za-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  if (words.length >= 2) return words.slice(0, 2).map((word) => word[0]).join("").toUpperCase();
  const compact = name.replace(/[^A-Za-z0-9]/g, "");
  return (compact.slice(0, 2) || "?").toUpperCase();
}

function paletteFor(appid: number): [string, string] {
  return COVER_PALETTES[Math.abs(appid) % COVER_PALETTES.length];
}

function resetScrollToTop(node: HTMLElement | null) {
  let current: HTMLElement | null = node;
  for (let depth = 0; current && depth < 20; depth++, current = current.parentElement) {
    if (current.scrollTop) current.scrollTop = 0;
  }
}

function getLibraryAppids(): number[] {
  try {
    const map = (window as any).appStore?.m_mapApps;
    if (!map || typeof map.values !== "function") return [];
    const ids = new Set<number>();
    for (const app of Array.from(map.values())) {
      const id = Number((app as any)?.appid ?? (app as any)?.m_nAppID ?? 0);
      if (Number.isFinite(id) && id > 0) ids.add(id);
    }
    return Array.from(ids);
  } catch {
    return [];
  }
}

function ListGameRow({
  game,
  active,
  running,
  onPick,
}: {
  game: ListGame;
  active: boolean;
  running: boolean;
  onPick: () => void;
}) {
  const available = game.available !== false;
  const cover = paletteFor(game.appid);
  return (
    <Pressable
      onPress={onPick}
      className={`dc-row${active ? " dc-row-selected" : ""}`}
      role="button"
      ariaLabel={`${game.title}${running ? ", running" : ""}, ${available ? "list ready" : "list missing"}`}
    >
      <div
        className="dc-cover"
        style={{ background: `linear-gradient(140deg, ${cover[0]} 0%, ${cover[1]} 100%)` }}
      >
        {initials(game.title)}
      </div>
      <div className="dc-row-mid">
        <div className="dc-row-title">
          {game.title}
          {running ? " · Running" : ""}
        </div>
        <div className="dc-row-meta">
          {game.collection ? `${game.collection} · ` : ""}Steam AppID {game.appid}
        </div>
      </div>
      <span
        className={`dc-row-chip ${
          active ? "dc-chip-primary" : available ? "dc-chip-success" : "dc-chip-warning"
        }`}
      >
        {active ? "Open" : available ? "Ready" : "Missing"}
      </span>
    </Pressable>
  );
}

function ItemRow({
  item,
  busy,
  onToggle,
}: {
  item: ChecklistItem;
  busy: boolean;
  onToggle: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const hasNote = Boolean(item.note);
  const note = (item.note || "").replace(/Check this by hand:/g, "Check this with ✎:");
  const manual = Boolean(item.manual);
  const na = Boolean(item.na);
  const canPress = na ? hasNote : manual ? true : hasNote;
  const onPress = () => {
    if (na) {
      if (hasNote) setOpen((value) => !value);
      return;
    }
    if (manual) {
      if (!busy) onToggle(item.id);
      return;
    }
    if (hasNote) setOpen((value) => !value);
  };

  return (
    <div className={`dc-item${item.done && !na ? " dc-item-done" : ""}${na ? " dc-item-na" : ""}`}>
      <Pressable
        className="dc-item-row"
        role="button"
        disabled={!canPress || (manual && busy)}
        ariaLabel={`${item.name}${na ? ", not available for this save" : item.done ? ", done" : ""}`}
        onPress={onPress}
      >
        <span className={`dc-glyph${na ? " dc-glyph-na" : item.done ? " dc-glyph-done" : ""}`}>
          {na ? "–" : item.done ? "✓" : "○"}
        </span>
        <span className="dc-item-main">
          <span className="dc-item-name">{item.name}</span>
        </span>
        <span className="dc-item-right">
          {manual ? (
            <span className="dc-item-pencil">{item.done ? "✕" : "✎"}</span>
          ) : na ? (
            <span className="dc-item-value">—</span>
          ) : !item.done ? (
            <span className="dc-item-value">{item.value}/{item.target}</span>
          ) : null}
          {hasNote && !manual ? <span>{open ? "▾" : "▸"}</span> : null}
        </span>
      </Pressable>
      {(open || manual) && hasNote ? <div className="dc-item-note">{note}</div> : null}
    </div>
  );
}

export function Content({ fullScreen = false }: { fullScreen?: boolean } = {}) {
  const [running, setRunning] = useState<ReturnType<typeof getRunningGame>>(null);
  const [picked, setPicked] = useState<ActiveGame | null>(null);
  const [data, setData] = useState<ChecklistData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({});
  const [limits, setLimits] = useState<Record<string, number>>({});
  const [busyItem, setBusyItem] = useState("");
  const [updating, setUpdating] = useState(false);
  const [erasing, setErasing] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [updateState, setUpdateState] = useState<{ status: "checking" | "available" | "current" | "error" }>({
    status: "checking",
  });
  const [status, setStatus] = useState<ListStatus | null>(null);
  const [statusFault, setStatusFault] = useState("");
  const [library, setLibrary] = useState<ListGame[]>([]);
  const [libraryLoaded, setLibraryLoaded] = useState(false);
  const [libraryFault, setLibraryFault] = useState("");
  const [libraryFallback, setLibraryFallback] = useState(false);
  const [libraryExpanded, setLibraryExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchFault, setSearchFault] = useState("");
  const [dataVersion, setDataVersion] = useState(0);
  const seq = useRef(0);
  const searchSeq = useRef(0);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const lastRunningId = useRef<number | null>(null);
  const listRef = useRef("");
  listRef.current = data?.listId ?? "";

  const activeGame: ActiveGame | null = fullScreen
    ? running
      ? { appid: running.appid, name: running.name }
      : null
    : picked ?? (running ? { appid: running.appid, name: running.name } : null);
  const activeGameRef = useRef<ActiveGame | null>(activeGame);
  activeGameRef.current = activeGame;

  useEffect(() => {
    const update = () => {
      const next = getRunningGame();
      setRunning((prev) =>
        prev?.appid === next?.appid && prev?.name === next?.name ? prev : next,
      );
    };
    update();
    const timer = window.setInterval(update, 4000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const id = running?.appid ?? 0;
    if (lastRunningId.current !== null && id !== lastRunningId.current) {
      setPicked(null);
      resetScrollToTop(rootRef.current);
    }
    lastRunningId.current = id;
  }, [running?.appid]);

  const load = async (appid: number, listId = "", silent = false) => {
    const current = ++seq.current;
    if (!silent) setLoading(true);
    setError("");
    try {
      const res = await getChecklist(appid, listId);
      if (current !== seq.current) return;
      if (res.ok && res.data) {
        setData(res.data);
      } else {
        setError(res.error ?? "Could not load the checklist.");
        setData(null);
      }
    } catch (err: any) {
      if (current !== seq.current) return;
      setError(err?.message || "Could not reach the plugin backend.");
      setData(null);
    } finally {
      if (current === seq.current && !silent) setLoading(false);
    }
  };

  useEffect(() => {
    setData(null);
    setError("");
    setOpenSections({});
    setLimits({});
    if (!activeGame) return;
    void load(activeGame.appid, activeGame.listId ?? "");
  }, [activeGame?.appid, activeGame?.listId]);

  const loadStatus = async (appid: number) => {
    try {
      const next = await listStatusCall(appid);
      setStatus(next);
      setStatusFault("");
    } catch (err: any) {
      setStatus(null);
      setStatusFault(err?.message || "Could not read the list files.");
    }
  };

  useEffect(() => {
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
    } catch (err: any) {
      setLibrary([]);
      setLibraryFallback(false);
      setLibraryFault(err?.message || "Could not read your library.");
    } finally {
      setLibraryLoaded(true);
    }
  };

  const checkForUpdates = async (force = false) => {
    setUpdateState({ status: "checking" });
    try {
      const result = await checkUpdates(force);
      if (result?.error) setUpdateState({ status: "error" });
      else setUpdateState({ status: result?.available ? "available" : "current" });
    } catch {
      setUpdateState({ status: "error" });
    }
  };

  useEffect(() => {
    void loadLibrary();
    void checkForUpdates(false);
  }, []);

  useEffect(() => {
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
          if (current === searchSeq.current) setSearchResults(next);
        } catch (err: any) {
          if (current === searchSeq.current) {
            setSearchResults(null);
            setSearchFault(err?.message || "Could not search the lists.");
          }
        } finally {
          if (current === searchSeq.current) setSearching(false);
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

  const pickGame = (game: ListGame) => {
    if (updating || erasing) return;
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

  const chooseList = (listId: string) => {
    if (!activeGame || listId === data?.listId) return;
    setOpenSections({});
    setLimits({});
    void load(activeGame.appid, listId);
  };

  const chooseSlot = async (slot: number) => {
    if (!activeGame || !data?.listId) return;
    const listId = data.listId;
    setBusyItem(`slot:${slot}`);
    setError("");
    try {
      const res = await setSlotCall(activeGame.appid, listId, slot);
      if (res.ok && res.data) {
        setData(res.data);
      } else {
        setError(res.error ?? "Could not read that save slot.");
      }
    } catch (err: any) {
      setError(err?.message || "Could not read that save slot.");
    } finally {
      setBusyItem("");
    }
  };

  const toggleItem = async (itemId: string) => {
    if (!activeGame || !data?.listId || busyItem) return;
    const listId = data.listId;
    setBusyItem(itemId);
    try {
      const res = await toggleCheck(listId, itemId);
      if (!res.ok) {
        setError(res.error ?? "Could not save the tick.");
        return;
      }
      await load(activeGame.appid, listId, true);
    } catch (err: any) {
      setError(err?.message || "Could not save the tick.");
    } finally {
      setBusyItem("");
    }
  };

  const downloadLists = async (where: "top" | "manager" = "manager") => {
    if (updating || erasing) return;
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
        if (active) await load(active.appid, listRef.current, true);
      } else {
        setNotice({ text: res.error || "Could not update the game checklists.", error: true, where });
        void checkForUpdates(true);
      }
    } catch (err: any) {
      setNotice({
        text: err?.message || "Could not update the game checklists.",
        error: true,
        where,
      });
      void checkForUpdates(true);
    } finally {
      setUpdating(false);
    }
  };

  const eraseLists = async () => {
    if (updating || erasing) return;
    setErasing(true);
    setNotice(null);
    try {
      const res = await resetLists();
      if (res.ok) {
        const removed = res.removed ?? 0;
        setNotice({
          text:
            removed > 0
              ? `${removed} list file${removed === 1 ? "" : "s"} erased. No game lists are loaded.`
              : "Lists erased. No game lists are loaded.",
          where: "manager",
        });
        await refreshMeta();
        void checkForUpdates(true);
        const active = activeGameRef.current;
        if (active) await load(active.appid, listRef.current, true);
      } else {
        setNotice({ text: res.error || "Could not erase the list files.", error: true, where: "manager" });
      }
    } catch (err: any) {
      setNotice({
        text: err?.message || "Could not erase the list files.",
        error: true,
        where: "manager",
      });
    } finally {
      setErasing(false);
      setConfirmReset(false);
    }
  };

  const onErase = () => {
    if (updating || erasing) return;
    if (!confirmReset) {
      setNotice(null);
      setConfirmReset(true);
      return;
    }
    void eraseLists();
  };

  const sections = data?.available ? data.sections ?? [] : [];
  const done = useMemo(() => sections.reduce((sum, section) => sum + section.done, 0), [sections]);
  const total = useMemo(() => sections.reduce((sum, section) => sum + section.total, 0), [sections]);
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
  const updateDescription =
    updateState.status === "checking"
      ? "Checking for new game lists on the server."
      : updateState.status === "available"
        ? "New game checklists are ready. Press Update available."
        : updateState.status === "error"
          ? "Could not check for updates. Press to download the newest lists."
          : "Game checklists are up to date. Press to download them again.";

  const libraryTitle = libraryFallback ? "Installed games" : "My library";
  const isListActive = (game: ListGame) =>
    Boolean(
      activeGame &&
        activeGame.appid === game.appid &&
        (data?.listId ? data.listId === game.id : picked?.listId === game.id),
    );

  const noticeBlock = (where: "top" | "manager") =>
    notice && (notice.where === where || (!activeGame && where === "manager")) ? (
      <div className={notice.error ? "dc-error-box" : "dc-toast"}>{notice.text}</div>
    ) : null;

  return (
    <div className="dc-tab-body" ref={rootRef}>
      {!activeGame ? (
        <div className="dc-hero">
          <div className="dc-eyebrow">Checklist</div>
          <h2 className="dc-hero-title">No game running</h2>
          <div className="dc-hero-meta">
            {fullScreen
              ? "Start a supported game to see its checklist."
              : "Start a game with a checklist, or pick one from Game lists below."}
          </div>
        </div>
      ) : null}

      {activeGame && error ? (
        <div className="dc-error-box">
          {error}
          <div style={{ marginTop: 6 }}>
            <Pressable
              className="dc-btn-ghost"
              role="button"
              onPress={() => void load(activeGame.appid, activeGame.listId ?? "")}
            >
              Try again
            </Pressable>
          </div>
        </div>
      ) : null}

      {activeGame && !data && loading ? (
        <div className="dc-empty">Reading save data for {activeGame.name}...</div>
      ) : null}

      {activeGame && data && !data.available ? (
        <div className="dc-empty">
          No checklist for {activeGame.name}.
          {totalLists === 0 ? " Press Update game checklists below to load the lists." : ""}
        </div>
      ) : null}

      {activeGame && data?.available ? (
        <>
          <div className="dc-hero">
            {data.collection ? <div className="dc-eyebrow">{data.collection}</div> : null}
            <h2 className="dc-hero-title">{data.title || activeGame.name}</h2>
            {data.error ? (
              <div className="dc-hero-meta">{data.error}</div>
            ) : (
              <>
                <div className="dc-hero-row">
                  <span className="dc-hero-percent">{percent}%</span>
                  <div className="dc-hero-bar">
                    <div style={{ width: `${percent}%` }} />
                  </div>
                  <span className="dc-hero-count">
                    {done}/{total}
                  </span>
                </div>
                {slots > 0 ? (
                  <div className="dc-hero-meta">
                    Slot {data.slot} of {slots}
                    {data.playtime ? ` · ${formatPlaytime(data.playtime)}` : ""}
                    {data.level ? ` · level ${data.level}` : ""}
                  </div>
                ) : null}
              </>
            )}
            {data.warning ? <div className="dc-hero-warning">{data.warning}</div> : null}
          </div>

          {data.error ? (
            <div className="dc-error-box">
              {data.error}
              {data.savePath ? <div style={{ marginTop: 4, opacity: 0.75 }}>Save: {data.savePath}</div> : null}
            </div>
          ) : null}

          <div className="dc-card dc-fullscreen-top">
            <FocusRow className="dc-chips">
              {titles.length > 1 ? <span className="dc-chip-label">Game</span> : null}
              {titles.length > 1
                ? titles.map((item) => (
                    <ChipButton
                      key={item.id}
                      active={item.id === data.listId}
                      onClick={() => chooseList(item.id)}
                    >
                      {item.title}
                    </ChipButton>
                  ))
                : null}
              <ChipButton onClick={() => void load(activeGame.appid, data.listId ?? "", true)}>
                {loading ? "Reading..." : "Refresh"}
              </ChipButton>
              <ChipButton onClick={() => void downloadLists("top")}>
                {updating ? "Downloading..." : "Download lists"}
              </ChipButton>
              {picked ? (
                <ChipButton onClick={closePicked}>
                  {running ? "Back to running game" : "Close checklist"}
                </ChipButton>
              ) : null}
            </FocusRow>
            {slots > 1 ? (
              <FocusRow className="dc-chips">
                <span className="dc-chip-label">Save slot</span>
                {Array.from({ length: slots }, (_, index) => index + 1).map((slot) => (
                  <ChipButton
                    key={slot}
                    active={slot === data.slot}
                    onClick={() => void chooseSlot(slot)}
                  >
                    Slot {slot}
                  </ChipButton>
                ))}
              </FocusRow>
            ) : null}
          </div>

          {noticeBlock("top")}

          {!data.error && sections.length === 0 ? (
            <div className="dc-empty">This list has no rows.</div>
          ) : null}

          {!data.error
            ? sections.map((section, index) => {
                const isOpen = Boolean(openSections[section.id]);
                const limit = fullScreen ? Number.MAX_SAFE_INTEGER : limits[section.id] ?? 100;
                const full = section.total > 0 && section.done === section.total;
                return (
                  <div className="dc-section-card" key={section.id}>
                    <Pressable
                      className="dc-section-head"
                      role="button"
                      preferredFocus={fullScreen && index === 0}
                      ariaLabel={`${section.title}, ${section.done} of ${section.total} done`}
                      onPress={() =>
                        setOpenSections((prev) => ({ ...prev, [section.id]: !prev[section.id] }))
                      }
                    >
                      <span>{section.title}</span>
                      <span className="dc-section-meta">
                        <span className={full ? "dc-section-done" : undefined}>
                          {section.done}/{section.total}
                        </span>
                        {section.manual > 0 ? (
                          <span className="dc-row-chip dc-chip-accent">+{section.manual} ✎</span>
                        ) : null}
                        <span>{isOpen ? "▾" : "▸"}</span>
                      </span>
                    </Pressable>
                    {isOpen ? (
                      <div className="dc-section-items">
                        {section.items.slice(0, limit).map((item) => (
                          <Fragment key={item.id}>
                            <ItemRow
                              item={item}
                              busy={busyItem === item.id}
                              onToggle={(id) => void toggleItem(id)}
                            />
                          </Fragment>
                        ))}
                        {!fullScreen && section.items.length > limit ? (
                          <div style={{ padding: 8 }}>
                            <Pressable
                              className="dc-btn-ghost"
                              role="button"
                              onPress={() =>
                                setLimits((prev) => ({
                                  ...prev,
                                  [section.id]: (prev[section.id] ?? 100) + 100,
                                }))
                              }
                            >
                              Show more ({section.items.length - limit} left)
                            </Pressable>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              })
            : null}
        </>
      ) : null}

      {!fullScreen ? (
      <div className="dc-card">
        <div className="dc-section-title" style={{ marginLeft: 0 }}>
          Game lists
        </div>
        <div className="dc-field-wrap">
          <TextField
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search title, collection, or AppID"
            bShowClearAction
          />
        </div>
        {searchText === "" ? (
          <div className="dc-note">Search all games that have a checklist, or pick one from your library.</div>
        ) : searching ? (
          <div className="dc-note">Searching...</div>
        ) : searchFault ? (
          <div className="dc-error-box">{searchFault}</div>
        ) : searchResults && searchResults.games.length === 0 ? (
          <div className="dc-note">No games match “{searchText}”.</div>
        ) : searchResults ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div className="dc-note">{searchInfo}</div>
            {searchResults.games.map((game) => (
              <ListGameRow
                key={game.id}
                game={game}
                active={isListActive(game)}
                running={runningAppid > 0 && game.appid === runningAppid}
                onPick={() => pickGame(game)}
              />
            ))}
          </div>
        ) : null}

        <div className="dc-card-raised dc-card" style={{ padding: 10, gap: 4 }}>
          <div className="dc-sub-label" style={{ color: "#f3f7fc", fontWeight: 600 }}>
            {statusSummary}
          </div>
          <div className="dc-note">{statusText}</div>
        </div>

        <div className="dc-actions">
          <Pressable
            className={updateState.status === "available" ? "dc-btn-primary" : "dc-btn-ghost"}
            role="button"
            disabled={updating || erasing}
            onPress={() => void downloadLists("manager")}
          >
            {updateTitle}
          </Pressable>
          <div className="dc-note">{updateDescription}</div>
          {noticeBlock("manager")}
          <Pressable
            className="dc-btn-danger"
            role="button"
            disabled={updating || erasing}
            onPress={onErase}
          >
            {erasing
              ? "Erasing..."
              : confirmReset
                ? "Press again to erase"
                : "Erase downloaded lists"}
          </Pressable>
          {confirmReset ? (
            <>
              <div className="dc-warn-box">
                This hides all list files. The checklists stay hidden until you update again.
                Manual ticks stay.
              </div>
              <Pressable
                className="dc-btn-ghost"
                role="button"
                disabled={updating || erasing}
                onPress={() => setConfirmReset(false)}
              >
                Cancel
              </Pressable>
            </>
          ) : (
            <div className="dc-note">Deletes downloaded list files. Manual ticks stay.</div>
          )}
        </div>

        <div className="dc-section-title" style={{ margin: "6px 0 0 0" }}>
          {libraryTitle}
        </div>
        {!libraryLoaded ? (
          <div className="dc-note">Reading your Steam library...</div>
        ) : libraryFault ? (
          <div className="dc-error-box">{libraryFault}</div>
        ) : library.length === 0 ? (
          <div className="dc-note">
            {status && status.total === 0
              ? "No game lists found. Press Update game checklists."
              : libraryFallback
                ? "No installed games have a list yet."
                : "No games in your library have a list yet."}
          </div>
        ) : (
          <>
            <Pressable
              className="dc-btn-ghost"
              role="button"
              onPress={() => setLibraryExpanded((value) => !value)}
            >
              {libraryExpanded
                ? "Hide library games"
                : `Show ${library.length} game${library.length === 1 ? "" : "s"} with a list`}
            </Pressable>
            {libraryExpanded ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {library.map((game) => (
                  <ListGameRow
                    key={game.id}
                    game={game}
                    active={isListActive(game)}
                    running={runningAppid > 0 && game.appid === runningAppid}
                    onPick={() => pickGame(game)}
                  />
                ))}
              </div>
            ) : null}
          </>
        )}
      </div>
      ) : null}
    </div>
  );
}

export function FullPage() {
  return (
    <div className="dc-fullscreen">
      <style>{SHARED_CSS}</style>
      <div className="dc-fullscreen-scroll">
        <div className="dc-fullscreen-page">
          <Content fullScreen />
        </div>
      </div>
    </div>
  );
}
