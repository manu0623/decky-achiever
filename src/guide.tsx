import {
  ButtonItem,
  PanelSection,
  PanelSectionRow,
  TextField,
  findSP,
  getReactInstance,
} from "@decky/ui";
import { callable } from "@decky/api";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { FaLightbulb, FaSync } from "react-icons/fa";

export interface Settings {
  has_key: boolean;
  model: string;
}

export interface GuideResult {
  ok: boolean;
  answer?: string;
  error?: string;
  model?: string;
  cached?: boolean;
}

export interface SteamAchievement {
  bAchieved: boolean;
  bHidden: boolean;
  flAchieved?: number;
  strDescription: string;
  strID: string;
  strImage?: string;
  strName: string;
}

export interface RunningGame {
  appid: number;
  name: string;
}

export function isUnlocked(a: SteamAchievement): boolean {
  const value: any = a.bAchieved;
  return value === true || value === 1 || value === "true" || value === "1";
}

export const getSettings = callable<[], Settings>("get_settings");
export const saveSettings = callable<[apiKey: string, model: string], Settings>("save_settings");
export const askGuide = callable<
  [appid: number, achievementId: string, game: string, achievement: string, description: string, refresh: boolean],
  GuideResult
>("ask_guide");

function getRunningGame(): RunningGame | null {
  try {
    const g: any = globalThis;
    const store = g.SteamUIStore;
    const apps: any[] = Array.isArray(store?.RunningApps) ? store.RunningApps : [];
    const app = apps.find((a) => typeof a?.appid === "number") ?? store?.MainRunningApp;
    if (!app || typeof app.appid !== "number") return null;
    const name =
      app.display_name ||
      g.appStore?.GetAppOverviewByAppID?.(app.appid)?.display_name ||
      `App ${app.appid}`;
    return { appid: app.appid, name };
  } catch (e) {
    console.error("Achievement Guide: could not read the running game", e);
    return null;
  }
}

interface FocusedAchievement {
  appid: number;
  id: string;
  name: string;
  description: string;
  hidden: boolean;
  game: string;
  ownerWindow?: any;
  anchor?: HTMLElement;
}

const GAMEPAD_BUTTON_A = 0;
const GAMEPAD_BUTTON_B = 1;
const GAMEPAD_BUTTON_X = 2;
const GAMEPAD_BUTTON_DPAD_UP = 4;
const GAMEPAD_BUTTON_DPAD_DOWN = 6;
let guideModalOpen = false;
let lastGuideTrigger = 0;
let guideOverlay: {
  el: HTMLElement;
  doc: Document;
  anchor?: HTMLElement;
  body: HTMLElement;
  timer: number;
} | null = null;
let guideOverlayRefresh: (() => void) | null = null;

function getGameName(appid: number): string {
  try {
    const g: any = globalThis;
    return (
      g.appStore?.GetAppOverviewByAppID?.(appid)?.display_name ||
      g.SteamUIStore?.MainRunningApp?.display_name ||
      `App ${appid}`
    );
  } catch {
    return `App ${appid}`;
  }
}

function getActiveDocuments(): Document[] {
  const docs: Document[] = [];
  const add = (doc: any) => {
    if (doc && doc.activeElement !== undefined && !docs.includes(doc)) docs.push(doc);
  };
  try {
    const g: any = globalThis;
    const controller = g.GamepadNavTree?.m_context?.m_controller || g.FocusNavController;
    for (const context of [controller?.m_ActiveContext, controller?.m_LastActiveContext]) {
      const trees = context?.m_rgGamepadNavigationTrees;
      if (!trees) continue;
      for (const tree of trees) {
        add(tree?.Root?.Element?.ownerDocument);
      }
    }
  } catch {
    // Ignore navigation tree lookup errors.
  }
  try {
    add((findSP() as any)?.document);
  } catch {
    // Ignore findSP errors.
  }
  add(document);
  return docs;
}

function findFocusedAchievement(): FocusedAchievement | null {
  try {
    for (const doc of getActiveDocuments()) {
      const win: any = doc.defaultView;
      const active = doc.activeElement as HTMLElement | null;
      if (!active || !active.isConnected) continue;
      // Native Steam achievement rows are focusable elements with a table index.
      if (!active.hasAttribute("data-tableindex")) continue;
      const rect = active.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;

      let fiber: any = getReactInstance(active);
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
              if (match) appid = Number(match[1]);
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
  } catch (e) {
    console.error("Achievement Guide: could not read the focused achievement", e);
    return null;
  }
}

export function closeGuideOverlay() {
  const overlay = guideOverlay;
  guideOverlay = null;
  guideOverlayRefresh = null;
  guideModalOpen = false;
  if (!overlay) return;
  try {
    overlay.doc.defaultView?.clearInterval(overlay.timer);
  } catch {
    // Ignore timer cleanup errors.
  }
  try {
    overlay.el.remove();
  } catch {
    // Ignore DOM cleanup errors.
  }
}

function openGuideModal(info: FocusedAchievement) {
  if (guideModalOpen) return;
  try {
    const win: any = info.ownerWindow || (findSP() as any) || window;
    const doc: Document | undefined = win?.document;
    if (!doc?.body) return;
    closeGuideOverlay();
    guideModalOpen = true;

    const make = (tag: string) => doc.createElement(tag);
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
    subtitle.textContent = `${info.game}${
      info.hidden ? " - Hidden achievement" : info.description ? ` - ${info.description}` : ""
    }`;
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
    const askButton = make("button") as HTMLButtonElement;
    askButton.textContent = "Ask again";
    Object.assign(askButton.style, buttonStyle);
    const closeButton = make("button") as HTMLButtonElement;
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
      if (event.target === overlay) closeGuideOverlay();
    });
    closeButton.addEventListener("click", () => closeGuideOverlay());

    let seq = 0;
    const run = async (refresh: boolean) => {
      const current = ++seq;
      body.textContent = "Asking Gemini...";
      body.style.color = "";
      note.textContent = "";
      askButton.disabled = true;
      askButton.style.opacity = "0.5";
      try {
        const res = await askGuide(
          info.appid,
          info.id,
          info.game,
          info.name,
          info.hidden ? "" : info.description,
          refresh,
        );
        if (current !== seq || guideOverlay?.el !== overlay) return;
        if (res.ok) {
          body.textContent = res.answer || "Gemini returned an empty answer.";
          note.textContent = `AI answer - may be wrong.${res.model ? ` Model: ${res.model}.` : ""}${
            res.cached ? " From cache." : ""
          }`;
        } else {
          body.textContent = res.error || "Gemini did not answer.";
          body.style.color = "#ff9a9a";
        }
      } catch (e: any) {
        if (current !== seq || guideOverlay?.el !== overlay) return;
        body.textContent = e?.message || "Could not reach the plugin backend.";
        body.style.color = "#ff9a9a";
      } finally {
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
      if (!guideOverlay || guideOverlay.el !== overlay) return;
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
  } catch (e) {
    closeGuideOverlay();
    console.error("Achievement Guide: could not open the guide overlay", e);
  }
}

function handleSteamControllerInput(...args: any[]) {
  let button: number | undefined;
  let pressed = false;
  if (typeof args[1] === "number" && typeof args[2] === "boolean") {
    button = args[1];
    pressed = args[2];
  } else {
    const msg = Array.isArray(args[0]) ? args[0][0] : args[0];
    if (msg && typeof msg === "object") {
      button = msg.button ?? msg.gamepadButton ?? msg.eButton;
      const value = msg.pressed ?? msg.isButtonPressed ?? msg.bPressed;
      pressed = value === undefined ? true : Boolean(value);
    }
  }
  if (!pressed || button === undefined) return;
  if (guideModalOpen) {
    if (button === GAMEPAD_BUTTON_A || button === GAMEPAD_BUTTON_B) {
      closeGuideOverlay();
    } else if (button === GAMEPAD_BUTTON_X) {
      guideOverlayRefresh?.();
    } else if (button === GAMEPAD_BUTTON_DPAD_UP || button === GAMEPAD_BUTTON_DPAD_DOWN) {
      const body = guideOverlay?.body;
      if (body) body.scrollTop += button === GAMEPAD_BUTTON_DPAD_UP ? -90 : 90;
    }
    return;
  }
  if (button !== GAMEPAD_BUTTON_A) return;
  const now = Date.now();
  if (now - lastGuideTrigger < 350) return;
  const info = findFocusedAchievement();
  if (!info) return;
  lastGuideTrigger = now;
  openGuideModal(info);
}

export function registerSteamAchievementHook(): () => void {
  try {
    const input = (globalThis as any).SteamClient?.Input;
    const registration = input?.RegisterForControllerInputMessages?.(handleSteamControllerInput);
    if (registration?.unregister) {
      return () => registration.unregister();
    }
  } catch (e) {
    console.error("Achievement Guide: could not listen for controller input", e);
  }
  return () => {};
}

const hintElements = new Map<Document, HTMLElement>();

function docHasAchievementRows(doc: Document): boolean {
  try {
    const rows = doc.querySelectorAll("[data-tableindex]");
    const limit = Math.min(rows.length, 8);
    for (let i = 0; i < limit; i++) {
      const el = rows[i] as HTMLElement;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      let fiber: any = getReactInstance(el);
      let depth = 0;
      while (fiber && depth < 8) {
        const ach = fiber.memoizedProps?.achievement;
        if (ach && typeof ach === "object") return true;
        fiber = fiber.return;
        depth++;
      }
    }
  } catch {
    // Ignore DOM lookup errors.
  }
  return false;
}

function ensureHint(doc: Document): void {
  const existing = hintElements.get(doc);
  if (existing && doc.body?.contains(existing)) return;
  if (!doc.body) return;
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

function removeHint(doc: Document): void {
  const el = hintElements.get(doc);
  if (!el) return;
  try {
    el.remove();
  } catch {
    // Ignore DOM cleanup errors.
  }
  hintElements.delete(doc);
}

function updateAchievementHints(): void {
  const wanted = new Set<Document>();
  for (const doc of getActiveDocuments()) {
    if (docHasAchievementRows(doc)) {
      wanted.add(doc);
      ensureHint(doc);
    }
  }
  for (const doc of [...hintElements.keys()]) {
    if (!wanted.has(doc)) removeHint(doc);
  }
}

export function startAchievementHintWatcher(): () => void {
  updateAchievementHints();
  const timer = window.setInterval(updateAchievementHints, 1000);
  return () => {
    window.clearInterval(timer);
    for (const doc of [...hintElements.keys()]) removeHint(doc);
  };
}

export async function fetchAchievements(appid: number): Promise<SteamAchievement[]> {
  const apps = (globalThis as any).SteamClient?.Apps;
  if (!apps?.GetMyAchievementsForApp) {
    throw new Error("Steam's achievement API is not available.");
  }
  let response: any = await apps.GetMyAchievementsForApp(String(appid));
  if (typeof response === "string") {
    try {
      response = JSON.parse(response);
    } catch {
      throw new Error("Steam returned invalid achievement data.");
    }
  }
  const list = response?.data?.rgAchievements;
  if (!Array.isArray(list)) {
    throw new Error("Steam did not return an achievement list for this game.");
  }
  return list as SteamAchievement[];
}

export function Content() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [keyInput, setKeyInput] = useState("");
  const [modelInput, setModelInput] = useState("gemini-3.5-flash-lite");
  const [saveMsg, setSaveMsg] = useState("");

  const [game, setGame] = useState<RunningGame | null>(null);
  const [achievements, setAchievements] = useState<SteamAchievement[] | null>(null);
  const [achError, setAchError] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  const [answer, setAnswer] = useState<GuideResult | null>(null);
  const [asking, setAsking] = useState(false);
  const askSeq = useRef(0);

  useEffect(() => {
    getSettings()
      .then((s) => {
        setSettings(s);
        setModelInput(s.model);
      })
      .catch((e) => console.error("Achievement Guide: could not load settings", e));
  }, []);

  useEffect(() => {
    const update = () => {
      const running = getRunningGame();
      setGame((prev) =>
        prev?.appid === running?.appid && prev?.name === running?.name ? prev : running,
      );
    };
    update();
    const timer = window.setInterval(update, 4000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    setAchievements(null);
    setAchError("");
    setSelectedId(null);
    setQuery("");
    setAnswer(null);
    setAsking(false);
    askSeq.current += 1;
    if (!game) return;

    let cancelled = false;
    fetchAchievements(game.appid)
      .then((list) => {
        if (!cancelled) setAchievements(list);
      })
      .catch((e: any) => {
        if (cancelled) return;
        setAchError(e?.message || "Could not load achievements.");
        setAchievements([]);
      });
    return () => {
      cancelled = true;
    };
  }, [game?.appid]);

  const sorted = useMemo(() => {
    const list = achievements ?? [];
    const locked = list.filter((a) => !isUnlocked(a));
    const unlocked = list.filter(isUnlocked);
    return [...locked, ...unlocked];
  }, [achievements]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sorted;
    return sorted.filter((a) => `${a.strName} ${a.strDescription ?? ""}`.toLowerCase().includes(q));
  }, [sorted, query]);

  const visible = filtered.slice(0, 60);
  const selected = useMemo(
    () => sorted.find((a) => a.strID === selectedId) ?? null,
    [sorted, selectedId],
  );
  const unlockedCount = useMemo(
    () => (achievements ?? []).filter(isUnlocked).length,
    [achievements],
  );

  const openGuide = (a: SteamAchievement) => {
    setSelectedId(a.strID);
    setAnswer(null);
    askSeq.current += 1;
    void ask(a, false);
  };

  const ask = async (a: SteamAchievement, refresh: boolean) => {
    if (!game) return;
    const seq = ++askSeq.current;
    setAsking(true);
    setAnswer(null);
    try {
      const res = await askGuide(
        game.appid,
        a.strID,
        game.name,
        a.strName,
        a.bHidden ? "" : a.strDescription || "",
        refresh,
      );
      if (seq === askSeq.current) setAnswer(res);
    } catch (e: any) {
      if (seq === askSeq.current) {
        setAnswer({ ok: false, error: e?.message || "Could not reach the plugin backend." });
      }
    } finally {
      if (seq === askSeq.current) setAsking(false);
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
    } catch (e: any) {
      setSaveMsg(e?.message || "Could not save settings.");
    }
  };

  return (
    <>
      <PanelSection title="Achievement Guide">
        <PanelSectionRow>
          {game ? (
            <div style={{ width: "100%" }}>
              <div style={{ fontWeight: 600 }}>{game.name}</div>
              <div style={{ fontSize: "0.85em", opacity: 0.75 }}>
                {achievements
                  ? `${unlockedCount} of ${achievements.length} unlocked`
                  : "Loading achievements..."}
              </div>
            </div>
          ) : (
            <div style={{ opacity: 0.8 }}>Start a game to see its achievements.</div>
          )}
        </PanelSectionRow>
      </PanelSection>

      {game && (
        <PanelSection title="Achievements">
          {achError ? (
            <PanelSectionRow>
              <div style={{ width: "100%", color: "#ff9a9a" }}>{achError}</div>
            </PanelSectionRow>
          ) : achievements === null ? (
            <PanelSectionRow>
              <div style={{ opacity: 0.8 }}>Loading achievements...</div>
            </PanelSectionRow>
          ) : achievements.length === 0 ? (
            <PanelSectionRow>
              <div style={{ opacity: 0.8 }}>
                This game has no achievements, or Steam has not loaded them yet.
              </div>
            </PanelSectionRow>
          ) : (
            <>
              <PanelSectionRow>
                <TextField
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search achievements"
                  bShowClearAction
                />
              </PanelSectionRow>
              {visible.map((a, index) => {
                const unlocked = isUnlocked(a);
                const firstUnlocked = unlocked && (index === 0 || !isUnlocked(visible[index - 1]));
                return (
                  <Fragment key={a.strID}>
                    {firstUnlocked && (
                      <PanelSectionRow>
                        <div style={{ width: "100%", fontSize: "0.8em", opacity: 0.65, textTransform: "uppercase" }}>
                          Unlocked
                        </div>
                      </PanelSectionRow>
                    )}
                    <PanelSectionRow>
                      <ButtonItem layout="below" onClick={() => openGuide(a)}>
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                          <span>{a.strName}</span>
                          <span style={{ opacity: 0.65 }}>
                            {unlocked ? "Unlocked" : a.bHidden ? "Hidden" : ""}
                          </span>
                        </div>
                      </ButtonItem>
                    </PanelSectionRow>
                  </Fragment>
                );
              })}
              {filtered.length > visible.length && (
                <PanelSectionRow>
                  <div style={{ opacity: 0.7, fontSize: "0.85em" }}>
                    Showing 60 of {filtered.length}. Type in the search box to find more.
                  </div>
                </PanelSectionRow>
              )}
            </>
          )}
        </PanelSection>
      )}

      {selected && (
        <PanelSection title="Selected achievement">
          <PanelSectionRow>
            <div style={{ width: "100%" }}>
              <div style={{ fontWeight: 600 }}>{selected.strName}</div>
              <div style={{ fontSize: "0.85em", opacity: 0.75, marginTop: 2 }}>
                {isUnlocked(selected) ? "Unlocked" : "Locked"}
                {typeof selected.flAchieved === "number" && selected.flAchieved > 0
                  ? ` - ${selected.flAchieved.toFixed(1)}% of players have this`
                  : ""}
                {selected.bHidden ? " - Hidden" : ""}
              </div>
              <div style={{ marginTop: 6, whiteSpace: "pre-wrap", lineHeight: 1.3 }}>
                {selected.bHidden
                  ? "Hidden achievement. Steam hides the description until you unlock it."
                  : selected.strDescription || "Steam has no description for this achievement."}
              </div>
            </div>
          </PanelSectionRow>
          {!answer && !asking && (
            <PanelSectionRow>
              <ButtonItem
                layout="below"
                icon={<FaLightbulb />}
                onClick={() => ask(selected, false)}
              >
                How to get it
              </ButtonItem>
            </PanelSectionRow>
          )}
        </PanelSection>
      )}

      {(asking || answer) && (
        <PanelSection title="Gemini answer">
          {asking && (
            <PanelSectionRow>
              <div style={{ opacity: 0.85 }}>Asking Gemini...</div>
            </PanelSectionRow>
          )}
          {answer && !asking && (
            <>
              <PanelSectionRow>
                {answer.ok ? (
                  <div style={{ width: "100%" }}>
                    <div style={{ whiteSpace: "pre-wrap", lineHeight: 1.35 }}>{answer.answer}</div>
                    <div style={{ marginTop: 6, fontSize: "0.8em", opacity: 0.65 }}>
                      {`AI answer - may be wrong.${answer.model ? ` Model: ${answer.model}.` : ""}${
                        answer.cached ? " From cache." : ""
                      }`}
                    </div>
                  </div>
                ) : (
                  <div style={{ width: "100%", color: "#ff9a9a" }}>
                    {answer.error || "Gemini did not answer."}
                  </div>
                )}
              </PanelSectionRow>
              {selected && (
                <PanelSectionRow>
                  <ButtonItem
                    layout="below"
                    icon={<FaSync />}
                    disabled={asking}
                    onClick={() => ask(selected, true)}
                  >
                    {answer.ok ? "Ask again" : "Try again"}
                  </ButtonItem>
                </PanelSectionRow>
              )}
            </>
          )}
        </PanelSection>
      )}

      <PanelSection title="Settings">
        <PanelSectionRow>
          <div style={{ width: "100%", fontSize: "0.9em", opacity: 0.85 }}>
            {settings?.has_key ? "Gemini API key: set" : "Gemini API key: not set"}
          </div>
        </PanelSectionRow>
        <PanelSectionRow>
          <TextField
            label="Gemini API key"
            bIsPassword
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            placeholder={settings?.has_key ? "Enter a new key to replace the saved one" : "Paste your Gemini API key"}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <TextField
            label="Model"
            value={modelInput}
            onChange={(e) => setModelInput(e.target.value)}
            placeholder="gemini-3.5-flash-lite"
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem layout="below" onClick={save}>
            {saveMsg || "Save settings"}
          </ButtonItem>
        </PanelSectionRow>
      </PanelSection>
    </>
  );
}

export { getRunningGame };
