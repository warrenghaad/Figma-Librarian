/**
 * FI-17: rows for the registry tables (lib/db/src/schema/component-registry.ts), built
 * without a database connection. Field names match the Drizzle schema, so a writer can
 * insert them directly. Writing them is out of scope here.
 */
import { AXIS_IDS } from "@workspace/wireframe-librarian";
import type { ImportResult } from "./types";

export type ImportStatus = "success" | "partial" | "failed";

/** failed: any validation error. partial: some components hit no family rule. success: otherwise. */
export function importStatus(result: ImportResult): ImportStatus {
  if (!result.validation.valid) return "failed";
  if (result.summary.unmappedComponents.length > 0) return "partial";
  return "success";
}

export function toRegistryRows(result: ImportResult) {
  return {
    libraryRegistry: {
      organization: result.organization,
      libraryName: result.libraryName,
      figmaFileId: result.figmaFileKey,
      manifest: result.manifest,
      enabledAxes: [...AXIS_IDS] as string[],
      customRules: null,
    },
    /** organizationId is the library_registry row id, known only after that insert. */
    componentMappings: result.componentMappings.map((m) => ({
      figmaComponentId: m.figmaNodeId,
      figmaComponentName: m.figmaName,
      manifestComponentId: m.manifestComponentId,
      family: m.family,
      tier: m.tier,
      shape: m.shape,
      axes: m.axes,
      maxAxes: m.maxAxes,
      variants: m.variants,
    })),
    extractedTokens: (["colors", "sizes", "strokes"] as const).map((name) => ({ name, tokens: result.tokens[name] })),
    importHistory: {
      organization: result.organization,
      figmaFileId: result.figmaFileKey,
      totalComponents: result.summary.totalComponents,
      totalVariants: result.summary.totalVariants,
      unmappedComponents: result.summary.unmappedComponents,
      errors: result.validation.errors,
      status: importStatus(result),
    },
  };
}
