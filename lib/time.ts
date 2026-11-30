export function ago(at: number, now = Date.now()) {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 45) return "now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.round(h / 24)}d`;
}

/** A date and time, as it reads beside a post: "Nov 29, 11:32 PM" (with the year when it isn't this one). */
export const stamp = (at: number, now = Date.now()) => new Date(at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", ...(new Date(at).getFullYear() !== new Date(now).getFullYear() ? { year: "numeric" as const } : {}) });
export const fullDate = (at: number) => new Date(at).toLocaleString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
