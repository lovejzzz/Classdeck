import Link from "next/link";

/** An address that isn't a page here. */
export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[560px] flex-col items-start justify-center px-5">
      <h1 className="text-[26px] font-semibold tracking-tight">There’s no page here</h1>
      <p className="mt-2 text-[14px] text-ink-2">The address may have a typing mistake, or the page has moved.</p>
      <Link href="/" className="btn btn-dark press mt-6 h-10 px-4">Your courses</Link>
    </main>
  );
}
