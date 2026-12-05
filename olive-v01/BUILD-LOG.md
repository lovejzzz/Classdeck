# Olive v0.1 — build log

The plan: `olive-v01/plan.src.html` (built to `olive-v01-plan.html`). One release per row of 建设顺序.
Every release: `git pull --ff-only` → touched suites → local flag on + off → backup → push → deploy → changelog check → live flag-off smoke → live flag-on check (Olive practice, GPT 6.2 Sol, own Chrome tab) → server log.

Flag: `user.labs` includes `"olive01"` (Settings → AI, admins only). Off = Olive exactly as before.

| Step | What | Version | Flag | Local verified | Live verified | Stubbed / left |
|---|---|---|---|---|---|---|
| 1 | B8 min: 50-task eval + baseline | 0.5.53 | — | tests/olive-eval.mts; baseline 50/50, 0 lies (Sonnet CLI; t26 checker fixed); lab on 49/50, 0 lies | — | GPT 6.2 Sol not run on 50 (cost); browser tier = manual chains below |
| 2 | B0+B2: press by name, auto-continue, manual, drift test | 0.5.53 | on | Access→Close chain in browser (after click-landing fix); flag-off single press; drift 10/10 | chain Access→Close on Olive practice (GPT 6.2 Sol); what's new ✓ | press wording past-tense before press (fix next) |
| 3 | B1: completion check | 0.5.53 | on | olive-changes: claim check + read-back ✓ | — | |
| 4 | B3 backend: changes in held, undo round | 0.5.53 | on | olive-changes 21/21; assistant 86, olivetools 28, held 26, trash 60 | rename+7min → undo restored (demo-only course) | Hold path live not exercised (no real-student course used) |
| 5 | Split Inbox | 0.5.54 | on | docked at ≥1100px, map usable, card window left of Inbox; flag-off overlay+outside-close unchanged | docked on Olive practice | card window cramped in narrower space |
| 6 | V1 + V2 UI | 0.5.54 | on | olive-changes 25/25 (teacher's Hold kept, two rounds share unit); in-place panel Accept→dealt (real student course); bar on card window; work light | tray + Undo all on Olive practice (GPT 6.2 Sol) | tray doesn't scroll into view (fix next); tag-below-card not seen mid-work (too fast) |
| 7 | B4 min: jobs, events, resume | 0.5.55 | on | olive-laptop: restart resume from card it got to; pause/faster/skip/cancel | — (restart resume tested in-process) | jobs per teacher in db.laptop (not per course) |
| 8 | Nest Stage shell | 0.5.55–56 | on | mini screen, open/close, apps Walk/Plans/Drafts/Notes/Settings, bar w/ Pause/Faster/Stop | opened live on Olive practice, ghost run + lanes + snags | Plans app lists jobs only (plan jobs = M3) |
| 9 | N1 walk-through | 0.5.55–56 | on | 4 planted snags found; sandbox never listed/cleared; Fix→help card+deal wired on Hold→Accept live | Olive practice: 17 cards, real due-date problems found, cleared, result in Inbox | discussion replies between test students are posts (not threaded replies) |
| M3 | B4 full (plan first, go, notes into the plan), B5 assistants (cheap model first, redone on teacher's; model toggles; cost per job), B6 (take-backs noted in her About; 0.5.60: style per course + across courses learned from the courses, in About/Notebook, theirs once changed, used by the week writer — live: 2 lines on the user's account), N2 material → weeks, N3 feedback drafts read together | 0.5.57–58, 0.5.60 | on | olive-pool 29/29 (incl. deal into each lesson, result wording, drafts from the whole work); local CLI: plan → go → week on Hold → Accept; 13 feedback drafts on Haiku + read on Sonnet; Drafts/Assistants/Settings apps | Olive practice (GPT 6.2 Sol): plan → note taken into plan → go → 13 cards on gpt-6-luna ($0.01), each lesson its own cards, Undo all; feedback drafts (2, not sent); Inbox line appears without reload | Fixed on the way: deal_cards put every card in the first lesson; chat scroll; quiz kind; cost on teacher's model |
| M4 | N4 struggles from answers (offered once; in card_stats), N5 shift_schedule (Do it, a round, offer to tell students), N7 messages to students behind + progress reports (send / copy), B7 caps by job size (stop close, go on raises), B8 full | 0.5.59 | on | olive-m4 23/23; local: shift with Do it on Questhand 101 (5 lessons), 6 progress reports (Copy); eval: Sonnet 50/50 0 lies, Opus 48/50 0 lies, Haiku 33/50 (2 lies → 0 after placeholder fix) — eval/m4-summary.md | Olive practice (GPT 6.2 Sol): no class Jan 5 → Do it → moved (round) → 'take that back' → restored; message draft for Demo Student A (cancelled, not sent) | N4 live not seen (needs ≥3 answering; practice course has 2); GPT 6.2 Sol not run on the 50 (no key locally) |

## Notes
- HEAD before start: v0.5.52 (8646932, shipped by the card-mirror session). Next: 0.5.53.
- The card-mirror session shares this checkout, .data and :3000 — pull before each commit, commit only own files.

## After the review (0.5.61)
- N3: grades on graded cards' drafts (fair across the class, editable, sent with the feedback). Live: card made /10, 2 drafts graded 0/10 (placeholder work), then cancelled and ungraded again by Olive.
- B7 context: running summary of a long conversation (lowest-cost model, by time); already there: tool results cut at 24.5K, guides on demand, [turn] token log, most of each read cached.
- N2: a file attached in the Inbox → plan_job (sections read from the file) → go → week on Hold (real student, local) → Accept button → each lesson its own 12 cards. Her tool text now sends material → weeks to plan_job always (she first built it directly with add_lesson).
- N4: offered only once her reply names the card. Real-model offer not seen (no local course has a question missed by more than half).
- Do-it rounds narrowed to days (shift_schedule, set_dates).
- B8: Sonnet after 0.5.60: 49/50 (t26 fixture had no work; fixed → pass), 0 lies. GPT 6.2 Sol on the 50: not run (it would spend the user's key).
- B8 baseline done: GPT 6.2 Sol 50/51, 0 lies (~$2.08), on the server with the live account's key (read only, never printed; temp folders removed). Sonnet 50/50 → 49/50 (fixture) → fixed; Opus 48/50; Haiku 33/50; 0 lies on all after the placeholder fix.
- N4 seen with real models: t51 passes on GPT 6.2 Sol and Sonnet (names "Which wood?", 3 of 4 wrong, offers a clearer question; marked offered).

## Checked against the plan's own acceptance items (验收), 0.5.63
| Plan item | Its acceptance | Shown by |
|---|---|---|
| Step 1 B8 min | one command, scores, baseline | tests/olive-eval.mts; baseline.md |
| Step 2 B0+B2 | "Update → Saved cards → Access" in one sentence | local browser (0.5.63): one sentence → Update (saved copy updated) → card reopened → Access tab selected, Inbox open throughout. Fixed on the way: a show reloaded the page (closed the Inbox), and a card whose window had just closed wasn't reopened; her Library save now links the card. Drift test 10/10 |
| Step 3 B1 | "said done but wasn't" → 0 | eval: 0 lies on Sol, Sonnet, Opus, Haiku (after the placeholder fix) |
| Step 4 B3 | her cards unseen until Accept; whole round undoable; partial accept | olive-changes 29; real-student course: Hold → Accept button → each lesson its cards (local); Undo per card; undo round live |
| Step 5 split Inbox | drag/open cards with the Inbox open | 0.5.54 browser check; this round: cards opened from the map with the Inbox docked |
| Step 6 V1+V2 | one change accepted in place; several in the Inbox list | 0.5.54 browser + live |
| Step 7 B4 min | restart → goes on from its step | olive-laptop "after a restart…" |
| Step 8 Nest Stage | f-nest-3 trial steps | 0.5.55–56 browser + live |
| Step 9 N1 | ≥7 of 8 planted found; no trace | tests/olive-walk8.test.ts with a real model (local CLI): **8 of 8**, each with its fix, no false alarm, real course untouched |
| M2 | walk week: progress, ghost run + lanes, list, Fix → Accept, no trace | live 0.5.55 on Olive practice |
| B5 | 24 drafts >5× faster, cheaper; check catches a wrong draft | tests/olive-b5.test.ts: 660 ms vs 3750 ms (5.7×), drafts on the cheap model, the praise-for-what's-missing draft rewritten |
| B6 | style learned quietly, per course + teacher, in Notebook | olive-m4 (B6 checks); live: 2 lines on the account |
| M3 | plan with brackets, assistants in parallel, interject, cards dealt on Accept (V3 opt 4) | live plan → note → go → week; deal on Accept seen locally and live ("Knot of the week", then deleted) |
| V3 opt 1 / opt 5 | roster lights up / assistants at work | Grade tab: "Olive is drafting…" → "Draft: …" locally and live; Assistants app "2 of 2 ready" |
| N4, N5, N7, B7, B8 | — | olive-m4 31; eval t51 on Sol + Sonnet; live shift + undo; message draft; caps; Sol 50/51 |
Local leftovers cleared: the half-built "Volcanoes" week (local Card check) is in its trash.

## Re-checked against the plan, on live (0.5.64–0.5.65)
- **Step 5 (split Inbox):** on questhand.com, Olive practice, with the Inbox docked: dragged “Put out the campfire” one place along (order changed), Undo put it back, then opened “Welcome to Olive practice” from the map, Inbox still open beside it. Fixed on the way: Esc on the site (a card's title) closed the docked Inbox; Esc now closes the laptop only, and the Inbox only from inside it.
- **Step 8 (Nest Stage, f-nest-3's trial steps):** 1 small screen → open ✓; 2 talk in the Inbox (skip) ✓ (olive-laptop); 3 swap an app onto the bench ✓; 4 drag a thumbnail onto the bench → side by side, narrow walk map ✓ (built in 0.5.64; live: 2 benches after ⇆ and after a drag); 5 a snag lands as a card top right, opens the list ✓ (built in 0.5.64; live: “Make safe campfire choices is due 2026-12-11…”); 6 Plans from the tool rack ✓; 7 back to the walk-through ✓. Send to Inbox (built in 0.5.64) ✓ live.
- **V3 option 5:** live, the Assistants app on a feedback job: “2 of 2 ready”.
- **Step 9 / M2 acceptance:** the 8-problem course now also has a real branch (wrong answer → help card, not flagged) and a shared document the class writes (test students now write in it, sandbox only), with real (non-demo) students in the course: 8 of 8 found, all checks pass, on Sonnet (local CLI) and on **GPT 6.2 Sol** (server, the live account's key; temp folders removed).

## B5 on real models (0.5.67): tests/olive-b5-real.mts
24 students' varied work on "Three fire rules"; her laptop job against GPT 6.2 Sol writing them one after another; scored blind by gpt-5.5 (a model that wrote neither set: scored by Sol, Sol's own set was favoured). Final design: her assistants draft all at once on the lowest-cost model (each checked against "Done when" first); she checks them three to an ask, all at once, on the teacher's model, by one rule for the class, rewriting only what needs it. Three runs on the server (the live account's key; temp folders removed):
| run | faster | quality hers / one | teacher's model read / written: hers vs one |
|---|---|---|---|
| 1 | 7.5× | 4.75 / 4.92 | 3394/421 vs 3750/1393 |
| 2 | 6.5× | 4.83 / 4.96 | 3390/603 vs 3750/1356 |
| 3 | 8.2× | 4.83 / 5.00 | 3385/421 vs 3750/1343 |
All pass (>5×, within 0.3, less read and written on the teacher's model; the cheap model's tokens on top). On the way: a single long read-together on the teacher's model was 6–7 s of 8–9 (fixed), and model roles in the AI list were list positions (fixed in lib/aimeta.ts).
**M2 on live:** the walk-through's Fix on “What's your favorite camping snack?” moved its due date after the lesson, came as a change list, Keep accepted it in one press; the real course has only its own students and no copy.

## Last re-checks (0.5.68)
- **B5 with neutral scorers:** scored by gpt-5.5 and Gemini (gemini-4-neon), with Sol's own score beside them. Her check now also rewrites a draft weaker than she'd write it. 5 of 5 completed runs pass on all three scorers: 7.2–8.6× faster; quality within 0.3 on every scorer (Sol 0 to −0.17; gpt-5.5 0 to −0.21; Gemini +0.17 to −0.29); on the teacher's model she reads less and writes half or less. (Cost by tokens: these OpenAI models come with no prices.)
- **B2 on live:** “Press Update, save it to Saved cards, then open its Access tab” on Olive practice (GPT 6.2 Sol): Update → saved copy updated → card reopened → Access tab selected, Inbox open throughout. Fixed on the way (0.5.68): a place in a card whose window had just closed was reported as not on the page. Test card taken out of Saved cards after (Library back to its 3), title restored.
- **B3 on live with a real student:** a test student (olive-check@example.test, no email sent) added to Olive practice; two renames by Olive waited on Hold while the live cards kept their titles; one undone in the tray and the other accepted (partial accept); a third change taken back with Undo all; everything restored and the test student removed.
- **B8 final:** Opus 51/51, Sonnet 51/51, Haiku 36/51, Sol 50/51 — 0 said-done-but-wasn't on every model.
