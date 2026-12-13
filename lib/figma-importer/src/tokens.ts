/**
 * Token extraction (FI-12) and manifest token assembly (FI-13). Pure functions.
 */
import type { ManifestTokens } from "@workspace/wireframe-librarian";
import type { ComponentMapping, ExtractedTokens, FigmaColor, FigmaPaint, SourceComponent } from "./types";

/** Fixed manifest tokens the importer does not try to infer. */
export const BASE_TOKENS = {
  ink: "#000000",
  paper: "#ffffff",
  accent: "#0066cc",
  tintSteps: [0.1, 0.2, 0.3, 0.4, 0.5],
  sizeAspect: 1,
  sizeRatio: 1.25,
} as const;
export const MAX_PALETTE = 5;
export const MAX_SIZE_STEPS = 10;

/** {r,g,b} in 0..1 -> lowercase "#rrggbb" (alpha ignored). */
export function rgbToHex(color: FigmaColor): string {
  const channel = (x: number) =>
    Math.round(Math.min(1, Math.max(0, x)) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${channel(color.r)}${channel(color.g)}${channel(color.b)}`;
}

/** First visible SOLID paint, or undefined. */
export function firstSolidColor(fills: FigmaPaint[]): string | undefined {
  const paint = fills.find((p) => p.type === "SOLID" && p.visible !== false && p.color);
  return paint?.color ? rgbToHex(paint.color) : undefined;
}

/**
 * FI-12: one colour, size and stroke token per component, keyed by its manifest id.
 * Only component nodes are read, never arbitrary frames.
 */
export function extractTokens(sources: SourceComponent[], mappings: ComponentMapping[]): ExtractedTokens {
  const tokens: ExtractedTokens = { colors: {}, sizes: {}, strokes: {} };
  sources.forEach((source, i) => {
    const id = mappings[i].manifestComponentId;
    const color = firstSolidColor(source.fills);
    if (color) tokens.colors[`color.${id}`] = color;
    if (source.width > 0) tokens.sizes[`size.${id}`] = Math.round(source.width);
    if (source.strokeWeight !== null && source.strokeWeight > 0) tokens.strokes[`stroke.${id}`] = source.strokeWeight;
  });
  return tokens;
}

function uniqueInOrder<T>(values: T[]): T[] {
  return [...new Set(values)];
}

/** FI-13 */
export function buildManifestTokens(tokens: ExtractedTokens): ManifestTokens {
  return {
    ink: BASE_TOKENS.ink,
    paper: BASE_TOKENS.paper,
    accent: BASE_TOKENS.accent,
    palette: uniqueInOrder(Object.values(tokens.colors)).slice(0, MAX_PALETTE),
    tintSteps: [...BASE_TOKENS.tintSteps],
    sizeScale: {
      widths: uniqueInOrder(Object.values(tokens.sizes))
        .sort((a, b) => a - b)
        .slice(0, MAX_SIZE_STEPS),
      aspect: BASE_TOKENS.sizeAspect,
      ratio: BASE_TOKENS.sizeRatio,
    },
    strokeScale: uniqueInOrder(Object.values(tokens.strokes)).sort((a, b) => a - b),
    dashVocabulary: {},
  };
}
