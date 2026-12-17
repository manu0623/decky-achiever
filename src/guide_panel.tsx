import { TextField } from "@decky/ui";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { FaLightbulb, FaSync, FaTrophy } from "react-icons/fa";
import {
  askGuide,
  fetchAchievements,
  getRunningGame,
  getSettings,
  isUnlocked,
  saveSettings,
  type GuideResult,
  type RunningGame,
  type Settings,
  type SteamAchievement,
} from "./guide";
import { Pressable } from "./ui";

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
    <div className="dc-tab-body">
      <div className="dc-hero">
        <div className="dc-eyebrow">Achievement Guide</div>
        {game ? (
          <>
            <h2 className="dc-hero-title">{game.name}</h2>
            <div className="dc-hero-meta">
              {achievements
                ? `${unlockedCount} of ${achievements.length} achievements unlocked`
                : "Loading achievements..."}
            </div>
          </>
        ) : (
          <>
            <h2 className="dc-hero-title">No game running</h2>
            <div className="dc-hero-meta">
              Start a game to see its achievements and ask how to unlock them.
            </div>
          </>
        )}
      </div>

      {game ? (
        <div className="dc-card">
          <div className="dc-section-title">Achievements</div>
          {achError ? (
            <div className="dc-error-box">{achError}</div>
          ) : achievements === null ? (
            <div className="dc-note">Loading achievements...</div>
          ) : achievements.length === 0 ? (
            <div className="dc-note">
              This game has no achievements, or Steam has not loaded them yet.
            </div>
          ) : (
            <>
              <div className="dc-field-wrap">
                <TextField
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search achievements"
                  bShowClearAction
                />
              </div>
              {visible.map((a, index) => {
                const unlocked = isUnlocked(a);
                const firstUnlocked = unlocked && (index === 0 || !isUnlocked(visible[index - 1]));
                return (
                  <Fragment key={a.strID}>
                    {firstUnlocked ? (
                      <div className="dc-section-title" style={{ marginTop: 4 }}>
                        Unlocked
                      </div>
                    ) : null}
                    <Pressable
                      className={`dc-row${selectedId === a.strID ? " dc-row-selected" : ""}`}
                      role="button"
                      ariaLabel={`${a.strName}, ${unlocked ? "unlocked" : a.bHidden ? "hidden" : "locked"}`}
                      onPress={() => openGuide(a)}
                    >
                      <div className={`dc-cover${unlocked ? "" : " dc-cover-locked"}`}>
                        <FaTrophy />
                      </div>
                      <div className="dc-row-mid">
                        <div className="dc-row-title">{a.strName}</div>
                        <div className="dc-row-meta">
                          {unlocked
                            ? "Unlocked"
                            : a.bHidden
                              ? "Hidden achievement"
                              : a.strDescription || "No description"}
                        </div>
                      </div>
                      <div
                        className={`dc-row-chip ${
                          unlocked ? "dc-chip-success" : a.bHidden ? "dc-chip-neutral" : "dc-chip-primary"
                        }`}
                      >
                        {unlocked ? "Unlocked" : a.bHidden ? "Hidden" : "Locked"}
                      </div>
                    </Pressable>
                  </Fragment>
                );
              })}
              {filtered.length > visible.length ? (
                <div className="dc-note">
                  Showing 60 of {filtered.length}. Type in the search box to find more.
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {selected ? (
        <div className="dc-card">
          <div className="dc-section-title">Selected achievement</div>
          <div className="dc-row-title" style={{ fontSize: 14.5, whiteSpace: "normal" }}>
            {selected.strName}
          </div>
          <div className="dc-note">
            {isUnlocked(selected) ? "Unlocked" : "Locked"}
            {typeof selected.flAchieved === "number" && selected.flAchieved > 0
              ? ` · ${selected.flAchieved.toFixed(1)}% of players have this`
              : ""}
            {selected.bHidden ? " · Hidden" : ""}
          </div>
          <div className="dc-answer">
            {selected.bHidden
              ? "Hidden achievement. Steam hides the description until you unlock it."
              : selected.strDescription || "Steam has no description for this achievement."}
          </div>
          {!answer && !asking ? (
            <Pressable
              className="dc-btn-primary"
              role="button"
              onPress={() => void ask(selected, false)}
            >
              <FaLightbulb />
              How to get it
            </Pressable>
          ) : null}
        </div>
      ) : null}

      {asking || answer ? (
        <div className="dc-card">
          <div className="dc-section-title">Gemini answer</div>
          {asking ? <div className="dc-note">Asking Gemini...</div> : null}
          {answer && !asking ? (
            <>
              {answer.ok ? (
                <>
                  <div className="dc-answer">{answer.answer}</div>
                  <div className="dc-note">
                    {`AI answer - may be wrong.${answer.model ? ` Model: ${answer.model}.` : ""}${
                      answer.cached ? " From cache." : ""
                    }`}
                  </div>
                </>
              ) : (
                <div className="dc-error-box">{answer.error || "Gemini did not answer."}</div>
              )}
              {selected ? (
                <Pressable
                  className="dc-btn-ghost"
                  role="button"
                  disabled={asking}
                  onPress={() => void ask(selected, true)}
                >
                  <FaSync />
                  {answer.ok ? "Ask again" : "Try again"}
                </Pressable>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}

      <div className="dc-card">
        <div className="dc-section-title">Gemini settings</div>
        <div className="dc-note">
          {settings?.has_key
            ? "Gemini API key: set. Enter a key only to replace it."
            : "Gemini API key: not set. Add one to ask about achievements."}
        </div>
        <div className="dc-field-wrap">
          <TextField
            label="Gemini API key"
            bIsPassword
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            placeholder={
              settings?.has_key
                ? "Enter a new key to replace the saved one"
                : "Paste your Gemini API key"
            }
          />
        </div>
        <div className="dc-field-wrap">
          <TextField
            label="Model"
            value={modelInput}
            onChange={(e) => setModelInput(e.target.value)}
            placeholder="gemini-3.5-flash-lite"
          />
        </div>
        <Pressable className="dc-btn-primary" role="button" onPress={() => void save()}>
          {saveMsg || "Save settings"}
        </Pressable>
      </div>
    </div>
  );
}
