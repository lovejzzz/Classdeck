"use client";

import { useEffect, useRef, useState } from "react";
import { uploadFile } from "@/lib/client";
import { beginAttach } from "@/lib/attaching";
import { useFileDrop } from "@/lib/filedrop";
import { toast } from "@/lib/toast";
import type { Attachment } from "@/lib/types";
import { Icon } from "./Icon";
import { MediaCapture } from "./MediaCapture";
import { ImageEditor } from "./ImageEditor";

type Mode = "record" | "draw" | "link";

/**
 * Every way to add something: record audio, video, or your screen; take a photo; draw; upload a file; or paste a link.
 * Everyone gets Link, Upload, Draw and Record (one window for the screen, the camera and the mic, alone or together); students see Record
 * first, since that's what they hand in.
 */
export function AttachMenu({ onAdd, label, accept = "audio/*,video/*,image/*,.pdf,.doc,.docx,.ppt,.pptx,.key,.txt,.csv", compact = false, teacher = false, aiWatches = false, zone }: {
  /** Files dropped anywhere on this element are added too. */
  zone?: HTMLElement | null;
  /** The card's AI watches videos: recording a video offers a closer look at gestures. */
  aiWatches?: boolean;
  onAdd: (a: Omit<Attachment, "id">) => Promise<void> | void;
  label?: string;
  accept?: string;
  compact?: boolean;
  teacher?: boolean;
}) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [link, setLink] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!more) return;
    const off = (e: PointerEvent) => !menu.current?.contains(e.target as Node) && !list.current?.contains(e.target as Node) && setMore(false);
    window.addEventListener("pointerdown", off);
    return () => window.removeEventListener("pointerdown", off);
  }, [more]);

  async function upload(f: File, name?: string, transcript?: string, duration?: number, fps?: number, dropped = false) {
    setBusy(true);
    setProgress(0);
    // (Until it's added, handing the card in waits: lib/attaching.)
    const done = beginAttach();
    try {
      const r = await uploadFile(f, setProgress);
      setBusy(false);
      if (!r.ok) return toast(r.error, { icon: "x", tone: "bad" });
      await onAdd({ kind: r.kind, url: r.url, name: name ?? r.name, size: r.size, transcript, duration, fps });
    } finally { setBusy(false); done(); }
    // A dropped file leaves what else is open here (a recording, a link being typed) as it was.
    if (!dropped) setMode(null);
  }
  useFileDrop(zone, async (files) => { for (const f of files) await upload(f, undefined, undefined, undefined, undefined, true); });

  const stamp = () => new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (mode === "link") {
    return (
      <form
        className="rise flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!/^https?:\/\//i.test(link.trim())) return toast("Links must start with http:// or https://", { icon: "x", tone: "bad" });
          // Use the page's own title as the label, so "youtube.com" becomes the video's name.
          let url = link.trim();
          // A Google file: checked as students will open it (a forms.gle link becomes the form's own), named by its title.
          const google = /^https:\/\/(docs\.google\.com|drive\.google\.com|forms\.gle)\//i.test(url);
          // (A Google file is read fresh: its name may have just changed.)
          const preview = await fetch(`/api/${google ? "google-check" : "unfurl"}?url=${encodeURIComponent(url)}${google ? "&again=1" : ""}`).then((r) => r.json()).catch(() => null);
          if (google && preview?.ok && typeof preview.url === "string") url = preview.url;
          const access = google && preview?.ok && ["edit", "view", "signin"].includes(preview.access) ? preview.access as Attachment["access"] : undefined;
          await onAdd({ kind: "link", url, name: preview?.ok && preview.title ? String(preview.title).slice(0, 120) : undefined, ...(access ? { access } : {}) });
          setLink("");
          setMode(null);
        }}
      >
        <input autoFocus value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://… a video, slides, or a page" aria-label="Link" className="field" />
        <button type="submit" className="btn btn-dark press h-auto">Add</button>
        <button type="button" onClick={() => setMode(null)} className="btn btn-quiet press h-auto">Cancel</button>
      </form>
    );
  }

  const btn = `btn btn-ghost press ${compact ? "h-8 gap-1 whitespace-nowrap px-2" : ""}`;
  const linkBtn = <button key="link" onClick={() => setMode("link")} className={btn}><Icon name="link" size={13} /> Link</button>;
  const uploadBtn = <button key="upload" onClick={() => file.current?.click()} disabled={busy} className={btn}><Icon name="upload" size={13} /> {busy ? `Uploading…${progress > 0 && progress < 1 ? ` ${Math.round(progress * 100)}%` : ""}` : "Upload"}</button>;
  const drawBtn = <button key="draw" onClick={() => setMode("draw")} className={btn}><Icon name="practice" size={13} /> Draw</button>;
  // One window records the screen, the camera and the mic, alone or together.
  const recordMenu = <button key="record" onClick={() => setMode("record")} className={btn}><Icon name="mic" size={13} /> Record</button>;
  return (
    <div className={`flex items-center ${compact ? "flex-wrap gap-1 min-[370px]:flex-nowrap" : "flex-wrap gap-1.5"} ${busy ? "!flex-wrap" : ""}`}>
      {/* The same four buttons for everyone. Students hand work in, so Record comes first for them. */}
      {teacher ? [linkBtn, uploadBtn, drawBtn, recordMenu] : [recordMenu, uploadBtn, drawBtn, linkBtn]}
      {mode === "record" && (
        <MediaCapture label={label} closer={aiWatches} saving={busy ? progress : null}
          onKeep={(f, what, transcript, duration, fps) => upload(f, `${what} · ${stamp()}`, transcript, duration, fps)} onCancel={() => setMode(null)} />
      )}
      {mode === "draw" && <ImageEditor title="Draw" onKeep={(f) => { setMode(null); upload(f, `Drawing · ${stamp()}`); }} onCancel={() => setMode(null)} />}
      <input ref={file} type="file" className="hidden" accept={accept}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) upload(f);
        }} />
    </div>
  );
}

