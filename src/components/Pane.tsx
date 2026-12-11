import { useRef } from "react";
import type { CSSProperties, MouseEvent, ReactNode } from "react";
import { focus, interfaceStore, toggleHelp, toggleMenu } from "../state/interface";
import { useStore } from "../state/createStore";
import { fitView } from "../state/fitRequests";
import { viewIn, paneViewsStore, zoomLabel } from "../state/paneViews";
import { bandStart, sweepRunStore } from "../state/sweepRun";
import { sweepSettingsStore, toggleSweepWrap } from "../state/sweepSettings";
import { MAX_AR, paneInfo, slotTitle } from "../state/panes";
import type { PaneType } from "../state/panes";
import type { SlotId } from "../state/paneRow";
import { PaneMenu } from "./PaneMenu";
import { DownloadRail } from "./PaneMessage";
import { usePaneSubtitle } from "./paneSubtitle";
import { trayTip } from "./controls";
import { TEXT } from "../controlText";

// The header's tip waits this long, twice a tray's. Why: a header is crossed
// on every way between the panes and the top strip, and passing isn't asking.
const HEADER_REST_MS = 2000;

interface PaneProps {
  slot: SlotId;
  // Null while a new slot waits for its type.
  type: PaneType | null;
  // Its Scroll ratio; null is the row's minimum width.
  ar: number | null;
  // Its share of the row in Fit mode (styles.css `.panes.is-fit`).
  share: number;
  children: ReactNode;
}

// One pane in its banner: an outer frame holding the header band,
// the content in an inner rounded frame, and the footer band. The banner is
// plain, or gray when focused: its controls fill the bottom strip (faintly
// gray while the pointer crosses it on the way there, and while its Auto
// Sweep runs, unless focused). Beside the
// title, a subtitle says what the strip has chosen (paneSubtitle.ts). While
// this pane's sweep is active, the footer holds the sweep strip; Data's, which
// never sweeps, stays empty, kept so every pane has the same frame.
//   pointer enters it            focus this pane (hoverFocus.ts: not while a
//                                button is held, nor on the way to the strip)
//   any press                    focus this pane
//   keyboard focus within it     focus this pane
//   click on the header          toggle the type and shape menu (Data: its
//                                list or Help, and its shape)
//   click on the zoom percent    fit all (canvas panes only)
//   click on the ?               show or hide Help (Data only)
// A slot waiting for its type is titled New pane, with nothing beside the
// title and an empty body under its menu, held open: its header does nothing.
export function Pane({ slot, type, ar, share, children }: PaneProps) {
  const list = type !== null && paneInfo(type).list;
  const title = useStore(interfaceStore, (s) => (type ? slotTitle(type, s.help) : TEXT.pane.newPane));
  const isFocused = useStore(interfaceStore, (s) => s.focused === slot);
  const isPassed = useStore(interfaceStore, (s) => s.passed === slot);
  const menuOpen = useStore(interfaceStore, (s) => s.menuOpen === slot);
  // A drag selects; with Space held, it navigates.
  const grab = useStore(interfaceStore, (s) => s.spaceHeld);
  const sweeping = useStore(sweepRunStore, (s) => s.slot === slot && !s.paused);
  const subtitle = usePaneSubtitle(slot, type);
  const canvas = type !== null && !list;

  return (
    <section
      className={`pane${isFocused ? " is-focused" : ""}${isPassed ? " is-passed" : ""}${sweeping ? " is-sweeping" : ""}${grab ? " is-grab" : ""}`}
      data-pane={type ?? undefined}
      data-slot={slot}
      data-list={list || undefined}
      data-narrow={ar === null || undefined}
      aria-label={title}
      style={{ "--ar": ar ?? undefined, "--share": share, "--max-ar": type ? MAX_AR[type] : undefined } as CSSProperties}
      // Capture, so a press focuses even where a gesture stops propagation.
      onPointerDownCapture={() => focus(slot)}
      onFocusCapture={() => focus(slot)}
    >
      <div
        className="pane-header"
        onClick={type ? () => toggleMenu(slot) : undefined}
        // A tray of its own, hidden while its menu is open.
        data-tip={
          menuOpen || !type
            ? undefined
            : trayTip(TEXT.pane.menuTip, canvas && TEXT.pane.fitTip, type === "data" && TEXT.pane.helpTip)
        }
        data-tip-side="above"
        data-tip-rest={HEADER_REST_MS}
        data-tip-no-handoff=""
        data-tip-wide=""
      >
        <div className="pane-heading">
          <button
            type="button"
            className="pane-title"
            aria-haspopup={type ? "menu" : undefined}
            aria-expanded={type ? menuOpen : undefined}
          >
            {title}
          </button>
          {subtitle?.map((part, i) => (
            <span key={i} className="pane-subtitle">
              {part}
            </span>
          ))}
        </div>
        {canvas && <ZoomPercent slot={slot} />}
        {type === "data" && <HelpButton />}
      </div>
      <div className="pane-body">
        {children}
        {type && type !== "data" && <DownloadRail />}
        {(menuOpen || !type) && <PaneMenu slot={slot} type={type} ar={ar} />}
      </div>
      <div className="pane-footer">{type && type !== "data" && <SweepStrip slot={slot} />}</div>
    </section>
  );
}

// This pane's sweep is active: the band as a segment Area % of the rail wide,
// left to right whichever way it travels, running off the ends or wrapping
// round them as the band does. It steps when the panes relight, so it never
// shows a place they don't. The bottom strip follows the pointer, so this
// keeps the pane that drives the band in view. It fades out holding its last
// place. The banner's gray names the running state; a click anywhere on the footer band
// switches Wrap, while the sweep is active.
function SweepStrip({ slot }: { slot: SlotId }) {
  const step = useStore(sweepRunStore, (s) => (s.slot === slot ? s.step : null));
  const area = useStore(sweepSettingsStore, (s) => s.area);
  const wrap = useStore(sweepSettingsStore, (s) => s.wrap);
  const last = useRef(0);
  if (step !== null) last.current = step;
  const w = area / 100;
  const t = bandStart(last.current, w, wrap);
  const pct = (x: number) => `${x * 100}%`;
  // What of the band lies on the rail: cut at the rail's ends rather than
  // clipped there, so each piece keeps its rounded ends and hairline.
  const pieces: [number, number][] = wrap
    ? [[t, Math.min(t + w, 1)], [0, t + w - 1]]
    : [[Math.max(t, 0), Math.min(t + w, 1)]];
  return (
    <button
      type="button"
      className="pane-sweep-hit"
      aria-label={TEXT.sweep.wrap}
      aria-pressed={wrap}
      disabled={step === null}
      onClick={toggleSweepWrap}
    >
      <span className={`pane-sweep-strip${step !== null ? " is-active" : ""}`}>
        {pieces.map(([a, b], i) =>
          b > a ? <span key={i} className="pane-sweep-band" style={{ left: pct(a), width: pct(b - a) }} /> : null,
        )}
      </span>
    </button>
  );
}

// The pane's zoom, and its Fit all. The click stops here, so it never opens
// the menu.
function ZoomPercent({ slot }: { slot: SlotId }) {
  const k = useStore(paneViewsStore, (s) => viewIn(s, slot).k);
  return (
    <button
      type="button"
      className="pane-zoom"
      onClick={(e) => {
        e.stopPropagation();
        fitView(slot);
      }}
    >
      {zoomLabel(k)}
    </button>
  );
}

// The ? stops its click here, as the zoom percent does, so it never opens the
// menu.
export function onHelpClick(e: Pick<MouseEvent, "stopPropagation">) {
  e.stopPropagation();
  toggleHelp();
}

// The Data header's ?, where a canvas pane shows its zoom percent: shows or
// hides Help in this slot. A hairline circle, filled while it shows.
export function HelpButton() {
  const on = useStore(interfaceStore, (s) => s.help);
  return (
    <button
      type="button"
      className="pane-help"
      aria-label={TEXT.help.name}
      aria-pressed={on}
      onClick={onHelpClick}
    >
      <span className="pane-help-glyph" aria-hidden="true">
        ?
      </span>
    </button>
  );
}
