"use client";

import { useEffect, useState } from "react";
import { Icon } from "../Icon";

const SPARKS = [...Array(8)].map((_, i) => {
  const a = (i / 8) * Math.PI * 2, r = 46 + (i % 2) * 12;
  return { "--x": `${Math.round(Math.cos(a) * r)}px`, "--y": `${Math.round(Math.sin(a) * r * 0.7)}px`, "--c": ["#e0b23c", "#247b46", "#4b56a8", "#d6336c"][i % 4] } as React.CSSProperties;
});

/**
 * A small certificate. The first time it's shown as earned (on this device) it opens out of a thin line like a scroll
 * being unrolled, and sparkles fly off it; after that it's just there.
 */
export function CertMini({ seenKey }: { seenKey: string }) {
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    try {
      if (localStorage.getItem(seenKey)) return;
      localStorage.setItem(seenKey, "1");
    } catch { return; }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- shown once, on the first visit after earning it
    setFresh(true);
  }, [seenKey]);
  return (
    <span className="relative flex-none">
      <span key={fresh ? "fresh" : "still"} className={`relative grid h-[44px] w-[62px] place-items-center rounded-[4px] bg-[#fffdf6] shadow-[0_6px_14px_-8px_rgba(20,20,18,0.55),inset_0_0_0_1px_rgba(20,20,18,0.06)] ${fresh ? "cert-unroll" : ""}`}>
        <span className="pointer-events-none absolute inset-[4px] rounded-[2px] border-[3px] border-double border-[#c9a24a]/80" />
        <Icon name="graduation" size={17} className="text-[#b08a2e]" />
      </span>
      {fresh && <span className="sparks" aria-hidden="true">{SPARKS.map((st, i) => <i key={i} style={st} />)}</span>}
    </span>
  );
}
