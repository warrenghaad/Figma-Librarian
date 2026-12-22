/**
 * FI-18: HTTP wrapper around the figma-importer functions.
 * The router is NOT mounted in routes/index.ts; mounting it is a separate decision.
 * All logic lives in handleFigmaImport, which is a plain async function and is tested
 * without Express or the network.
 */
import { Router, type IRouter } from "express";
import {
  FigmaApiError,
  importFromFigma,
  parseFigmaFileKey,
  type FetchLike,
  type ImportResult,
} from "@workspace/figma-importer";

export interface FigmaImportBody {
  /** File key or figma.com URL. */
  figmaFile?: unknown;
  organization?: unknown;
  libraryName?: unknown;
}

export interface HandlerResponse {
  status: number;
  body: { success: true; result: ImportResult } | { success: false; errors: string[]; result?: ImportResult };
}

export interface HandlerDeps {
  /** Read from the server's environment, never from the request body. */
  accessToken: string | undefined;
  now: () => string;
  fetchImpl?: FetchLike;
}

export async function handleFigmaImport(body: FigmaImportBody, deps: HandlerDeps): Promise<HandlerResponse> {
  const missing = (["figmaFile", "organization"] as const).filter(
    (k) => typeof body[k] !== "string" || !(body[k] as string).trim(),
  );
  if (missing.length) {
    return { status: 400, body: { success: false, errors: missing.map((k) => `Missing required field: ${k}`) } };
  }
  if (!deps.accessToken) {
    return { status: 503, body: { success: false, errors: ["FIGMA_ACCESS_TOKEN is not configured on the server"] } };
  }

  let figmaFileKey: string;
  try {
    figmaFileKey = parseFigmaFileKey(body.figmaFile as string);
  } catch (err) {
    return { status: 400, body: { success: false, errors: [(err as Error).message] } };
  }

  try {
    const result = await importFromFigma({
      figmaFileKey,
      organization: body.organization as string,
      libraryName: typeof body.libraryName === "string" ? body.libraryName : undefined,
      now: deps.now(),
      accessToken: deps.accessToken,
      fetchImpl: deps.fetchImpl,
    });
    if (!result.validation.valid) {
      return { status: 422, body: { success: false, errors: result.validation.errors, result } };
    }
    return { status: 200, body: { success: true, result } };
  } catch (err) {
    if (err instanceof FigmaApiError) {
      return { status: 502, body: { success: false, errors: [err.message] } };
    }
    return { status: 500, body: { success: false, errors: [err instanceof Error ? err.message : String(err)] } };
  }
}

const router: IRouter = Router();

router.post("/figma/import", async (req, res) => {
  const out = await handleFigmaImport((req.body ?? {}) as FigmaImportBody, {
    accessToken: process.env.FIGMA_ACCESS_TOKEN,
    now: () => new Date().toISOString(),
  });
  res.status(out.status).json(out.body);
});

// FI-18: import history is not stored yet, so status is not faked.
router.get("/figma/import/status/:organization", (_req, res) => {
  res.status(501).json({ success: false, errors: ["Import status is not implemented: nothing is persisted yet"] });
});

export default router;
