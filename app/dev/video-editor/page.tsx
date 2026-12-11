// Trying the debug recorder's full editor on a sample recording, on a local server only.
import { notFound } from "next/navigation";
import { TryEditor } from "./TryEditor";

export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return <TryEditor />;
}
