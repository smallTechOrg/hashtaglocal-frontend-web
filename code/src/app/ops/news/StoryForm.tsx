"use client";

import { FormEvent, useState } from "react";
import { NEWS_SUBFILTERS, newsCategory } from "../../components/explorer/layerConfig";
import Modal from "../components/Modal";
import { adminJson } from "../lib/api";
import { ADMIN_API } from "../lib/constants";
import { NewsStory } from "../lib/newsTypes";
import { useMounted } from "../lib/useMounted";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

const inputClass = "h-8 text-sm bg-zinc-800 border-zinc-700 text-zinc-200";
const fieldClass =
  "w-full rounded-md border border-zinc-700 bg-zinc-800 px-3 text-sm text-zinc-200 focus:outline-none focus:ring-1 focus:ring-zinc-500";
const dateClass = `${fieldClass} h-8 [color-scheme:dark]`;
const labelClass = "text-xs text-zinc-400 mb-1 block";

/** Edits a story, or adds one the search missed (story = null). */
export default function StoryForm({
  story,
  onClose,
  onSaved,
}: {
  story: NewsStory | null;
  onClose: () => void;
  /** formOpen: this form was not closed before the answer came. */
  onSaved: (saved: NewsStory, formOpen: boolean) => void;
}) {
  const [form, setForm] = useState({
    url: "",
    headline: story?.headline ?? "",
    summary: story?.summary ?? "",
    category: newsCategory(story?.category).value,
    hashtag: story?.hashtag ?? "",
    place: story?.place ?? "",
    starts_on: story?.starts_on ?? "",
    ends_on: story?.ends_on ?? "",
    show_until: story?.show_until ?? "",
  });
  const [saving, setSaving] = useState(false);
  const mounted = useMounted();

  /** Value and change handler of one field. */
  const field = (name: keyof typeof form) => ({
    id: `news-${name}`,
    value: form[name],
    onChange: (e: { target: { value: string } }) => {
      const { value } = e.target;
      setForm((prev) => ({
        ...prev,
        [name]: value,
        // A story leaves the app after its last day, unless Ops then picks another day.
        ...(name === "ends_on" && { show_until: value }),
        // Empty: the backend works it out from the new first day.
        ...(name === "starts_on" &&
          (!prev.ends_on || value > prev.show_until) && { show_until: "" }),
      }));
    },
  });

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    const body = Object.fromEntries(
      Object.entries(form).map(([name, value]) => [name, value.trim() || null]),
    );
    try {
      const saved = story
        ? await adminJson<NewsStory>(ADMIN_API.newsStory(story.id), { method: "PUT", body })
        : await adminJson<NewsStory>(ADMIN_API.addNewsStory, { method: "POST", body });
      toast.success(
        story
          ? "Story saved"
          : saved.source.show_in_app
            ? "Story added. It is in the app now."
            : "Story added, but its source is turned off in the app (see Setup).",
      );
      onSaved(saved, mounted.current);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the story");
      setSaving(false);
    }
  }

  return (
    <Modal title={story ? "Edit story" : "Add a story the search missed"} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3" autoComplete="off">
        {!story && (
          <div>
            <label htmlFor="news-url" className={labelClass}>Link to the source *</label>
            <Input {...field("url")} type="url" required autoFocus maxLength={2000}
              pattern="https?://.*" title="A web address that starts with https://"
              placeholder="https://" className={inputClass} />
          </div>
        )}
        <div>
          <label htmlFor="news-headline" className={labelClass}>Headline *</label>
          <Input {...field("headline")} required autoFocus={!!story} maxLength={160} className={inputClass} />
        </div>
        <div>
          <label htmlFor="news-summary" className={labelClass}>Summary, one sentence in our own words *</label>
          <textarea {...field("summary")} required rows={3} maxLength={500} className={`${fieldClass} py-2`} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="news-category" className={labelClass}>Category</label>
            <select {...field("category")} className={`${fieldClass} h-8`}>
              {NEWS_SUBFILTERS.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="news-hashtag" className={labelClass}>Hashtag *</label>
            <Input {...field("hashtag")} required maxLength={100} placeholder="#bengaluru" className={inputClass} />
          </div>
        </div>
        <div>
          <label htmlFor="news-place" className={labelClass}>Place</label>
          <Input {...field("place")} maxLength={200} placeholder="Road, area or station" className={inputClass} />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="news-starts_on" className={labelClass}>First day</label>
            <input {...field("starts_on")} type="date" className={dateClass} />
          </div>
          <div>
            <label htmlFor="news-ends_on" className={labelClass}>Last day</label>
            <input {...field("ends_on")} type="date" min={form.starts_on} className={dateClass} />
          </div>
          <div>
            <label htmlFor="news-show_until" className={labelClass}>In the app until</label>
            <input {...field("show_until")} type="date" min={form.starts_on} className={dateClass} />
          </div>
        </div>
        <p className="text-xs text-zinc-500">
          Leave “In the app until” empty to use the last day, or one week when there is none.
        </p>
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" size="sm" onClick={onClose} className="text-zinc-400">
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={saving} className="bg-emerald-700 hover:bg-emerald-600 text-white">
            {saving && <Loader2 className="w-3 h-3 animate-spin" />}
            {story ? "Save" : "Add to the app"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
