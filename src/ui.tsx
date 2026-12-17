import { Focusable } from "@decky/ui";
import { useRef, type CSSProperties, type ReactNode } from "react";

export const C = {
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
} as const;

export const SHARED_CSS = `
.dc-shell, .dc-shell *, .dc-fullscreen, .dc-fullscreen * { box-sizing: border-box; }
.dc-shell {
  background: ${C.background};
  color: ${C.text};
  font-family: "Inter", "Inter Tight", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  padding: 6px 0 24px;
  min-height: 100%;
  -webkit-font-smoothing: antialiased;
}
.dc-tabs { display: flex; align-items: center; gap: 5px; padding: 4px 10px 8px; }
.dc-tab { flex: 1 1 0; padding: 8px 6px; border-radius: 10px; font-size: 12px; line-height: 1.15; font-weight: 700; color: ${C.textSoft}; background: ${C.surface}; border: 1px solid ${C.border}; cursor: pointer; text-align: center; transition: background 120ms ease, color 120ms ease, border-color 120ms ease; }
.dc-tab:hover { background: ${C.surfaceRaised}; }
.dc-tab-active { background: ${C.primary}; border-color: ${C.primary}; color: ${C.onPrimary}; }
.dc-tab-active:hover { background: #5cc9f9; }
.dc-tab:focus { outline: 2px solid ${C.accent}; outline-offset: 2px; }
.dc-info-btn { flex: 0 0 34px; width: 34px; height: 34px; border-radius: 17px; display: inline-flex; align-items: center; justify-content: center; font-size: 14px; line-height: 1; font-weight: 700; color: ${C.textSoft}; background: ${C.surface}; border: 1px solid ${C.border}; cursor: pointer; transition: background 120ms ease, color 120ms ease, border-color 120ms ease; }
.dc-info-btn:hover { background: ${C.surfaceRaised}; }
.dc-info-btn-active { background: ${C.accentBg}; border-color: ${C.accent}66; color: ${C.accent}; }
.dc-info-btn:focus { outline: 2px solid ${C.accent}; outline-offset: 2px; }
.dc-desc { margin: 0 10px 8px; padding: 8px 10px; border-radius: 12px; background: ${C.surface}; border: 1px solid ${C.border}; }
.dc-desc-text { font-size: 11.5px; line-height: 1.35; color: ${C.textSoft}; margin: 0; }
.dc-tab-body { padding: 0 10px; display: flex; flex-direction: column; gap: 8px; }
.dc-fullscreen { height: 100vh; max-height: 100vh; width: 100%; padding: 44px 0 46px; background: ${C.background}; color: ${C.text}; overflow: hidden; font-family: "Inter", "Inter Tight", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; }
.dc-fullscreen-scroll { height: 100%; max-height: 100%; overflow-y: auto; overscroll-behavior: contain; padding: 8px 24px 28px; box-sizing: border-box; scroll-padding-top: 12px; scroll-padding-bottom: 28px; }
.dc-fullscreen-page { max-width: 920px; margin: 0 auto; }
.dc-fullscreen .dc-tab-body { padding: 0; }
.dc-header { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.dc-title { font-family: "Inter Tight", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: 24px; line-height: 1.05; font-weight: 800; letter-spacing: -0.02em; color: ${C.text}; margin: 0; }
.dc-sub { font-size: 11.5px; line-height: 1.35; color: ${C.muted}; margin-top: 3px; }
.dc-card { display: flex; flex-direction: column; gap: 7px; padding: 10px; background: ${C.surface}; border: 1px solid ${C.border}; border-radius: 14px; min-width: 0; }
.dc-item-row, .dc-section-head, .dc-row, .dc-chip, .dc-tab, .dc-info-btn, .dc-btn-primary, .dc-btn-ghost, .dc-btn-danger { scroll-margin-top: 28px; scroll-margin-bottom: 40px; }
.dc-fullscreen .dc-item-row, .dc-fullscreen .dc-section-head, .dc-fullscreen .dc-row, .dc-fullscreen .dc-chip, .dc-fullscreen .dc-btn-ghost { scroll-margin-top: 0; scroll-margin-bottom: 0; }
.dc-card-raised { background: ${C.surfaceRaised}; }
.dc-section-title { font-size: 10.5px; line-height: 1.2; font-weight: 700; letter-spacing: 0.07em; text-transform: uppercase; color: ${C.muted}; margin: 0 0 1px 2px; }
.dc-row { display: flex; align-items: center; gap: 10px; padding: 8px 10px; background: ${C.surface}; border: 1px solid ${C.border}; border-radius: 14px; min-width: 0; width: 100%; text-align: left; cursor: pointer; transition: background 120ms ease, border-color 120ms ease; }
.dc-row:hover { background: #131d2c; border-color: #2a3a50; }
.dc-row:focus { outline: 2px solid ${C.accent}; outline-offset: 1px; }
.dc-focus { outline: 2px solid ${C.accent} !important; outline-offset: 2px; }
.dc-row.dc-focus, .dc-section-head.dc-focus, .dc-item-row.dc-focus { outline-offset: -2px !important; background: ${C.accentBg} !important; }
.dc-section-head.dc-focus { border-radius: 12px; }
.dc-btn-danger { display: inline-flex; align-items: center; justify-content: center; gap: 6px; width: 100%; padding: 9px 10px; border-radius: 10px; background: ${C.dangerBg}; color: ${C.danger}; border: 1px solid ${C.danger}55; font-size: 12.5px; line-height: 1.2; font-weight: 700; cursor: pointer; transition: background 120ms ease, border-color 120ms ease; }
.dc-btn-danger:hover { background: #f8717138; border-color: ${C.danger}88; }
.dc-btn-danger.dc-focus { outline-color: ${C.danger} !important; }
.dc-icon-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; }
.dc-sub-label { font-size: 11px; line-height: 1.3; color: ${C.muted}; }
.dc-actions { display: flex; flex-direction: column; gap: 6px; }
.dc-row-selected { border-color: ${C.primary}; background: ${C.primaryBg}; }
.dc-cover { width: 40px; height: 48px; flex: 0 0 40px; border-radius: 9px; display: flex; align-items: center; justify-content: center; color: rgba(255, 255, 255, 0.92); font-family: "Inter Tight", "Inter", sans-serif; font-size: 12px; line-height: 1; font-weight: 800; overflow: hidden; background: linear-gradient(140deg, #164e63 0%, #0f766e 100%); }
.dc-cover-locked { background: linear-gradient(140deg, #334155 0%, #1e293b 100%); }
.dc-row-mid { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1 1 auto; }
.dc-row-title { font-size: 13px; line-height: 1.25; font-weight: 600; color: ${C.text}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dc-row-meta { font-size: 11px; line-height: 1.25; color: ${C.muted}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dc-row-chip { flex: 0 0 auto; padding: 3px 7px; border-radius: 9px; font-size: 10.5px; line-height: 1.2; font-weight: 600; white-space: nowrap; }
.dc-chip-primary { background: ${C.primaryBg}; color: ${C.primary}; }
.dc-chip-success { background: ${C.successBg}; color: ${C.success}; }
.dc-chip-neutral { background: ${C.surfaceRaised}; color: ${C.muted}; }
.dc-chip-accent { background: ${C.accentBg}; color: ${C.accent}; }
.dc-chip-warning { background: ${C.warningBg}; color: ${C.warning}; }
.dc-chips { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.dc-chip-label { font-size: 11px; line-height: 1.2; color: ${C.muted}; margin-right: 2px; }
.dc-chip { padding: 7px 10px; border-radius: 20px; font-size: 12px; line-height: 1.15; font-weight: 600; color: ${C.textSoft}; background: ${C.surface}; border: 1px solid ${C.border}; cursor: pointer; white-space: nowrap; transition: background 120ms ease, color 120ms ease; }
.dc-chip:hover { background: ${C.surfaceRaised}; }
.dc-chip-active { background: ${C.primary}; border-color: ${C.primary}; color: ${C.onPrimary}; font-weight: 700; }
.dc-chip-active:hover { background: #5cc9f9; }
.dc-chip:focus { outline: 2px solid ${C.accent}; outline-offset: 2px; }
.dc-btn-primary { display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 8px 12px; border-radius: 10px; background: ${C.primary}; color: ${C.onPrimary}; font-size: 12.5px; line-height: 1.2; font-weight: 700; border: none; cursor: pointer; transition: background 120ms ease, transform 120ms ease; }
.dc-btn-primary:hover { background: #5cc9f9; }
.dc-btn-primary:active { transform: scale(0.98); }
.dc-btn-primary:focus { outline: 2px solid #ffffff; outline-offset: 2px; }
.dc-btn-ghost { display: inline-flex; align-items: center; justify-content: center; gap: 6px; width: 100%; padding: 9px 10px; border-radius: 10px; background: ${C.surface}; color: ${C.primary}; border: 1px solid ${C.border}; font-size: 12.5px; line-height: 1.2; font-weight: 700; cursor: pointer; transition: background 120ms ease, border-color 120ms ease; }
.dc-btn-ghost:hover { background: ${C.surfaceRaised}; border-color: #2f4159; }
.dc-btn-ghost:focus { outline: 2px solid ${C.accent}; outline-offset: 2px; }
.dc-hero { position: relative; overflow: hidden; display: flex; flex-direction: column; gap: 6px; padding: 11px 14px; border-radius: 16px; background: linear-gradient(140deg, ${C.gradStart} 0%, ${C.gradEnd} 100%); box-shadow: 0 12px 28px -12px rgba(14, 165, 233, 0.35); }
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
.dc-section-card { background: ${C.surface}; border: 1px solid ${C.border}; border-radius: 14px; overflow: hidden; }
.dc-section-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 12px; width: 100%; background: ${C.surface}; border: none; color: ${C.text}; font-size: 13px; font-weight: 600; cursor: pointer; text-align: left; }
.dc-section-head:hover { background: #131d2c; }
.dc-section-head:focus { outline: 2px solid ${C.accent}; outline-offset: -2px; }
.dc-section-meta { display: flex; align-items: center; gap: 6px; flex: 0 0 auto; font-size: 11px; color: ${C.muted}; font-variant-numeric: tabular-nums; }
.dc-section-done { color: ${C.success}; }
.dc-section-items { border-top: 1px solid ${C.border}; display: flex; flex-direction: column; }
.dc-item { display: flex; flex-direction: column; width: 100%; border-bottom: 1px solid #172233; }
.dc-item:last-child { border-bottom: none; }
.dc-item-row { display: flex; align-items: flex-start; gap: 9px; padding: 8px 12px; width: 100%; background: transparent; border: none; color: ${C.text}; text-align: left; cursor: pointer; }
.dc-item-row:hover { background: #131d2c; }
.dc-item-row:focus { outline: 2px solid ${C.accent}; outline-offset: -2px; }
.dc-glyph { flex: 0 0 18px; width: 18px; height: 18px; margin-top: 1px; border-radius: 5px; border: 1px solid ${C.border}; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; line-height: 1; font-weight: 700; color: ${C.muted}; background: ${C.surfaceRaised}; }
.dc-glyph-done { border-color: ${C.success}66; background: ${C.successBg}; color: ${C.success}; }
.dc-glyph-na { border-color: transparent; background: transparent; color: ${C.muted}; }
.dc-item-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.dc-item-name { font-size: 12.5px; line-height: 1.3; font-weight: 500; color: ${C.text}; }
.dc-item-done .dc-item-name { color: ${C.textSoft}; text-decoration: line-through; }
.dc-item-na .dc-item-name { color: ${C.muted}; opacity: 0.65; }
.dc-item-right { flex: 0 0 auto; display: inline-flex; align-items: center; gap: 6px; font-size: 11px; color: ${C.muted}; font-variant-numeric: tabular-nums; }
.dc-item-value { opacity: 0.85; }
.dc-item-pencil { color: ${C.accent}; font-size: 12px; }
.dc-item-note { padding: 0 12px 9px 39px; font-size: 11px; line-height: 1.4; color: ${C.muted}; }
.dc-empty { padding: 14px; font-size: 12.5px; line-height: 1.4; color: ${C.textSoft}; background: ${C.surface}; border: 1px solid ${C.border}; border-radius: 14px; }
.dc-error { color: ${C.danger}; }
.dc-error-box { padding: 10px 12px; border-radius: 12px; background: ${C.dangerBg}; border: 1px solid ${C.danger}44; color: #fecaca; font-size: 12px; line-height: 1.4; }
.dc-warn-box { padding: 10px 12px; border-radius: 12px; background: ${C.warningBg}; border: 1px solid ${C.warning}44; color: #fde68a; font-size: 12px; line-height: 1.4; }
.dc-answer { white-space: pre-wrap; font-size: 12.5px; line-height: 1.45; color: ${C.textSoft}; }
.dc-note { font-size: 11px; line-height: 1.35; color: ${C.muted}; }
.dc-toast { padding: 8px 10px; border-radius: 10px; background: ${C.successBg}; border: 1px solid ${C.success}55; color: ${C.success}; font-size: 12px; line-height: 1.3; font-weight: 600; }
.dc-field-wrap { background: ${C.surface}; border: 1px solid ${C.border}; border-radius: 14px; padding: 10px; }
.dc-field-wrap input { width: 100%; }
.dc-settings-wrap { padding: 16px 12px 0; display: flex; flex-direction: column; gap: 6px; }
.dc-switch-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 2px 0; cursor: pointer; border-radius: 10px; }
.dc-switch-row:focus { outline: 2px solid ${C.accent}; outline-offset: 3px; }
.dc-switch-left { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.dc-switch-label { font-size: 13px; line-height: 1.25; font-weight: 600; color: ${C.text}; }
.dc-switch-desc { font-size: 11px; line-height: 1.35; color: ${C.muted}; }
.dc-switch { width: 36px; height: 20px; flex: 0 0 36px; border-radius: 10px; padding: 2px; background: ${C.surfaceRaised}; border: 1px solid ${C.border}; transition: background 140ms ease, border-color 140ms ease; display: flex; align-items: center; }
.dc-switch-on { background: ${C.primary}; border-color: ${C.primary}; }
.dc-switch-knob { width: 14px; height: 14px; border-radius: 50%; background: #dbe7f3; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35); transition: transform 140ms ease, background 140ms ease; transform: translateX(0); }
.dc-switch-on .dc-switch-knob { transform: translateX(16px); background: ${C.onPrimary}; }
`;

export function focusIntoView(event: any) {
  try {
    const el = event?.currentTarget ?? event?.target;
    if (!el) return;
    const scroller = el.closest?.(".dc-fullscreen-scroll") as HTMLElement | null;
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
        if (er.top < top) next += er.top - top;
        else next += er.bottom - bottom;
        const max = scroller.scrollHeight - scroller.clientHeight;
        scroller.scrollTop = Math.max(0, Math.min(next, max));
      }
      return;
    }
    el.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  } catch {
    /* scrolling is optional */
  }
}

type PressableProps = {
  onPress?: () => void;
  disabled?: boolean;
  style?: CSSProperties;
  className?: string;
  role?: string;
  ariaChecked?: boolean;
  ariaLabel?: string;
  preferredFocus?: boolean;
  children: ReactNode;
};

export function Pressable({ onPress, disabled, style, className, role, ariaChecked, ariaLabel, preferredFocus, children }: PressableProps) {
  const last = useRef(0);
  const fire = () => {
    if (disabled) return;
    const now = Date.now();
    if (now - last.current < 150) return;
    last.current = now;
    onPress?.();
  };
  return (
    <Focusable
      onActivate={fire}
      onClick={fire}
      onGamepadFocus={focusIntoView}
      onFocus={focusIntoView}
      focusClassName="dc-focus"
      preferredFocus={preferredFocus}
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

export function FocusRow({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <Focusable className={className} {...{ "flow-children": "row" }}>
      {children}
    </Focusable>
  );
}

export function ChipButton({
  active,
  onClick,
  preferredFocus,
  children,
}: {
  active?: boolean;
  onClick: () => void;
  preferredFocus?: boolean;
  children: ReactNode;
}) {
  return (
    <Pressable
      onPress={onClick}
      preferredFocus={preferredFocus}
      className={`dc-chip${active ? " dc-chip-active" : ""}`}
      role="button"
    >
      {children}
    </Pressable>
  );
}
