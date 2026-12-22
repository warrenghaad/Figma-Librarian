/**
 * FI-16: the whole import as one pure function over a Figma file, plus a thin
 * wrapper that adds the single network call.
 */
import { collectComponents, fetchFigmaFile, type FetchLike } from "./extract";
import { buildManifest } from "./manifest";
import { mapComponents } from "./mapper";
import { extractTokens } from "./tokens";
import { mergeValidation, validateManifest, validateMappings } from "./validator";
import type { FigmaFile, ImportOptions, ImportResult } from "./types";

export function runImport(file: FigmaFile, options: ImportOptions): ImportResult {
  if (!options.organization.trim()) throw new Error("organization is required");
  const libraryName = options.libraryName?.trim() || options.organization;

  const { components: sources, instancesSkipped } = collectComponents(file);
  const { mappings, warnings: idWarnings } = mapComponents(sources);
  const tokens = extractTokens(sources, mappings);
  const manifest = buildManifest({ libraryName, figmaFileKey: options.figmaFileKey, sources, mappings, tokens });

  const validation = mergeValidation(
    { valid: true, errors: [], warnings: idWarnings },
    validateMappings(mappings),
    validateManifest(manifest),
  );

  return {
    organization: options.organization,
    libraryName,
    figmaFileKey: options.figmaFileKey,
    timestamp: options.now,
    manifest,
    componentMappings: mappings,
    tokens,
    summary: {
      totalComponents: mappings.length,
      totalVariants: mappings.reduce((n, m) => n + m.variants.length, 0),
      instancesSkipped,
      unmappedComponents: mappings.filter((m) => !m.matched.family).map((m) => m.figmaName),
    },
    validation,
  };
}

export async function importFromFigma(
  args: ImportOptions & { accessToken: string; fetchImpl?: FetchLike },
): Promise<ImportResult> {
  const file = await fetchFigmaFile({ fileKey: args.figmaFileKey, accessToken: args.accessToken, fetchImpl: args.fetchImpl });
  return runImport(file, args);
}
