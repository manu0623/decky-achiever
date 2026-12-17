import { callable } from "@decky/api";
import { Focusable, TextField } from "@decky/ui";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { FocusRow, focusIntoView } from "./ui";

type StatusId = "playing" | "not_played" | "backlog" | "on_hold" | "completed" | "dropped";
type SourceId = "steam" | "shortcut" | "rom";
type FormatId = "markdown" | "csv";

type BacklogGame = {
  appid: number;
  name: string;
  source: SourceId;
  kind: string;
  app_type: number;
  installed: boolean;
  playtime_minutes: number;
  last_played: number;
  size_bytes: number;
  library_label: string;
  tags: string[];
  status: StatusId;
  status_auto: boolean;
  auto_status: StatusId;
};

type Summary = {
  all_games_total: number;
  steam_total: number;
  shortcuts_total: number;
  roms_total: number;
  installed: number;
  status_counts: Record<StatusId, number>;
  manual_total: number;
};

type PreviewInfo = {
  format: FormatId;
  path: string;
  markdown_path: string;
  csv_path: string;
  export_dir: string;
  exported_at: string;
  text?: string;
};

type StateData = {
  scanned_at: string | null;
  last_synced_at: string | null;
  account: { userdata_id: string | null; account_name: string | null; shortcuts_path: string | null };
  summary: Summary;
  games: BacklogGame[];
  roms: BacklogGame[];
  preview: PreviewInfo;
};

type SteamOverview = {
  appid: number;
  name: string;
  app_type: number;
  canonical: number;
  playtime: number;
  last_played: number;
  shortcut: boolean;
  size: number;
};

type ApiRes<T> = { ok: boolean; data?: T; error?: string };
type SyncResult = { changed: boolean; summary: Summary; synced_at: string | null };

const getState = callable<[string, boolean], ApiRes<StateData>>("get_state");
const syncSteamApps = callable<[SteamOverview[], number[]], ApiRes<SyncResult>>("sync_steam_apps");
const setStatusCall = callable<[number, string], ApiRes<StateData>>("set_status");
const getExportCall = callable<[string], ApiRes<PreviewInfo>>("get_export");
const exportNowCall = callable<[string], ApiRes<PreviewInfo>>("export_now");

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
} as const;

const COVER_PALETTES: [string, string][] = [
  ["#7c2d12", "#db2777"],
  ["#164e63", "#0f766e"],
  ["#1e3a8a", "#b91c1c"],
  ["#4c1d95", "#0369a1"],
];
const NONSTEAM_PALETTE: [string, string] = ["#7c2d12", "#b45309"];
const ROM_PALETTE: [string, string] = ["#312e81", "#1e293b"];

type ChipTone = "primary" | "warning" | "success" | "nonsteam" | "neutral" | "accent";

const CHIP_STYLES: Record<ChipTone, CSSProperties> = {
  primary: { background: C.primaryBg, color: C.primary },
  warning: { background: C.warningBg, color: C.warning },
  success: { background: C.successBg, color: C.success },
  nonsteam: { background: C.nonsteamBg, color: C.nonsteam },
  neutral: { background: C.surfaceRaised, color: C.muted },
  accent: { background: C.accentBg, color: C.accent },
};

const STATUSES: { id: StatusId; label: string; tone: ChipTone }[] = [
  { id: "not_played", label: "Not played", tone: "warning" },
  { id: "playing", label: "Playing", tone: "primary" },
  { id: "completed", label: "Completed", tone: "success" },
  { id: "backlog", label: "Backlog", tone: "accent" },
  { id: "on_hold", label: "On hold", tone: "warning" },
  { id: "dropped", label: "Dropped", tone: "neutral" },
];

const STATUS_META: Record<StatusId, { label: string; tone: ChipTone }> = STATUSES.reduce(
  (acc, item) => {
    acc[item.id] = { label: item.label, tone: item.tone };
    return acc;
  },
  {} as Record<StatusId, { label: string; tone: ChipTone }>,
);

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

function formatSize(bytes: number): string {
  if (!bytes) return "";
  const gb = bytes / 1_000_000_000;
  return gb >= 1 ? `${gb.toFixed(1)} GB` : `${Math.round(bytes / 1_000_000)} MB`;
}

function formatPlaytime(minutes: number): string {
  if (!minutes) return "Not played yet";
  const hours = minutes / 60;
  return hours >= 1 ? `${hours.toFixed(1)}h played` : `${minutes}m played`;
}

function formatDate(timestamp: number): string {
  if (!timestamp) return "Never";
  const date = new Date(timestamp * 1000);
  if (Number.isNaN(date.getTime())) return "Never";
  return date.toLocaleDateString([], { year: "numeric", month: "short", day: "numeric" });
}

function initials(name: string): string {
  const words = name.replace(/[^A-Za-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  if (words.length >= 2) return words.slice(0, 3).map((w) => w[0]).join("").toUpperCase();
  const compact = name.replace(/[^A-Za-z0-9]/g, "");
  return (compact.slice(0, 2) || "?").toUpperCase();
}

function paletteFor(game: BacklogGame): [string, string] {
  if (game.source === "shortcut") return NONSTEAM_PALETTE;
  if (game.source === "rom") return ROM_PALETTE;
  return COVER_PALETTES[Math.abs(game.appid) % COVER_PALETTES.length];
}

function gameMeta(game: BacklogGame): string {
  const parts: string[] = [];
  if (game.source === "steam") {
    const kind = game.kind && game.kind !== "Game" ? `Steam · ${game.kind}` : "Steam";
    parts.push(kind);
    if (game.installed) parts.push("installed");
  } else if (game.source === "shortcut") {
    parts.push(game.kind || "Shortcut");
  } else {
    parts.push("ROM · romm-tender");
  }
  parts.push(game.playtime_minutes > 0 ? formatPlaytime(game.playtime_minutes) : "Not played yet");
  return parts.join(" · ");
}

function Icon({ name, size = 18, color = "currentColor" }: { name: "refresh" | "sparkles" | "layers" | "download" | "search"; size?: number; color?: string }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: color,
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  if (name === "refresh") {
    return (
      <svg {...common}>
        <path d="M21 12a9 9 0 1 1-2.64-6.36" />
        <polyline points="21 3 21 9 15 9" />
      </svg>
    );
  }
  if (name === "search") {
    return (
      <svg {...common}>
        <circle cx="11" cy="11" r="7" />
        <line x1="21" y1="21" x2="16.65" y2="16.65" />
      </svg>
    );
  }
  if (name === "layers") {
    return (
      <svg {...common}>
        <path d="M12 2 2 7l10 5 10-5-10-5z" />
        <path d="m2 17 10 5 10-5" />
        <path d="m2 12 10 5 10-5" />
      </svg>
    );
  }
  if (name === "download") {
    return (
      <svg {...common}>
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <polyline points="7 10 12 15 17 10" />
        <line x1="12" y1="15" x2="12" y2="3" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3z" />
      <path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z" />
    </svg>
  );
}

type PressableProps = {
  onPress: () => void;
  style?: CSSProperties;
  className?: string;
  role?: string;
  ariaChecked?: boolean;
  ariaLabel?: string;
  children: ReactNode;
};

function Pressable({ onPress, style, className, role, ariaChecked, ariaLabel, children }: PressableProps) {
  const lastPress = useRef(0);
  const fire = () => {
    const now = Date.now();
    if (now - lastPress.current < 150) return;
    lastPress.current = now;
    onPress();
  };
  return (
    <Focusable
      onActivate={fire}
      onClick={fire}
      onGamepadFocus={focusIntoView}
      onFocus={focusIntoView}
      focusClassName="bt-focus"
      style={style}
      className={className}
      role={role}
      aria-checked={ariaChecked}
      aria-label={ariaLabel}
    >
      {children}
    </Focusable>
  );
}

function GameRow({ game, onPress }: { game: BacklogGame; onPress: () => void }) {
  const label = initials(game.name);
  const cover = paletteFor(game);
  const status = STATUS_META[game.status];
  return (
    <Pressable onPress={onPress} className="bt-row" role="button" ariaLabel={`${game.name}, ${status.label}`}>
      <div
        className="bt-cover"
        style={{ background: `linear-gradient(140deg, ${cover[0]} 0%, ${cover[1]} 100%)`, fontSize: label.length > 2 ? 11 : 14 }}
      >
        {label}
      </div>
      <div className="bt-row-mid">
        <div className="bt-row-title">{game.name}</div>
        <div className="bt-row-meta">{gameMeta(game)}</div>
      </div>
      <div className="bt-row-chip" style={CHIP_STYLES[status.tone]}>
        {status.label}
      </div>
    </Pressable>
  );
}

/* ------------------------------------------------------------------ */
/* Steam client snapshot (complete "All games" list)                   */
/* ------------------------------------------------------------------ */

let lastSnapshotSig = "";
let watcherStarted = false;
const syncListeners = new Set<() => void>();

function subscribeSync(listener: () => void): () => void {
  syncListeners.add(listener);
  return () => {
    syncListeners.delete(listener);
  };
}

function collectSteamSnapshot(): { apps: SteamOverview[]; installedIds: number[] } | null {
  try {
    const w = window as any;
    const cs = w.collectionStore;
    const appStore = w.appStore;
    if (!cs || !appStore || typeof appStore.GetAppOverviewByAppID !== "function") return null;
    const rawIds = cs.allAppsCollection && cs.allAppsCollection.m_rgApps;
    if (!rawIds) return null;
    const ids = Array.from(rawIds as ArrayLike<any>);
    if (!ids.length) return null;
    const apps: SteamOverview[] = [];
    for (const rawId of ids) {
      try {
        const overview = appStore.GetAppOverviewByAppID(rawId);
        if (!overview) continue;
        let shortcut = false;
        try {
          shortcut = typeof overview.BIsShortcut === "function" ? !!overview.BIsShortcut() : !!overview.shortcut;
        } catch {
          shortcut = false;
        }
        const appid = Number(overview.appid ?? rawId);
        if (!Number.isFinite(appid) || appid <= 0) continue;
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
      } catch {
        // Skip one broken overview and keep the rest of the list.
      }
    }
    let installedIds: number[] = [];
    try {
      const localRg = cs.localGamesCollection && cs.localGamesCollection.m_rgApps;
      if (localRg) {
        installedIds = Array.from(localRg as ArrayLike<any>)
          .map((value) => Number(value))
          .filter((value) => Number.isFinite(value) && value > 0);
      }
    } catch {
      installedIds = [];
    }
    return apps.length ? { apps, installedIds } : null;
  } catch {
    return null;
  }
}

function snapshotSignature(snap: { apps: SteamOverview[]; installedIds: number[] }): string {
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

async function pushSteamSnapshot(force = false): Promise<boolean> {
  const snap = collectSteamSnapshot();
  if (!snap) return false;
  const sig = snapshotSignature(snap);
  if (!force && sig === lastSnapshotSig) return false;
  try {
    const res = await syncSteamApps(snap.apps, snap.installedIds);
    if (!res.ok) return false;
    lastSnapshotSig = sig;
    if (res.data?.changed || force) {
      syncListeners.forEach((listener) => {
        try {
          listener();
        } catch {
          // Keep other listeners running.
        }
      });
    }
    return true;
  } catch {
    return false;
  }
}

function startSteamWatcher() {
  if (watcherStarted) return;
  watcherStarted = true;
  void pushSteamSnapshot(true);
  const timer = setInterval(() => {
    void pushSteamSnapshot(false);
  }, 12000);
  try {
    const w = window as any;
    if (w.__backlogTrackerWatcher) clearInterval(w.__backlogTrackerWatcher);
    w.__backlogTrackerWatcher = timer;
  } catch {
    // Window helper is optional.
  }
}

/* ------------------------------------------------------------------ */
/* UI                                                                  */
/* ------------------------------------------------------------------ */

type FilterId = "all" | StatusId | "shortcut";

export function Content({
  ribbonEnabled = true,
  onToggleRibbon,
}: {
  ribbonEnabled?: boolean;
  onToggleRibbon?: () => void;
} = {}) {
  const [data, setData] = useState<StateData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<"library" | "export">("library");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [format, setFormat] = useState<FormatId>("markdown");
  const [preview, setPreview] = useState<PreviewInfo | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showRoms, setShowRoms] = useState(false);
  const [filter, setFilter] = useState<FilterId>("all");
  const [expanded, setExpanded] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");

  const viewRef = useRef(view);
  const formatRef = useRef(format);
  const loadingRef = useRef(loading);
  viewRef.current = view;
  formatRef.current = format;
  loadingRef.current = loading;

  const refresh = async (silent = false, previewWanted = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await getState(formatRef.current, previewWanted);
      if (res.ok && res.data) {
        setData(res.data);
        if (previewWanted && res.data.preview.text !== undefined) {
          setPreview(res.data.preview);
        }
      } else if (!silent) {
        setError(res.error ?? "Scan failed");
      }
    } catch (err) {
      if (!silent) setError(String(err));
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const loadPreview = async (fmt: FormatId) => {
    setPreviewLoading(true);
    try {
      const res = await getExportCall(fmt);
      if (res.ok && res.data) setPreview(res.data);
    } catch {
      // Keep the previous preview if the file cannot be read.
    } finally {
      setPreviewLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      await pushSteamSnapshot(true);
      if (active) await refresh(false, false);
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

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2400);
    return () => clearTimeout(timer);
  }, [toast]);

  const openExport = () => {
    setSelectedId(null);
    setView("export");
    void loadPreview(format);
  };

  const switchFormat = (fmt: FormatId) => {
    setFormat(fmt);
    formatRef.current = fmt;
    void loadPreview(fmt);
  };

  const doExportNow = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await exportNowCall(format);
      if (res.ok && res.data) {
        setPreview(res.data);
        setToast(`Saved ${res.data.path}`);
      } else {
        setToast(res.error ?? "Export failed");
      }
    } catch (err) {
      setToast(String(err));
    } finally {
      setBusy(false);
    }
  };

  const changeStatus = async (appid: number, status: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await setStatusCall(appid, status);
      if (res.ok && res.data) {
        setData(res.data);
        setToast("Status saved");
      } else {
        setToast(res.error ?? "Could not save status");
      }
    } catch (err) {
      setToast(String(err));
    } finally {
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
    if (searchOpen) setQuery("");
    setSearchOpen((value) => !value);
  };

  const header = (subtitle: string) => (
    <div className="bt-header">
      <div>
        <h2 className="bt-title">Backlog</h2>
        <div className="bt-sub">{subtitle}</div>
      </div>
      <div className="bt-header-actions">
        {view === "library" && selectedId == null ? (
          <Pressable
            onPress={toggleSearch}
            className={`bt-btn-search${searchOpen ? " bt-btn-search-active" : ""}`}
            ariaLabel={searchOpen ? "Close search" : "Search games"}
            role="button"
          >
            <Icon name="search" size={14} color={searchOpen ? C.onPrimary : C.textSoft} />
            Search
          </Pressable>
        ) : null}
        <Pressable onPress={() => void rescan()} className="bt-round-btn" ariaLabel="Rescan library" role="button">
          <span className={loading || busy ? "bt-spin" : undefined} style={{ display: "flex" }}>
            <Icon name="refresh" size={18} color={C.text} />
          </span>
        </Pressable>
      </div>
    </div>
  );

  if (loading && !data) {
    return (
      <div className="bt-root">
        <style>{CSS}</style>
        {header("Reading Steam's game list…")}
        <div className="bt-state-card">
          <p className="bt-state-text">Syncing the complete All games list from Steam…</p>
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bt-root">
        <style>{CSS}</style>
        {header("Could not read the library")}
        <div className="bt-state-card">
          <p className="bt-state-text">Could not load: {error}</p>
          <Pressable onPress={() => void rescan()} className="bt-btn-primary" role="button">
            <Icon name="refresh" size={16} color={C.onPrimary} />
            Try again
          </Pressable>
        </div>
      </div>
    );
  }

  if (!data || !s) return null;

  const selected = selectedId == null ? null : [...data.games, ...data.roms].find((g) => g.appid === selectedId) ?? null;
  if (selected) {
    const cover = paletteFor(selected);
    const label = initials(selected.name);
    const status = STATUS_META[selected.status];
    const detailRows: { key: string; value: string }[] = [
      { key: "Status source", value: selected.status_auto ? "Automatic" : "Manual" },
      { key: "Playtime", value: formatPlaytime(selected.playtime_minutes) },
      { key: "Last played", value: formatDate(selected.last_played) },
      {
        key: "Source",
        value: selected.source === "steam" ? `Steam · ${selected.kind}` : selected.kind,
      },
      { key: "Installed", value: selected.installed ? "Yes" : "No" },
    ];
    const size = formatSize(selected.size_bytes);
    if (size) detailRows.push({ key: "Size", value: size });
    if (selected.library_label) detailRows.push({ key: "Library", value: selected.library_label });
    if (selected.tags.length) detailRows.push({ key: "Tags", value: selected.tags.join(", ") });
    detailRows.push({ key: "App ID", value: String(selected.appid) });

    return (
      <div className="bt-root">
        <style>{CSS}</style>
        {header("Game details")}
        {toast ? <div className="bt-toast">{toast}</div> : null}
        <div className="bt-detail">
          <Pressable onPress={() => setSelectedId(null)} className="bt-back" role="button" ariaLabel="Back to library">
            ‹ Library
          </Pressable>
          <div className="bt-detail-head">
            <div
              className="bt-detail-cover"
              style={{ background: `linear-gradient(140deg, ${cover[0]} 0%, ${cover[1]} 100%)` }}
            >
              {label}
            </div>
            <div className="bt-detail-mid">
              <h3 className="bt-detail-title">{selected.name}</h3>
              <div className="bt-status-current" style={CHIP_STYLES[status.tone]}>
                {status.label} · {selected.status_auto ? "Auto" : "Manual"}
              </div>
            </div>
          </div>

          <div className="bt-card">
            <div className="bt-section-title" style={{ marginLeft: 0 }}>Change status</div>
            <div className="bt-status-grid">
              {STATUSES.map((item) => (
                <Pressable
                  key={item.id}
                  onPress={() => void changeStatus(selected.appid, item.id)}
                  className={`bt-status-btn${selected.status === item.id && !selected.status_auto ? " bt-status-btn-active" : ""}`}
                  role="button"
                  ariaLabel={`Set status ${item.label}`}
                >
                  {item.label}
                </Pressable>
              ))}
            </div>
            {!selected.status_auto ? (
              <Pressable
                onPress={() => void changeStatus(selected.appid, "auto")}
                className="bt-btn-ghost"
                role="button"
                ariaLabel="Use automatic status"
              >
                Use automatic status
              </Pressable>
            ) : null}
            <div className="bt-sub" style={{ marginTop: 0 }}>
              Automatic status: {STATUS_META[selected.auto_status].label}. Manual choices stay fixed until you change them.
            </div>
          </div>

          <div className="bt-card">
            <div className="bt-section-title" style={{ marginLeft: 0 }}>Details</div>
            {detailRows.map((row) => (
              <div className="bt-kv" key={row.key}>
                <span className="bt-kv-key">{row.key}</span>
                <span className="bt-kv-val">{row.value}</span>
              </div>
            ))}
          </div>

          <div className="bt-sub" style={{ marginTop: 0 }}>
            Changes save automatically and update {data.preview.markdown_path} and {data.preview.csv_path}.
          </div>
        </div>
      </div>
    );
  }

  const tabs = (
    <FocusRow className="bt-tabs">
      <Pressable
        onPress={() => setView("library")}
        className={`bt-tab${view === "library" ? " bt-tab-active" : ""}`}
        role="button"
        ariaLabel="Library tab"
      >
        Library
      </Pressable>
      <Pressable
        onPress={openExport}
        className={`bt-tab${view === "export" ? " bt-tab-active" : ""}`}
        role="button"
        ariaLabel="Export tab"
      >
        Export file
      </Pressable>
    </FocusRow>
  );

  if (view === "export") {
    const activePreview = preview;
    const path = activePreview?.path ?? data.preview.markdown_path;
    const exportedAt = activePreview?.exported_at ?? data.preview.exported_at;
    const ext = format === "csv" ? "csv" : "md";
    return (
      <div className="bt-root">
        <style>{CSS}</style>
        {header(`${s.all_games_total} games · export file`)}
        {toast ? <div className="bt-toast">{toast}</div> : null}
        {tabs}
        <div className="bt-export-wrap">
          <div className="bt-card">
            <div className="bt-section-title" style={{ marginLeft: 0 }}>External file</div>
            <div className="bt-path">{path}</div>
            <div className="bt-format-row">
              <Pressable
                onPress={() => switchFormat("markdown")}
                className={`bt-chip${format === "markdown" ? " bt-chip-active" : ""}`}
                role="button"
                ariaLabel="Markdown format"
              >
                Markdown
              </Pressable>
              <Pressable
                onPress={() => switchFormat("csv")}
                className={`bt-chip${format === "csv" ? " bt-chip-active" : ""}`}
                role="button"
                ariaLabel="CSV format"
              >
                CSV
              </Pressable>
              <span className="bt-rom-count">auto-saved {exportedAt ? new Date(exportedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}</span>
            </div>
            <div className="bt-format-row">
              <Pressable onPress={() => void doExportNow()} className="bt-btn-primary" role="button">
                <Icon name="download" size={15} color={C.onPrimary} />
                {busy ? "Saving…" : "Export now"}
              </Pressable>
              <span className="bt-rom-count">backlog.{ext}</span>
            </div>
            <div className="bt-sub" style={{ marginTop: 0 }}>
              Files update automatically when games, playtime or statuses change.
            </div>
          </div>
          <div className="bt-card">
            <div className="bt-lib-head">
              <div className="bt-section-title" style={{ marginLeft: 0 }}>Preview · {format === "csv" ? "CSV" : "Markdown"}</div>
              <span className="bt-lib-count">{previewLoading ? "loading…" : `${s.all_games_total} games`}</span>
            </div>
            <pre className="bt-preview">{activePreview?.text ?? "Loading preview…"}</pre>
            <div className="bt-sub" style={{ marginTop: 0 }}>
              Saved to {data.preview.export_dir} as backlog.md and backlog.csv.
            </div>
          </div>
        </div>
      </div>
    );
  }

  const filters: { id: FilterId; label: string }[] = [
    { id: "all", label: `All · ${s.all_games_total}` },
    { id: "not_played", label: `Not played · ${s.status_counts.not_played ?? 0}` },
    { id: "playing", label: `Playing · ${s.status_counts.playing ?? 0}` },
    { id: "completed", label: `Completed · ${s.status_counts.completed ?? 0}` },
    { id: "backlog", label: `Backlog · ${s.status_counts.backlog ?? 0}` },
    { id: "on_hold", label: `On hold · ${s.status_counts.on_hold ?? 0}` },
    { id: "dropped", label: `Dropped · ${s.status_counts.dropped ?? 0}` },
    { id: "shortcut", label: `Non-Steam · ${s.shortcuts_total}` },
  ];

  const baseFiltered =
    filter === "all"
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
    if (!raw) return "";
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return "";
    return `Synced ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
  })();

  return (
    <div className="bt-root">
      <style>{CSS}</style>
      {header(`${s.steam_total} Steam · ${s.shortcuts_total} shortcuts · ${lastSync || "auto-sync on"}`)}
      {toast ? <div className="bt-toast">{toast}</div> : null}
      {tabs}
      {searchOpen ? (
        <div className="bt-search-wrap">
          <TextField
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search games"
            focusOnMount
            bShowClearAction
          />
        </div>
      ) : null}

      <div className="bt-stats">
        <div className="bt-stat">
          <div className="bt-stat-num" style={{ color: C.primary }}>{s.all_games_total}</div>
          <div className="bt-stat-label">All games</div>
        </div>
        <div className="bt-stat">
          <div className="bt-stat-num" style={{ color: C.success }}>{s.installed}</div>
          <div className="bt-stat-label">Installed</div>
        </div>
        <div className="bt-stat">
          <div className="bt-stat-num" style={{ color: C.nonsteam }}>{s.shortcuts_total}</div>
          <div className="bt-stat-label">Shortcuts</div>
        </div>
      </div>

      <div className="bt-rom-wrap">
        <Pressable
          onPress={() => onToggleRibbon?.()}
          className="bt-rombar"
          role="switch"
          ariaChecked={ribbonEnabled}
          ariaLabel="Completed ribbon"
        >
          <div className="bt-rom-left">
            <Icon name="sparkles" size={16} color={C.muted} />
            <span className="bt-rom-title">Completed ribbon</span>
          </div>
          <div className="bt-rom-right">
            <span className="bt-rom-count">{ribbonEnabled ? "Shown" : "Hidden"}</span>
            <span className={`bt-switch${ribbonEnabled ? " bt-switch-on" : ""}`} aria-hidden="true">
              <span className="bt-switch-knob" />
            </span>
          </div>
        </Pressable>
        <div className="bt-sub" style={{ margin: "4px 2px 0" }}>
          Shows the Completed ribbon under finished games in the Steam library grid.
        </div>
      </div>

      <FocusRow className="bt-chips">
        {filters.map((f) => (
          <Pressable
            key={f.id}
            onPress={() => {
              setFilter(f.id);
              setExpanded(false);
              setQuery("");
            }}
            className={`bt-chip${filter === f.id ? " bt-chip-active" : ""}`}
            role="button"
          >
            {f.label}
          </Pressable>
        ))}
      </FocusRow>

      <div className="bt-lib">
        <div className="bt-lib-head">
          <h3 className="bt-h3">{listTitle}</h3>
          <span className="bt-lib-count">{listCountLabel}</span>
        </div>
        <div className="bt-rows">
          {listGames.map((game) => (
            <GameRow key={`${game.source}:${game.appid}`} game={game} onPress={() => setSelectedId(game.appid)} />
          ))}
        </div>
        {searching && searchMatches.length === 0 ? (
          <div className="bt-state-text">No games match your search.</div>
        ) : null}
        {!searching && !expanded && recentGames.length === 0 && baseFiltered.length > 0 ? (
          <div className="bt-state-text">No recently played games in this filter. Use Show all to see every game.</div>
        ) : null}
        {!searching && !expanded && baseFiltered.length > recentGames.length ? (
          <Pressable onPress={() => setExpanded(true)} className="bt-btn-ghost" role="button">
            Show all {baseFiltered.length} games
          </Pressable>
        ) : null}
        {!searching && expanded && baseFiltered.length > 10 ? (
          <Pressable onPress={() => setExpanded(false)} className="bt-btn-ghost" role="button">
            Show only recently played
          </Pressable>
        ) : null}
        {!searching && baseFiltered.length === 0 ? <div className="bt-state-text">No games match this filter.</div> : null}
      </div>

      <div className="bt-rom-wrap">
        <Pressable
          onPress={() => setShowRoms((v) => !v)}
          className="bt-rombar"
          role="switch"
          ariaChecked={showRoms}
          ariaLabel="Show ROM shortcuts"
        >
          <div className="bt-rom-left">
            <Icon name="layers" size={16} color={C.muted} />
            <span className="bt-rom-title">ROM shortcuts</span>
          </div>
          <div className="bt-rom-right">
            <span className="bt-rom-count">{data.roms.length} {showRoms ? "shown" : "hidden"}</span>
            <span className={`bt-switch${showRoms ? " bt-switch-on" : ""}`} aria-hidden="true">
              <span className="bt-switch-knob" />
            </span>
          </div>
        </Pressable>
      </div>

      {showRoms && data.roms.length > 0 ? (
        <div className="bt-lib" style={{ paddingTop: 12 }}>
          <div className="bt-lib-head">
            <h3 className="bt-h3">ROM shortcuts</h3>
            <span className="bt-lib-count">{data.roms.length} hidden from All games</span>
          </div>
          <div className="bt-rows">
            {data.roms.map((rom) => (
              <GameRow key={`rom:${rom.appid}`} game={rom} onPress={() => setSelectedId(rom.appid)} />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export { startSteamWatcher };
