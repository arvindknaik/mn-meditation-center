# Backlog

**Owner:** Arvind · started Dec 23, 2026 · project doc: `SOSMN-BACKLOG.md` (kept the same).
Ideas and requests not built yet. Each item gets an ID; when it's built, it moves to **Done** with the release, and the spec doc (if any) gets the build log.
**Priority:** Copilot first, then sosmn.org and SRM, then admin and the platform.
**Status:** *Needs decision* (questions open) · *Ready* (agreed, can be built) · *Planned vX* · *Later* (agreed, not now) · *Parked* (on hold on purpose).

## Release notes and feature lists
| ID | Item | Status | Source | Notes |
|---|---|---|---|---|
| — | *(B-001 and B-002 built in v0.49; see Done)* | | | | |

## Meditation Copilot
| ID | Item | Status | Source | Notes |
|---|---|---|---|---|
| B-010 | "Message the center": chat between a seeker and the center team (their Host Admin answers in /srm) | Later (after the SRM trial) | Arvind, Dec 22, 2026 | SRM portal Phase B: one conversation per seeker with the center, unread badges, email notice without the text, question log, under-18s left out, Report, 12-month keep. `SOSMN-SRM-PORTAL.md` |
| B-011 | Replace emoji used as icons with the shared line icons (keep emoji in warm messages) | Needs decision | Arvind, Dec 21, 2026 | `SOSMN-PENDING-FEEDBACK.md` |
| B-012 | Remove Copilot's old in-app event and check-in pages (unused since v0.45) | Ready | Dec 21, 2026 | Clean-up, no visible change |
| B-013 | Stay connected to Google Drive for weeks (server-side refresh token) | Later | Dec 8, 2026 | Today the banner asks after 2 days without saving |
| B-014 | Roadmap report: a seeker shares a summary of their practice with their mentor or Host Admin | Needs decision | SRM decision 6, Nov 25, 2026 | Contents, update rhythm, how to stop sharing; privacy notice update first |
| B-015 | Book Club (Challenge program step 3) | Later | Nov 25, 2026 | `SOSMN-SRM.md` 10.6 |
| B-016 | Push notifications (needs Copilot on the Home Screen on iPhone) | Later | Dec 22, 2026 | With B-010 |
| B-017 | AI search in Learn and on sosmn.org | Parked | Dec 19, 2026 | Own thread; `SOSMN-AI-SEARCH.md` |

## sosmn.org and events
| ID | Item | Status | Source | Notes |
|---|---|---|---|---|
| B-020 | Invite specific people to a Community event | Later | Event model, Dec 21, 2026 | Needs more thought; `SOSMN-EVENT-MODEL.md` |
| B-021 | Speakers field for Talks and Symposiums | Later | Dec 21, 2026 | |
| B-022 | Multi-day events (dates across days, check-in each day) | Later | Dec 21, 2026 | |
| B-023 | Listing partner-only programs | Later | Dec 21, 2026 | Not posted today, by decision |

## SRM (Host Admins)
| ID | Item | Status | Source | Notes |
|---|---|---|---|---|
| B-030 | Super Admins send from the center's common email and WhatsApp Business (612-216-4444) | Later | Arvind, Dec 22, 2026 | Host Admins use their own for now |
| B-031 | Official SOS guidance for "How to reach out" | Waiting for SOS | Dec 22, 2026 | Replaces our starter guide |
| B-032 | Automatic texts from the center's number (e.g. reminders an hour before) | Later | Dec 22, 2026 | Twilio + US carrier registration; about $5–7 a month; `SOSMN-MESSAGING.md` |
| B-033 | Audience suggestions for a new event (by stage, interest, last visit) | Later | SRM 6.5, Nov 25, 2026 | |
| B-034 | Interests and language in Your details; unsubscribe link in every email | Later | SRM phase 2 | |
| B-035 | Host Admin becomes the mentor for seekers: assigning a Host Admin to a seeker (Potential, New, Seeker) with no mentor makes the first Host Admin their mentor; a mentor set by hand always wins; Satsangis and Initiates get a mentor separately; becoming Satsangi/Initiate keeps the mentor. Removing that Host Admin moves the mentor to the next Host Admin (or none). Fill in existing seekers once. Show "Mentor" on seeker cards in the portal | Built in v0.49 | Arvind, Dec 23, 2026 | Mentor and Host Admins stay separate concepts |
| B-036 | Follow-up templates: 10 follow-ups (A Coming for the first time?, 1 Trouble getting started, 2 Welcome, 3 Missed you, 4–6 reminders at 3–5 / 5–10 / 10+ weeks for people who came 2+ times, 7 Welcome back after 5+ weeks, 8 Keep it up every 4 weeks for regulars, 9 Orientation done), each with an email and a short text; editable in admin → Settings → Message templates (Super Admins and Admins) | Built in v0.49 | Arvind, Dec 24, 2026 | Drafts: project doc `SOSMN-FOLLOWUP-TEMPLATES.md`; reminders skipped when they've said Going to an upcoming program |

## Seva
| ID | Item | Status | Source | Notes |
|---|---|---|---|---|
| B-040 | Sign up to open job roles; Team Coordinator announcements | Later | Seva step 4 | `SOSMN-SEVA.md` |
| B-041 | Event seva needs, unstaffed list, automatic tasks from typical tasks | Later | Seva step 5 | |
| B-042 | Team meetings, reports and hours totals | Later | Seva step 6 | |

## Admin and platform
| ID | Item | Status | Source | Notes |
|---|---|---|---|---|
| B-050 | Ask people to agree to the privacy notice again after the v0.47 additions (days used, contact log, Host Admins)? | Needs decision | Found Dec 23, 2026 | The version number that triggers "agree again" wasn't raised |
| B-051 | Move the repository to an SOS organization and make it private after the pilot | Later | DEV-PROCESS, Nov 25, 2026 | |

## Done
| ID | Item | Release |
|---|---|---|
| — | SRM portal, check-in, contact history, merging accounts | v0.47, v0.48 |
| B-001 | Public What's new per tool (Copilot, sosmn.org, SRM): by release, only new and improved features people notice, releases with nothing left out; admin What's new is the master log. History v0.16–v0.48 written once (some combined). Decided with Arvind Dec 23, 2026 | v0.49 |
| B-002 | "New in Copilot" card on Today, once after an update (not on a first visit) | v0.49 |
