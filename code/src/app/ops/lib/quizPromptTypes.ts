// Types for the quiz prompts API (backend /admin/quiz-prompts).
// The backend serialises JSON in snake_case.

export type QuizPromptType = "GENERATOR" | "EVALUATOR";

/** How the quizzes of one prompt version did. Rates are fractions (0.76 = 76%), null until known. */
export interface QuizPromptStats {
  generated: number;
  llm_approved: number;
  llm_rejected: number;
  admin_approved: number;
  admin_rejected: number;
  /** Passed the evaluator and are waiting for an admin. */
  pending: number;
  /** Replies that could not be read as a quiz; not in generated. They lower the LLM rate. */
  unreadable: number;
  llm_approve_rate: number | null;
  admin_approve_rate: number | null;
  /** LLM approve rate times admin approve rate. */
  overall_rate: number | null;
}

/** One version of a prompt. Versions of the same prompt share a key. */
export interface QuizPrompt {
  id: number;
  key: string;
  version: number;
  name: string;
  type: QuizPromptType;
  prompt_text: string;
  /** Generators: in the rotation. Evaluator: the version in use. */
  active: boolean;
  /** Taken out of the rotation automatically: its replies could not be read as a quiz. */
  auto_removed: boolean;
  /** Topic bank used when the prompt contains {topicBank}. */
  topics: string;
  /** Only for generators. */
  stats: QuizPromptStats | null;
}

/** Everything the Prompts tab shows. */
export interface QuizPromptsOverview {
  /** Newest version of every generator, best first. */
  prompts: QuizPrompt[];
  best_prompt_key: string | null;
  /** Admin decisions a prompt needs before it can be called the best. */
  min_decisions_for_best: number;
  evaluator: QuizPrompt | null;
}

/** How many quizzes of a prompt version were rejected for one reason, and by whom. */
export interface QuizRejectionReason {
  rejected_by: "LLM" | "ADMIN";
  reason: string;
  count: number;
}
