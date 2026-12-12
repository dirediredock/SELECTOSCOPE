import { useSyncExternalStore } from "react";
import type { Store } from "../state/createStore";
import type { PaneType } from "../state/panes";
import type { SlotId } from "../state/paneRow";
import { CENSUS_MEASURES, FORMS, LABEL_SORTS, ORDERINGS, SERIATIONS } from "../controlOptions";
import { labelsOf, labelsPaneStore } from "../state/labelsPane";
import type { LabelsSettings } from "../state/labelsPane";
import { nodelinkOf, nodelinkPaneStore } from "../state/nodelinkPane";
import type { NodeLinkSettings } from "../state/nodelinkPane";
import { matrixOf, matrixPaneStore } from "../state/matrixPane";
import type { MatrixSettings } from "../state/matrixPane";
import { shellsOf, shellsPaneStore } from "../state/shellsPane";
import type { ShellsSettings } from "../state/shellsPane";
import { hopsOf, hopsPaneStore } from "../state/hopsPane";
import type { HopsSettings } from "../state/hopsPane";
import { STAGE_NAMES, datasetStore, waitStage } from "../state/dataset";
import type { Stage } from "../state/dataset";
import { useStore } from "../state/createStore";

// The subtitle beside a pane's title: what the pane's strip has chosen,
// in the strip's own words, so every header says what it shows even when
// another pane holds the strip. A readout only. A setting at its default that
// changes little (Shells' singletons apart, Spacing 0) adds nothing; the
// matrix names its form either way. Shells and Hops lead with the measure each
// lays out; NodeLink follows its dimensions with the dataset on screen. A
// hyphen sets each part apart, and where the header runs short the last part
// hides first, then the one before, the title never.

const SHELLS_LEAD = "Density";
const HOPS_LEAD = "Eccentricity";

const SEP = " - ";

// The lead, the readout's parts, then the tail, each after the first carrying
// its hyphen, so a part hides with its own. Lead and tail stay whole, as a
// dataset's title may hold a hyphen of its own; the readouts' words never do.
export const subtitleParts = (lead: string | null, readout: string, tail: string | null = null) => {
  const parts = readout.split(SEP);
  return [...(lead ? [lead] : []), ...parts, ...(tail ? [tail] : [])].map((p, i) => (i ? SEP + p : p));
};

export const quoteTitle = (title: string | null | undefined) => (title ? `'${title}'` : null);

const labelOf = <T extends { id: string; label: string }>(options: readonly T[], id: string) =>
  options.find((o) => o.id === id)!.label;

// The sort's name, and whether it runs backwards: short, so it fits Labels at
// its Minimum.
export const labelsSubtitle = ({ sort, reverse }: LabelsSettings) => {
  if (sort === "alpha" && reverse) return "Labels (Z–A)";
  return labelOf(LABEL_SORTS, sort) + (reverse ? " (Reversed)" : "");
};

// The layout's dimensions alone, its source untold (2D or 3D, force-directed
// or Bespoke); Interactive, a 2D simulation from whichever layout it started.
export const nodelinkSubtitle = ({ layout, live }: Pick<NodeLinkSettings, "layout" | "live">) =>
  live ? "2D (Interactive)" : layout === "fd3d" || layout === "own3d" ? "3D" : "2D";

export const matrixSubtitle = ({ seriation, form }: MatrixSettings) =>
  labelOf(SERIATIONS, seriation) + SEP + labelOf(FORMS, form);

export const shellsSubtitle = ({ ordering, group }: Pick<ShellsSettings, "ordering" | "group">) =>
  labelOf(ORDERINGS, ordering) + (group ? " (Grouped)" : "");

// The shape order, as its measure, even at Spacing 0, where the lines don't
// slide but the sweep still follows the order. "Commonality" is the matrix's
// word alone.
export const hopsSubtitle = ({ measure }: Pick<HopsSettings, "measure">) => labelOf(CENSUS_MEASURES, measure);

export function paneSubtitle(type: PaneType, slot: SlotId): string | null {
  switch (type) {
    case "labels":
      return labelsSubtitle(labelsOf(slot));
    case "nodelink":
      return nodelinkSubtitle(nodelinkOf(slot));
    case "matrix":
      return matrixSubtitle(matrixOf(slot));
    case "shells":
      return shellsSubtitle(shellsOf(slot));
    case "hops":
      return hopsSubtitle(hopsOf(slot));
    case "data":
      return null;
  }
}

const STORES: Record<PaneType, Store<object> | null> = {
  data: null,
  labels: labelsPaneStore,
  nodelink: nodelinkPaneStore,
  matrix: matrixPaneStore,
  shells: shellsPaneStore,
  hops: hopsPaneStore,
};

const never = () => () => {};

// The snapshot is a string, so the header renders again only when the text
// changes, not on every rotation or Interactive tick.
// The stages a pane's pattern waits on, as its settings stand.
function stagesOf(type: PaneType, slot: SlotId): Stage[] {
  switch (type) {
    case "labels": {
      const { sort } = labelsOf(slot);
      return sort === "onion" ? ["shells"] : [];
    }
    case "nodelink": {
      const { layout, live } = nodelinkOf(slot);
      return live || layout === "fd" ? ["harmonics", "fd2d"] : layout === "fd3d" ? ["fd3d"] : [];
    }
    case "matrix":
      return [matrixOf(slot).seriation.startsWith("pc") ? "components" : "harmonics"];
    case "shells":
      return ["shells"];
    case "hops":
      return ["hops"];
    case "data":
      return [];
  }
}

// What the strip has chosen, beside the pane's lead or tail, or, while the
// stage the pane draws from runs, that stage's name alone. NodeLink follows
// its dimensions with the dataset's title, none until a graph is on screen.
// A slot waiting for its type (null) has none.
export function usePaneSubtitle(slot: SlotId, pane: PaneType | null): string[] | null {
  // Data reads no store, so a waiting slot reads as it does (and the hooks
  // keep their order).
  const type = pane ?? "data";
  const store = STORES[type];
  const chosen = useSyncExternalStore(store ? store.subscribe : never, () => paneSubtitle(type, slot));
  const stages = useSyncExternalStore(store ? store.subscribe : never, () => stagesOf(type, slot).join(","));
  const waiting = useStore(datasetStore, (s) => {
    const stage = s.graph && stages ? waitStage(s, stages.split(",") as Stage[]) : null;
    return stage && s.stages[stage].status === "running" ? STAGE_NAMES[stage] : null;
  });
  const lead = type === "shells" ? SHELLS_LEAD : type === "hops" ? HOPS_LEAD : null;
  const tail = useStore(datasetStore, (s) => (type === "nodelink" ? quoteTitle(s.graph?.title) : null));
  if (!pane) return null;
  if (waiting) return [waiting];
  return chosen === null ? null : subtitleParts(lead, chosen, tail);
}
