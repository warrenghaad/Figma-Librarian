import { Router, type IRouter } from "express";
import { ControlAcquisitionParams } from "@workspace/api-zod";
import { acquisitionStatus, setAcquisitionPaused } from "../lib/acquisition/worker";
import { assertManifestWriteAllowed } from "../lib/promotion";

const router: IRouter = Router();
// Same development-only, same-origin restriction as the knowledge editor.
router.use("/librarian/acquisition", (req, res, next) => {
  try {
    assertManifestWriteAllowed();
    if (req.method !== "GET") {
      const origin = req.get("origin");
      if (!origin || new URL(origin).host !== req.get("host")) throw new Error("Acquisition control must come from this workspace");
    }
    next();
  } catch (e) { res.status(403).json({ message: e instanceof Error ? e.message : "Read-only workspace" }); }
});
router.get("/librarian/acquisition", async (_req, res) => {
  res.json(await acquisitionStatus());
});
router.post("/librarian/acquisition/:action", async (req, res) => {
  const parsed = ControlAcquisitionParams.safeParse(req.params);
  if (!parsed.success) { res.status(400).json({ message: parsed.error.message }); return; }
  setAcquisitionPaused(parsed.data.action === "pause");
  res.json(await acquisitionStatus());
});
export default router;
