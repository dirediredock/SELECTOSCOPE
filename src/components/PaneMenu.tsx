import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, Ref } from "react";
import { closeMenu, interfaceStore, setHelp } from "../state/interface";
import { DATA_VIEWS, SWAPPABLE, shapesFor } from "../state/panes";
import type { PaneType } from "../state/panes";
import { addSlot, canAdd, canRemove, paneRowStore, removeSlot, setSlotType } from "../state/paneRow";
import { useStore } from "../state/createStore";
import type { SlotId } from "../state/paneRow";
import { fitView } from "../state/fitRequests";
import { setSlotShape } from "./fitRow";
import { PANE_MIN_PX } from "./paneWidths";
import { TEXT } from "../controlText";
import { scaled } from "../uiScale";

interface PaneMenuProps {
  slot: SlotId;
  // Null while the slot waits for its type.
  type: PaneType | null;
  ar: number | null;
}

// How close a Fit pane's shape must be to a ratio, or its width to the
// minimum (px), for its tile to show as current.
const SHAPE_TOLERANCE = 0.02;
const MIN_TOLERANCE_PX = scaled(2);

// One tile: `ar` null is the row's minimum width; `glyph` is the shape the
// tile draws.
export interface Tile {
  ar: number | null;
  glyph: number;
  label: string;
}

// The header menu: a card floating inside the pane below its header. Its
// title and an X; one row per pane type (for Data, its list and Help); the
// width tiles; then Remove this pane (never on Data) and + Add pane. Neutral,
// the current type and width tinted. Closes on a pick, the X, or a press
// anywhere else.
// Three tiles set the pane's width: in Fit (minimum, portrait golden, square;
// Data's are Scroll's) its width at its height, in Scroll (minimum, tall 3:1,
// portrait golden) its ratio. The pane's current width is
// the one tinted. Either way the pane refits, as Fit all does.
// A new pane, waiting for its type, holds its menu open with nothing to close
// it: its X (solid ink) and its one other row remove the pane.
export function PaneMenu({ slot, type, ar }: PaneMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const help = useStore(interfaceStore, (s) => s.help);
  const fit = useStore(paneRowStore, (s) => s.mode === "fit");
  const addable = useStore(paneRowStore, canAdd);
  const removable = useStore(paneRowStore, (s) => canRemove(s, slot));
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const waiting = type === null;

  useLayoutEffect(() => {
    const pane = ref.current?.closest<HTMLElement>(".pane");
    setSize(pane ? { w: pane.offsetWidth, h: pane.offsetHeight } : null);
  }, []);

  useEffect(() => {
    if (waiting) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element;
      // The header's own button toggles the menu; leave that press to it.
      if (ref.current?.contains(t) || t.closest(`[data-slot="${slot}"] .pane-header`)) return;
      // A press on this pane's content only closes the menu, so it never
      // starts a lasso or toggles a node under the card.
      if (t.closest(`[data-slot="${slot}"] .pane-body`)) e.stopPropagation();
      closeMenu();
    };
    window.addEventListener("pointerdown", onDown, true);
    return () => window.removeEventListener("pointerdown", onDown, true);
  }, [slot, waiting]);

  const remove = () => removeSlot(slot);

  if (waiting)
    return (
      <PaneMenuView
        ref={ref}
        title={TEXT.pane.choosePaneType}
        close={{ filled: true, onClick: remove }}
        rows={SWAPPABLE.map((p) => ({ id: p.id, title: p.title, current: false }))}
        onPickRow={(id) => {
          setSlotType(slot, id as PaneType);
          closeMenu();
        }}
        remove={{ disabled: !removable, onClick: remove }}
      />
    );

  const tiles = shapesFor(type, fit);
  const isCurrent = (t: Tile) => {
    if (!fit) return t.ar === null || ar === null ? t.ar === ar : Math.abs(ar / t.ar - 1) < SHAPE_TOLERANCE;
    if (!size) return false;
    if (t.ar === null) return Math.abs(size.w - PANE_MIN_PX) <= MIN_TOLERANCE_PX;
    return Math.abs(size.w / size.h / t.ar - 1) < SHAPE_TOLERANCE;
  };

  const rows =
    type === "data"
      ? DATA_VIEWS.map((v) => ({ id: v.id, title: v.title, current: (v.id === "help") === help }))
      : SWAPPABLE.map((p) => ({ id: p.id, title: p.title, current: p.id === type }));

  return (
    <PaneMenuView
      ref={ref}
      title={TEXT.pane.paneType}
      close={{ label: TEXT.pane.close, onClick: closeMenu }}
      rows={rows}
      onPickRow={(id) => {
        // Data's rows close the menu through setHelp.
        if (type === "data") setHelp(id === "help");
        else {
          setSlotType(slot, id as PaneType);
          closeMenu();
        }
      }}
      tiles={tiles.map((t) => ({ ...t, current: isCurrent(t) }))}
      onPickTile={(t) => {
        setSlotShape(slot, t.ar);
        fitView(slot);
        closeMenu();
      }}
      // Data's slot is fixed: it offers no Remove.
      remove={type === "data" ? undefined : { disabled: !removable, onClick: remove }}
      // interface.ts focuses the new slot and closes this menu.
      add={{ disabled: !addable, onClick: () => addSlot(slot) }}
    />
  );
}

interface MenuRow {
  id: string;
  title: string;
  current: boolean;
}

interface MenuAction {
  disabled?: boolean;
  onClick: () => void;
}

// The card itself, with no state of its own, so Help can draw an inert copy
// of it. Without `tiles` it has no width section, and without `remove` or
// `add` no such row; a hairline sets each of those rows apart.
export function PaneMenuView({
  ref,
  title,
  close,
  rows,
  onPickRow,
  tiles,
  onPickTile,
  remove,
  add,
}: {
  ref?: Ref<HTMLDivElement>;
  title: string;
  // `filled` draws the X solid ink at rest; `label` names it (none, unnamed).
  close: { filled?: boolean; label?: string; onClick: () => void };
  rows: readonly MenuRow[];
  onPickRow: (id: string) => void;
  tiles?: readonly (Tile & { current: boolean })[];
  onPickTile?: (tile: Tile) => void;
  remove?: MenuAction;
  add?: MenuAction;
}) {
  return (
    <div ref={ref} className="pane-menu" role="menu" aria-label={TEXT.pane.menu}>
      <div className="menu-title">
        <span className="menu-label">{title}</span>
        <button
          type="button"
          className={`menu-close${close.filled ? " is-filled" : ""}`}
          aria-label={close.label}
          onClick={close.onClick}
        >
          <CloseGlyph />
        </button>
      </div>
      <div className="menu-types" role="group" aria-label={TEXT.pane.menuTypes}>
        {rows.map((r) => (
          <button
            key={r.id}
            type="button"
            role="menuitemradio"
            aria-checked={r.current}
            className={`list-row is-menu${r.current ? " is-current" : ""}`}
            onClick={() => onPickRow(r.id)}
          >
            <span className="list-text">{r.title}</span>
          </button>
        ))}
      </div>
      {tiles && (
        <>
          <span className="menu-label is-section" aria-hidden="true">
            {TEXT.pane.paneWidth}
          </span>
          <div
            className="menu-ratios"
            role="group"
            aria-label={TEXT.pane.menuShapes}
            style={{ gridTemplateColumns: `repeat(${tiles.length}, 1fr)` }}
          >
            {tiles.map((t) => (
              <button
                key={t.label}
                type="button"
                role="menuitemradio"
                aria-checked={t.current}
                className={`menu-ratio${t.current ? " is-current" : ""}`}
                aria-label={t.label}
                onClick={() => onPickTile?.(t)}
              >
                <RatioGlyph ar={t.glyph} />
              </button>
            ))}
          </div>
        </>
      )}
      {remove && <ActionRow text={TEXT.pane.removePane} action={remove} />}
      {add && <ActionRow text={TEXT.pane.addPane} action={add} />}
    </div>
  );
}

// A row below a hairline: Remove this pane, or + Add pane.
function ActionRow({ text, action }: { text: string; action: MenuAction }) {
  return (
    <>
      <div className="menu-hair" role="separator" />
      <button
        type="button"
        role="menuitem"
        className="list-row is-menu"
        disabled={action.disabled}
        onClick={action.onClick}
      >
        <span className="list-text">{text}</span>
      </button>
    </>
  );
}

// The X: a 10 × 10 cross, round-capped.
function CloseGlyph() {
  return (
    <svg viewBox="0 0 10 10" aria-hidden="true">
      <path d="M1 1 9 9M9 1 1 9" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" />
    </svg>
  );
}

// A rectangle in the ratio's shape. Its sides are given as fractions of the
// long side, which the stylesheet sizes to fit the tile.
function RatioGlyph({ ar }: { ar: number }) {
  const style = { "--gw": Math.min(ar, 1), "--gh": Math.min(1 / ar, 1) } as CSSProperties;
  return <span className="ratio-glyph" style={style} aria-hidden="true" />;
}
