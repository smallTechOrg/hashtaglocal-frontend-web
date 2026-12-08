"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { adminFetch } from "../lib/api";
import { ADMIN_API } from "../lib/constants";

/** The Issues tab's two pages: actions waiting for review, and every reviewed action. */
const TABS = [
  { href: "/ops/review", label: "Review" },
  { href: "/ops/history", label: "All Issues" },
] as const;

export const ISSUES_PATHS: readonly string[] = TABS.map((t) => t.href);

/** Sub-tabs under the Issues nav item; Review shows how many actions are waiting. */
export default function IssuesTabs({ pathname }: { pathname: string }) {
  const [pending, setPending] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await adminFetch(ADMIN_API.pendingActions);
        if (!res.ok) return;
        const json = await res.json();
        if (!cancelled) setPending(Array.isArray(json.data) ? json.data.length : null);
      } catch {
        // no count
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  return (
    <div className="border-b border-zinc-800 px-4">
      <div className="mx-auto flex max-w-4xl gap-5 text-sm">
        {TABS.map((tab) => {
          const active = pathname === tab.href;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={`border-b-2 px-0.5 py-3 transition ${
                active
                  ? "border-zinc-200 font-semibold text-white"
                  : "border-transparent text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {tab.label}
              {tab.href === "/ops/review" && pending !== null && (
                <span className="ml-1.5 rounded-full bg-zinc-800 px-1.5 py-px text-[11px] text-zinc-300">
                  {pending}
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
