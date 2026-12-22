import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useGetAcquisitionStatus, useControlAcquisition, getGetAcquisitionStatusQueryKey,
  type AcquisitionStatus, type AcquisitionFile,
} from "@workspace/api-client-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Clock, ExternalLink, Loader2, Pause, Play, XCircle } from "lucide-react";

/**
 * Live view of the Figma import queue: one card per file, with each page or
 * Ready-for-dev section shown as it downloads. Polls every 2 s while work is
 * moving and every 10 s when idle.
 */

const ACTIVE = new Set(["outlining", "downloading", "assembling"]);
const ORDER = ["downloading", "assembling", "outlining", "discovered", "ready", "failed", "unavailable"];

const FILE_LABEL: Record<string, string> = {
  discovered: "Waiting", outlining: "Reading file", downloading: "Downloading", assembling: "Assembling",
  ready: "Imported", failed: "Failed", unavailable: "No access",
};
const FILE_TONE: Record<string, string> = {
  ready: "border-emerald-300 bg-emerald-50 text-emerald-800",
  downloading: "border-sky-300 bg-sky-50 text-sky-800",
  outlining: "border-sky-300 bg-sky-50 text-sky-800",
  assembling: "border-sky-300 bg-sky-50 text-sky-800",
  discovered: "border-muted-foreground/30 text-muted-foreground",
  failed: "border-red-300 bg-red-50 text-red-800",
  unavailable: "border-amber-300 bg-amber-50 text-amber-900",
};

function partsDone(file: AcquisitionFile) {
  return file.parts.filter(p => p.status === "done").length;
}

export function fileProgress(file: AcquisitionFile): number {
  if (file.status === "ready") return 100;
  if (!file.parts.length) return 0;
  return Math.round((partsDone(file) / file.parts.length) * 100);
}

function when(iso?: string | null) {
  if (!iso) return "";
  const ms = Date.parse(iso) - Date.now();
  const mins = Math.round(Math.abs(ms) / 60_000);
  const span = mins < 1 ? "under a minute" : mins < 60 ? `${mins} min` : `${Math.round(mins / 60)} h`;
  return ms > 0 ? `in ${span}` : `${span} ago`;
}

function PartDot({ status }: { status: string }) {
  if (status === "done") return <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-label="done" />;
  if (status === "running") return <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-600" aria-label="downloading" />;
  if (status === "failed") return <XCircle className="h-3.5 w-3.5 text-red-600" aria-label="failed" />;
  return <Clock className="h-3.5 w-3.5 text-muted-foreground" aria-label="queued" />;
}

function FileCard({ file }: { file: AcquisitionFile }) {
  const [open, setOpen] = useState(ACTIVE.has(file.status));
  const pct = fileProgress(file);
  const byPage = useMemo(() => {
    const groups = new Map<string, AcquisitionFile["parts"]>();
    for (const p of file.parts) {
      const key = p.pageName ?? "";
      groups.set(key, [...(groups.get(key) ?? []), p]);
    }
    return [...groups.entries()];
  }, [file.parts]);
  const waitingNote = file.status === "discovered" && file.lastError;

  return (
    <Card className="p-4 space-y-3" data-testid={`import-file-${file.fileKey}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="truncate font-semibold">{file.name ?? file.fileKey}</h3>
            <a href={`https://www.figma.com/design/${file.fileKey}?m=dev`} target="_blank" rel="noreferrer"
              className="text-muted-foreground hover:text-foreground" aria-label="Open in Figma Dev Mode">
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
          <p className="font-mono text-[11px] text-muted-foreground">
            {file.fileKey}{file.discoveredVia?.length ? ` · from ${file.discoveredVia.join(", ")}` : ""}
          </p>
        </div>
        <Badge variant="outline" className={`shrink-0 text-[11px] ${FILE_TONE[file.status] ?? ""}`} data-testid="import-file-status">
          {ACTIVE.has(file.status) && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
          {FILE_LABEL[file.status] ?? file.status}
        </Badge>
      </div>

      <div className="space-y-1">
        <Progress value={pct} aria-label={`${pct}% imported`} />
        <div className="flex justify-between text-[11px] text-muted-foreground">
          <span>
            {file.parts.length
              ? `${partsDone(file)} of ${file.parts.length} ${file.parts.length === 1 ? "part" : "parts"} downloaded`
              : file.status === "ready" ? "Imported" : "Not started"}
          </span>
          <span>
            {file.status === "ready" && file.candidateCount != null ? `${file.candidateCount} components and frames found` : `${pct}%`}
          </span>
        </div>
      </div>

      {waitingNote && (
        <p className="text-xs text-muted-foreground">
          {file.lastError}{file.nextAttemptAt ? ` · checking again ${when(file.nextAttemptAt)}` : ""}
        </p>
      )}
      {!waitingNote && file.lastError && file.status !== "ready" && (
        <p className="flex items-start gap-1.5 rounded-md bg-red-50 p-2 text-xs text-red-800">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{file.lastError}
        </p>
      )}

      {file.parts.length > 0 && (
        <div>
          <button type="button" onClick={() => setOpen(o => !o)}
            className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
            {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            {open ? "Hide parts" : "Show parts"}
          </button>
          {open && (
            <div className="mt-2 space-y-3">
              {byPage.map(([page, parts]) => (
                <div key={page}>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{page || "Page"}</p>
                  <ul className="mt-1 grid gap-1 sm:grid-cols-2">
                    {parts.map(p => (
                      <li key={p.id} className="flex items-center gap-2 text-xs" title={p.lastError ?? undefined}>
                        <PartDot status={p.status} />
                        <span className="font-mono text-[11px]">{p.nodeId}</span>
                        {p.nodeCount != null && <span className="text-muted-foreground">{p.nodeCount} layers</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

function Check({ ok, label, detail }: { ok: boolean; label: string; detail?: string }) {
  return (
    <div className="flex items-start gap-2 text-sm" data-testid={`import-check-${ok ? "ok" : "missing"}`}>
      {ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 text-emerald-600" /> : <XCircle className="mt-0.5 h-4 w-4 text-red-600" />}
      <div><span className="font-medium">{label}</span>{detail && <p className="text-xs text-muted-foreground">{detail}</p>}</div>
    </div>
  );
}

export default function ImportsPanel() {
  const qc = useQueryClient();
  const { data, isLoading, error } = useGetAcquisitionStatus({
    query: {
      queryKey: getGetAcquisitionStatusQueryKey(),
      refetchInterval: q => ((q.state.data as AcquisitionStatus | undefined)?.files ?? []).some(f => ACTIVE.has(f.status)) ? 2000 : 10000,
    },
  });
  const control = useControlAcquisition({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getGetAcquisitionStatusQueryKey() }) },
  });

  if (isLoading) return <div className="space-y-3"><Skeleton className="h-24" /><Skeleton className="h-32" /></div>;
  if (error || !data) {
    return (
      <Card className="p-4 text-sm">
        <p className="font-semibold">The import queue is not available.</p>
        <p className="mt-1 text-muted-foreground">
          It runs only in development, while the API Server is running. {error instanceof Error ? error.message : ""}
        </p>
      </Card>
    );
  }

  const files = [...(data.files ?? [])].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
  const totalParts = files.reduce((n, f) => n + f.parts.length, 0);
  const doneParts = files.reduce((n, f) => n + partsDone(f), 0);
  const imported = files.filter(f => f.status === "ready").length;
  const readyScope = data.scope === "ready-for-dev";

  return (
    <div className="space-y-6" data-testid="imports-panel">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">Figma imports</h2>
          <p className="text-sm text-muted-foreground">
            {readyScope ? "Only frames and sections marked Ready for dev are downloaded." : "Whole files are downloaded, page by page."}
          </p>
        </div>
        <Button variant="outline" size="sm" disabled={control.isPending || !data.enabled}
          onClick={() => control.mutate({ action: data.paused ? "resume" : "pause" })} data-testid="button-toggle-imports">
          {data.paused ? <><Play className="mr-1 h-4 w-4" />Resume</> : <><Pause className="mr-1 h-4 w-4" />Pause</>}
        </Button>
      </div>

      <Card className="grid gap-3 p-4 sm:grid-cols-2">
        <Check ok={Boolean(data.figmaTokenSet)} label="Figma token"
          detail={data.figmaTokenSet ? "The server can read Figma." : "FIGMA_ACCESS_TOKEN does not reach the server. Add it in Secrets, then restart the API Server."} />
        <Check ok={files.length > 0} label="Files to watch"
          detail={files.length ? `${files.length} in the queue` : "List your Dev Mode links in READY_FOR_DEV_FILES."} />
        <Check ok={data.enabled && !data.paused} label="Import queue"
          detail={!data.enabled ? "Off (it only runs in development)." : data.paused ? "Paused." : `Running, about ${data.requestsPerMinute ?? 12} Figma requests a minute.`} />
        <Check ok={!data.figmaBackoffUntil} label="Figma rate limit"
          detail={data.figmaBackoffUntil ? `Figma asked to wait; resuming ${when(data.figmaBackoffUntil)}.` : "Not limited."} />
      </Card>

      {totalParts > 0 && (
        <div className="space-y-1">
          <Progress value={Math.round((doneParts / totalParts) * 100)} aria-label="Overall progress" />
          <p className="text-xs text-muted-foreground">{doneParts} of {totalParts} parts downloaded · {imported} of {files.length} files imported</p>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {files.map(f => <FileCard key={f.fileKey} file={f} />)}
      </div>
      {!files.length && <p className="text-sm text-muted-foreground">No files yet.</p>}
    </div>
  );
}
