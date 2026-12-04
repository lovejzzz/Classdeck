"use client";

import { LivePiece } from "./LivePiece";
import { KilnModel } from "./KilnModel";
import type { Module } from "@/lib/types";

/** What a card carries to try, live: a ready picture, a page of its own, or a 3D model (nothing done in it is saved). */
export function CardShow({ m, className = "" }: { m: Pick<Module, "piece" | "model">; className?: string }) {
  if (m.piece) return <LivePiece html={m.piece.html} title={m.piece.title} className={className} />;
  if (m.model) return <KilnModel kiln={m.model.kiln} title={m.model.title} className={className} />;
  return null;
}
