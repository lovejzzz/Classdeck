import { AllSetCheck } from "./student/AllSetCheck";

/**
 * Two kinds of nothing, told apart: finished (everything done, a card turns over into a green tick) and empty
 * (nothing has come yet: a still, dashed outline of a card and quiet words).
 */
export function AllDone({ title, sub, size = 34, className = "" }: { title: string; sub?: string; size?: number; className?: string }) {
  return (
    <div className={`flex flex-col items-center text-center ${className}`}>
      <AllSetCheck size={size} />
      <p className="allset-words mt-3 text-[14.5px] font-medium text-ink">{title}</p>
      {sub && <p className="allset-words mt-1 text-[13px] text-ink-3">{sub}</p>}
    </div>
  );
}

export function Empty({ title, sub, className = "" }: { title: string; sub?: string; className?: string }) {
  return (
    <div className={`flex flex-col items-center text-center ${className}`}>
      <span aria-hidden="true" className="block h-[46px] w-[34px] rounded-[7px] border-[1.5px] border-dashed border-line-strong" />
      <p className="mt-3 text-[13px] text-ink-3">{title}</p>
      {sub && <p className="mt-1 text-[12.5px] text-ink-3">{sub}</p>}
    </div>
  );
}
