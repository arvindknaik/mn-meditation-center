# Backlog

**Owner:** Arvind · started Dec 23, 2026 · project doc: `SOSMN-BACKLOG.md` (kept the same).
Ideas and requests not built yet. Each item gets an ID; when it's built, it moves to **Done** with the release, and the spec doc (if any) gets the build log.
**Priority:** Copilot first, then sosmn.org and SRM, then admin and the platform.
**Status:** *Needs decision* (questions open) · *Ready* (agreed, can be built) · *Planned vX* · *Later* (agreed, not now) · *Parked* (on hold on purpose).

## Approved order (Arvind, Dec 24, 2026)
1. **v0.51 Safety** (B-052) · 2. **v0.52 Seva pilot, Center Operations** (B-043 to B-046, B-040 part, B-041 part) · 3. **v0.53 Journal and seeker status** (B-018, B-037) · 4. **v0.54 Seva trainings** (B-047) · 5. **v0.55 Inreach for initiates**, March 2027 or later (B-038). SMiLE features wait until Feb/March 2027 (B-070).
Building and publishing each release still needs Arvind's OK. Design and plan: https://claude.ai/artifact/HoAroy8RwYFUnYM1hJKuEA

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
| B-018 | Introspection card on the Timer tab: initiates mark it done and open Innergy; seekers and Satsangis get a simple daily diary | Needs decision | Arvind, Dec 24, 2026 | Planned v0.53. Waiting for: where the diary is in Innergy, SOS approval of the wording. Entries stay in the person's own drive, never on the center's server |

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
| B-037 | One plain status per seeker (10 in all) with the reason and next step, for Host Admins | Needs decision | Arvind, Dec 24, 2026 | Planned v0.53. Waiting for: Arvind to confirm the status list |
| B-038 | Inreach: separate team, page and engagement statuses for initiates; the Seva Coordinator can ask Inreach to check in | Needs decision | Arvind, Dec 24, 2026 | Planned v0.55. Try it by hand first; tell initiates first; needs its own privacy notice update. Never uses practice data |

## Seva
| ID | Item | Status | Source | Notes |
|---|---|---|---|---|
| B-040 | Sign up to open job roles; Team Coordinator announcements | Later (task sign-up moved to B-045, v0.52) | Seva step 4 | `SOSMN-SEVA.md` |
| B-041 | Event seva needs, unstaffed list, automatic tasks from typical tasks | Later (four weeks of tasks at a tap is in B-046, v0.52) | Seva step 5 | |
| B-042 | Team meetings, reports and hours totals | Later | Seva step 6 | |
| B-043 | Seva pilot with Center Operations (rename the "Operations" team; its process, typical tasks and people) | Planned v0.52 | Arvind, Dec 24, 2026 | Starts after v0.51 |
| B-044 | Team member names (names only) for all Satsangis and confirmed initiates; the portal closed to New seekers; seva mentor role | Planned v0.52 | Arvind, Dec 24, 2026 | Access rules decided by Arvind, Dec 25, 2026. No helpers in the portal for now; names can't be hidden; only the Seva Admin and Super Admin set up teams and people. A mentor can do everything a team coordinator can on their teams. "Seva Admin" is the admin-site label for the Seva Coordinator |
| B-045 | Members take or give up open task spots; coordinator can send a task back with a note | Planned v0.52 | Arvind, Dec 24, 2026 | Mark done and confirm are already built |
| B-046 | "How we do this seva" page, pending items at the top, create four weeks of tasks from typical tasks | Planned v0.52 | Arvind, Dec 24, 2026 | Set-up stays in admin; coordinators run tasks in the portal |
| B-047 | Seva trainings (articles, videos, quizzes), general and per team, with completion recorded | Planned v0.54 | Arvind, Dec 24, 2026 | Reuses the Library |

## SMiLE
| ID | Item | Status | Source | Notes |
|---|---|---|---|---|
| B-070 | SMiLE feature work | Parked until Feb/March 2027 | Arvind, Dec 24, 2026 | The safeguards in B-052 still go first. Arvind, Dec 25, 2026: registration stays closed until further notice |

## Admin and platform
| ID | Item | Status | Source | Notes |
|---|---|---|---|---|
| B-050 | Ask people to agree to the privacy notice again after the v0.47 additions (days used, contact log, Host Admins)? | Built in v0.51 (with B-052) | Found Dec 23, 2026 | Everyone is asked once to agree to version 3 |
| B-051 | Move the repository to an SOS organization and make it private after the pilot | Later | DEV-PROCESS, Nov 25, 2026 | |
| B-052 | Safety release: block children's health details and close SMiLE registration; privacy notice version 3 (covers B-050); text consent starts unticked; seva folder links only for team members | Built in v0.51, waiting for Arvind to test and publish | Project review and roadmap, Dec 24, 2026 | Also limits the settings anyone can read without signing in. Arvind confirmed Dec 25, 2026: the seva folder is secured and has no documents in it |

## Done
| ID | Item | Release |
|---|---|---|
| — | SRM portal, check-in, contact history, merging accounts | v0.47, v0.48 |
| B-001 | Public What's new per tool (Copilot, sosmn.org, SRM): by release, only new and improved features people notice, releases with nothing left out; admin What's new is the master log. History v0.16–v0.48 written once (some combined). Decided with Arvind Dec 23, 2026 | v0.49 |
| B-002 | "New in Copilot" card on Today, once after an update (not on a first visit) | v0.49 |
| B-035 | Host Admin becomes the mentor for seekers (moves to the next Host Admin when removed; a mentor set by hand wins; not for Satsangis and Initiates) | v0.49 |
| B-036 | Follow-up templates (10 follow-ups, email and short text), editable in admin → Settings → Message templates | v0.49 |
| B-060 | Sync that copes with iPhone network drops: quiet retries, a calm message (red only after 30 minutes), no sync during a sitting, diagnostics name the failing step | v0.50 |
| B-061 | One-tap sign-in and sync: an expired sign-in is renewed from the account button without opening the Account sheet | v0.50 |
| B-062 | Talks play inside Copilot with YouTube's own player ("Open it in YouTube" as a way out; if it isn't satisfying, switch to opening YouTube in the same tab) | v0.50 |
| B-063 | Community icon (people holding hands in a closed circle) on event cards, with a tap note; "Initiates" stays a tag; event pages keep the words with a colour icon | v0.50 |
