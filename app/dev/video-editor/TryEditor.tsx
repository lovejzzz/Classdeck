"use client";

import { useEffect, useState } from "react";
import { VideoEditor, type Takes } from "@/components/VideoEditor";
import { firstEdit, type Edit } from "@/lib/edit";
import { lengthOf } from "@/lib/trim";

/** The editor, open on the sample takes; Keep downloads the video it makes. */
export function TryEditor() {
  const [takes, setTakes] = useState<Takes | null>(null);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [open, setOpen] = useState(true);
  const [made, setMade] = useState<string | null>(null);
  useEffect(() => {
    void (async () => {
      const get = (n: string) => fetch(`/dev/video-editor/sample/${n}`).then((r) => (r.ok ? r.blob() : null));
      const [screen, cam, tab] = await Promise.all([get("screen"), get("cam"), get("tab")]);
      if (!screen) return;
      const len = await lengthOf(screen);
      setTakes({ screen, cam, tab });
      setEdit(firstEdit(0, len, len, { x: 0.12, y: 0.78, r: 0.16 }));
    })();
  }, []);
  if (!takes || !edit) return <p className="p-8 text-[14px] text-ink-3">Loading the sample…</p>;
  return (
    <div className="p-8">
      <h1 className="text-[20px] font-semibold">Video editor (sample)</h1>
      <p className="mt-1 text-[13px] text-ink-3">A local page for trying the debug recorder’s full editor. Your edits stay while the page is open.</p>
      <button onClick={() => setOpen(true)} className="btn btn-dark press mt-4 h-9 rounded-full px-4">Open the editor</button>
      {made && <p className="mt-4 text-[13px]">Made: <a href={made} download="edited.mp4" className="text-[#4b56a8] underline">download the video</a><video src={made} controls className="mt-2 max-w-[640px] rounded-lg" /></p>}
      {open && (
        <VideoEditor takes={takes} aspect={1280 / 722} edit={edit} onEdit={setEdit} onClose={() => setOpen(false)}
          onDiscard={() => { setEdit(firstEdit(0, edit.srcLen, edit.srcLen, { x: 0.12, y: 0.78, r: 0.16 })); setOpen(false); }}
          onSave={(v) => { setMade(URL.createObjectURL(v)); (window as { __qhEditOut?: Blob }).__qhEditOut = v; }} onDone={() => setOpen(false)} />
      )}
    </div>
  );
}
