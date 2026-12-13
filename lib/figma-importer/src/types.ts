/**
 * Data types for the Figma import pipeline.
 * Every requirement ID (FI-xx) refers to docs/requirements/figma-import.md.
 */
import type { AxisCoords, Manifest } from "@workspace/wireframe-librarian";

/* ------------------------------------------------------------------ */
/* Figma REST API shapes (only the fields this importer reads)         */
/* ------------------------------------------------------------------ */

export interface FigmaColor {
  r: number;
  g: number;
  b: number;
  a?: number;
}

export interface FigmaPaint {
  type: string;
  visible?: boolean;
  color?: FigmaColor;
  opacity?: number;
}

export interface FigmaNode {
  id: string;
  name: string;
  type: string;
  visible?: boolean;
  children?: FigmaNode[];
  fills?: FigmaPaint[];
  strokes?: FigmaPaint[];
  /** Figma puts strokeWeight on the node, not on each stroke paint. */
  strokeWeight?: number;
  absoluteBoundingBox?: { x: number; y: number; width: number; height: number };
  /** Present on INSTANCE nodes; never used to select components (FI-04). */
  componentId?: string;
}

/** Response of GET https://api.figma.com/v1/files/:key */
export interface FigmaFile {
  name: string;
  document: FigmaNode;
}

/* ------------------------------------------------------------------ */
/* Pipeline shapes                                                     */
/* ------------------------------------------------------------------ */

/** One variant (a COMPONENT inside a COMPONENT_SET). FI-05 */
export interface SourceVariant {
  nodeId: string;
  name: string;
  properties: Record<string, string>;
}

/** One importable component: a standalone COMPONENT or a COMPONENT_SET. FI-03 */
export interface SourceComponent {
  nodeId: string;
  name: string;
  kind: "component" | "component-set";
  /** Page name followed by the names of enclosing frames/sections, outermost first. */
  path: string[];
  width: number;
  height: number;
  fills: FigmaPaint[];
  strokeWeight: number | null;
  variants: SourceVariant[];
}

export type Shape = "ellipse" | "arrow" | "container" | "rounded-rect" | "rectangle";

/** Which classification came from a rule and which fell back to the default. FI-09 */
export interface RuleMatches {
  family: boolean;
  tier: boolean;
  shape: boolean;
}

export interface ComponentMapping {
  figmaNodeId: string;
  figmaName: string;
  manifestComponentId: string;
  family: string;
  tier: number;
  shape: Shape;
  axes: AxisCoords;
  maxAxes: AxisCoords;
  variants: SourceVariant[];
  matched: RuleMatches;
}

export interface ExtractedTokens {
  /** token name -> lowercase #rrggbb */
  colors: Record<string, string>;
  /** token name -> width in px (rounded) */
  sizes: Record<string, number>;
  /** token name -> stroke weight in px */
  strokes: Record<string, number>;
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export interface ImportOptions {
  figmaFileKey: string;
  organization: string;
  libraryName?: string;
  /** ISO timestamp; injected so results are reproducible in tests. */
  now: string;
}

export interface ImportResult {
  organization: string;
  libraryName: string;
  figmaFileKey: string;
  timestamp: string;
  manifest: Manifest;
  componentMappings: ComponentMapping[];
  tokens: ExtractedTokens;
  summary: {
    totalComponents: number;
    totalVariants: number;
    instancesSkipped: number;
    unmappedComponents: string[];
  };
  validation: ValidationResult;
}
