"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { uploadFile } from "@/lib/client";
import { AVATARS, avatarUrl } from "@/lib/avatars";
import { toast } from "@/lib/toast";
import { Icon } from "./Icon";

/** A photo made small and square (centred), as a JPEG, before it's uploaded: a profile photo needs no more. */
async function squarePhoto(file: File, size = 320): Promise<File> {
  const img = await createImageBitmap(file);
  const side = Math.min(img.width, img.height);
  const c = document.createElement("canvas");
  c.width = c.height = Math.min(size, side);
  c.getContext("2d")!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.88));
  if (!blob) throw new Error("That picture couldn’t be read");
  return new File([blob], "photo.jpg", { type: "image/jpeg" });
}

/** The window behind your photo: upload a picture, or take one of the twenty drawn faces. Picking one saves it. */
export function PhotoPicker({ picture, onPicked, onClose }: { picture?: string | null; onPicked: (url: string | null) => void; onClose: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopImmediatePropagation(); close.current(); } };
    window.addEventListener("keydown", esc, true);
    return () => { window.removeEventListener("keydown", esc, true); before?.focus?.(); };
  }, []);

  async function save(key: string, get: () => Promise<string>) {
    if (busy) return;
    setBusy(key);
    try {
      const url = await get();
      const r = await fetch("/api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "setPicture", url }) }).then((x) => x.json()).catch(() => ({ ok: false, error: "Can’t reach the server" }));
      if (!r.ok) throw new Error(r.error);
      onPicked(r.picture);
      toast("Photo changed", { icon: "check" });
      onClose();
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : "Couldn’t change your photo", { icon: "x", tone: "bad" });
      setBusy(null);
    }
  }
  async function upload(f?: File) {
    if (!f) return;
    if (!f.type.startsWith("image/")) return toast("Pick a picture (JPEG, PNG, WebP or GIF)", { icon: "x", tone: "bad" });
    await save("upload", async () => {
      const small = await squarePhoto(f).catch(() => { throw new Error("That picture couldn’t be read"); });
      const up = await uploadFile(small);
      if (!up.ok) throw new Error(up.error);
      return up.url;
    });
  }

  return createPortal(
    <div data-photo-picker className="fixed inset-0 z-[70] flex items-center justify-center bg-ink/30 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} tabIndex={-1} style={{ outline: "none" }} role="dialog" aria-modal="true" aria-label="Your photo" className="pop flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-[0_30px_80px_-24px_rgba(20,20,18,0.45)] outline-none">
        <div className="flex h-14 flex-none items-center border-b border-line pl-5 pr-2.5">
          <h2 className="flex-1 text-[15px] font-semibold">Your photo</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="btn btn-quiet press h-8 w-8 justify-center px-0"><Icon name="x" size={15} /></button>
        </div>
        <div className="min-h-0 overflow-y-auto p-5">
          <label className={`btn btn-ghost press relative h-10 w-full cursor-pointer justify-center text-[13.5px] focus-within:ring-2 focus-within:ring-ink/60 ${busy ? "pointer-events-none opacity-60" : ""}`}>
            <Icon name="upload" size={14} /> {busy === "upload" ? "Uploading…" : "Upload a photo"}
            <input type="file" accept="image/*" aria-label="Upload a photo" className="sr-only" disabled={!!busy} onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          <div className="mt-5 grid grid-cols-5 gap-3" role="group" aria-label="Drawn faces">
            {AVATARS.map((a) => {
              const url = avatarUrl(a.id), on = picture === url;
              return (
                <button key={a.id} type="button" onClick={() => save(a.id, async () => url)} disabled={!!busy} aria-label={a.name} aria-pressed={on} title={a.name}
                  className={`press aspect-square overflow-hidden rounded-full ring-offset-2 ${on ? "ring-2 ring-ink" : "hover:ring-2 hover:ring-line-strong"} ${busy && busy !== a.id ? "opacity-50" : ""}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt="" className="h-full w-full" />
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Your photo as a button: pressing it opens the window to change it. `children` is the face itself. */
export function PhotoButton({ picture, onPicked, children, iconSize = 15 }: { picture?: string | null; onPicked: (url: string | null) => void; children: React.ReactNode; iconSize?: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="Change photo" aria-haspopup="dialog" title="Change photo" className="press group/photo relative flex-none rounded-full">
        {children}
        <span className="absolute inset-0 grid place-items-center rounded-full bg-black/45 text-white opacity-0 transition-opacity group-hover/photo:opacity-100 group-focus-visible/photo:opacity-100" aria-hidden="true"><Icon name="camera" size={iconSize} /></span>
      </button>
      {open && <PhotoPicker picture={picture} onPicked={onPicked} onClose={() => setOpen(false)} />}
    </>
  );
}
