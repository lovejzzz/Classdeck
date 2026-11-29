import Link from "next/link";
import { BackButton } from "@/components/BackButton";
import { LogoMark } from "@/components/Logo";

export const metadata = { title: "Privacy & Terms · Questhand" };

/** What Questhand keeps and who can see it, and the short rules for using it: one page (/privacy and /terms lead here). */
export default function Legal() {
  return (
    <>
    <div className="px-2 pt-3 sm:px-4"><BackButton /></div>
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 pb-14 pt-4 text-[15px] leading-relaxed text-ink-2 [&_h2]:mt-12 [&_h2]:scroll-mt-6 [&_h2]:text-[22px] [&_h2]:font-semibold [&_h2]:tracking-tight [&_h2]:text-ink [&_h3]:mb-2 [&_h3]:mt-8 [&_h3]:text-[17px] [&_h3]:font-semibold [&_h3]:text-ink [&_li]:mt-1.5 [&_ul]:list-disc [&_ul]:pl-5">
      <Link href="/" className="flex items-center gap-2 text-[13px] font-medium text-ink-2"><LogoMark size={20} />Questhand</Link>
      <h1 className="mt-6 text-[28px] font-semibold tracking-tight text-ink">Privacy &amp; Terms</h1>
      <p className="mt-2 text-[13px] text-ink-3">Last updated November 28, 2026</p>
      <nav className="mt-4 flex gap-4 text-[13px]"><Link replace href="#privacy" className="underline">Privacy</Link><Link replace href="#terms" className="underline">Terms of use</Link></nav>

      <h2 id="privacy">Privacy</h2>
      <p className="mt-6">Questhand is a place for a class to work: a teacher deals out cards, and each student works through their own. This page says what we keep and why. We don’t sell data, show ads, or use tracking cookies.</p>

      <h3>Your account</h3>
      <ul>
        <li>Your first and last name and your email, and either a password (stored only as a salted hash) or your Google account id if you sign in with Google. From Google we receive only your name, email, profile photo, and account id. The same account is used for classes you take and courses you teach.</li>
        <li>Your photo, if you pick one: a picture you upload, one of our drawn faces, or your Google photo.</li>
        <li>A code sent to your email, to confirm the address is yours.</li>
      </ul>

      <h3>Teaching</h3>
      <ul>
        <li>The courses and templates you make, and the feedback you give.</li>
        <li>Email addresses of other teachers you share a course with. They and the course’s owner can see each other’s name and email; students never see them in the course.</li>
        <li>If you share a template, the person you send it to gets a copy. If they have no account yet, we email them an invitation with your name, your note and a small picture of the template, and keep their address until they join.</li>
      </ul>

      <h3>Learning</h3>
      <ul>
        <li>The name you’re listed under in your class, and the email your teacher invited you with. If your teacher asks, Questhand emails you an invitation with your own link to the class.</li>
        <li>Your work: answers, writing, recordings, files and links you add, ratings, your plan, and feedback you give and receive.</li>
        <li>The teachers of your class can see your work in it. Classmates see only what a card is made to share: discussions, worksheets written together, and, on cards where the teacher asks classmates for feedback, the work you hand in and their comments on it. Feedback from your teacher is yours alone, unless it’s given to your whole group.</li>
      </ul>

      <h3>Messages</h3>
      <ul>
        <li>Messages are kept for the people in the conversation. Messages inside a course are part of the course, so its teachers can see those between them and their students.</li>
        <li>Anyone with a confirmed account can find you by typing your exact email address, and send you a message. The inbox shows a person’s name and email, so namesakes aren’t mixed up.</li>
        <li>A conversation you delete waits in your trash for 30 days.</li>
      </ul>

      <h3>AI</h3>
      <ul>
        <li>Questhand has no AI of its own. A teacher can connect their own account with an AI service (Anthropic, OpenAI or Google). It’s used only for what the teacher turns on or asks for.</li>
        <li>On a card with AI feedback, what a student hands in (their words, what they said in recordings, and with Google their video) is sent to that service, with the course and card it belongs to.</li>
        <li>The course’s name and the titles of its weeks and lessons are sent when the teacher asks for cover ideas.</li>
        <li>A teacher can also connect an AI app of theirs to Questhand (MCP). It can then read and change what that teacher can, including students’ names and work, until they turn the link off in Settings.</li>
      </ul>

      <h3>Where it’s kept</h3>
      <ul>
        <li>Course data is kept on our server (Hetzner, in Finland) and backed up to Cloudflare R2. Uploaded files are stored in Cloudflare R2 and opened through short-lived links.</li>
        <li>Pages are delivered through Cloudflare, which sees standard request information such as IP addresses.</li>
        <li>Emails (codes, class invitations and shared templates) are sent through Resend, which receives the address and the email’s text.</li>
        <li>Searching for photos sends your search words to Openverse. Other optional tools a teacher turns on receive what is sent to them.</li>
      </ul>

      <h3>Cookies</h3>
      <p>One cookie keeps you signed in. Your browser also remembers small things, like a closed tip, and they stay on your device. Signing in with Google uses Google’s own cookies.</p>

      <h3>Your choices</h3>
      <p>You can change your name and photo in Settings. Students can ask their teacher to correct or remove their work. Teachers can remove students, files, and courses, and turn off AI and MCP in Settings. To have an account deleted, ask the teacher who runs the class, or the site owner through Questhand’s Google sign-in support contact.</p>


      <h2 id="terms">Terms of use</h2>
      <ul className="mt-4">
        <li>Questhand is offered as is, while it’s being built. Features may change.</li>
        <li>Teachers are responsible for the courses they create and for having the right to share what they upload.</li>
        <li>Upload only work that is yours to share. Don’t upload anything unlawful, hateful, or private about someone else.</li>
        <li>Keep your sign-in to yourself. An invitation link is for the person it was sent to.</li>
        <li>AI feedback can be wrong. It’s there to help, and the teacher’s word comes first.</li>
        <li>Use what you pay an AI service for under that service’s own terms. Its costs are between you and them.</li>
        <li>Message and share only with people who’d expect to hear from you.</li>
        <li>Uploads have size limits, and files may be cleared after a course ends.</li>
        <li>We may remove content or accounts that break these rules.</li>
      </ul>
    </main>
    </>
  );
}
