import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useGetKnowledge, useGetKnowledgeAsset, useStartKnowledgeImport, useAdvanceKnowledgeImport,
  useReviewKnowledge, useLookupKnowledge, getGetKnowledgeQueryKey, getGetKnowledgeAssetQueryKey,
  type KnowledgeReviewInput, type KnowledgeReviewInputRelationshipType,
} from "@workspace/api-client-react";
import {
  UI_PURPOSES, validateStructure,
  type KnowledgeStore, type KnowledgeAsset, type LogicAssertion, type KnowledgeRelationship,
  type KnowledgeDefinition, type SelectionRule, type StructureNode, type ImportJob,
} from "@workspace/wireframe-librarian";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { AlertCircle, AlertTriangle, ChevronDown, ChevronRight, Download, Loader2, RotateCcw, Search } from "lucide-react";

type KnowledgeIndex = Omit<KnowledgeStore, "definitions">;
type Detail = {
  asset: KnowledgeAsset; definition?: KnowledgeDefinition; assertion?: LogicAssertion;
  relationships: KnowledgeRelationship[]; history: KnowledgeStore["history"];
  conflicts: KnowledgeStore["conflicts"]; rules: SelectionRule[];
};
type Lookup = { status: "resolved" | "alternatives" | "unresolved"; candidates: { rule: SelectionRule; asset: KnowledgeAsset; visualSettings: LogicAssertion }[] };

const AXES: Record<string, string> = { a1: "Shape semantics", a2: "Color", a3: "Size", a4: "Stroke & line", a5: "Label density" };
const REL_TYPES: KnowledgeReviewInputRelationshipType[] = ["instance-of", "variant-of", "part-of", "implements-role", "alternative-to", "composed-of"];
const PAGE = 40;

const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Request failed");
const encId = (id: string) => encodeURIComponent(id);

function StatusBadge({ status }: { status: string }) {
  const tone: Record<string, string> = {
    approved: "border-emerald-300 bg-emerald-50 text-emerald-800",
    rejected: "border-red-300 bg-red-50 text-red-800",
    proposed: "border-sky-300 bg-sky-50 text-sky-800",
    "needs-review": "border-amber-300 bg-amber-50 text-amber-900",
    unresolved: "border-dashed border-muted-foreground/40 text-muted-foreground",
    error: "border-red-300 bg-red-50 text-red-800",
    complete: "border-emerald-300 bg-emerald-50 text-emerald-800",
  };
  return <Badge variant="outline" className={`text-[10px] font-medium ${tone[status] ?? ""}`} data-testid={`status-${status}`}>{status}</Badge>;
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <div className="flex items-baseline justify-between gap-2 border-b border-border pb-1">
        <h4 className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">{title}</h4>
        {hint && <span className="text-[10px] text-muted-foreground">{hint}</span>}
      </div>
      {children}
    </section>
  );
}

// ─── Schematic preview (read-only, validated trees only) ─────────────────────

function fillColor(props: Record<string, unknown>): string | undefined {
  const fills = props.fills;
  if (!Array.isArray(fills)) return undefined;
  const f = fills.find((x: any) => x?.type === "SOLID" && x?.visible !== false) as any;
  if (!f) return undefined;
  const c = f.color;
  if (typeof c === "string") return c;
  if (c && typeof c.r === "number") {
    const s = (v: number) => Math.round((v <= 1 ? v * 255 : v));
    return `rgba(${s(c.r)},${s(c.g)},${s(c.b)},${f.opacity ?? c.a ?? 1})`;
  }
  return undefined;
}

export function SchematicPreview({ root, maxWidth = 460 }: { root: StructureNode; maxWidth?: number }) {
  const rb = root.bounds!;
  const scale = rb.width > 0 ? Math.min(1, maxWidth / rb.width) : 1;
  const nodes: StructureNode[] = [];
  const walk = (n: StructureNode) => { nodes.push(n); n.children.forEach(walk); };
  walk(root);
  return (
    <div className="space-y-1.5">
      <div className="overflow-auto rounded border border-border bg-[repeating-linear-gradient(45deg,hsl(var(--muted))_0_6px,transparent_6px_12px)] p-2">
        <div className="relative bg-card" style={{ width: rb.width * scale, height: rb.height * scale }} data-testid="preview-schematic">
          {nodes.map((n) => {
            const b = n.bounds!;
            const fill = fillColor(n.properties);
            return (
              <div key={n.id} title={`${n.type} · ${n.name}`}
                className={`absolute overflow-hidden ${n.type === "TEXT" ? "" : "border border-foreground/15"}`}
                style={{ left: (b.x - rb.x) * scale, top: (b.y - rb.y) * scale, width: b.width * scale, height: b.height * scale, background: n.type === "TEXT" ? undefined : fill }}>
                {n.type === "TEXT" && <span className="block truncate leading-tight" style={{ fontSize: Math.max(8, Math.min(b.height * scale * 0.8, 14)), color: fill }}>{n.text ?? n.name}</span>}
              </div>
            );
          })}
        </div>
      </div>
      <p className="text-[10px] text-muted-foreground">Schematic reconstruction from the validated structure tree. Not pixel-perfect: geometry, solid fills and text only.</p>
    </div>
  );
}

function TreeNode({ node, depth = 0 }: { node: StructureNode; depth?: number }) {
  const [open, setOpen] = useState(depth < 1);
  const [showProps, setShowProps] = useState(false);
  const has = node.children.length > 0;
  return (
    <li>
      <div className="flex items-center gap-1 py-0.5 text-[11px]" style={{ paddingLeft: depth * 12 }}>
        <button className="h-4 w-4 text-muted-foreground disabled:opacity-0" disabled={!has} onClick={() => setOpen(!open)} data-testid={`button-tree-toggle-${node.id}`}>
          {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        </button>
        <span className="font-mono text-[9px] text-primary">{node.type}</span>
        <span className="truncate">{node.name}</span>
        {node.text && <span className="truncate text-muted-foreground">"{node.text}"</span>}
        {node.bounds && <span className="ml-auto shrink-0 font-mono text-[9px] text-muted-foreground">{Math.round(node.bounds.width)}x{Math.round(node.bounds.height)}</span>}
        <button className="shrink-0 text-[9px] text-muted-foreground underline" onClick={() => setShowProps(!showProps)} data-testid={`button-tree-props-${node.id}`}>props</button>
      </div>
      {showProps && <pre className="ml-6 max-h-40 overflow-auto rounded bg-muted/40 p-2 font-mono text-[9px]" style={{ marginLeft: depth * 12 + 20 }}>{JSON.stringify({ id: node.id, componentId: node.componentId, bounds: node.bounds, ...node.properties }, null, 2)}</pre>}
      {open && has && <ul>{node.children.map((c) => <TreeNode key={c.id} node={c} depth={depth + 1} />)}</ul>}
    </li>
  );
}

// ─── Import panel ────────────────────────────────────────────────────────────

function CandidatePicker({ job, onImport, busy }: { job: ImportJob; onImport: (ids: string[]) => void; busy: boolean }) {
  const [page, setPage] = useState(0);
  const [kind, setKind] = useState("all");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const kinds = useMemo(() => [...new Set(job.candidates.map((c) => c.kind))].sort(), [job.candidates]);
  const list = job.candidates.filter((c) => (kind === "all" || c.kind === kind) && (!q || c.label.toLowerCase().includes(q.toLowerCase())));
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const slice = list.slice(page * PAGE, page * PAGE + PAGE);
  const imported = new Set(job.importedIds);
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        <Input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Filter candidates" className="h-7 w-40 text-xs" data-testid="input-candidate-filter" />
        {["all", ...kinds].map((k) => (
          <button key={k} onClick={() => { setKind(k); setPage(0); }} data-testid={`button-candidate-kind-${k}`}
            className={`rounded border px-2 text-[10px] ${kind === k ? "border-primary bg-accent text-accent-foreground" : "border-border"}`}>{k}</button>
        ))}
      </div>
      {list.length === 0 ? <p className="text-xs text-muted-foreground">No candidates match.</p> : (
        <ul className="max-h-64 divide-y divide-border overflow-auto rounded border border-border">
          {slice.map((c) => (
            <li key={c.id} className="flex items-center gap-2 px-2 py-1 text-xs">
              <input type="checkbox" checked={sel.has(c.id) || imported.has(c.id)} disabled={imported.has(c.id)} onChange={() => toggle(c.id)} data-testid={`checkbox-candidate-${c.id}`} />
              <span className="truncate">{c.label}</span>
              <span className="ml-auto shrink-0 font-mono text-[9px] text-muted-foreground">{c.kind} · {c.page} · {c.id}</span>
              {imported.has(c.id) && <StatusBadge status="complete" />}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px]" onClick={() => setSel((s) => { const n = new Set(s); slice.forEach((c) => !imported.has(c.id) && n.add(c.id)); return n; })} data-testid="button-select-page">Select page</Button>
        <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px]" onClick={() => setSel(new Set())} data-testid="button-clear-selection">Clear</Button>
        <span className="text-muted-foreground">Page {page + 1}/{pages}</span>
        <Button size="sm" variant="outline" className="h-6 px-2 text-[11px]" disabled={page === 0} onClick={() => setPage(page - 1)} data-testid="button-candidates-prev">Prev</Button>
        <Button size="sm" variant="outline" className="h-6 px-2 text-[11px]" disabled={page >= pages - 1} onClick={() => setPage(page + 1)} data-testid="button-candidates-next">Next</Button>
        <Button size="sm" className="ml-auto h-7 text-[11px]" disabled={sel.size === 0 || busy || sel.size > 1000} onClick={() => onImport([...sel])} data-testid="button-import-selected">
          {busy && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}Import {sel.size} selected
        </Button>
      </div>
    </div>
  );
}

function ImportPanel({ index, invalidate }: { index: KnowledgeIndex; invalidate: () => void }) {
  const { toast } = useToast();
  const [url, setUrl] = useState("");
  const [domain, setDomain] = useState<"ui" | "flowchart">("ui");
  const start = useStartKnowledgeImport({ mutation: { onSuccess: () => { setUrl(""); invalidate(); toast({ title: "Source added", description: "Import job is pending; the whole file will be fetched." }); }, onError: (e) => toast({ title: "Could not add source", description: errMsg(e), variant: "destructive" }) } });
  const advance = useAdvanceKnowledgeImport({ mutation: { onSuccess: invalidate, onError: (e) => toast({ title: "Import step failed", description: errMsg(e), variant: "destructive" }) } });
  const sourceLabel = (id: string) => index.sources.find((s) => s.id === id)?.label ?? id;
  return (
    <Card className="space-y-4 p-4">
      <div>
        <h3 className="text-sm font-semibold">Add knowledge source</h3>
        <p className="text-xs text-muted-foreground">Paste a Figma file URL. The full file is fetched regardless of any node in the link; you then choose which candidates to import.</p>
      </div>
      <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (url.trim()) start.mutate({ data: { url: url.trim(), domain } }); }}>
        <Input value={url} onChange={(e) => setUrl(e.target.value)} maxLength={2048} placeholder="https://www.figma.com/design/..." className="h-8 min-w-[240px] flex-1 text-xs" data-testid="input-import-url" />
        <div className="flex overflow-hidden rounded border border-border text-xs">
          {(["ui", "flowchart"] as const).map((d) => <button type="button" key={d} onClick={() => setDomain(d)} className={`px-3 ${domain === d ? "bg-primary text-primary-foreground" : ""}`} data-testid={`button-domain-${d}`}>{d}</button>)}
        </div>
        <Button size="sm" type="submit" disabled={!url.trim() || start.isPending} data-testid="button-start-import">{start.isPending && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}Add source</Button>
      </form>
      {index.jobs.length > 0 && (
        <ul className="space-y-3">
          {index.jobs.map((job) => {
            const busy = advance.isPending && advance.variables?.id === job.id;
            return (
              <li key={job.id} className="rounded border border-border p-3" data-testid={`card-job-${job.id}`}>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-medium">{sourceLabel(job.sourceId)}</span>
                  <StatusBadge status={job.status} />
                  {(job.status === "fetching" || job.status === "importing") && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
                  <span className="text-muted-foreground">{job.progress}</span>
                  <span className="ml-auto font-mono text-[10px] text-muted-foreground">{job.importedIds.length}/{job.selectedIds.length || "-"} imported{job.version ? ` · v${job.version}` : ""}</span>
                </div>
                {job.error && <p className="mt-2 flex items-start gap-1 text-xs text-destructive"><AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />{job.error}{job.retryAt ? ` Retry after ${new Date(job.retryAt).toLocaleTimeString()}.` : ""}</p>}
                {(["pending", "error", "fetching", "importing", "complete"].includes(job.status)) && (
                  <Button size="sm" variant="outline" className="mt-2 h-7 text-[11px]" disabled={busy} onClick={() => advance.mutate({ id: job.id, data: { selectedIds: [] } })} data-testid={`button-resume-job-${job.id}`}>
                    {busy ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <RotateCcw className="mr-1 h-3 w-3" />}{job.status === "pending" ? "Fetch file" : "Retry"}
                  </Button>
                )}
                {(job.status === "preview" || job.status === "complete") && <div className="mt-3"><CandidatePicker job={job} busy={busy} onImport={(ids) => advance.mutate({ id: job.id, data: { selectedIds: ids } })} /></div>}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

// ─── Lookup ──────────────────────────────────────────────────────────────────

function LookupPanel({ onOpen }: { onOpen: (id: string) => void }) {
  const [need, setNeed] = useState("");
  const lookup = useLookupKnowledge();
  const res = lookup.data as Lookup | undefined;
  return (
    <Card className="space-y-3 p-4">
      <div>
        <h3 className="text-sm font-semibold">Semantic lookup</h3>
        <p className="text-xs text-muted-foreground">Exact need match against approved rules only. Nothing is guessed.</p>
      </div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (need.trim()) lookup.mutate({ data: { need: need.trim() } }); }}>
        <Input value={need} onChange={(e) => setNeed(e.target.value)} maxLength={200} placeholder="e.g. primary action" className="h-8 text-xs" data-testid="input-lookup-need" />
        <Button size="sm" type="submit" disabled={!need.trim() || lookup.isPending} data-testid="button-lookup">{lookup.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Search className="h-3 w-3" />}</Button>
      </form>
      {lookup.isError && <p className="text-xs text-destructive">{errMsg(lookup.error)}</p>}
      {res && (
        <div className="space-y-2" data-testid="result-lookup">
          <div className="flex items-center gap-2 text-xs"><StatusBadge status={res.status === "resolved" ? "approved" : res.status === "alternatives" ? "needs-review" : "unresolved"} /><span>
            {res.status === "resolved" && "One approved implementation."}
            {res.status === "alternatives" && `${res.candidates.length} approved alternatives. A designer must choose.`}
            {res.status === "unresolved" && "Unresolved: no approved, current, conflict-free rule matches this need."}
          </span></div>
          {res.candidates.map((c) => (
            <button key={c.rule.id} onClick={() => onOpen(c.asset.id)} className="block w-full rounded border border-border p-2 text-left text-xs hover-elevate" data-testid={`button-lookup-candidate-${c.asset.id}`}>
              <div className="font-medium">{c.asset.label}</div>
              <div className="text-[10px] text-muted-foreground">tier {String(c.visualSettings.tier)} · {Object.entries(c.visualSettings.axes).map(([k, v]) => `${k}=${String(v.value)}`).join(" ")}</div>
              <div className="text-[10px] text-muted-foreground">{c.rule.rationale}</div>
            </button>
          ))}
        </div>
      )}
    </Card>
  );
}

// ─── Review controls ─────────────────────────────────────────────────────────

function useReview(invalidate: () => void) {
  const { toast } = useToast();
  return useReviewKnowledge({ mutation: { onSuccess: () => { invalidate(); toast({ title: "Review recorded" }); }, onError: (e) => toast({ title: "Review failed", description: errMsg(e), variant: "destructive" }) } });
}

function QuickReview({ targetId, targetType, invalidate }: { targetId: string; targetType: "relationship" | "rule"; invalidate: () => void }) {
  const [note, setNote] = useState("");
  const review = useReview(invalidate);
  const act = (action: "approve" | "reject" | "re-review") => review.mutate({ data: { targetId, targetType, action, note: note.trim() } }, { onSuccess: () => setNote("") });
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1">
      <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Review note (required)" className="h-6 min-w-[140px] flex-1 text-[11px]" data-testid={`input-note-${targetId}`} />
      {(["approve", "reject", "re-review"] as const).map((a) => (
        <Button key={a} size="sm" variant={a === "approve" ? "default" : "outline"} className="h-6 px-2 text-[10px]" disabled={!note.trim() || review.isPending} onClick={() => act(a)} data-testid={`button-${a}-${targetId}`}>{a}</Button>
      ))}
    </div>
  );
}

function AssertionReview({ assertion, assets, invalidate }: { assertion: LogicAssertion; assets: KnowledgeAsset[]; invalidate: () => void }) {
  const [action, setAction] = useState<KnowledgeReviewInput["action"]>("approve");
  const [note, setNote] = useState("");
  const [purposes, setPurposes] = useState<string[]>(assertion.purposes);
  const [customPurpose, setCustomPurpose] = useState("");
  const [roles, setRoles] = useState(assertion.roles.join(", "));
  const [tier, setTier] = useState<string>(typeof assertion.tier === "number" ? String(assertion.tier) : "");
  const [axes, setAxes] = useState<Record<string, string>>(() => Object.fromEntries(Object.keys(AXES).map((k) => [k, typeof assertion.axes[k]?.value === "number" ? String(assertion.axes[k].value) : ""])));
  const [need, setNeed] = useState("");
  const [relatedAssetId, setRelated] = useState("");
  const [relType, setRelType] = useState<KnowledgeReviewInputRelationshipType>("alternative-to");
  const review = useReview(invalidate);
  const allPurposes = [...new Set([...UI_PURPOSES, ...purposes])];

  const submit = () => {
    const data: KnowledgeReviewInput = { targetId: assertion.id, targetType: "assertion", action, note: note.trim() };
    if (action === "correct") {
      data.purposes = purposes;
      data.roles = roles.split(",").map((r) => r.trim()).filter(Boolean);
      if (tier) data.tier = Number(tier);
      const ax = Object.fromEntries(Object.entries(axes).filter(([, v]) => v !== "").map(([k, v]) => [k, Number(v)]));
      if (Object.keys(ax).length) data.axes = ax;
    }
    if (action === "approve" && need.trim()) data.need = need.trim();
    if (relatedAssetId) { data.relatedAssetId = relatedAssetId; data.relationshipType = relType; }
    review.mutate({ data }, { onSuccess: () => { setNote(""); setNeed(""); setRelated(""); } });
  };

  return (
    <div className="space-y-3 rounded border border-border bg-muted/20 p-3">
      <div className="flex flex-wrap gap-1">
        {(["approve", "reject", "correct", "re-review"] as const).map((a) => (
          <button key={a} onClick={() => setAction(a)} className={`rounded border px-2 py-0.5 text-[11px] ${action === a ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`} data-testid={`button-action-${a}`}>{a}</button>
        ))}
      </div>
      {action === "correct" && (
        <div className="space-y-2 text-xs">
          <div>
            <div className="mb-1 text-[10px] uppercase tracking-wide text-muted-foreground">Purposes (multi-label)</div>
            <div className="flex flex-wrap gap-1">
              {allPurposes.map((p) => (
                <button key={p} onClick={() => setPurposes((cur) => cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p])} data-testid={`button-purpose-${p}`}
                  className={`rounded-full border px-2 text-[10px] ${purposes.includes(p) ? "border-primary bg-accent text-accent-foreground" : "border-border"}`}>{p}</button>
              ))}
              <Input value={customPurpose} onChange={(e) => setCustomPurpose(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && customPurpose.trim()) { e.preventDefault(); setPurposes((c) => [...new Set([...c, customPurpose.trim()])]); setCustomPurpose(""); } }} placeholder="add purpose + Enter" className="h-6 w-36 text-[10px]" data-testid="input-custom-purpose" />
            </div>
          </div>
          <label className="block"><span className="text-[10px] uppercase tracking-wide text-muted-foreground">Roles (comma separated)</span><Input value={roles} onChange={(e) => setRoles(e.target.value)} className="mt-1 h-7 text-xs" data-testid="input-roles" /></label>
          <div className="flex flex-wrap items-end gap-2">
            <label><span className="block text-[10px] uppercase text-muted-foreground">Tier</span>
              <select value={tier} onChange={(e) => setTier(e.target.value)} className="h-7 rounded border border-input bg-card px-1 text-xs" data-testid="select-tier"><option value="">keep</option>{[1, 2, 3, 4].map((t) => <option key={t} value={t}>{t}</option>)}</select>
            </label>
            {Object.keys(AXES).map((k) => (
              <label key={k}><span className="block text-[10px] uppercase text-muted-foreground">{k}</span>
                <select value={axes[k]} onChange={(e) => setAxes((a) => ({ ...a, [k]: e.target.value }))} className="h-7 rounded border border-input bg-card px-1 text-xs" data-testid={`select-axis-${k}`}><option value="">keep</option>{[0, 1, 2, 3, 4].map((v) => <option key={v} value={v}>{v}</option>)}</select>
              </label>
            ))}
          </div>
        </div>
      )}
      {action === "approve" && (
        <label className="block text-xs"><span className="text-[10px] uppercase tracking-wide text-muted-foreground">Semantic need (optional; creates an approved selection rule once the assertion is approved)</span>
          <Input value={need} onChange={(e) => setNeed(e.target.value)} maxLength={200} placeholder="e.g. destructive confirmation" className="mt-1 h-7 text-xs" data-testid="input-rule-need" />
        </label>
      )}
      <div className="flex flex-wrap items-end gap-2 text-xs">
        <label className="flex-1"><span className="block text-[10px] uppercase tracking-wide text-muted-foreground">Propose relationship to (optional)</span>
          <select value={relatedAssetId} onChange={(e) => setRelated(e.target.value)} className="h-7 w-full rounded border border-input bg-card px-1 text-xs" data-testid="select-related-asset">
            <option value="">none</option>{assets.filter((a) => a.id !== assertion.assetId).map((a) => <option key={a.id} value={a.id}>{a.label} ({a.kind})</option>)}
          </select>
        </label>
        {relatedAssetId && <select value={relType} onChange={(e) => setRelType(e.target.value as KnowledgeReviewInputRelationshipType)} className="h-7 rounded border border-input bg-card px-1 text-xs" data-testid="select-relationship-type">{REL_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select>}
      </div>
      <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} placeholder="Reviewer note: what evidence supports this decision? (required)" className="min-h-[56px] text-xs" data-testid="input-review-note" />
      <Button size="sm" disabled={!note.trim() || review.isPending} onClick={submit} data-testid="button-submit-review">{review.isPending && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}Record {action}</Button>
    </div>
  );
}

// ─── Detail ──────────────────────────────────────────────────────────────────

function AssetDetail({ id, index, invalidate, onOpen }: { id: string; index: KnowledgeIndex; invalidate: () => void; onOpen: (id: string) => void }) {
  const q = useGetKnowledgeAsset(encId(id), { query: { enabled: !!id, queryKey: getGetKnowledgeAssetQueryKey(encId(id)), staleTime: 30_000 } });
  const d = q.data as Detail | undefined;
  const [imgError, setImgError] = useState(false);

  if (q.isLoading) return <Card className="space-y-3 p-5"><Skeleton className="h-5 w-1/2" /><Skeleton className="h-40 w-full" /><Skeleton className="h-24 w-full" /></Card>;
  if (q.isError || !d) return <Card className="p-5 text-sm"><p className="text-destructive">Could not load this asset. {errMsg(q.error)}</p><Button size="sm" variant="outline" className="mt-3" onClick={() => q.refetch()} data-testid="button-retry-detail">Retry</Button></Card>;

  const { asset, definition, assertion } = d;
  const label = (aid: string) => index.assets.find((a) => a.id === aid)?.label ?? aid;
  const validation = definition ? validateStructure(definition.root) : [];
  const schematicOk = definition?.renderer === "schematic-ui" && validation.length === 0;
  const download = () => {
    const blob = new Blob([JSON.stringify(definition, null, 2)], { type: "application/json" });
    const u = URL.createObjectURL(blob); const a = document.createElement("a");
    a.href = u; a.download = `${asset.label.replace(/[^a-z0-9-]+/gi, "-")}.definition.json`; a.click(); URL.revokeObjectURL(u);
  };

  return (
    <Card className="space-y-5 p-5" data-testid={`panel-asset-${asset.id}`}>
      <header>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-base font-semibold">{asset.label}</h3>
          <Badge variant="outline" className="font-mono text-[10px]">{asset.kind}</Badge>
          {!asset.present && <Badge variant="outline" className="border-red-300 text-[10px] text-red-800">missing from latest source</Badge>}
        </div>
        <p className="mt-1 font-mono text-[10px] text-muted-foreground">{index.sources.find((s) => s.id === asset.sourceId)?.label ?? asset.sourceId} · {asset.page} · node {asset.nodeId} · v{asset.evidence.version}</p>
      </header>

      {d.conflicts.filter((c) => !c.resolved).map((c) => (
        <div key={c.id} className="flex gap-2 rounded border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900"><AlertTriangle className="h-4 w-4 shrink-0" /><span>Version conflict {c.previousVersion} to {c.currentVersion}: {c.reason}. Lookup excludes this asset until resolved.</span></div>
      ))}

      <Section title="Source facts" hint="observed in file, not reviewer decisions">
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            {asset.preview && !imgError ? (
              <img src={`${import.meta.env.BASE_URL}api/librarian/knowledge/evidence/${encodeURIComponent(asset.id)}`} alt={`Source render of ${asset.label}`} onError={() => setImgError(true)} className="max-h-64 w-full rounded border border-border bg-muted/30 object-contain" data-testid="img-source-evidence" />
            ) : (
              <div className="flex h-32 items-center justify-center rounded border border-dashed border-border p-3 text-center text-[11px] text-muted-foreground">{asset.previewError ?? (imgError ? "Source image failed to load." : "No source image captured.")}</div>
            )}
            <p className="mt-1 text-[10px] text-muted-foreground">Source render (evidence snapshot {asset.evidence.snapshot})</p>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[11px]">
            <dt className="text-muted-foreground">Fingerprint</dt><dd className="break-all font-mono">{asset.fingerprint}</dd>
            <dt className="text-muted-foreground">Evidence</dt><dd className="break-all font-mono">{asset.evidence.sourceId}/{asset.evidence.nodeId}</dd>
            <dt className="text-muted-foreground">Renderer</dt><dd>{definition?.renderer ?? "no definition"}</dd>
            {definition && definition.unsupported.length > 0 && <><dt className="text-muted-foreground">Unsupported</dt><dd>{definition.unsupported.join(", ")}</dd></>}
          </dl>
        </div>
      </Section>

      {definition && (
        <Section title="Structure definition" hint={schematicOk ? "validated" : "source-backed candidate"}>
          <div className="flex justify-end"><Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={download} data-testid="button-download-definition"><Download className="mr-1 h-3 w-3" />definition.json</Button></div>
          {schematicOk ? <SchematicPreview root={definition.root} /> : (
            <div className="rounded border border-dashed border-border p-3 text-[11px] text-muted-foreground">
              No schematic is drawn: this structure cannot be reconstructed faithfully. Rely on the source render above.
              {validation.length > 0 && <ul className="mt-1 list-disc pl-4">{validation.map((v) => <li key={v}>{v}</li>)}</ul>}
            </div>
          )}
          <ul className="max-h-72 overflow-auto rounded border border-border p-1"><TreeNode node={definition.root} /></ul>
        </Section>
      )}

      <Section title="Inferred assertion" hint={assertion ? `confidence ${(assertion.confidence * 100).toFixed(1)}%` : undefined}>
        {!assertion ? <p className="text-xs text-muted-foreground">No assertion inferred for this asset yet.</p> : (
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center gap-2"><StatusBadge status={assertion.status} /><span className="text-muted-foreground">{assertion.rationale}</span></div>
            <div className="grid gap-2 sm:grid-cols-3">
              <div><div className="text-[10px] uppercase text-muted-foreground">Purposes</div><div className="mt-1 flex flex-wrap gap-1">{assertion.purposes.length ? assertion.purposes.map((p) => <Badge key={p} variant="secondary" className="text-[10px]">{p}</Badge>) : <span className="text-muted-foreground">unknown</span>}</div></div>
              <div><div className="text-[10px] uppercase text-muted-foreground">Roles</div><div className="mt-1 flex flex-wrap gap-1">{assertion.roles.length ? assertion.roles.map((p) => <Badge key={p} variant="outline" className="text-[10px]">{p}</Badge>) : <span className="text-muted-foreground">unknown</span>}</div></div>
              <div><div className="text-[10px] uppercase text-muted-foreground">Atomic level</div><div className="mt-1 font-medium">{assertion.atomicLevel}</div></div>
            </div>
            <div><div className="text-[10px] uppercase text-muted-foreground">Structure</div><p className="mt-0.5 font-mono text-[10px]">{assertion.structure.join(" > ") || "none recorded"}</p></div>
            <div className="rounded border border-border p-2"><span className="font-semibold">Tier {String(assertion.tier)}</span> <span className="text-muted-foreground">{assertion.tierRationale}</span></div>
            <table className="w-full text-[11px]"><tbody>
              {Object.entries(AXES).map(([k, name]) => {
                const ax = assertion.axes[k];
                return <tr key={k} className="border-t border-border align-top"><td className="py-1 pr-2 font-mono">{k}</td><td className="pr-2 text-muted-foreground">{name}</td><td className="pr-2 font-semibold">{ax ? String(ax.value) : "unknown"}</td><td className="text-muted-foreground">{ax?.rationale ?? "No rationale recorded."}</td></tr>;
              })}
            </tbody></table>
            <AssertionReview key={assertion.id + assertion.status} assertion={assertion} assets={index.assets} invalidate={invalidate} />
          </div>
        )}
      </Section>

      <Section title="Relationships" hint={`${d.relationships.length}`}>
        {d.relationships.length === 0 ? <p className="text-xs text-muted-foreground">None proposed.</p> : d.relationships.map((r) => (
          <div key={r.id} className="rounded border border-border p-2 text-xs" data-testid={`row-relationship-${r.id}`}>
            <div className="flex flex-wrap items-center gap-1.5">
              <button className="underline" onClick={() => onOpen(r.from)}>{label(r.from)}</button><span className="font-mono text-[10px] text-primary">{r.type}</span><button className="underline" onClick={() => onOpen(r.to)}>{label(r.to)}</button><StatusBadge status={r.status} />
            </div>
            <p className="mt-0.5 text-[11px] text-muted-foreground">{r.rationale}</p>
            <QuickReview targetId={r.id} targetType="relationship" invalidate={invalidate} />
          </div>
        ))}
      </Section>

      <Section title="Selection rules" hint={`${d.rules.length}`}>
        {d.rules.length === 0 ? <p className="text-xs text-muted-foreground">No rule maps a need to this asset.</p> : d.rules.map((r) => (
          <div key={r.id} className="rounded border border-border p-2 text-xs" data-testid={`row-rule-${r.id}`}>
            <div className="flex items-center gap-2"><span className="font-medium">"{r.need}"</span><StatusBadge status={r.status} /></div>
            <p className="mt-0.5 text-[11px] text-muted-foreground">{r.rationale}</p>
            <QuickReview targetId={r.id} targetType="rule" invalidate={invalidate} />
          </div>
        ))}
      </Section>

      <Section title="Review history & conflicts">
        {d.history.length === 0 && d.conflicts.length === 0 ? <p className="text-xs text-muted-foreground">No review activity yet.</p> : (
          <ol className="space-y-1.5 text-[11px]">
            {d.conflicts.map((c) => <li key={c.id} className="text-muted-foreground"><StatusBadge status={c.resolved ? "complete" : "needs-review"} /> conflict v{c.previousVersion} to v{c.currentVersion}: {c.reason}</li>)}
            {[...d.history].reverse().map((h, i) => (
              <li key={i} className="border-l-2 border-border pl-2"><span className="font-mono text-[10px] text-muted-foreground">{new Date(h.at).toLocaleString()}</span> <span className="font-medium">{h.action}</span> <span className="font-mono text-[10px]">{h.targetId}</span>{h.note && <span className="text-muted-foreground"> · {h.note}</span>}</li>
            ))}
          </ol>
        )}
      </Section>
    </Card>
  );
}

// ─── Browser ─────────────────────────────────────────────────────────────────

export default function KnowledgeBrowser({ importEnabled = false, templatesOnly = false }: { importEnabled?: boolean; templatesOnly?: boolean }) {
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sourceF, setSourceF] = useState("all");
  const [statusF, setStatusF] = useState("all");
  const [purposeF, setPurposeF] = useState("all");
  const [groupByRole, setGroupByRole] = useState(true);
  const [text, setText] = useState("");

  const query = useGetKnowledge({ query: {
    queryKey: getGetKnowledgeQueryKey(), staleTime: 15_000,
    refetchInterval: (q) => ((q.state.data as KnowledgeIndex | undefined)?.jobs ?? []).some((j) => ["pending", "fetching", "importing"].includes(j.status)) ? 2000 : false,
  } });
  const index = query.data as KnowledgeIndex | undefined;

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: getGetKnowledgeQueryKey() });
    if (selectedId) void qc.invalidateQueries({ queryKey: getGetKnowledgeAssetQueryKey(encId(selectedId)) });
  };

  const assertionOf = useMemo(() => new Map((index?.assertions ?? []).map((a) => [a.assetId, a])), [index]);
  const purposes = useMemo(() => [...new Set([...UI_PURPOSES, ...(index?.assertions ?? []).flatMap((a) => a.purposes)])], [index]);

  const filtered = useMemo(() => (index?.assets ?? []).filter((a) => {
    const as = assertionOf.get(a.id);
    if (templatesOnly && !(as?.atomicLevel === "template" || /template/i.test(a.kind))) return false;
    if (sourceF !== "all" && a.sourceId !== sourceF) return false;
    if (statusF !== "all" && (as?.status ?? "unresolved") !== statusF) return false;
    if (purposeF !== "all" && !as?.purposes.includes(purposeF)) return false;
    if (text && !a.label.toLowerCase().includes(text.toLowerCase())) return false;
    return true;
  }), [index, assertionOf, templatesOnly, sourceF, statusF, purposeF, text]);

  const groups = useMemo(() => {
    if (!groupByRole) return [["All assets", filtered]] as [string, KnowledgeAsset[]][];
    const m = new Map<string, KnowledgeAsset[]>();
    for (const a of filtered) {
      const roles = assertionOf.get(a.id)?.roles ?? [];
      for (const r of roles.length ? roles : ["Unassigned role"]) m.set(r, [...(m.get(r) ?? []), a]);
    }
    return [...m.entries()].sort(([a], [b]) => (a === "Unassigned role" ? 1 : b === "Unassigned role" ? -1 : a.localeCompare(b)));
  }, [filtered, groupByRole, assertionOf]);

  const Chip = ({ v, cur, set, label }: { v: string; cur: string; set: (s: string) => void; label?: string }) => (
    <button onClick={() => set(v)} data-testid={`filter-${v}`} className={`rounded border px-2 py-0.5 text-[10px] ${cur === v ? "border-primary bg-accent text-accent-foreground" : "border-border bg-card"}`}>{label ?? v}</button>
  );

  return (
    <div className="space-y-4" data-testid="knowledge-browser">
      <div>
        <h2 className="text-lg font-semibold">{templatesOnly ? "Source-backed template knowledge" : "Reviewed UI knowledge"}</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">Source facts and inferred assertions are kept apart. Every claim carries its evidence version and review status; unknown stays unknown.</p>
      </div>

      {query.isLoading && <div className="grid gap-3 md:grid-cols-[320px_1fr]"><Skeleton className="h-72" /><Skeleton className="h-72" /></div>}
      {query.isError && <Card className="p-4 text-sm"><p className="text-destructive">Knowledge store unavailable. {errMsg(query.error)}</p><Button size="sm" variant="outline" className="mt-2" onClick={() => query.refetch()} data-testid="button-retry-knowledge">Retry</Button></Card>}

      {index && (
        <>
          <div className={`grid gap-4 ${importEnabled ? "lg:grid-cols-[1fr_340px]" : ""}`}>
            {importEnabled && <ImportPanel index={index} invalidate={invalidate} />}
            <LookupPanel onOpen={setSelectedId} />
          </div>

          <div className="space-y-1.5 rounded border border-border bg-card p-3">
            <div className="flex flex-wrap items-center gap-1"><span className="w-14 text-[10px] uppercase text-muted-foreground">Source</span><Chip v="all" cur={sourceF} set={setSourceF} />{index.sources.map((s) => <Chip key={s.id} v={s.id} cur={sourceF} set={setSourceF} label={`${s.label} (${s.domain}, ${s.status})`} />)}</div>
            <div className="flex flex-wrap items-center gap-1"><span className="w-14 text-[10px] uppercase text-muted-foreground">Status</span>{["all", "unresolved", "proposed", "needs-review", "approved", "rejected"].map((s) => <Chip key={s} v={s} cur={statusF} set={setStatusF} />)}</div>
            <div className="flex flex-wrap items-center gap-1"><span className="w-14 text-[10px] uppercase text-muted-foreground">Purpose</span><Chip v="all" cur={purposeF} set={setPurposeF} />{purposes.map((p) => <Chip key={p} v={p} cur={purposeF} set={setPurposeF} />)}</div>
            <div className="flex items-center gap-2 pt-1">
              <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search labels" className="h-7 max-w-xs text-xs" data-testid="input-knowledge-search" />
              <label className="flex items-center gap-1 text-[11px]"><input type="checkbox" checked={groupByRole} onChange={(e) => setGroupByRole(e.target.checked)} data-testid="checkbox-group-role" />Group by role</label>
              <span className="ml-auto text-[10px] text-muted-foreground">{filtered.length} of {index.assets.length} assets</span>
            </div>
          </div>

          {index.assets.length === 0 ? (
            <Card className="border-dashed p-8 text-center text-sm text-muted-foreground">No knowledge imported yet.{importEnabled ? " Add a source above, fetch it, then choose candidates." : " Import sources from the Sources tab."}</Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-[300px_1fr]">
              <div className="max-h-[80vh] space-y-3 overflow-auto pr-1">
                {filtered.length === 0 && <p className="text-xs text-muted-foreground">No assets match these filters.</p>}
                {groups.map(([g, items]) => (
                  <div key={g}>
                    <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{g} · {items.length} implementation{items.length === 1 ? "" : "s"}</div>
                    <ul className="space-y-1">
                      {items.map((a) => {
                        const as = assertionOf.get(a.id);
                        return (
                          <li key={a.id}>
                            <button onClick={() => setSelectedId(a.id)} data-testid={`button-asset-${a.id}`}
                              className={`w-full rounded border p-2 text-left text-xs hover-elevate ${selectedId === a.id ? "border-primary ring-1 ring-primary" : "border-border bg-card"}`}>
                              <div className="flex items-center gap-1.5"><span className="truncate font-medium">{a.label}</span><span className="ml-auto"><StatusBadge status={as?.status ?? "unresolved"} /></span></div>
                              <div className="mt-0.5 truncate font-mono text-[9px] text-muted-foreground">{a.kind} · {a.page} · {as ? `tier ${String(as.tier)} · ${as.atomicLevel}` : "not inferred"}</div>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
              {selectedId ? <AssetDetail key={selectedId} id={selectedId} index={index} invalidate={invalidate} onOpen={setSelectedId} />
                : <Card className="flex min-h-[240px] items-center justify-center border-dashed p-6 text-sm text-muted-foreground">Select an asset to inspect evidence, structure and review state.</Card>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
