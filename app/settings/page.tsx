import { headers } from "next/headers";
import { GET as auth } from "@/app/api/auth/route";
import { GET as courses } from "@/app/api/courses/route";
import SettingsPage, { type Me, type Studying } from "./SettingsPage";

// Who's signed in is read here, on the server, so the page comes with their card already on it (no grey box first).
export default async function Page() {
  const cookie = (await headers()).get("cookie") ?? "";
  const ask = () => new Request("http://questhand.local/api", { headers: { cookie } });
  const me = await auth(ask()).then((r) => r.json()).catch(() => null) as (Me | { kind: string | null }) | null;
  if (me?.kind !== "teacher") return <SettingsPage me={null} studying={null} />;
  const j = await courses(ask()).then((r) => r.json()).catch(() => ({})) as { courses?: unknown[]; studying?: Studying[] };
  return <SettingsPage me={me as Me} studying={!j.courses?.length && j.studying?.length ? j.studying : null} />;
}
