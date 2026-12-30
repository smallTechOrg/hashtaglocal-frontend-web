"use client";

// One import job (run): its status, the dumps it imported, the mapper version, the counts and
// what happened to each record.

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { adminFetch } from "../../lib/api";
import { ADMIN_API } from "../../lib/constants";
import {
  ImportJob,
  ImportPlatform,
  ImportRecordStatus,
  JobStatus,
  RecordResult,
} from "../../lib/issueImporterTypes";

const JOB_STYLE: Record<JobStatus, string> = {
  RUNNING: "border-amber-700 bg-amber-950 text-amber-300",
  COMPLETED: "border-emerald-700 bg-emerald-950 text-emerald-300",
  FAILED: "border-red-700 bg-red-950 text-red-300",
  CANCELLED: "border-zinc-600 bg-zinc-800 text-zinc-300",
};

const RESULT_STYLE: Record<RecordResult, string> = {
  SUCCESS: "border-emerald-700 bg-emerald-950 text-emerald-300",
  UPDATED: "border-sky-700 bg-sky-950 text-sky-300",
  SKIPPED: "border-zinc-600 bg-zinc-800 text-zinc-300",
  FAILED: "border-red-700 bg-red-950 text-red-300",
};

const RESULT_FILTERS: (RecordResult | "ALL")[] = [
  "ALL",
  "SUCCESS",
  "UPDATED",
  "SKIPPED",
  "FAILED",
];

async function getJson<T>(url: string): Promise<T> {
  const res = await adminFetch(url);
  const text = await res.text();
  const body = text ? JSON.parse(text) : null;
  if (!res.ok)
    throw new Error(body?.message ?? `Request failed (${res.status})`);
  return (
    body && typeof body === "object" && "data" in body ? body.data : body
  ) as T;
}

function when(iso: string | null) {
  return iso
    ? new Date(iso).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "-";
}

function JobView() {
  const id = Number(useSearchParams().get("id"));
  const [job, setJob] = useState<ImportJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [records, setRecords] = useState<ImportRecordStatus[] | null>(null);
  const [recordsError, setRecordsError] = useState<string | null>(null);
  const [filter, setFilter] = useState<RecordResult | "ALL">("ALL");
  const [platforms, setPlatforms] = useState<ImportPlatform[] | null>(null);

  // The platform's name for the heading; the code (e.g. TYG) is shown until it loads.
  useEffect(() => {
    getJson<ImportPlatform[]>(ADMIN_API.importPlatforms)
      .then(setPlatforms)
      .catch(() => setPlatforms([]));
  }, []);
  const finished = job !== null && job.status !== "RUNNING";

  useEffect(() => {
    if (!id) return;
    let timer: ReturnType<typeof setTimeout>;
    let stop = false;
    async function poll() {
      try {
        const j = await getJson<ImportJob>(ADMIN_API.importJob(id));
        if (stop) return;
        setJob(j);
        // A running job is read again every few seconds until it finishes.
        if (j.status === "RUNNING") timer = setTimeout(poll, 4000);
      } catch (e) {
        if (!stop)
          setError(e instanceof Error ? e.message : "Could not load the job");
      }
    }
    poll();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [id]);

  // Each record's result, read once the job has finished.
  useEffect(() => {
    if (!id || !finished) return;
    let stop = false;
    getJson<ImportRecordStatus[]>(ADMIN_API.importJobStatus(id))
      .then((r) => {
        if (!stop) setRecords(r);
      })
      .catch((e) => {
        if (!stop)
          setRecordsError(
            e instanceof Error ? e.message : "Could not load the results",
          );
      });
    return () => {
      stop = true;
    };
  }, [id, finished]);

  if (!id) return <p className="p-8 text-zinc-400">No job selected.</p>;
  if (error) return <p className="p-8 text-red-400">{error}</p>;
  if (!job) return <p className="p-8 text-zinc-500">Loading…</p>;

  const label =
    platforms?.find((p) => p.value === job.source)?.label ?? job.source;
  const facts = [
    ["Source", job.source],
    ["Dumps", job.data_dump_ids?.join(", ") ?? "-"],
    ["Mapper version", job.mapper_version ?? "-"],
    ["Started", when(job.started_at)],
    ["Completed", when(job.completed_at)],
  ];
  const counts: [string, number, string][] = [
    ["Total", job.total_count, "text-white"],
    ["Success", job.success_count, "text-emerald-400"],
    ["Updated", job.updated_count, "text-white"],
    ["Skipped", job.skipped_count, "text-white"],
    ["Failed", job.failure_count, "text-red-400"],
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <Link
        href="/ops/issue-importer"
        className="inline-flex items-center gap-1 text-sm text-blue-400 underline mb-4"
      >
        <ArrowLeft className="w-4 h-4" /> {label}
      </Link>
      <h1 className="text-lg font-semibold mb-4 flex items-center gap-3">
        Job #{job.id}
        <Badge variant="outline" className={JOB_STYLE[job.status]}>
          {job.status}
        </Badge>
      </h1>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-3">
        {facts.map(([k, v]) => (
          <div
            key={k}
            className="rounded-lg border border-zinc-800 bg-zinc-900 px-4 py-3"
          >
            <p className="text-xs text-zinc-400">{k}</p>
            <p className="font-semibold">{v}</p>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-3">
        {counts.map(([k, v, c]) => (
          <div
            key={k}
            className="rounded-lg border border-zinc-800 bg-zinc-900 px-4 py-3 w-36"
          >
            <p className={`text-2xl font-bold ${c}`}>{v}</p>
            <p className="text-xs text-zinc-400">{k}</p>
          </div>
        ))}
      </div>

      <h2 className="text-base font-semibold mt-8 mb-3">Records</h2>
      {!finished && (
        <p className="text-sm text-zinc-500">
          Shown when the job has finished.
        </p>
      )}
      {finished && recordsError && (
        <p className="text-sm text-red-400">{recordsError}</p>
      )}
      {finished && !recordsError && (
        <>
          <div className="flex flex-wrap gap-2 mb-3">
            {RESULT_FILTERS.map((f) => {
              const n =
                f === "ALL"
                  ? records?.length
                  : records?.filter((r) => r.import_status === f).length;
              return (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={`rounded-full border px-3 py-1 text-xs ${
                    filter === f
                      ? "border-blue-500 bg-blue-950 text-blue-200"
                      : "border-zinc-700 text-zinc-300 hover:bg-zinc-800"
                  }`}
                >
                  {f === "ALL" ? "All" : f.charAt(0) + f.slice(1).toLowerCase()}
                  {n !== undefined && ` (${n})`}
                </button>
              );
            })}
          </div>
          <div className="rounded-lg border border-zinc-800 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-zinc-900 text-xs uppercase text-zinc-400">
                <tr>
                  <th className="text-left px-4 py-3">Record ID</th>
                  <th className="text-left px-4 py-3">Result</th>
                  <th className="text-left px-4 py-3">Reason</th>
                </tr>
              </thead>
              <tbody>
                {records === null && (
                  <tr>
                    <td colSpan={3} className="px-4 py-6 text-zinc-500">
                      Loading…
                    </td>
                  </tr>
                )}
                {records
                  ?.filter((r) => filter === "ALL" || r.import_status === filter)
                  .map((r, i) => (
                    <tr
                      key={`${r.source_issue_id}-${i}`}
                      className="border-t border-zinc-800"
                    >
                      <td className="px-4 py-3 font-mono text-xs">
                        {r.source_issue_id}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant="outline"
                          className={RESULT_STYLE[r.import_status]}
                        >
                          {r.import_status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-zinc-300">
                        {r.error_message ?? "-"}
                      </td>
                    </tr>
                  ))}
                {records?.length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-4 py-6 text-zinc-500">
                      No records.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

export default function IssueImportJobPage() {
  return (
    <Suspense fallback={<p className="p-8 text-zinc-500">Loading…</p>}>
      <JobView />
    </Suspense>
  );
}
