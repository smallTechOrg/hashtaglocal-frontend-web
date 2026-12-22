"use client";

// One import job (run): its status, the dumps it imported, the mapper version and the counts.

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { adminFetch } from "../../lib/api";
import { ADMIN_API } from "../../lib/constants";
import {
  IMPORT_PLATFORMS,
  ImportJob,
  JobStatus,
} from "../../lib/issueImporterTypes";

const JOB_STYLE: Record<JobStatus, string> = {
  RUNNING: "border-amber-700 bg-amber-950 text-amber-300",
  COMPLETED: "border-emerald-700 bg-emerald-950 text-emerald-300",
  FAILED: "border-red-700 bg-red-950 text-red-300",
  CANCELLED: "border-zinc-600 bg-zinc-800 text-zinc-300",
};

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

  if (!id) return <p className="p-8 text-zinc-400">No job selected.</p>;
  if (error) return <p className="p-8 text-red-400">{error}</p>;
  if (!job) return <p className="p-8 text-zinc-500">Loading…</p>;

  const label =
    IMPORT_PLATFORMS.find((p) => p.value === job.source)?.label ?? job.source;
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
