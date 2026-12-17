import { definePlugin, routerHook } from "@decky/api";
import { staticClasses } from "@decky/ui";
import { useState } from "react";
import { CompletedRibbonController } from "./controller";
import { Content as BacklogContent, startSteamWatcher } from "./backlog";
import { closeGuideOverlay, registerSteamAchievementHook, startAchievementHintWatcher } from "./guide";
import { Content as GuideContent } from "./guide_panel";
import { Content as ChecklistContent, FullPage as ChecklistFullPage } from "./checklist";
import { disableMenuRow, enableMenuRow, refreshMenuAppids } from "./menuRow";
import { FocusRow, Pressable, SHARED_CSS } from "./ui";

type TabId = "backlog" | "guide" | "checklist";

const RIBBON_STORAGE_KEY = "deck-companion.ribbon.v1";

function readRibbonEnabled(): boolean {
  try {
    const raw = localStorage.getItem(RIBBON_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { enabled?: unknown };
      if (typeof parsed?.enabled === "boolean") return parsed.enabled;
    }
  } catch {
    /* default to enabled */
  }
  return true;
}

function writeRibbonEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(RIBBON_STORAGE_KEY, JSON.stringify({ enabled }));
  } catch {
    /* ignore storage errors */
  }
}

let controller: CompletedRibbonController | undefined;

const TABS: { id: TabId; label: string; description: string }[] = [
  {
    id: "backlog",
    label: "Backlog",
    description:
      "Tracks your games and progress. Writes Markdown or CSV to Documents/Deck Companion. Has the Completed ribbon switch for the library grid.",
  },
  {
    id: "guide",
    label: "Guide",
    description:
      "Shows achievements of the running game. Pick one to ask Gemini how to unlock it. Also shows a small hint when an achievement unlocks.",
  },
  {
    id: "checklist",
    label: "Checklist",
    description:
      "Shows completion lists for any game with a list from github.com/manu0623/decky-achiever. Games with a save reader show live progress. Others use Steam achievements and ✎ manual ticks.",
  },
];

function Shell() {
  const [tab, setTab] = useState<TabId>("backlog");
  const [showDesc, setShowDesc] = useState(false);
  const [ribbonEnabled, setRibbonEnabled] = useState<boolean>(() => readRibbonEnabled());
  const current = TABS.find((item) => item.id === tab) ?? TABS[0];

  const toggleRibbon = () => {
    const next = !ribbonEnabled;
    setRibbonEnabled(next);
    writeRibbonEnabled(next);
    controller?.setEnabled(next);
  };

  return (
    <div className="dc-shell">
      <style>{SHARED_CSS}</style>
      <FocusRow className="dc-tabs">
        {TABS.map((item) => (
          <Pressable
            key={item.id}
            className={`dc-tab${tab === item.id ? " dc-tab-active" : ""}`}
            role="tab"
            ariaChecked={tab === item.id}
            ariaLabel={item.label}
            preferredFocus={tab === item.id}
            onPress={() => {
              setTab(item.id);
              setShowDesc(false);
            }}
          >
            {item.label}
          </Pressable>
        ))}
        <Pressable
          className={`dc-info-btn${showDesc ? " dc-info-btn-active" : ""}`}
          role="button"
          ariaLabel={showDesc ? "Hide tab help" : "Show tab help"}
          onPress={() => setShowDesc((value) => !value)}
        >
          i
        </Pressable>
      </FocusRow>
      {showDesc ? (
        <div className="dc-desc">
          <p className="dc-desc-text">{current.description}</p>
        </div>
      ) : null}
      {tab === "backlog" ? (
        <BacklogContent ribbonEnabled={ribbonEnabled} onToggleRibbon={toggleRibbon} />
      ) : null}
      {tab === "guide" ? <GuideContent /> : null}
      {tab === "checklist" ? <ChecklistContent /> : null}
    </div>
  );
}

const CompanionIcon = (
  <svg
    width="24"
    height="24"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z" />
    <path d="m9 9 2 2 4-4" />
  </svg>
);

export default definePlugin(() => {
  startSteamWatcher();
  controller = new CompletedRibbonController(readRibbonEnabled());
  controller.start();
  const unregisterSteamHook = registerSteamAchievementHook();
  const stopHintWatcher = startAchievementHintWatcher();
  routerHook.addRoute("/checklist", ChecklistFullPage, { exact: true });
  refreshMenuAppids();
  const refreshMenuTimer = setInterval(refreshMenuAppids, 5 * 60 * 1000);
  enableMenuRow();

  return {
    name: "Achiever",
    icon: CompanionIcon,
    titleView: <div className={staticClasses.Title}>Achiever</div>,
    content: <Shell />,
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
