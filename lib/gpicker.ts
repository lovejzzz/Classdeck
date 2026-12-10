"use client";
// A private Google file made into a card: the teacher lets Questhand open that one file. Google asks them once
// ("Questhand wants to see the files you pick": the drive.file permission, never their whole Drive), then its own file
// picker opens on the file, they press Select, and Questhand may read just that file, for an hour. Nothing is kept:
// the permission is sent along with the one request that reads it.

export type PickerSetup = { clientId: string; apiKey: string; appId: string };
type Token = { access_token?: string; error?: string };
type G = {
  accounts?: { oauth2?: { initTokenClient(o: { client_id: string; scope: string; prompt?: string; callback: (t: Token) => void; error_callback?: (e: { type?: string }) => void }): { requestAccessToken(o?: { prompt?: string }): void } } };
  picker?: {
    DocsView: new (viewId?: string) => { setFileIds(ids: string): unknown; setMode(m: string): unknown; setIncludeFolders(b: boolean): unknown };
    PickerBuilder: new () => PB; ViewId: Record<string, string>; DocsViewMode: Record<string, string>; Action: Record<string, string>; Feature: Record<string, string>;
  };
};
type PB = { addView(v: unknown): PB; setOAuthToken(t: string): PB; setDeveloperKey(k: string): PB; setAppId(a: string): PB; setCallback(f: (d: { action: string; docs?: { id: string }[] }) => void): PB; setTitle(t: string): PB; enableFeature(f: string): PB; build(): { setVisible(v: boolean): void } };
const win = () => window as unknown as { google?: G; gapi?: { load(lib: string, o: { callback: () => void; onerror?: () => void }): void } };

const script = (src: string) => new Promise<void>((resolve, reject) => {
  if (document.querySelector(`script[src="${src}"]`)) return resolve();
  const s = document.createElement("script"); s.src = src; s.async = true;
  s.onload = () => resolve(); s.onerror = () => reject(new Error(`${src} didn't load`));
  document.head.appendChild(s);
});
let ready: Promise<void> | null = null;
function load(): Promise<void> {
  ready ??= (async () => {
    await Promise.all([script("https://accounts.google.com/gsi/client"), script("https://apis.google.com/js/api.js")]);
    // (The sign-in script may still be setting itself up.)
    for (let i = 0; i < 50 && !win().google?.accounts?.oauth2; i++) await new Promise((r) => setTimeout(r, 100));
    await new Promise<void>((resolve, reject) => win().gapi!.load("picker", { callback: resolve, onerror: () => reject(new Error("The picker didn't load")) }));
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

/** What the site has for the picker (none until its key is set up: then private files can't be made into cards). */
let setupNow: Promise<PickerSetup | null> | null = null;
export const pickerSetup = () => (setupNow ??= fetch("/api/google-convert").then((r) => r.json()).then((j) => (j?.picker ?? null) as PickerSetup | null).catch(() => null));

let token: { value: string; until: number } | null = null;
/** Google's OK for the files the teacher picks (asked once; kept in this page for under an hour). */
function access(s: PickerSetup): Promise<string> {
  if (token && token.until > Date.now()) return Promise.resolve(token.value);
  return new Promise((resolve, reject) => {
    const client = win().google!.accounts!.oauth2!.initTokenClient({
      client_id: s.clientId, scope: "https://www.googleapis.com/auth/drive.file",
      callback: (t) => { if (!t.access_token) return reject(new Error(t.error === "access_denied" ? "denied" : "Google didn't let it open")); token = { value: t.access_token, until: Date.now() + 50 * 60_000 }; resolve(t.access_token); },
      error_callback: (e) => reject(new Error(e?.type === "popup_closed" ? "denied" : "Google's window didn't open. Allow pop-ups for questhand.com and try again.")),
    });
    client.requestAccessToken({ prompt: "" });
  });
}

const VIEW: Record<string, string> = { doc: "DOCUMENTS", sheet: "SPREADSHEETS", slides: "PRESENTATIONS", form: "FORMS" };

/**
 * Let Questhand open this one file: Google's OK (once), then its picker with just this file in it. The id it gives
 * back, with the permission to read it; null if they closed it.
 */
export async function pickFile(fileId: string | undefined, kind: string): Promise<{ id: string; token: string } | null> {
  const s = await pickerSetup();
  if (!s) throw new Error("Private files can't be made into cards on this site yet");
  await load();
  const t = await access(s);
  const p = win().google!.picker!;
  return new Promise((resolve) => {
    const view = new p.DocsView(p.ViewId[VIEW[kind] ?? "DOCS"]);
    view.setMode(p.DocsViewMode.LIST);
    if (fileId) view.setFileIds(fileId);
    new p.PickerBuilder().addView(view).setOAuthToken(t).setDeveloperKey(s.apiKey).setAppId(s.appId).setTitle("Let Questhand open this file")
      .setCallback((d) => {
        if (d.action === p.Action.PICKED && d.docs?.[0]) resolve({ id: d.docs[0].id, token: t });
        else if (d.action === p.Action.CANCEL) resolve(null);
      }).build().setVisible(true);
  });
}
