import { Icon } from "../Icon";

/** In the box of a page the teacher started, until the student changes something (and in the teacher's preview of it). */
export const StartedNote = () => (
  <div className="flex items-start gap-2 border-b border-[#e6def5] bg-[#f3effa] px-3 py-2 text-[12.5px] leading-snug text-[#4b3a78]">
    <Icon name="pencil" size={13} className="mt-[2px] flex-none" />
    <span><span className="font-semibold">Your teacher started this page for you.</span> Change anything, or write below.</span>
  </div>
);
