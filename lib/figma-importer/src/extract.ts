/**
 * Reading a Figma file: the one network call (FI-02) and the pure walk that
 * selects components (FI-03, FI-04) and variants (FI-05).
 */
import type { FigmaFile, FigmaNode, SourceComponent, SourceVariant } from "./types";

export const FIGMA_API_BASE = "https://api.figma.com/v1";

/** FI-01: accept a raw file key or any figma.com file/design/board URL. */
export function parseFigmaFileKey(input: string): string {
  const trimmed = input.trim();
  if (/^[A-Za-z0-9]{6,}$/.test(trimmed)) return trimmed;

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error(`Not a Figma file key or URL: "${input}"`);
  }
  if (!/(^|\.)figma\.com$/.test(url.hostname)) {
    throw new Error(`Not a figma.com URL: "${input}"`);
  }
  const parts = url.pathname.split("/").filter(Boolean);
  const kindIndex = parts.findIndex((p) => ["file", "design", "board", "proto"].includes(p));
  if (kindIndex === -1 || !parts[kindIndex + 1]) {
    throw new Error(`No file key in Figma URL: "${input}"`);
  }
  // Branch URLs: /design/:fileKey/branch/:branchKey/... -> the branch key is the file to read.
  if (parts[kindIndex + 2] === "branch" && parts[kindIndex + 3]) return parts[kindIndex + 3];
  return parts[kindIndex + 1];
}

export class FigmaApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "FigmaApiError";
  }
}

export type FetchLike = (
  url: string,
  init: { headers: Record<string, string> },
) => Promise<{ ok: boolean; status: number; statusText: string; json(): Promise<unknown> }>;

/** FI-02: exactly one GET per import. `fetchImpl` is injected so tests never reach the network. */
export async function fetchFigmaFile(args: {
  fileKey: string;
  accessToken: string;
  fetchImpl?: FetchLike;
}): Promise<FigmaFile> {
  if (!args.accessToken) throw new Error("A Figma access token is required");
  const doFetch = args.fetchImpl ?? (globalThis.fetch as unknown as FetchLike);
  const res = await doFetch(`${FIGMA_API_BASE}/files/${encodeURIComponent(args.fileKey)}`, {
    headers: { "X-Figma-Token": args.accessToken },
  });
  if (!res.ok) {
    throw new FigmaApiError(res.status, `Figma API error: ${res.status} ${res.statusText}`);
  }
  return assertFigmaFile(await res.json());
}

/** FI-02: reject anything that is not shaped like a Figma file before walking it. */
export function assertFigmaFile(value: unknown): FigmaFile {
  const v = value as Partial<FigmaFile> | null;
  if (!v || typeof v !== "object" || !v.document || !Array.isArray(v.document.children)) {
    throw new Error("Response is not a Figma file (missing document.children)");
  }
  return { name: typeof v.name === "string" ? v.name : "", document: v.document };
}

/** FI-05: "Size=Large, State=Hover" -> { Size: "Large", State: "Hover" }. Parts without "=" are ignored. */
export function parseVariantName(name: string): Record<string, string> {
  const props: Record<string, string> = {};
  for (const part of name.split(",")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (key) props[key] = value;
  }
  return props;
}

function toSource(node: FigmaNode, path: string[], kind: SourceComponent["kind"]): SourceComponent {
  const sizeNode = kind === "component-set" ? (node.children?.find((c) => c.type === "COMPONENT") ?? node) : node;
  const box = sizeNode.absoluteBoundingBox;
  const variants: SourceVariant[] =
    kind === "component-set"
      ? (node.children ?? [])
          .filter((c) => c.type === "COMPONENT")
          .map((c) => ({ nodeId: c.id, name: c.name, properties: parseVariantName(c.name) }))
      : [];
  return {
    nodeId: node.id,
    name: node.name,
    kind,
    path,
    width: box?.width ?? 0,
    height: box?.height ?? 0,
    fills: sizeNode.fills ?? [],
    strokeWeight: sizeNode.strokes && sizeNode.strokes.length > 0 ? (sizeNode.strokeWeight ?? null) : null,
    variants,
  };
}

/**
 * FI-03 / FI-04: walk the document in order and return every COMPONENT_SET and every
 * COMPONENT that is not inside a COMPONENT_SET. INSTANCE nodes are counted, never returned,
 * and the walk does not descend into components or instances.
 */
export function collectComponents(file: FigmaFile): { components: SourceComponent[]; instancesSkipped: number } {
  const components: SourceComponent[] = [];
  let instancesSkipped = 0;

  const walk = (node: FigmaNode, path: string[]) => {
    switch (node.type) {
      case "COMPONENT_SET":
        components.push(toSource(node, path, "component-set"));
        return;
      case "COMPONENT":
        components.push(toSource(node, path, "component"));
        return;
      case "INSTANCE":
        instancesSkipped++;
        return;
      default:
        for (const child of node.children ?? []) walk(child, [...path, node.name]);
    }
  };

  for (const page of file.document.children ?? []) {
    for (const child of page.children ?? []) walk(child, [page.name]);
  }
  return { components, instancesSkipped };
}
