/** Which prompt wrote a quiz. Hand-entered quizzes have none. */
export default function QuizPromptLabel({
  promptKey,
  promptName,
  className = "",
}: {
  promptKey: string | null | undefined;
  promptName: string | null | undefined;
  className?: string;
}) {
  return (
    <p className={`text-xs text-zinc-500 ${className}`}>
      {promptKey ? <>Prompt: <span className="text-zinc-400">{promptName ?? promptKey}</span></> : "Entered by hand"}
    </p>
  );
}
