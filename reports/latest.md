# Test report — v0.51-b0 — ❌ FAILED

Dec 25, 2026, 10:02 AM · commit 20df145 · suites: unit, api, e2e

| Suite | Passed | Failed | Time |
|---|---|---|---|
| unit | 41 | 0 | 6 s |
| api | 44 | 0 | 147 s |
| e2e | 53 | 2 | 963 s |

| Feature | Passed | Failed |
|---|---|---|
| admin | 8 | 0 |
| auction | 8 | 0 |
| calendar | 1 | 0 |
| challenges | 14 | 0 |
| checkin | 5 | 0 |
| copilot | 9 | 0 |
| events | 5 | 0 |
| library | 16 | 0 |
| newsletter | 3 | 0 |
| other | 4 | 0 |
| people | 4 | 1 |
| pictures | 1 | 0 |
| privacy | 1 | 0 |
| public | 2 | 0 |
| release | 11 | 0 |
| session | 2 | 0 |
| seva | 2 | 0 |
| site | 14 | 0 |
| smile | 9 | 1 |
| srm | 13 | 0 |
| start | 1 | 0 |
| test-as | 1 | 0 |
| timer | 2 | 0 |
| visitors | 2 | 0 |

## Failures
- **[smile] v0.34: the coordinator writes a milestone and sets a level; a teacher ticks it on a phone; the parent sees a progress bar** (e2e)

  ```
  page.click: Timeout 30000ms exceeded.&#10;Call log:&#10;[2m  - waiting for locator('#tmFind')[22m&#10;[2m    - locator resolved to <button id="tmFind" type="button" class="btn btn-ghost btn-sm">Find</button>[22m&#10;[2m  - attempting click action[22m&#10;[2m    2 × waiting for element to be visible, enabled and stable[22m&#10;[2m      - element is visible, enabled and stable[22m&#10;[2m      - scrolling into view if needed[22m&#10;[2m      - done scrolling[22m&#10;[2m      - <label for="cPhone" class="field">…</label> from <dialog open="" id="sheet" class="sheet">…</dialog> subtree intercepts pointer events[22m&#10;[2m    - retrying click action[22m&#10;[2m    - waiting 20ms[22m&#10;[2m    2 × waiting for element to be visible, enabled and stable[22m&#10;[2m      - element is visible, enabled and stable[22m&#10;[2m      - scrolling into view if needed[22m&#10;[2m      - done scrolling[22m&#10;[2m      - <label for="cPhone" class="field">…</label> from <dialog open="" id="sheet" class="sheet">…</dialog> subtree intercepts pointer events[22m&#10;[2m    - retrying click action[22m&#10;[2m      - waiting 100ms[22m&#10;[2m    - waiting for element to be visible, enabled and stable[22m&#10;[2m    - element is visible, enabled and stable[22m&#10;[2m    - scrolling into view if needed[22m&#10;[2m    - done scrolling[22m&#10;[2m    - <label for="cPhone" class="field">…</label> from <dialog open="" id="sheet" class="sheet">…</dialog> subtree intercepts pointer events[22m&#10;[2m  - retrying click action[22m&#10;[2m    - waiting 500ms[22m&#10;[2m    - waiting for element to be visible, enabled and stable[22m&#10;[2m  - element was detached from the DOM, retrying[22m&#10;[2m    - locator resolved to <button id="tmFind" type="button" class="btn btn-ghost btn-sm">Find</button>[22m&#10;[2m  - attempting click action[22m&#10;[2m    2 × waiting for element to be visible, enabled and stable[22m&#10;[2m      - element is visible, enabled and stable[22m&#10;[2m      - scrolling into view if needed[22m&#10;[2m      - done scrolling[22m&#10;[2m      - <label for="cPhone" class="field">…</label> from <dialog open="" id="sheet" class="sheet">…</dialog> subtree intercepts pointer events[22m&#10;[2m    - retrying click action[22m&#10;[2m    - waiting 20ms[22m&#10;[2m    2 × waiting for element to be visible, enabled and stable[22m&#10;[2m      - element is visible, enabled and stable[22m&#10;[2m      - scrolling into view if needed[22m&#10;[2m      - done scrolling[22m&#10;[2m      - <label for="cPhone" class="field">…</label> from <dialog open="" id="sheet" class="sheet">…</dialog> subtree intercepts pointer events[22m&#10;[2m    - retrying click action[22m&#10;[2m      - waiting 100ms[22m&#10;[2m    43 × waiting for element to be visible, enabled and stable[22m&#10;[2m       - element is visible, enabled and stable[22m&#10;[2m       - scrolling into view if needed[22m&#10;[2m       - done scrolling[22m&#10;[2m       - <label for="cPhone" class="field">…</label> from <dialog open="" id="sheet" class="sheet">…</dialog> subtree intercepts pointer events[22m&#10;[2m     - retrying click action[22m&#10;[2m       - waiting 500ms[22m
  ```
- **[people] admin adds someone by email and puts them on a team; they sign in at /welcome, confirm their details and accept the seva role** (e2e)

  ```
  page.waitForFunction: Timeout 15000ms exceeded.
  ```

<details><summary>All tests</summary>

- ✅ [auction] next bid: the starting price first, then the high bid plus the increment (unit)
- ✅ [auction] state: draft, opens soon, open, closed (an open auction past its end counts as closed) (unit)
- ✅ [auction] bid rules: whole dollars, the minimum, the highest bidder can’t bid again, only while open (unit)
- ✅ [auction] who can bid (default): Satsangis and confirmed Initiates; not New seekers, unconfirmed initiates or blocked accounts (unit)
- ✅ [auction] guidelines: ten plain points with the increment, the closing time and the pick-up notes (unit)
- ✅ [auction] v0.31: who can bid is chosen per auction (Initiates, Satsangis, Seekers) (unit)
- ✅ [smile] program year: the calendar year, or the coming one from November 1 (Minneapolis time) (unit)
- ✅ [smile] groups from the birth month and year; a coordinator can set one (unit)
- ✅ [smile] Light Path: about a year a level, older starters in levels 1–8 after 4 months, ready at 75% of the milestones (unit)
- ✅ [release] local build: pages, settings and version (unit)
- ✅ [release] test build: pages, settings and version (unit)
- ✅ [release] prod build: pages, settings and version (unit)
- ✅ [challenges] Foundation: day 1 target is the chosen minutes (unit)
- ✅ [challenges] Foundation completes after 21 days with no more than 2 misses (unit)
- ✅ [challenges] a third miss ends the 21-day challenge (unit)
- ✅ [challenges] Advance grows from the base to 30 minutes by day 21 (unit)
- ✅ [challenges] the original 42-day challenge keeps its rules (unit)
- ✅ [challenges] starter program has Foundation and Attendance at sign-up, Advance after Foundation (unit)
- ✅ [site] door: demo.sosmn.org gives a pass for all of sosmn.org and opens the same page there (unit)
- ✅ [site] door: Home without a pass is the 3-second page to sos.org (with a way to demo.sosmn.org); with a pass it is Home (unit)
- ✅ [site] door: calendar and event pages without a pass go to the public pages; check-in and invitation links always open (unit)
- ✅ [site] door: test.sosmn.org previews it only with ?door=1; ?enter=1 plays demo.sosmn.org; off elsewhere (unit)
- ✅ [library] a thought read later still counts for its own day (catch-up), not for days outside the challenge (unit)
- ✅ [library] weekly pace only counts weeks that are over; chapters count for the chosen book only (unit)
- ✅ [library] each item is counted once and earns its points (unit)
- ✅ [library] book links, ISBNs and titles are recognised (unit)
- ✅ [library] look-up results are turned into book details (unit)
- ✅ [library] items are checked before they are saved or approved (unit)
- ✅ library items carry a "For" audience; the v0.24 draft quizzes are complete (unit)
- ✅ v0.27: "Test as" and the local test sign-in are never on in production (unit)
- ✅ [release] every deploy deploys the database changes, the events server and both sites, in that order, before it returns (unit)
- ✅ [release] the smoke test checks the build that was just deployed (unit)
- ✅ [release] v0.49: release notes have a public What's new per tool (Copilot, sosmn.org, SRM), apart from the full log (unit)
- ✅ [release] v0.49: the notes template has the three public sections (unit)
- ✅ [release] no passwords, keys or secrets in tracked or new files (unit)
- ✅ [srm] stages: Potential, New, Seeker, Satsangi, Initiate (unit)
- ✅ [srm] status: Active, Drifted, Dropped, Passive, Declined (unit)
- ✅ [challenges] minute choices are cleaned and sorted (unit)
- ✅ [challenges] bad values are refused (unit)
- ✅ [challenges] output shape used by Copilot (unit)
- ✅ [events] event type, audience and children’s program are validated (unit)
- ✅ [release] health check answers with a version (api)
- ✅ [challenges] starter program is listed in priority order (api)
- ✅ [challenges] admins can change a challenge; others are refused (api)
- ✅ [srm] stages and status for each person (api)
- ✅ [srm] follow-ups list the right people (api)
- ✅ [admin] hosts cannot see journeys or notes; v0.31: they can see follow-ups (api)
- ✅ [srm] notes, mentor, stage, Passive and Sevadar on a person (api)
- ✅ [srm] profile: edited name, ZIP, no messages; challenges shared from Copilot (api)
- ✅ [events] new events keep their type, audience and children’s program (api)
- ✅ [library] only approved items reach Copilot; admins add, approve and remove (api)
- ✅ [library] v0.36: 87 approved talks with exact lengths; 23 short ones for Today; a new length in minutes replaces the seconds (api)
- ✅ [library] v0.37: in quizzes the right answer is not usually the longest (or the shortest) one (api)
- ✅ [pictures] v0.37: WebP versions for browsers, JPEG for emails, and converting older pictures (api)
- ✅ [checkin] v0.38: people check themselves in without a code, from 1 hour before the start to the end of the day (api)
- ✅ [challenges] education challenges need something to read or watch (api)
- ✅ [library] knowledge: Learn articles moved in, quizzes arrive as drafts, anonymous counts (api)
- ✅ [visitors] v0.23: several featured events, favourites, one note per check-in, visitor log and suggestions (api)
- ✅ [visitors] v0.23: Initiate is one way; an admin confirms or revokes it (api)
- ✅ [calendar] v0.24: the next and previous event around a window (for "Show more") (api)
- ✅ [newsletter] v0.24: comms role, quotes, news with photo consent, weekly drafts in two versions, publish and archive (api)
- ✅ [newsletter] v0.24b: Copilot section, banner, tip of the day, testimonials, the news archive in the database (api)
- ✅ [people] v0.25: admins can download everyone as CSV; others can’t (api)
- ✅ [people] v0.27: add people by email before they sign in; status, culture and seva carry over; merge two people; accept a seva role (api)
- ✅ [people] v0.29: the People list sorts (newest first by default) and comes in pages; newsletter center text updated (api)
- ✅ [session] v0.29: the center team stays signed in while active (4 hours without use, 7 days at most); others get 30 days (api)
- ✅ [checkin] v0.28: walk-ins checked in by the center team with an email, without an RSVP; admins any time after, v0.38: Host Admins up to 7 days (api)
- ✅ [public] v0.28: public event pages — public programs only, RSVP and check-in with an email, nothing shown back (api)
- ✅ [seva] v0.27: set-up by the Seva Coordinator; status rules (seeker = helper only, initiate-only teams); coordinators; roles; trainings; task templates (api)
- ✅ [test-as] v0.27: local and test only; each role is a real test account with that role (api)
- ✅ [auction] v0.30: Satsangis and Initiates only; guidelines once per auction; bid rules; one wins a tie; retract; close; report (api)
- ✅ [admin] v0.31: tabs by role — Host Admin, Comms Admin, Social Admin (the server checks the same rules) (api)
- ✅ [privacy] v0.31: people confirm the privacy notice at first sign-in; it is stored with the date; admins see it (api)
- ✅ [events] v0.31: every upcoming date of one series (to add the whole series to a calendar) (api)
- ✅ [smile] v0.32: a family registers a child; the SMiLE Coordinator approves once a year; event sign-ups are then automatic; withdrawal needs approval (api)
- ✅ [smile] v0.32: registration opens for the coming year on November 1; SMiLE Coordinators have full control, SMiLE Assistants have limits (api)
- ✅ [smile] v0.33: on the day — Children Team check-in and check-out to a named guardian, notices, teen self check-in, attendance (api)
- ✅ [smile] v0.34: The Light Path — milestones, starting levels, teachers tick, the ceremony; parents see only a progress bar (api)
- ✅ [events] v0.33: walk-ins are counted (a check-in also records a Going RSVP, so it is noted at check-in) (api)
- ✅ [events] v0.46 event model: types, channel rules, locations (center, private home, partner, other), saved places (api)
- ✅ [srm] v0.47: follow-ups — only Super Admins and Admins get contact details; text and WhatsApp need the person’s OK; Done keeps how it was sent (api)
- ✅ [srm] v0.48: the SRM portal — Host Admins see only their seekers, with engagement; the contact log; assigning Host Admins (api)
- ✅ [srm] v0.48: check-in from the portal (in person, until 7 days after), contact history with notes (90 days) (api)
- ✅ [people] v0.48: possible duplicates; a Super Admin merges two signed-in accounts and the old sign-in opens the main account (api)
- ✅ [srm] v0.49: the new follow-ups (first RSVP, welcome back, keep it up, reminders), message templates, and the Host Admin as a seeker’s mentor (api)
- ✅ [site] home page shows upcoming events on a phone (e2e)
- ✅ [start] a new user lands on Today: Getting started, the tour, a sitting time and a first challenge (e2e)
- ✅ [library] books: choose a book, tick chapters, finish it; mark an article as read (e2e)
- ✅ [copilot] v0.50: a dropped connection while syncing is retried quietly (no red "Sync problem"), and there is no sync during a sitting (e2e)
- ✅ [site] calendar: Upcoming (yesterday + 30 days), Recent with Show earlier, Month; home upcoming and recent (e2e)
- ✅ [admin] visitor log, suggestions and settings tabs (e2e)
- ✅ [newsletter] comms team: make drafts, write a note, publish; readers see it on sosmn.org and in Copilot (e2e)
- ✅ [checkin] an admin checks in walk-ins (no RSVP) days after the event: found by search, or added by email (e2e)
- ✅ [copilot] v0.32: recent events show "✓ Checked in" for a check-in made by an admin, even when the app opens with an expired events session (e2e)
- ❌ [smile] v0.34: the coordinator writes a milestone and sets a level; a teacher ticks it on a phone; the parent sees a progress bar (e2e)
- ✅ [admin] v0.33: a person opened from People goes back to People (not Journey) (e2e)
- ✅ [copilot] v0.37: Today: counts and date in the header, thinner quote with "I read it" on top, the commitment card; stats on the Timer (e2e)
- ✅ [timer] v0.39: meditation instructions before the timer, as slides or read aloud (e2e)
- ✅ [site] v0.40: Dawn look: hall photo hero, own fonts, one accent colour, date-led cards, calendar in two columns, About sections (e2e)
- ✅ [library] v0.42: finished articles and watched talks are not suggested again until the whole list is done (e2e)
- ✅ [copilot] v0.44: event cards in three lines with short times ("7–9 PM") (e2e)
- ✅ [admin] v0.47: follow-ups — Text and WhatsApp for people who said OK; Host Admins see the list without send buttons (e2e)
- ✅ [release] v0.49: What’s new per tool — Copilot card once after an update and its own sheet; sosmn.org lists only the site; SRM tab; the admin master log (e2e)
- ✅ [site] the header stays in the same place on every page (e2e)
- ✅ [srm] admin: local test sign-in, follow-ups and journey (e2e)
- ✅ [library] Learn hub: top 5 of each type, search with quotes, Saved, and a quiz (e2e)
- ✅ [library] admin: Library tab lists books and opens the form (e2e)
- ✅ [copilot] an initiate begins the 10,000-hour journey (target year, recommended daily time) (e2e)
- ✅ [site] after checking in: a private note for the center, and ☆ favourites (e2e)
- ✅ [seva] Seva Coordinator sets up a team in admin; the team coordinator ticks trainings in the portal (e2e)
- ❌ [people] admin adds someone by email and puts them on a team; they sign in at /welcome, confirm their details and accept the seva role (e2e)
- ✅ [session] admin: "You’ll be signed out in 10 min" with Stay signed in; activity keeps the session open (e2e)
- ✅ [smile] v0.32: a parent sets up the family and registers a child at sosmn.org/smile; the SMiLE Coordinator approves in admin (e2e)
- ✅ [site] v0.35: no Seva tab; sos.org shown as text, not links; the 1-on-1 button; a letter-size flyer is shown whole on Home (e2e)
- ✅ [site] v0.37: phone menu button, calendar fits a phone, the whole flyer at medium size, sign-in pages say what they are for (e2e)
- ✅ [checkin] v0.38: on sosmn.org and in Copilot, people check in with one tap: no code (e2e)
- ✅ [copilot] v0.39: journey bar marks the next milestone; All center events; My Plan has sitting times with Google and Apple; Insights order (e2e)
- ✅ [copilot] v0.41: Copilot has the Dawn look: site fonts, saffron main button, line icons instead of emoji (e2e)
- ✅ [copilot] v0.42: header: full name, icon-only account with a mark, counts on the second line; smaller greeting; one line for short talks (e2e)
- ✅ [site+copilot] v0.45: sosmn.org event cards match Copilot (RSVP from the card, Checked in / Missed), logo keeps its shape, layout switch in the footer; Copilot favorites RSVP and the daily commitment (e2e)
- ✅ [srm] v0.48: sosmn.org/srm — a Host Admin signs in with Google only, sees their own seekers with engagement, reaches out and notes it; a seeker is turned away (e2e)
- ✅ [admin] v0.49: Settings → Message templates: edit, preview, reset; Follow-ups use the short text for Text and WhatsApp (e2e)
- ✅ [site] event page says FREE and explains children and guidelines (e2e)
- ✅ [library] Daily Quote: read the quote of the day and it counts toward the challenge (e2e)
- ✅ [library] v0.50: a YouTube talk plays inside Copilot (no new tab) and asks "Did you watch it?" on close (e2e)
- ✅ [release] What’s new pages open on the site and the admin site (e2e)
- ✅ [admin] v0.31: the menu order for the Super Admin (e2e)
- ✅ [challenges] "Create your own" uses the same kind of sheet (Amrit Vela) (e2e)
- ✅ [public] public calendar and program page: thin header, no sign-in or counts; RSVP with an email (e2e)
- ✅ [auction] admin sets up and opens an auction; a Satsangi must tick the guidelines before the first bid, then bids on a phone (e2e)
- ✅ [smile] v0.33: a teacher checks a child in (with a parent) and out to a named guardian on a phone; the coordinator sees attendance (e2e)
- ✅ [site] v0.35: the 3-second page goes to sos.org; someone signed in stays; Copilot shows the release; the public page offers signed-in people the full page (e2e)
- ✅ [admin] v0.37: Settings → Pictures converts older pictures to WebP in the browser (e2e)
- ✅ [challenges] v0.39: the Weekly Attendance Challenge starts on the chosen date, not the next Monday (e2e)
- ✅ [checkin] v0.39: after checking in online, the join link stays to rejoin or switch devices (e2e)
- ✅ [timer] v0.42: simpler lengths (no 120 or Open), up to 999 minutes, and the end-of-sitting voice file (e2e)
- ✅ [copilot] v0.43: event cards (picture, two-line title, day and time, format, RSVP menu) and the "15 of 60" commitment card (e2e)
- ✅ [site+copilot+admin] v0.46: event model — place line on cards (option A), private home shows the city only, Community audience label, admin location form and saved places (e2e)
- ✅ [srm] v0.48: the Check in tab (search anyone, check in, undo, add a walk-in); check in and History from a seeker card; Possible duplicates in admin (e2e)
- ✅ [site] v0.50.1: the holiday greeting shows on Home and on Copilot’s Today, and is gone after Jan 1 (e2e)

</details>

Screenshots: reports/artifacts/ (124 files, kept on this computer).
