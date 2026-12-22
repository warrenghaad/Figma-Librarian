/**
 * FI-14: assemble a Librarian manifest from mappings and tokens. Pure.
 */
import type { Manifest, ManifestComponent } from "@workspace/wireframe-librarian";
import { buildManifestTokens } from "./tokens";
import type { ComponentMapping, ExtractedTokens, SourceComponent } from "./types";

export const IMPORTED_MANIFEST_VERSION = "1.0.0";

export function toManifestComponent(
  mapping: ComponentMapping,
  source: SourceComponent,
  figmaFileKey: string,
): ManifestComponent {
  return {
    id: mapping.manifestComponentId,
    family: mapping.family,
    tier: mapping.tier,
    shape: mapping.shape,
    axes: { ...mapping.axes },
    maxAxes: { ...mapping.maxAxes },
    figmaNodeId: mapping.figmaNodeId,
    fileKey: figmaFileKey,
    // Inferred by keyword rules, so a person still has to approve it.
    mappingStatus: "pending-review",
    sourceMetadata: {
      fileKey: figmaFileKey,
      nodeId: mapping.figmaNodeId,
      page: source.path[0],
    },
  };
}

export function buildManifest(args: {
  libraryName: string;
  figmaFileKey: string;
  sources: SourceComponent[];
  mappings: ComponentMapping[];
  tokens: ExtractedTokens;
}): Manifest {
  return {
    name: args.libraryName,
    version: IMPORTED_MANIFEST_VERSION,
    tokens: buildManifestTokens(args.tokens),
    components: args.mappings.map((m, i) => toManifestComponent(m, args.sources[i], args.figmaFileKey)),
  };
}
