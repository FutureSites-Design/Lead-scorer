"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { JobProgress } from "@/components/JobProgress";
import { Badge, Button, Card, Field, Input, ScoreBadge, Select } from "@/components/ui";
import { useJob } from "@/components/useJob";
import { LEAD_STATUSES, PLATFORM_LABELS, SCAN_STATUS_LABELS, STATUS_LABELS, type Platform } from "@/lib/leads/constants";

interface LeadRow {
  id: string;
  companyName: string;
  industry: string | null;
  city: string | null;
  website: string | null;
  domain: string | null;
  phone: string | null;
  score: number | null;
  platform: string | null;
  status: string;
  scanStatus: string;
  noWebsite: boolean;
  inPipeline: boolean;
  scannedAt: string | null;
  reasons: Array<{ code: string; label: string; points: number; detail?: string }>;
}

interface Filters {
  minScore: number;
  industry: string;
  platform: string;
  status: string;
  sort: "score" | "companyName" | "scannedAt";
  dir: "asc" | "desc";
}

const DEFAULT_FILTERS: Filters = { minScore: 0, industry: "", platform: "", status: "", sort: "score", dir: "desc" };

function toParams(f: Filters) {
  const p = new URLSearchParams();
  if (f.minScore) p.set("minScore", String(f.minScore));
  if (f.industry) p.set("industry", f.industry);
  if (f.platform) p.set("platform", f.platform);
  if (f.status) p.set("status", f.status);
  p.set("sort", f.sort);
  p.set("dir", f.dir);
  return p;
}

export function LeadScorer({ hasGoogleKey }: { hasGoogleKey: boolean }) {
  const [form, setForm] = useState({ industry: "makelaar", city: "", maxResults: 20, source: "auto" });
  const [jobId, setJobId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [leads, setLeads] = useState<LeadRow[]>([]);
  const [options, setOptions] = useState<{ industries: string[]; platforms: string[] }>({ industries: [], platforms: [] });
  const [loading, setLoading] = useState(true);

  const params = useMemo(() => toParams(filters), [filters]);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch(`/api/leads?${params}`, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setLeads(data.leads);
      setOptions(data.options);
    }
    setLoading(false);
  }, [params]);

  useEffect(() => {
    load();
  }, [load]);

  const job = useJob(jobId, () => load());
  // Tussentijds verversen zodat resultaten binnenkomen tijdens het scannen.
  useEffect(() => {
    if (job && job.phase === "scannen" && job.done > 0) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.done]);

  const busy = !!job && job.phase !== "klaar" && job.phase !== "fout";

  async function search(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const res = await fetch("/api/lead-scorer/zoeken", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = await res.json();
    if (!res.ok) return setError(data.error ?? "Zoeken mislukt");
    setJobId(data.jobId);
  }

  async function importCsv(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    setNotice(null);
    const fd = new FormData();
    fd.set("file", file);
    fd.set("industry", form.industry);
    const res = await fetch("/api/lead-scorer/import", { method: "POST", body: fd });
    const data = await res.json();
    if (!res.ok) return setError(data.error ?? "Import mislukt");
    if (data.errors?.length) setNotice(`${data.errors.length} regel(s) overgeslagen: ${data.errors.slice(0, 3).join("; ")}`);
    setJobId(data.jobId);
  }

  async function rescore() {
    const res = await fetch("/api/lead-scorer/herberekenen", { method: "POST" });
    const data = await res.json();
    if (!res.ok) return setError(data.error);
    setNotice(`${data.count} scores herberekend met de huidige scoring.config.json`);
    load();
  }

  function toggleSort(col: Filters["sort"]) {
    setFilters((f) => ({ ...f, sort: col, dir: f.sort === col && f.dir === "desc" ? "asc" : "desc" }));
  }
  const arrow = (col: Filters["sort"]) => (filters.sort === col ? (filters.dir === "desc" ? " ↓" : " ↑") : "");

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Lead-scorer</h1>
          <p className="text-sm text-slate-500">Vind bedrijven, test hun website en zie waar de meeste winst zit.</p>
        </div>
        <Button variant="ghost" onClick={rescore} title="Past gewijzigde gewichten uit scoring.config.json toe zonder opnieuw te scannen">
          Scores herberekenen
        </Button>
      </div>

      <Card title="Bedrijven zoeken">
        <form onSubmit={search} className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_1fr_140px_200px_auto] md:items-end">
          <Field label="Branche">
            <Input required value={form.industry} onChange={(e) => setForm({ ...form, industry: e.target.value })} placeholder="bijv. makelaar" />
          </Field>
          <Field label="Plaats">
            <Input required value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="bijv. Ede" />
          </Field>
          <Field label="Max. resultaten">
            <Input type="number" min={1} max={60} value={form.maxResults} onChange={(e) => setForm({ ...form, maxResults: Number(e.target.value) })} />
          </Field>
          <Field label="Bron">
            <Select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })}>
              <option value="auto">{hasGoogleKey ? "Automatisch (Google Places)" : "Automatisch (OpenStreetMap)"}</option>
              <option value="google_places" disabled={!hasGoogleKey}>
                Google Places{hasGoogleKey ? "" : " (geen sleutel)"}
              </option>
              <option value="openstreetmap">OpenStreetMap</option>
            </Select>
          </Field>
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? "Bezig..." : "Zoeken en scannen"}
          </Button>
        </form>
        <div className="mt-4 flex items-center gap-3 border-t border-slate-100 pt-4 text-sm text-slate-600">
          <span>Of importeer een CSV (kolommen: naam, website, plaats, telefoon):</span>
          <label className="cursor-pointer rounded-md border border-slate-300 px-3 py-1.5 font-medium hover:bg-slate-50">
            CSV kiezen
            <input type="file" accept=".csv,text/csv" className="hidden" onChange={importCsv} disabled={busy} />
          </label>
        </div>
        {error && <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        {notice && <p className="mt-3 rounded-md bg-sky-50 px-3 py-2 text-sm text-sky-800">{notice}</p>}
        {job && (
          <div className="mt-4 border-t border-slate-100 pt-4">
            <JobProgress job={job} />
          </div>
        )}
      </Card>

      <Card
        title={`Resultaten (${leads.length})`}
        actions={
          <a href={`/api/leads?${params}&format=csv`} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-50">
            CSV-export
          </a>
        }
      >
        <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4">
          <Field label={`Minimale score: ${filters.minScore}`}>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={filters.minScore}
              onChange={(e) => setFilters({ ...filters, minScore: Number(e.target.value) })}
              className="accent-brand-600"
            />
          </Field>
          <Field label="Branche">
            <Select value={filters.industry} onChange={(e) => setFilters({ ...filters, industry: e.target.value })}>
              <option value="">Alle branches</option>
              {options.industries.map((i) => (
                <option key={i} value={i}>
                  {i}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Platform">
            <Select value={filters.platform} onChange={(e) => setFilters({ ...filters, platform: e.target.value })}>
              <option value="">Alle platforms</option>
              <option value="geen_website">Geen website</option>
              {options.platforms.map((p) => (
                <option key={p} value={p}>
                  {PLATFORM_LABELS[p as Platform] ?? p}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Status">
            <Select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
              <option value="">Alle statussen</option>
              {LEAD_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="py-2 pr-3">
                  <button onClick={() => toggleSort("score")} className="uppercase hover:text-slate-800">
                    Score{arrow("score")}
                  </button>
                </th>
                <th className="py-2 pr-3">
                  <button onClick={() => toggleSort("companyName")} className="uppercase hover:text-slate-800">
                    Bedrijf{arrow("companyName")}
                  </button>
                </th>
                <th className="py-2 pr-3">Plaats</th>
                <th className="py-2 pr-3">Website</th>
                <th className="py-2 pr-3">Platform</th>
                <th className="py-2 pr-3">Belangrijkste redenen</th>
                <th className="py-2 pr-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {leads.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50">
                  <td className="py-2.5 pr-3">
                    <ScoreBadge score={l.score} />
                  </td>
                  <td className="py-2.5 pr-3">
                    <Link href={`/lead-scorer/${l.id}`} className="font-medium text-slate-900 hover:text-brand-700 hover:underline">
                      {l.companyName}
                    </Link>
                    {l.industry && <div className="text-xs text-slate-500">{l.industry}</div>}
                  </td>
                  <td className="py-2.5 pr-3 text-slate-600">{l.city}</td>
                  <td className="py-2.5 pr-3">
                    {l.noWebsite ? (
                      <Badge tone="green">geen website</Badge>
                    ) : (
                      <span className="text-slate-600">
                        {l.domain}
                        {l.scanStatus !== "klaar" && (
                          <div>
                            <Badge tone={l.scanStatus === "niet_bereikbaar" ? "red" : "slate"}>{SCAN_STATUS_LABELS[l.scanStatus] ?? l.scanStatus}</Badge>
                          </div>
                        )}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 pr-3 text-slate-600">{l.platform ? PLATFORM_LABELS[l.platform as Platform] ?? l.platform : ""}</td>
                  <td className="max-w-md py-2.5 pr-3 text-xs text-slate-600">
                    {[...l.reasons]
                      .sort((a, b) => b.points - a.points)
                      .slice(0, 3)
                      .map((r) => r.label)
                      .join(", ")}
                  </td>
                  <td className="py-2.5 pr-3">
                    <Badge tone={l.inPipeline ? "blue" : "slate"}>{STATUS_LABELS[l.status as keyof typeof STATUS_LABELS] ?? l.status}</Badge>
                  </td>
                </tr>
              ))}
              {!loading && leads.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    Nog geen leads die aan de filters voldoen. Start hierboven een zoekopdracht.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
