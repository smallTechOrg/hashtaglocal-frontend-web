// Types for the /admin/issues/import API (Issue Data Importer, tech design Parts 1 and 3).

/** The platforms the importer reads. The values are the backend's IssueImportSource names. */
export const IMPORT_PLATFORMS: {
  value: string;
  label: string;
  canUpload: boolean;
}[] = [
  { value: "TYG", label: "Track Your Garbage", canUpload: true },
  { value: "BBMP", label: "BBMP Sahaaya", canUpload: false },
];

export type DumpStatus =
  "UPLOADING" | "UPLOADED" | "IMPORT_FAILED" | "IMPORTED";
export type JobStatus = "RUNNING" | "COMPLETED" | "FAILED" | "CANCELLED";

export interface DataDump {
  dump_id: number;
  source: string;
  type: "DELTA" | "FULL" | null;
  gcs_url: string | null;
  status: DumpStatus;
  object_count: number | null;
  is_active: boolean;
  created_at: string;
  /** The job that imported this dump, when there is one. */
  job_id: number | null;
}

export interface DumpUploadUrl {
  dump_id: number;
  upload_url: string;
  gcs_url: string;
}

export interface ImportStarted {
  job_ids: number[];
  status: JobStatus;
}

export type RecordResult = "SUCCESS" | "UPDATED" | "SKIPPED" | "FAILED";

/** What happened to one record of a job. */
export interface ImportRecordStatus {
  source_issue_id: string;
  import_status: RecordResult;
  /** Why it was skipped or failed, or a note such as "photo not copied". */
  error_message: string | null;
}

export interface ImportJob {
  id: number;
  source: string;
  status: JobStatus;
  started_at: string;
  completed_at: string | null;
  total_count: number;
  success_count: number;
  updated_count: number;
  skipped_count: number;
  failure_count: number;
  data_dump_ids: number[] | null;
  /** The version of the platform mapper this job used (null for older jobs). */
  mapper_version: number | null;
}
