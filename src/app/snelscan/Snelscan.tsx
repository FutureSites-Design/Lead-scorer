"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Badge, Button, Card, ScoreBadge } from "@/components/ui";
import type { QuickResult } from "@/lib/leadscorer/quickscore";
import { parseInput } from "@/lib/leadscorer/parseList";

const MAX = 50;
const PARALLEL = 5;
const STORE = "snelscan-resultaten-v1";

type Row = {
  key: string;
  naam: string;
  invoer: string;
  state: "wacht" | "bezig" | "klaar";
  result?: QuickResult;
  error?: string;
};

const STATUS: Record<string, { label: string; tone: "green" | "amber" | "red" | "slate" | "blue" }> = {
  klaar: { label: "Gescand", tone: "green" },
  niet_bereikbaar: { label: "Niet bereikbaar", tone: "amber" },
  geen_website: { label: "Geen website", tone: "blue" },
  robots_geblokkeerd: { label: "Scan niet toegestaan", tone: "slate" },
  fout: { label: "Fout", tone: "red" },
};

const host = (u?: string | null) => (u ? u.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "") : "");

function csvCell(v: unknown) {
  const s = v == null ? "" : String(v);
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function reasonText(r: QuickResult["reasons"][number]) {
  return `${r.label}${r.detail ? ` (${r.detail})` : ""}`;
}

export default function Snelscan() {
  const [text, setText] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [pagespeed, setPagespeed] = useState(true);
  const [running, setRunning] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const stop = useRef(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) || "null");
      if (saved?.rows) setRows((saved.rows as Row[]).map((r) => (r.state === "klaar" ? r : { ...r, state: "wacht" })));
      if (typeof saved?.text === "string") setText(saved.text);
    } catch {
      /* niets bewaard */
    }
  }, []);
  useEffect(() => {
    if (!running) localStorage.setItem(STORE, JSON.stringify({ rows, text }));
  }, [rows, text, running]);

  const parsed = useMemo(() => parseInput(text), [text]);
  const tooMany = parsed.length > MAX;

  const sorted = useMemo(
    () =>
      [...rows].sort((a, b) => {
        const sa = a.result?.score ?? -1;
        const sb = b.result?.score ?? -1;
        if (a.state !== "klaar" || b.state !== "klaar") return a.state === "klaar" ? -1 : b.state === "klaar" ? 1 : 0;
        return sb - sa;
      }),
    [rows],
  );

  const done = rows.filter((r) => r.state === "klaar").length;

  const update = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  async function scanOne(row: Row) {
    update(row.key, { state: "bezig", error: undefined });
    try {
      const res = await fetch("/api/snelscan", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: row.invoer, pagespeed }),
      });
      const data = await res.json().catch(() => ({ error: `Server gaf status ${res.status}` }));
      if (!res.ok || typeof data.status !== "string") update(row.key, { state: "klaar", error: data.error || `Server gaf status ${res.status}` });
      else update(row.key, { state: "klaar", result: data as QuickResult });
    } catch (err) {
      update(row.key, { state: "klaar", error: err instanceof Error ? err.message : "Verbinding mislukt" });
    }
  }

  async function runAll(list: Row[]) {
    stop.current = false;
    setRunning(true);
    let i = 0;
    const worker = async () => {
      while (!stop.current && i < list.length) {
        const row = list[i++];
        await scanOne(row);
      }
    };
    await Promise.all(Array.from({ length: Math.min(PARALLEL, list.length) }, worker));
    setRunning(false);
  }

  function start() {
    if (!parsed.length || tooMany) return;
    const list: Row[] = parsed.map((p, n) => ({ key: `${Date.now()}-${n}`, naam: p.naam, invoer: p.invoer, state: "wacht" }));
    setRows(list);
    setOpen(null);
    runAll(list);
  }

  function retry() {
    const list = rows.filter((r) => r.state === "wacht" || r.error || r.result?.status === "fout" || r.result?.status === "niet_bereikbaar");
    if (list.length) runAll(list);
  }

  function exportCsv() {
    const head = ["Naam", "Website", "Score", "Platform", "Status", "Redenen"];
    const lines = sorted.map((r) =>
      [
        r.naam,
        r.result?.url || r.invoer,
        r.result?.score ?? "",
        r.result?.platform ?? "",
        r.error ? "Fout" : (STATUS[r.result?.status ?? ""]?.label ?? ""),
        r.error || (r.result?.reasons ?? []).filter((x) => x.points > 0).map(reasonText).join(" | "),
      ]
        .map(csvCell)
        .join(";"),
    );
    const blob = new Blob(["﻿" + [head.join(";"), ...lines].join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `snelscan-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function copyTable() {
    const lines = sorted.map((r) => [r.naam, r.result?.url || r.invoer, r.result?.score ?? "", r.result?.platform ?? ""].join("\t"));
    await navigator.clipboard.writeText(["Naam\tWebsite\tScore\tPlatform", ...lines].join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Snelscan</h1>
        <p className="mt-1 text-sm text-slate-600">
          Plak tot {MAX} websites, een per regel. Je mag er een naam voor zetten, bijvoorbeeld <code className="rounded bg-slate-100 px-1">Juwelier Jansen;jansen.nl</code>, of
          twee kolommen kopieren uit Excel. Hoe hoger de score, hoe meer FutureSites kan verbeteren.
        </p>
      </div>

      <Card>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={10}
          disabled={running}
          placeholder={"jansenjuweliers.nl\nAutobedrijf De Vries;devries-auto.nl\nhttps://www.voorbeeld.nl"}
          className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
        />
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button variant="primary" onClick={start} disabled={running || !parsed.length || tooMany}>
            {running ? `Bezig (${done} van ${rows.length})` : `Scannen${parsed.length ? ` (${parsed.length})` : ""}`}
          </Button>
          {running && (
            <Button variant="secondary" onClick={() => (stop.current = true)}>
              Stoppen
            </Button>
          )}
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={pagespeed} onChange={(e) => setPagespeed(e.target.checked)} disabled={running} className="accent-brand-600" />
            Snelheid meten met PageSpeed (nauwkeuriger, duurt langer)
          </label>
          {tooMany && <span className="text-sm text-red-600">Maximaal {MAX} websites per keer, je hebt er {parsed.length}.</span>}
        </div>
        {running && (
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full bg-brand-500 transition-all" style={{ width: `${rows.length ? (done / rows.length) * 100 : 0}%` }} />
          </div>
        )}
      </Card>

      {rows.length > 0 && (
        <Card
          title={`Resultaten (${done} van ${rows.length})`}
          actions={
            <>
              {!running && rows.some((r) => r.state === "wacht" || r.error || r.result?.status === "fout" || r.result?.status === "niet_bereikbaar") && (
                <Button variant="ghost" onClick={retry}>
                  Mislukte opnieuw
                </Button>
              )}
              <Button variant="secondary" onClick={copyTable} disabled={!done}>
                {copied ? "Gekopieerd" : "Kopieer tabel"}
              </Button>
              <Button variant="secondary" onClick={exportCsv} disabled={!done}>
                Download CSV
              </Button>
            </>
          }
        >
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-3">Score</th>
                <th className="py-2 pr-3">Bedrijf / website</th>
                <th className="py-2 pr-3">Platform</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => {
                const st = r.error ? { label: "Fout", tone: "red" as const } : STATUS[r.result?.status ?? ""];
                const isOpen = open === r.key;
                return (
                  <Fragment key={r.key}>
                    <tr className="border-b border-slate-100 align-middle">
                      <td className="py-2 pr-3">
                        {r.state === "klaar" ? <ScoreBadge score={r.result?.score ?? null} /> : <span className="text-xs text-slate-400">{r.state === "bezig" ? "scannen..." : "in de rij"}</span>}
                      </td>
                      <td className="py-2 pr-3">
                        {r.naam && <div className="font-medium text-slate-800">{r.naam}</div>}
                        <a href={r.result?.url || (/^https?:/.test(r.invoer) ? r.invoer : `https://${r.invoer}`)} target="_blank" rel="noreferrer" className="text-brand-700 hover:underline">
                          {host(r.result?.url) || r.invoer}
                        </a>
                        {r.result?.facts?.title && <div className="max-w-md truncate text-xs text-slate-500">{r.result.facts.title}</div>}
                      </td>
                      <td className="py-2 pr-3 text-slate-700">{r.result?.platform ?? ""}</td>
                      <td className="py-2 pr-3">{r.state === "klaar" && st && <Badge tone={st.tone}>{st.label}</Badge>}</td>
                      <td className="py-2 text-right">
                        {r.state === "klaar" && (
                          <Button variant="ghost" onClick={() => setOpen(isOpen ? null : r.key)}>
                            {isOpen ? "Verberg" : "Waarom?"}
                          </Button>
                        )}
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className="border-b border-slate-100 bg-slate-50">
                        <td colSpan={5} className="px-3 py-3">
                          {r.error || r.result?.error ? <p className="mb-2 text-sm text-red-700">{r.error || r.result?.error}</p> : null}
                          {r.result && <Details result={r.result} />}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

function Details({ result }: { result: QuickResult }) {
  const plus = result.reasons.filter((r) => r.points > 0);
  const min = result.reasons.filter((r) => r.points <= 0);
  const f = result.facts;
  return (
    <div className="grid gap-4 md:grid-cols-[2fr_1fr]">
      <div>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Kansen voor FutureSites</h3>
        {plus.length ? (
          <ul className="flex flex-col gap-2">
            {plus.map((r) => (
              <li key={r.code} className="flex gap-3">
                <span className="w-10 shrink-0 font-semibold tabular-nums text-brand-700">+{r.points}</span>
                <span>
                  <span className="font-medium text-slate-800">{reasonText(r)}</span>
                  {r.uitleg && <span className="block text-slate-600">{r.uitleg}</span>}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-slate-600">Geen duidelijke verbeterpunten gevonden. Deze site is waarschijnlijk al goed op orde.</p>
        )}
        {min.length > 0 && (
          <ul className="mt-3 flex flex-col gap-1 text-slate-500">
            {min.map((r) => (
              <li key={r.code}>
                <span className="inline-block w-10 tabular-nums">{r.points}</span>
                {reasonText(r)}
              </li>
            ))}
          </ul>
        )}
      </div>
      {f && (
        <dl className="grid content-start grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs text-slate-600">
          <dt>Mobielvriendelijk</dt>
          <dd>{f.hasViewport ? "ja" : "nee"}</dd>
          <dt>Beveiligd (https)</dt>
          <dd>{f.https == null ? "onbekend" : f.https ? "ja" : "nee"}</dd>
          <dt>Copyright-jaar</dt>
          <dd>{f.copyrightYear ?? "niet gevonden"}</dd>
          <dt>Duidelijke actieknop</dt>
          <dd>{f.cta ? "ja" : "nee"}</dd>
          <dt>Contactformulier</dt>
          <dd>{f.contactForm ? "ja" : "nee"}</dd>
          <dt>Klikbaar telefoonnummer</dt>
          <dd>{f.telLinks ? "ja" : "nee"}</dd>
          <dt>Online boeken</dt>
          <dd>{f.bookingTool ? "ja" : "nee"}</dd>
          <dt>Snelheid (mobiel)</dt>
          <dd>{f.performance == null ? "niet gemeten" : `${f.performance}/100${f.lcpMs ? `, laadt in ${(f.lcpMs / 1000).toFixed(1)} s` : ""}`}</dd>
        </dl>
      )}
    </div>
  );
}
