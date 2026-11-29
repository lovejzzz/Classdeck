import Link from "next/link";
import { CONFIRM_FIRST } from "@/lib/access";
import { ConfirmEmailButton } from "./ConfirmEmailButton";
import { LogoMark } from "./Logo";

/** Shown when a page needs a sign-in this browser doesn't have. */
export function SignInNeeded({ who, courseId, next, detail }: { who: "teacher" | "student"; courseId: string; next: string; detail?: string }) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-4 py-16 text-center">
      <LogoMark size={36} className="mx-auto" />
      <h1 className="mt-5 text-[20px] font-semibold tracking-tight">{detail?.startsWith(CONFIRM_FIRST) ? "Confirm your email to open this course" : who === "teacher" ? "Sign in to open this course" : "Sign in to your class"}</h1>
      <p className="mt-1.5 text-[13.5px] text-ink-2">
        {detail?.replace(CONFIRM_FIRST, "").trim() ?? (who === "teacher" ? "Only the course’s teachers can open its teacher view." : "Sign in with the account you joined this class with. New to the class? Open the link in your invitation email, or join with the class code from your courses page.")}
      </p>
      {detail?.startsWith(CONFIRM_FIRST) && <ConfirmEmailButton />}
      <Link href={`/login?next=${encodeURIComponent(next)}`} data-course={courseId} className={`btn press mx-auto h-9 px-5 ${detail?.startsWith(CONFIRM_FIRST) ? "btn-quiet mt-2" : "btn-dark mt-5"}`}>
        {detail ? "Sign in with another account" : "Sign in"}
      </Link>
    </main>
  );
}
