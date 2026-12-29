"use client";

// Issue Data Importer: the dumps (files) of each platform. TYG files are uploaded here (Part 1);
// BBMP files come from the daily scrape. "Import" starts one job for each new file of the platform
// (Part 3), and a dump that has been imported links to its job.

import Link from "next/link";
import { ChangeEvent, useCallback, useEffect, useRef, useState } from "react";
import { Download, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { adminFetch } from "../lib/api";
import { ADMIN_API } from "../lib/constants";
import {
  DataDump,
  DumpStatus,
  DumpUploadUrl,
  ImportJob,
  ImportPlatform,
  ImportStarted,
  JobStatus,
} from "../lib/issueImporterTypes";

const JOB_STYLE: Record<JobStatus, string> = {
  RUNNING: "border-amber-700 bg-amber-950 text-amber-300",
  COMPLETED: "border-emerald-700 bg-emerald-950 text-emerald-300",
  FAILED: "border-red-700 bg-red-950 text-red-300",
  CANCELLED: "border-zinc-600 bg-zinc-800 text-zinc-300",
};

/** Short date and time, e.g. "21 Dec, 02:10", so the runs table stays narrow. */
function when(iso: string | null) {
  return iso
    ? new Date(iso).toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })
    : "-";
}

const JSON_HEADERS = { "Content-Type": "application/json" };

const STATUS_STYLE: Record<DumpStatus, string> = {
  UPLOADING: "border-zinc-600 bg-zinc-800 text-zinc-300",
  UPLOADED: "border-blue-700 bg-blue-950 text-blue-300",
  IMPORTED: "border-emerald-700 bg-emerald-950 text-emerald-300",
  IMPORT_FAILED: "border-red-700 bg-red-950 text-red-300",
};

/** The response body, with or without the backend's { data } envelope. */
async function readJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  const body = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const msg = body?.message ?? body?.error?.message ?? body?.error;
    throw new Error(
      typeof msg === "string" && msg ? msg : `Request failed (${res.status})`,
    );
  }
  return (
    body && typeof body === "object" && "data" in body ? body.data : body
  ) as T;
}

type UploadStep = "link" | "upload" | "done";

export default function IssueImporterPage() {
  const [platforms, setPlatforms] = useState<ImportPlatform[] | null>(null);
  const [platform, setPlatform] = useState("");
  const [dumps, setDumps] = useState<DataDump[] | null>(null);
  const [tab, setTab] = useState<"dumps" | "runs">("dumps");
  const [jobs, setJobs] = useState<ImportJob[] | null>(null);
  const [importing, setImporting] = useState(false);
  const [started, setStarted] = useState<number[] | null>(null);
  const [uploadFile, setUploadFile] = useState<string | null>(null);
  const [uploadStep, setUploadStep] = useState<UploadStep | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const current = platforms?.find((p) => p.value === platform);

  useEffect(() => {
    adminFetch(ADMIN_API.importPlatforms)
      .then((res) => readJson<ImportPlatform[]>(res))
      .then((list) => {
        setPlatforms(list);
        setPlatform(list[0]?.value ?? "");
      })
      .catch((e) => {
        setPlatforms([]);
        toast.error(
          e instanceof Error ? e.message : "Could not load the platforms",
        );
      });
  }, []);

  const load = useCallback(async () => {
    if (!platform) return;
    setDumps(null);
    try {
      setDumps(
        await readJson<DataDump[]>(
          await adminFetch(ADMIN_API.importDumps(platform)),
        ),
      );
    } catch (e) {
      setDumps([]);
      toast.error(e instanceof Error ? e.message : "Could not load the dumps");
    }
  }, [platform]);

  const loadJobs = useCallback(async () => {
    if (!platform) return;
    setJobs(null);
    try {
      setJobs(
        await readJson<ImportJob[]>(
          await adminFetch(ADMIN_API.importJobs(platform)),
        ),
      );
    } catch (e) {
      setJobs([]);
      toast.error(e instanceof Error ? e.message : "Could not load the runs");
    }
  }, [platform]);

  useEffect(() => {
    setStarted(null);
    load();
    loadJobs();
  }, [load, loadJobs]);

  async function startImport() {
    setImporting(true);
    try {
      const res = await readJson<ImportStarted>(
        await adminFetch(ADMIN_API.importStart(platform), { method: "POST" }),
      );
      setStarted(res.job_ids);
      load();
      loadJobs();
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : "Could not start the import",
      );
    } finally {
      setImporting(false);
    }
  }

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadFile(file.name);
    setUploadError(null);
    try {
      setUploadStep("link");
      const link = await readJson<DumpUploadUrl>(
        await adminFetch(ADMIN_API.importUploadUrl, {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({ source: platform, file_name: file.name }),
        }),
      );
      setUploadStep("upload");
      const put = await fetch(link.upload_url, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: file,
      });
      if (!put.ok) throw new Error(`Upload failed (${put.status})`);
      await readJson<DataDump>(
        await adminFetch(ADMIN_API.importUploaded(link.dump_id), {
          method: "POST",
        }),
      );
      setUploadStep("done");
      load();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Upload failed");
    }
  }

  const steps: { key: UploadStep; label: string }[] = [
    { key: "link", label: "Got an upload link" },
    { key: "upload", label: "Uploaded the file" },
    { key: "done", label: "Marked the upload as done" },
  ];
  const stepIndex = uploadStep
    ? steps.findIndex((s) => s.key === uploadStep)
    : -1;

  if (!platforms) return <p className="p-8 text-zinc-500">Loading…</p>;
  if (!current)
    return <p className="p-8 text-zinc-400">No platforms to import.</p>;

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 flex gap-10">
      <aside className="w-48 shrink-0">
        <p className="text-xs uppercase tracking-wide text-zinc-500 mb-2 px-3">
          Platforms
        </p>
        {platforms.map((p) => (
          <button
            key={p.value}
            onClick={() => setPlatform(p.value)}
            className={`block w-full text-left px-3 py-2 text-sm rounded-md transition ${
              p.value === platform
                ? "bg-zinc-800 text-white"
                : "text-zinc-400 hover:text-white hover:bg-zinc-800/50"
            }`}
          >
            {p.label}
          </button>
        ))}
      </aside>

      <section className="flex-1 min-w-0">
        <h1 className="text-lg font-semibold mb-4">{current.label}</h1>
        <div className="flex items-center justify-between mb-4">
          <div className="flex gap-1">
            {(["dumps", "runs"] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`px-3 py-1.5 text-sm rounded-md capitalize transition ${
                  tab === t
                    ? "bg-zinc-800 text-white"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            {current.can_upload && (
              <>
                <input
                  ref={fileInput}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={onFile}
                />
                <Button
                  variant="outline"
                  className="border-zinc-700"
                  onClick={() => fileInput.current?.click()}
                >
                  <Upload className="w-4 h-4" /> Upload {platform} dump
                </Button>
              </>
            )}
            <Button
              className="bg-emerald-700 hover:bg-emerald-600 text-white"
              onClick={startImport}
              disabled={importing}
            >
              {importing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              Import {platform}
            </Button>
          </div>
        </div>

        {started && (
          <div className="mb-4 rounded-lg border border-emerald-800 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200">
            Import has started.{" "}
            {started.map((id) => (
              <Link
                key={id}
                href={`/ops/issue-importer/job?id=${id}`}
                className="underline text-blue-400 mr-3"
              >
                Open job #{id}
              </Link>
            ))}
          </div>
        )}

        {tab === "dumps" ? (
          <div className="rounded-lg border border-zinc-800 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-zinc-900 text-xs uppercase text-zinc-400">
                <tr>
                  <th className="text-left px-4 py-3">Type</th>
                  <th className="text-left px-4 py-3">GCS URL</th>
                  <th className="text-left px-4 py-3">Issues</th>
                  <th className="text-left px-4 py-3">Status</th>
                  <th className="text-left px-4 py-3">Active</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {dumps === null && (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-zinc-500">
                      Loading…
                    </td>
                  </tr>
                )}
                {dumps?.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-zinc-500">
                      No dumps yet.
                    </td>
                  </tr>
                )}
                {dumps?.map((d) => (
                  <tr key={d.dump_id} className="border-t border-zinc-800">
                    <td className="px-4 py-3">{d.type ?? "-"}</td>
                    <td className="px-4 py-3 font-mono text-xs break-all">
                      {d.gcs_url}
                    </td>
                    <td className="px-4 py-3">{d.object_count ?? "-"}</td>
                    <td className="px-4 py-3">
                      <Badge
                        variant="outline"
                        className={STATUS_STYLE[d.status]}
                      >
                        {d.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">{String(d.is_active)}</td>
                    <td className="px-4 py-3 text-right">
                      {d.job_id != null && (
                        <Link
                          href={`/ops/issue-importer/job?id=${d.job_id}`}
                          className="text-blue-400 underline"
                        >
                          Open job
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="rounded-lg border border-zinc-800 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-zinc-900 text-xs uppercase text-zinc-400">
                <tr>
                  <th className="text-left px-3 py-3">Run</th>
                  <th className="text-left px-3 py-3">Status</th>
                  <th className="text-left px-3 py-3">Dumps</th>
                  <th className="text-left px-3 py-3">Mapper</th>
                  <th className="text-left px-3 py-3">Started</th>
                  <th className="text-left px-3 py-3">Completed</th>
                  <th className="text-left px-3 py-3">Total</th>
                  <th className="text-left px-3 py-3">Success</th>
                  <th className="text-left px-3 py-3">Updated</th>
                  <th className="text-left px-3 py-3">Skipped</th>
                  <th className="text-left px-3 py-3">Failed</th>
                </tr>
              </thead>
              <tbody>
                {jobs === null && (
                  <tr>
                    <td colSpan={11} className="px-4 py-6 text-zinc-500">
                      Loading…
                    </td>
                  </tr>
                )}
                {jobs?.length === 0 && (
                  <tr>
                    <td colSpan={11} className="px-4 py-6 text-zinc-500">
                      No runs yet.
                    </td>
                  </tr>
                )}
                {jobs?.map((j) => (
                  <tr key={j.id} className="border-t border-zinc-800">
                    <td className="px-3 py-3">
                      <Link
                        href={`/ops/issue-importer/job?id=${j.id}`}
                        className="text-blue-400 underline"
                      >
                        Job #{j.id}
                      </Link>
                    </td>
                    <td className="px-3 py-3">
                      <Badge variant="outline" className={JOB_STYLE[j.status]}>
                        {j.status}
                      </Badge>
                    </td>
                    <td className="px-3 py-3">
                      {j.data_dump_ids?.join(", ") ?? "-"}
                    </td>
                    <td className="px-3 py-3">
                      {j.mapper_version != null ? `v${j.mapper_version}` : "-"}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      {when(j.started_at)}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      {when(j.completed_at)}
                    </td>
                    <td className="px-3 py-3">{j.total_count}</td>
                    <td className="px-3 py-3">{j.success_count}</td>
                    <td className="px-3 py-3">{j.updated_count}</td>
                    <td className="px-3 py-3">{j.skipped_count}</td>
                    <td className="px-3 py-3">{j.failure_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {uploadStep && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70">
          <div className="w-[28rem] rounded-xl border border-zinc-800 bg-zinc-900 p-5">
            <h3 className="font-semibold mb-3">Upload {platform} dump</h3>
            <p className="font-mono text-xs border border-dashed border-zinc-700 rounded-md px-3 py-4 mb-4 break-all">
              {uploadFile}
            </p>
            <ul className="space-y-2 text-sm mb-4">
              {steps.map((s, i) => (
                <li
                  key={s.key}
                  className={i <= stepIndex ? "text-zinc-100" : "text-zinc-500"}
                >
                  {i < stepIndex || uploadStep === "done"
                    ? "✓"
                    : i === stepIndex && !uploadError
                      ? "…"
                      : "○"}{" "}
                  {s.label}
                </li>
              ))}
            </ul>
            {uploadError && (
              <p className="text-sm text-red-400 mb-3">{uploadError}</p>
            )}
            <div className="text-right">
              <Button
                variant="outline"
                className="border-zinc-700"
                onClick={() => {
                  setUploadStep(null);
                  setUploadError(null);
                }}
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
