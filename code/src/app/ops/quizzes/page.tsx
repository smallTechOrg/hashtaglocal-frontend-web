import { redirect } from "next/navigation";

// Quizzes now live in Quiz Gen, under the Scheduled tab. This keeps old links and bookmarks working.
export default function QuizzesPage() {
  redirect("/ops/quiz-generation#scheduled");
}
