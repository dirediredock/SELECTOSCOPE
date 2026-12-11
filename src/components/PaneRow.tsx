import { Fragment, memo, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { useStore } from "../state/createStore";
import { paneRowStore, setShares } from "../state/paneRow";
import type { SlotId } from "../state/paneRow";
import { FIT_OPENING_AR, FIT_OPENING_FROM_HOPS, TALL, paneInfo, scrollOpeningAr } from "../state/panes";
import type { PaneType } from "../state/panes";
import { Pane } from "./Pane";
import { NodeLinkPane } from "../panes/nodelink/NodeLinkPane";
import { LabelsPane } from "../panes/labels/LabelsPane";
import { MatrixPane } from "../panes/matrix/MatrixPane";
import { DataPane } from "../panes/data/DataPane";
import { HelpPane } from "../panes/data/HelpPane";
import { focus, interfaceStore } from "../state/interface";
import { ShellsPane } from "../panes/shells/ShellsPane";
import { HopsPane } from "../panes/hops/HopsPane";
import { PANE_MIN_PX, dragHandle, evenPair, makeRoom, resizeOne, sharesFromRatios, sharesWithNew, toShares } from "./paneWidths";
import { maxWidthsOf, rowPanes, widthsOf } from "./fitRow";
import { beginGesture, endGesture, gestureActive } from "../interaction/activeGesture";

const CONTENT: Record<PaneType, (slot: SlotId) => ReactNode> = {
  data: (slot) => <DataContent slot={slot} />,
  nodelink: (slot) => <NodeLinkPane slot={slot} />,
  labels: (slot) => <LabelsPane slot={slot} />,
  matrix: (slot) => <MatrixPane slot={slot} />,
  shells: (slot) => <ShellsPane slot={slot} />,
  hops: (slot) => <HopsPane slot={slot} />,
};

// A type's default width / height; a slot waiting for its type is Tall 3:1,
// as it opens.
const defaultAr = (type: PaneType | null) => (type ? paneInfo(type).ar : TALL.ar);

// The Data slot shows its list, or Help in its place. The slot keeps its
// type, so its width and share never change. The list mounts afresh on return
// and reveals its ringed row, as on open.
function DataContent({ slot }: { slot: SlotId }) {
  const help = useStore(interfaceStore, (s) => s.help);
  return help ? <HelpPane /> : <DataPane slot={slot} />;
}

// Scroll the row so the focused pane sits at its centre (NodeLink when no
// pane is focused).
function centreFocused(row: HTMLElement) {
  const focused = interfaceStore.get().focused;
  const pane =
    (focused && row.querySelector<HTMLElement>(`.pane[data-slot="${focused}"]`)) ||
    row.querySelector<HTMLElement>('.pane[data-pane="nodelink"]');
  if (!pane) return;
  const p = pane.getBoundingClientRect();
  const r = row.getBoundingClientRect();
  row.scrollLeft += p.left + p.width / 2 - (r.left + row.clientWidth / 2);
}

// In Scroll, the row's centre is a pointer held still while the panes slide
// under it: the pane it is over takes focus, and over a gap focus holds, as
// on hover. Unlike hover it hands on even while + New is ringed.
function focusAtCentre(row: HTMLElement) {
  const r = row.getBoundingClientRect();
  const mid = r.left + row.clientWidth / 2;
  for (const pane of row.querySelectorAll<HTMLElement>(".pane")) {
    const p = pane.getBoundingClientRect();
    if (p.left <= mid && mid < p.right) {
      if (pane.dataset.slot) focus(pane.dataset.slot);
      return;
    }
  }
}

// Run `fn` once per frame while the row scrolls.
function onScrollFrame(row: HTMLElement, fn: () => void) {
  let frame = 0;
  const onScroll = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      fn();
    });
  };
  row.addEventListener("scroll", onScroll, { passive: true });
  return () => {
    cancelAnimationFrame(frame);
    row.removeEventListener("scroll", onScroll);
  };
}

// The row of panes, one per slot. In Fit the panes share the window's width,
// with a handle in each gap. In Scroll they keep their ratios at the row's
// height, and the row scrolls natively (Shift + swipe anywhere, a plain
// sideways swipe off the canvases), snapping to each pane's centre, and the
// pane under the row's centre has focus, as under a still pointer.
export function PaneRow() {
  const rowRef = useRef<HTMLDivElement>(null);
  const slots = useStore(paneRowStore, (s) => s.slots);
  const fit = useStore(paneRowStore, (s) => s.mode === "fit");
  const saved = useStore(paneRowStore, (s) => s.shares);
  // Fit's opening proportions come from each slot's default ratio, never from
  // its Scroll ratio.
  // A slot added since the shares were set has none until the effect below
  // makes room for it, before the row paints.
  const shares = saved ? slots.map((x) => saved[x.slot] ?? 0) : sharesFromRatios(slots.map((x) => defaultAr(x.type)));

  // Fit's opening widths. The row is first laid out as if Labels weren't in
  // it: Data (opening on Help) takes its Tall 3:1 tile, as in Scroll; each
  // matrix narrows to its slim opening ratio (FIT_OPENING_AR), and NodeLink
  // takes what they give up, plus the part Hops pays (FIT_OPENING_FROM_HOPS).
  // Then Labels goes in at its narrowest, as its Minimum tile sets it (the
  // list reads at that width), and Data and NodeLink pay for it and its gap
  // half each, so the plots right of NodeLink open as wide as without it.
  // Once shares exist they are the user's, so this only runs the first time
  // the row fits.
  useLayoutEffect(() => {
    if (fit && !paneRowStore.get().shares) {
      // One pass over the drawn widths: the row hasn't redrawn between the two.
      const drawn = rowPanes();
      const labels = slots.findIndex((x) => x.type === "labels");
      const rest = slots.filter((_, i) => i !== labels);
      const panes = drawn.filter((_, i) => i !== labels);
      // Without Labels, the rest share its width and one gap more.
      const gap = labels < 0 || drawn.length < 2 ? 0 : drawn[1].getBoundingClientRect().left - drawn[0].getBoundingClientRect().right;
      const total = widthsOf(drawn).reduce((a, b) => a + b, 0) + gap;
      let w = labels < 0 ? widthsOf(drawn) : sharesFromRatios(rest.map((x) => defaultAr(x.type))).map((s) => s * total);
      const data = rest.findIndex((x) => x.type === "data");
      if (data >= 0) w = resizeOne(w, data, scrollOpeningAr("data")! * panes[data].getBoundingClientRect().height, PANE_MIN_PX);
      const nodelink = rest.findIndex((x) => x.type === "nodelink");
      const hops = rest.findIndex((x) => x.type === "hops");
      let slimmed = false;
      rest.forEach((x, i) => {
        const ar = x.type ? FIT_OPENING_AR[x.type] : undefined;
        if (ar === undefined || nodelink < 0) return;
        const h = panes[i].getBoundingClientRect().height;
        const target = Math.max(PANE_MIN_PX, ar * h);
        const give = w[i] - target;
        if (give <= 0) return;
        // Hops pays its part, down to its minimum; NodeLink is spared that much.
        const paid = hops < 0 ? 0 : Math.max(0, Math.min(FIT_OPENING_FROM_HOPS * h, w[hops] - PANE_MIN_PX));
        w = w.map((v, j) => (j === i ? target : j === nodelink ? v + give + paid : j === hops ? v - paid : v));
        slimmed = true;
      });
      if (labels >= 0) {
        const payers = [data, nodelink].filter((j) => j >= 0);
        w = makeRoom(w, labels, PANE_MIN_PX, PANE_MIN_PX + gap, payers, PANE_MIN_PX);
      }
      if (labels >= 0 || data >= 0 || slimmed) setShares(toShares(w));
    }
    if (!fit) centreFocused(rowRef.current!);
  }, [fit]);

  // A slot added from the header menu (right of the pane whose menu it was),
  // in Fit: it takes Tall 3:1's width at
  // the row's height, and the others pay for it in proportion to their room
  // above the minimum. In Scroll the row centres it (it has focus).
  const count = useRef(slots.length);
  useLayoutEffect(() => {
    const added = slots.length > count.current;
    count.current = slots.length;
    const row = rowRef.current!;
    if (!fit) {
      if (added) centreFocused(row);
      return;
    }
    const saved = paneRowStore.get().shares;
    const at = saved ? slots.findIndex((x) => saved[x.slot] === undefined) : -1;
    if (!saved || at < 0) return;
    const drawn = rowPanes();
    const first = drawn[0].getBoundingClientRect();
    // The Fit gap: the first pane's air from the row's edge.
    const gap = first.left - row.getBoundingClientRect().left;
    // The width the panes shared before this one came in, one gap fewer.
    const avail = row.clientWidth - slots.length * gap - 1;
    const old = slots.filter((_, i) => i !== at).map((x) => saved[x.slot]);
    const max = maxWidthsOf(drawn.filter((_, i) => i !== at));
    setShares(sharesWithNew(old, at, avail, TALL.ar * first.height, gap, PANE_MIN_PX, max));
  }, [fit, slots]);

  useLayoutEffect(() => {
    if (fit) return;
    const row = rowRef.current!;
    return onScrollFrame(row, () => focusAtCentre(row));
  }, [fit]);

  return (
    <div className="panes-shell">
      <div
        ref={rowRef}
        className={`panes${fit ? " is-fit" : ""}`}
        style={{ "--n": slots.length, "--pane-min": `${PANE_MIN_PX}px` } as CSSProperties}
      >
        {slots.map((x, i) => (
          <Fragment key={x.slot}>
            {fit && i > 0 && <PaneHandle index={i - 1} />}
            <Pane slot={x.slot} type={x.type} ar={x.ar} share={shares[i]}>
              {/* Keyed by type, so a new type mounts fresh content. A slot
                  waiting for its type has none. */}
              {x.type && <PaneContent key={x.type} slot={x.slot} type={x.type} />}
            </Pane>
          </Fragment>
        ))}
      </div>
    </div>
  );
}

// Memoised, so a handle drag re-renders the banners, not the panes' content:
// each canvas redraws on its own when its size changes.
const PaneContent = memo(function PaneContent({ slot, type }: { slot: SlotId; type: PaneType }) {
  return <>{CONTENT[type](slot)}</>;
});

// The Fit row's gap between panes `index` and `index + 1`, as a handle.
//   drag          move the gap; past a pane's minimum, push the next one
//   double-click  even out the two panes
// A press here is outside every pane, so it focuses nothing.
function PaneHandle({ index }: { index: number }) {
  const [dragging, setDragging] = useState(false);

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || gestureActive()) return;
    e.preventDefault();
    const el = e.currentTarget;
    const id = e.pointerId;
    const panes = rowPanes();
    const w0 = widthsOf(panes);
    const max = maxWidthsOf(panes);
    const x0 = e.clientX;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId === id) setShares(toShares(dragHandle(w0, index, ev.clientX - x0, PANE_MIN_PX, max)));
    };
    const finish = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("lostpointercapture", up);
      if (el.hasPointerCapture(id)) el.releasePointerCapture(id);
      setDragging(false);
    };
    const up = () => {
      finish();
      endGesture();
    };
    el.setPointerCapture(id);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("lostpointercapture", up);
    setDragging(true);
    beginGesture();
  };

  return (
    <div
      className={`pane-handle${dragging ? " is-dragging" : ""}`}
      role="separator"
      aria-orientation="vertical"
      onPointerDown={onPointerDown}
      onDoubleClick={() => {
        const panes = rowPanes();
        setShares(toShares(evenPair(widthsOf(panes), index, maxWidthsOf(panes))));
      }}
    />
  );
}
