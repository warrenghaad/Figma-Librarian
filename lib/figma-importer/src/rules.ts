/**
 * Classification rules as data. Changing how components are classified means editing
 * these tables, not prose. Each table is applied by a function in mapper.ts.
 * See docs/requirements/figma-import.md, FI-06 to FI-10.
 */
import type { AxisCoords } from "@workspace/wireframe-librarian";
import type { Shape } from "./types";

export interface KeywordRule<T> {
  /** Whole words, lowercase. A rule matches when any one of them is a word of the name. */
  words: string[];
  value: T;
}

/** FI-06: first match wins, checked in this order. Specific families come before generic UI words. */
export const FAMILY_RULES: KeywordRule<string>[] = [
  { words: ["entity", "relation", "relationship", "node"], value: "knowledge-graph" },
  { words: ["task", "workflow", "step", "process"], value: "workflow" },
  { words: ["button", "input", "card", "modal", "header", "nav", "navigation", "badge", "icon"], value: "tier1" },
];
export const DEFAULT_FAMILY = "tier1";

/** FI-07: a frame/page named "Tier 1".."Tier 4" decides the tier before any keyword. */
export const TIER_PATH_PATTERN = /\btier\s*([1-4])\b/i;

/** FI-07: keyword fallback when no enclosing frame or page names a tier. */
export const TIER_RULES: KeywordRule<number>[] = [
  { words: ["primitive", "primitives", "atom", "atoms"], value: 1 },
  { words: ["molecule", "molecules", "composite"], value: 2 },
  { words: ["organism", "organisms", "section"], value: 3 },
  { words: ["template", "templates", "page"], value: 4 },
];
export const DEFAULT_TIER = 2;

/** FI-08: name keywords decide the shape first. */
export const SHAPE_RULES: KeywordRule<Shape>[] = [
  { words: ["circle", "ellipse", "oval"], value: "ellipse" },
  { words: ["arrow", "edge", "connector"], value: "arrow" },
  { words: ["container", "group"], value: "container" },
  { words: ["rounded"], value: "rounded-rect" },
];
/** FI-08: otherwise width/height outside [MIN, MAX] is a rectangle, anything else a rounded-rect. */
export const RECTANGLE_ASPECT = { min: 0.6, max: 1.6 };
export const DEFAULT_SHAPE: Shape = "rounded-rect";

/** FI-09: manifest id prefix per family. Unknown families use the family name itself. */
export const FAMILY_ID_PREFIX: Record<string, string> = {
  tier1: "prim",
  "knowledge-graph": "kg",
  workflow: "wf",
};
export const ID_SLUG_MAX_LENGTH = 40;

/** FI-10: A1 (shape semantics) per shape. */
export const SHAPE_A1: Record<Shape, number> = {
  rectangle: 0,
  "rounded-rect": 0,
  ellipse: 1,
  container: 1,
  arrow: 2,
};

/** FI-10: every other default axis is fixed; the importer does not guess colour, size or density. */
export const DEFAULT_AXES: Omit<AxisCoords, "a1"> = { a2: 0, a3: 2, a4: 0, a5: 1 };

/** FI-10: ceilings per shape. Lines and arrows have less shape range and more stroke range. */
export function maxAxesForShape(shape: Shape): AxisCoords {
  const linear = shape === "arrow";
  return { a1: linear ? 2 : 3, a2: 4, a3: 4, a4: linear ? 4 : 3, a5: 4 };
}
