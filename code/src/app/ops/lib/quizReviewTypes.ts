// Types for the quiz automation API (backend /admin/quiz review endpoints).
// The backend serialises JSON in snake_case.

export type QuizReviewStatus = "PENDING" | "QUEUED" | "REJECTED" | "PUBLISHED";

// Must match the backend enum QuizRejectReason.
export type QuizRejectReason = "INACCURATE" | "LOW_QUALITY" | "DUPLICATE" | "OTHER";

// Must match the backend enum QuizRejectSubReason.
export type QuizRejectSubReason =
  | "INACCURATE_ANSWER"
  | "INACCURATE_QUESTION"
  | "INACCURATE_DESCRIPTION"
  | "INACCURATE_LOCALITY"
  | "DUPLICATE_QUIZ"
  | "LOW_QUALITY_GENERIC_FACT"
  | "LOW_QUALITY_ANSWER_IN_QUESTION"
  | "LOW_QUALITY_VERY_HARD"
  | "LOW_QUALITY_INCONSISTENT_OPTIONS";

/** Optional detail an admin can add under a reason. */
export const REJECT_SUB_REASONS: {
  value: QuizRejectSubReason;
  reason: QuizRejectReason;
  label: string;
}[] = [
  { value: "INACCURATE_ANSWER", reason: "INACCURATE", label: "Wrong answer" },
  { value: "INACCURATE_QUESTION", reason: "INACCURATE", label: "Wrong question" },
  { value: "INACCURATE_DESCRIPTION", reason: "INACCURATE", label: "Wrong description" },
  { value: "INACCURATE_LOCALITY", reason: "INACCURATE", label: "Wrong locality" },
  { value: "DUPLICATE_QUIZ", reason: "DUPLICATE", label: "Duplicate quiz" },
  { value: "LOW_QUALITY_GENERIC_FACT", reason: "LOW_QUALITY", label: "Generic fact" },
  { value: "LOW_QUALITY_ANSWER_IN_QUESTION", reason: "LOW_QUALITY", label: "Answer is in the question" },
  { value: "LOW_QUALITY_VERY_HARD", reason: "LOW_QUALITY", label: "Too hard" },
  { value: "LOW_QUALITY_INCONSISTENT_OPTIONS", reason: "LOW_QUALITY", label: "Inconsistent options" },
];

export const REJECT_REASONS: { value: QuizRejectReason; label: string }[] = [
  { value: "INACCURATE", label: "Inaccurate" },
  { value: "LOW_QUALITY", label: "Low quality" },
  { value: "DUPLICATE", label: "Duplicate" },
  { value: "OTHER", label: "Other" },
];

/** A generated quiz in review (AdminQuizData on the backend). */
export interface QuizReviewItem {
  id: number;
  locality_id: number;
  locality_name: string;
  hashtag: string;
  question: string;
  options: string[];
  /** 1-based index of the correct option. */
  answer_option_index: number;
  explanation: string | null;
  /** The prompt version that wrote the quiz; null for hand-entered quizzes. */
  /** The prompt that wrote the quiz; null for hand-entered quizzes. */
  quiz_prompt_key: string | null;
  quiz_prompt_name: string | null;
  /** When the quiz was written. */
  created_at?: string | null;
  status: QuizReviewStatus | null;
  rejection_reason: QuizRejectReason | null;
  rejection_sub_reason: QuizRejectSubReason | null;
  rejection_note: string | null;
  /** Admin user id who approved or rejected the quiz. */
  reviewed_by: number | null;
  /** ISO local date-time, e.g. 2026-11-17T10:04:00. */
  reviewed_at: string | null;
}

/** A locality on the Generate tab. Active = at least one user saved it. */
export interface QuizLocality {
  id: number;
  name: string;
  hashtag: string;
  active: boolean;
}

/** Queued quizzes for one saved-user locality. */
export interface QueuedCount {
  locality_id: number;
  locality_name: string;
  hashtag: string;
  queued: number;
}
