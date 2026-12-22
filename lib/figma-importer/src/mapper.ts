/**
 * Pure functions that turn SourceComponents into ComponentMappings (FI-06 to FI-11).
 */
import type { AxisCoords } from "@workspace/wireframe-librarian";
import {
  DEFAULT_AXES,
  DEFAULT_FAMILY,
  DEFAULT_SHAPE,
  DEFAULT_TIER,
  FAMILY_ID_PREFIX,
  FAMILY_RULES,
  ID_SLUG_MAX_LENGTH,
  RECTANGLE_ASPECT,
  SHAPE_A1,
  SHAPE_RULES,
  TIER_PATH_PATTERN,
  TIER_RULES,
  maxAxesForShape,
  type KeywordRule,
} from "./rules";
import type { ComponentMapping, Shape, SourceComponent } from "./types";

/** Lowercase words of a name: "Button/Primary - Large" -> ["button", "primary", "large"]. */
export function nameWords(name: string): string[] {
  return name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}

/** "Text Input / Large!" -> "text-input-large", cut to ID_SLUG_MAX_LENGTH without a trailing dash. */
export function slugify(name: string): string {
  return nameWords(name).join("-").slice(0, ID_SLUG_MAX_LENGTH).replace(/-+$/, "");
}

/** First rule (in table order) that has a word in `words`, or undefined. */
export function matchKeywordRule<T>(rules: KeywordRule<T>[], words: string[]): T | undefined {
  const set = new Set(words);
  return rules.find((rule) => rule.words.some((w) => set.has(w)))?.value;
}

/** FI-06 */
export function classifyFamily(name: string): { family: string; matched: boolean } {
  const family = matchKeywordRule(FAMILY_RULES, nameWords(name));
  return family === undefined ? { family: DEFAULT_FAMILY, matched: false } : { family, matched: true };
}

/** FI-07: innermost enclosing frame naming a tier wins, then name keywords, then the default. */
export function classifyTier(name: string, path: string[]): { tier: number; matched: boolean } {
  for (const segment of [...path].reverse()) {
    const m = TIER_PATH_PATTERN.exec(segment);
    if (m) return { tier: Number(m[1]), matched: true };
  }
  const tier = matchKeywordRule(TIER_RULES, nameWords(name));
  return tier === undefined ? { tier: DEFAULT_TIER, matched: false } : { tier, matched: true };
}

/** FI-08 */
export function classifyShape(name: string, width: number, height: number): { shape: Shape; matched: boolean } {
  const byName = matchKeywordRule(SHAPE_RULES, nameWords(name));
  if (byName) return { shape: byName, matched: true };
  if (width > 0 && height > 0) {
    const aspect = width / height;
    if (aspect < RECTANGLE_ASPECT.min || aspect > RECTANGLE_ASPECT.max) return { shape: "rectangle", matched: true };
  }
  return { shape: DEFAULT_SHAPE, matched: false };
}

/** FI-09: "<prefix>.<shape>.<slug>" */
export function buildComponentId(family: string, shape: Shape, name: string): string {
  const prefix = FAMILY_ID_PREFIX[family] ?? family;
  return `${prefix}.${shape}.${slugify(name) || "unnamed"}`;
}

/** FI-09: keep the first id as is; later duplicates get -2, -3 ... in document order. */
export function disambiguateIds(ids: string[]): { ids: string[]; renamed: Array<{ from: string; to: string }> } {
  const used = new Set<string>();
  const renamed: Array<{ from: string; to: string }> = [];
  const out = ids.map((id) => {
    if (!used.has(id)) {
      used.add(id);
      return id;
    }
    let n = 2;
    while (used.has(`${id}-${n}`)) n++;
    const next = `${id}-${n}`;
    used.add(next);
    renamed.push({ from: id, to: next });
    return next;
  });
  return { ids: out, renamed };
}

/** FI-10 */
export function defaultAxesForShape(shape: Shape): AxisCoords {
  return { a1: SHAPE_A1[shape], ...DEFAULT_AXES };
}

/** FI-06 to FI-10 for one component, before id disambiguation. */
export function mapComponent(source: SourceComponent): ComponentMapping {
  const { family, matched: familyMatched } = classifyFamily(source.name);
  const { tier, matched: tierMatched } = classifyTier(source.name, source.path);
  const { shape, matched: shapeMatched } = classifyShape(source.name, source.width, source.height);
  return {
    figmaNodeId: source.nodeId,
    figmaName: source.name,
    manifestComponentId: buildComponentId(family, shape, source.name),
    family,
    tier,
    shape,
    axes: defaultAxesForShape(shape),
    maxAxes: maxAxesForShape(shape),
    variants: source.variants,
    matched: { family: familyMatched, tier: tierMatched, shape: shapeMatched },
  };
}

/** FI-11: map all components and make every manifest id unique. */
export function mapComponents(sources: SourceComponent[]): { mappings: ComponentMapping[]; warnings: string[] } {
  const draft = sources.map(mapComponent);
  const { ids, renamed } = disambiguateIds(draft.map((m) => m.manifestComponentId));
  const mappings = draft.map((m, i) => ({ ...m, manifestComponentId: ids[i] }));
  const warnings = renamed.map((r) => `Duplicate component id "${r.from}" renamed to "${r.to}"`);
  return { mappings, warnings };
}
