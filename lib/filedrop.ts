"use client";

import { useEffect, useRef } from "react";

const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes("Files");

/**
 * Files dropped anywhere on an element (a card's window, a student's card, a post) go to `onFiles`; a soft edge shows
 * while they're held over it. The innermost element that takes files gets them.
 */
export function useFileDrop(el: HTMLElement | null | undefined, onFiles: (files: File[]) => void) {
  const take = useRef(onFiles);
  useEffect(() => { take.current = onFiles; });
  useEffect(() => {
    if (!el) return;
    const mine = (e: DragEvent) => hasFiles(e) && (e.target as Element).closest?.("[data-drop]") === el;
    const off = () => { el.setAttribute("data-drop", ""); };
    const over = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      if (!mine(e)) return off();
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer!.dropEffect = "copy";
      el.setAttribute("data-drop", "over");
    };
    const leave = (e: DragEvent) => { if (!e.relatedTarget || !el.contains(e.relatedTarget as Node)) off(); };
    const drop = (e: DragEvent) => {
      off();
      if (!mine(e)) return;
      e.preventDefault();
      e.stopPropagation();
      // Folders can't be added.
      const files = [...e.dataTransfer!.items].filter((i) => i.kind === "file" && !i.webkitGetAsEntry?.()?.isDirectory).map((i) => i.getAsFile()).filter((f): f is File => !!f);
      if (files.length) take.current(files);
    };
    off();
    // Captured, so the text editor inside doesn't take the file first.
    el.addEventListener("dragenter", over, true);
    el.addEventListener("dragover", over, true);
    el.addEventListener("dragleave", leave, true);
    el.addEventListener("drop", drop, true);
    return () => {
      el.removeAttribute("data-drop");
      el.removeEventListener("dragenter", over, true);
      el.removeEventListener("dragover", over, true);
      el.removeEventListener("dragleave", leave, true);
      el.removeEventListener("drop", drop, true);
    };
  }, [el]);
}

/** A file that misses everything that takes files does nothing: the browser would open it and leave the page. */
export function useDropGuard() {
  useEffect(() => {
    const miss = (e: DragEvent) => {
      if (!hasFiles(e) || e.defaultPrevented) return;
      e.preventDefault();
      if (e.type === "dragover") e.dataTransfer!.dropEffect = "none";
    };
    window.addEventListener("dragover", miss);
    window.addEventListener("drop", miss);
    return () => { window.removeEventListener("dragover", miss); window.removeEventListener("drop", miss); };
  }, []);
}
