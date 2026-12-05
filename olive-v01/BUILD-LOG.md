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
