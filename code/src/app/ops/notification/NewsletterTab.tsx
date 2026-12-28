"use client";

import { useState } from "react";
import { adminFetch } from "../lib/api";
import { ADMIN_API } from "../lib/constants";
import { Button } from "@/components/ui/button";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";

/** The users' addresses as a file for mail0, where the newsletter is written and sent. */
export default function NewsletterTab() {
  const [loading, setLoading] = useState(false);

  async function handleDownload() {
    setLoading(true);
    try {
      const res = await adminFetch(ADMIN_API.newsletterEmails);
      if (!res.ok) throw new Error(`${res.status}`);
      const csv = await res.text();
      const count = csv.trim().split("\n").length - 1; // without the header line

      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "local-newsletter.csv";
      link.click();
      URL.revokeObjectURL(url);
      toast.success(`Downloaded ${count} address${count === 1 ? "" : "es"}`);
    } catch (err) {
      toast.error(`Failed to download the addresses: ${err}`);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="px-4 py-6 max-w-2xl mx-auto">
      <div className="mb-5">
        <h1 className="text-lg font-semibold text-zinc-200">Newsletter</h1>
        <p className="text-xs text-zinc-500 mt-0.5">
          The newsletter is written and sent in mail0. This page only gives you the list of users.
        </p>
      </div>

      <div className="space-y-4 bg-zinc-900 border border-zinc-800 rounded-xl p-5 text-sm text-zinc-300">
        <ol className="list-decimal space-y-1 pl-5">
          <li>Download the file.</li>
          <li>
            In{" "}
            <a
              href="https://mail0.smalltech.in/lists"
              target="_blank"
              rel="noopener noreferrer"
              className="!text-emerald-400 underline hover:!text-emerald-300"
            >
              mail0
            </a>
            , open the <strong>#local</strong> list and import it.
          </li>
          <li>Delete the file from your computer.</li>
        </ol>
        <p className="text-sm text-zinc-400">
          Import a new file before each newsletter to add new users. People already on the list are
          skipped, and so is anyone who has unsubscribed. Users who asked us to delete their account,
          and those who hide their address with Apple, are not in the file.
        </p>
        <div className="flex justify-end">
          <Button
            type="button"
            size="sm"
            onClick={handleDownload}
            disabled={loading}
            className="bg-emerald-700 hover:bg-emerald-600 text-white"
          >
            {loading ? (
              <Loader2 className="w-3 h-3 animate-spin mr-1" />
            ) : (
              <Download className="w-3 h-3 mr-1" />
            )}
            Download addresses
          </Button>
        </div>
      </div>
    </div>
  );
}
