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
  IMPORT_PLATFORMS,
  ImportStarted,
} from "../lib/issueImporterTypes";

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
    throw new Error(typeof msg === "string" && msg ? msg : `Request failed (${res.status})`);
  }
  return (body && typeof body === "object" && "data" in body ? body.data : body) as T;
}

type UploadStep = "link" | "upload" | "done";

export default function IssueImporterPage() {
  const [platform, setPlatform] = useState(IMPORT_PLATFORMS[0].value);
  const [dumps, setDumps] = useState<DataDump[] | null>(null);
  const [importing, setImporting] = useState(false);
  const [started, setStarted] = useState<number[] | null>(null);
  const [uploadFile, setUploadFile] = useState<string | null>(null);
  const [uploadStep, setUploadStep] = useState<UploadStep | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const current = IMPORT_PLATFORMS.find((p) => p.value === platform)!;

  const load = useCallback(async () => {
    setDumps(null);
    try {
      setDumps(await readJson<DataDump[]>(await adminFetch(ADMIN_API.importDumps(platform))));
    } catch (e) {
      setDumps([]);
      toast.error(e instanceof Error ? e.message : "Could not load the dumps");
    }
  }, [platform]);

  useEffect(() => {
    setStarted(null);
    load();
  }, [load]);

  async function startImport() {
    setImporting(true);
    try {
      const res = await readJson<ImportStarted>(
        await adminFetch(ADMIN_API.importStart(platform), { method: "POST" }),
      );
      setStarted(res.job_ids);
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not start the import");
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
        await adminFetch(ADMIN_API.importUploaded(link.dump_id), { method: "POST" }),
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
  const stepIndex = uploadStep ? steps.findIndex((s) => s.key === uploadStep) : -1;

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 flex gap-10">
      <aside className="w-56 shrink-0">
        <p className="text-xs uppercase tracking-wide text-zinc-500 mb-2 px-3">Platforms</p>
        {IMPORT_PLATFORMS.map((p) => (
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
        <h1 className="text-lg font-semibold mb-6">{current.label}</h1>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold">Dumps</h2>
          <div className="flex gap-2">
            {current.canUpload && (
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
              {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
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
                  <td className="px-4 py-3 font-mono text-xs break-all">{d.gcs_url}</td>
                  <td className="px-4 py-3">{d.object_count ?? "-"}</td>
                  <td className="px-4 py-3">
                    <Badge variant="outline" className={STATUS_STYLE[d.status]}>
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
                <li key={s.key} className={i <= stepIndex ? "text-zinc-100" : "text-zinc-500"}>
                  {i < stepIndex || uploadStep === "done" ? "✓" : i === stepIndex && !uploadError ? "…" : "○"}{" "}
                  {s.label}
                </li>
              ))}
            </ul>
            {uploadError && <p className="text-sm text-red-400 mb-3">{uploadError}</p>}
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
