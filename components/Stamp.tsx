import { fullDate, stamp } from "@/lib/time";

/** When something was posted, with its date and time. */
export function Stamp({ at, className = "" }: { at?: number; className?: string }) {
  return at ? <time dateTime={new Date(at).toISOString()} title={fullDate(at)} className={`text-[12px] font-normal text-ink-3 ${className}`}>{stamp(at)}</time> : null;
}

/** Under a post that was changed after it was posted. */
export const Edited = ({ at }: { at?: number }) => (at ? <p className="mt-1 text-[12px] text-ink-3" title={`Edited ${fullDate(at)}`}>(edited)</p> : null);
