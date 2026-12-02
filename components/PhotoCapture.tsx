"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { BigButton, RecordWindow } from "./RecordWindow";

/** Take a still photo with the camera, in a window of its own; review it, then keep it or retake. */
export function PhotoCapture({ onKeep, onCancel, saving = null }: { onKeep: (file: File) => void; onCancel: () => void; saving?: number | null }) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [shot, setShot] = useState<{ url: string; blob: Blob } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState(0);
  const [live, setLive] = useState(false);

  useEffect(() => {
    let cancelled = false;
    navigator.mediaDevices
      ?.getUserMedia({ video: { width: 1280, height: 960, facingMode: "user" } })
      .then((s) => {
        if (cancelled) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        if (video.current) video.current.srcObject = s;
        setLive(true);
      })
      .catch(() => setError("Couldn’t use the camera. Check this site’s camera permission."));
    return () => {
      cancelled = true;
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  function take() {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement("canvas");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    const ctx = c.getContext("2d")!;
    ctx.translate(c.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(v, 0, 0);
    c.toBlob((b) => b && setShot({ url: URL.createObjectURL(b), blob: b }), "image/jpeg", 0.88);
    setFlash((f) => f + 1);
  }

  // Back from a shot to the camera: the video element is new, so it gets the stream again.
  useEffect(() => {
    if (!shot && video.current && stream.current && video.current.srcObject !== stream.current) video.current.srcObject = stream.current;
  }, [shot]);

  const keep = () => shot && saving == null && onKeep(new File([shot.blob], `photo-${Date.now().toString(36)}.jpg`, { type: "image/jpeg" }));
  return (
    <RecordWindow icon="camera" title="Take a photo" wide locked={!!shot} onClose={onCancel}>
      <div className="relative aspect-[4/3] max-h-[60vh] bg-ink">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {shot ? <img src={shot.url} alt="Your photo" className="h-full w-full object-contain" /> : <video ref={video} autoPlay muted playsInline className="h-full w-full -scale-x-100 object-cover" />}
        {!shot && !live && !error && <span className="absolute inset-0 flex items-center justify-center text-[13px] text-white/70">Opening the camera…</span>}
        {flash > 0 && <span key={flash} className="fade pointer-events-none absolute inset-0 bg-white" style={{ animation: "fade 0.35s ease reverse both" }} />}
      </div>
      <div className="px-5 pb-5 pt-4">
        {shot ? (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button onClick={onCancel} disabled={saving != null} className="btn btn-quiet press">Discard</button>
            <button onClick={() => setShot(null)} disabled={saving != null} className="btn btn-ghost press">Retake</button>
            <button onClick={keep} disabled={saving != null} className="btn btn-dark press"><Icon name="check" size={13} /> {saving != null ? `Saving…${saving > 0 && saving < 1 ? ` ${Math.round(saving * 100)}%` : ""}` : "Use this photo"}</button>
          </div>
        ) : (
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            <span><button onClick={onCancel} className="btn btn-quiet press">Cancel</button></span>
            <BigButton kind="shutter" onClick={take} disabled={!!error || !live} label="Take photo" />
            <span />
          </div>
        )}
        {error && <p className="mt-3 text-[12.5px] text-bad">{error}</p>}
      </div>
    </RecordWindow>
  );
}
