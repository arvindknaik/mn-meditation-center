# SRM portal for Host Admins (sosmn.org/srm)

**Status:** agreed with Arvind on Dec 22, 2026. **Built in v0.47 (from build b2; first planned as v0.48).** Phase B (Copilot "Message the center" chat) is planned after Host Admins have used Phase A for a while. Project doc: `SOSMN-SRM-PORTAL.md`. See also `SOSMN-SRM.md` and `SOSMN-MESSAGING.md`.

## Phase A: the portal

### Access
- At **sosmn.org/srm** ("My seekers"), with **Google (or Microsoft) sign-in only**: no Cloudflare Access, the same pattern as the Seva Portal (/seva) and the SMiLE pages (/smile). Staff find it in the account menu on sosmn.org ("My seekers (SRM)").
- Only people with the **Host Admin** role (or Admin, Super Admin) get in; others see "This page is for the center's Host Admins". The events server checks the role and the assignment on every request; nothing is only hidden on screen.
- Staff session rules stay: signed out after 4 hours without use, 7 days at most.

### Who a Host Admin sees
- **Only the seekers assigned to them.** A seeker can have **one or more** Host Admins (for example a couple who host together). This is separate from the Mentor field.
- **Super Admins and Admins assign** them in admin.sosmn.org: on a person's page (Host Admins → Change), or **People → Assign Host Admins** (tick people on any page, choose a Host Admin, Assign or Remove).
- Admins and Super Admins can tick **Everyone (admins)** in the portal, and keep seeing everyone in admin.sosmn.org.
- In admin.sosmn.org → Follow-ups, a Host Admin now sees only their own seekers, with a link to the portal.

### What a Host Admin sees about each assigned seeker
- Name, stage, status; their other Host Admins.
- Last check-in (date, event type, title); upcoming RSVPs (Going, Tentative); check-ins in 30 and 90 days and in all.
- **Days active** on sosmn.org and in Copilot in the last 7, 30 and 90 days (sosmn.org notes one day a day per signed-in person; Copilot through its presence), and last seen. Counting starts with this release.
- Email and phone, and whether they said OK to texts and WhatsApp.
- **Not shown:** Copilot practice (sittings, reading, challenges), admin notes, milestones, anyone not assigned to them.
- Privacy notice: new lines on the days used, the contact log, and what the Host Admin who looks after someone sees.

### Follow-ups and messages
- Follow-ups for their seekers (first visit, said Going but didn't come, orientation done, ready to be Satsangi, drifted). "No mentor yet" stays with admins.
- The Host Admin chooses **Email, Text, WhatsApp, or several**, each opening their **own** email or phone app with a message filled in (signed with their first name). Later: Super Admins can use the center's common addresses.
- After sending: **"Did you send it? Yes, note it"** records the contact (who, when, how) in the contact log and admin Activity; on a follow-up it also marks it done.
- Guidelines in the portal:
  - Text and WhatsApp only with the seeker's OK (the server refuses to log one without it); nobody who asked for no messages can be messaged.
  - **About one message a week** from the whole team: the portal shows who contacted them last; within 7 days it asks first and offers **Send anyway** (never a block: cancellations, replies and requests are fine).
  - **How to reach out** page: our own guidance until the official SOS version (serve, don't sell; short and warm; about once a week; the way they chose; 9 am to 8 pm; nothing sensitive; keep their details private; teaching questions to an admin or senior initiate; note it; respect "no messages").

## v0.48 additions (agreed Dec 23, 2026; built in v0.48)
1. **Check-in from the portal:** a **Check in** button on each seeker card lists the in-person and hybrid events from today and the last 7 days that the seeker hasn't checked in to; the Host Admin picks one. Recorded as "checked in by <Host Admin>" in Activity, with Undo. Only for their own seekers (at the door, Host Admins still check in anyone in admin, as today).
2. **One person, several accounts: merge + alias.** A Super Admin merges a second account into the main one, even when both have signed in. Everything moves (RSVPs, check-ins, follow-ups, contact log, Host Admins, seva, favorites, days active); the merged account's sign-in becomes an **alias** that lands in the main account from then on. The person page lists the other sign-in emails. Confirmation, Activity log, no undo. **Possible duplicates** in People (same name or same phone) for a Super Admin to review; never automatic. Copilot practice stays in the cloud drive of the account used in Copilot (ask the person to keep one Copilot account). Also fixes: the existing merge didn't move Host Admins, days active or the contact log.
3. **Check in tab** in the portal: pick an in-person or hybrid program (today and the last 7 days), search anyone by name or email (results show the name and only part of the email, e.g. pr•••@gmail.com, whether they RSVP'd, and whether they're checked in), tap **Check in**, **Undo** (by whoever checked them in, or an admin). **Not found? Add them by email** (name, email, optional phone) checks in a walk-in; if they sign in later with that email, everything joins their account.
4. **History (90 days)** on each seeker card: every contact by anyone (who, when, how, which follow-up), so a new Host Admin sees what came before. When noting a contact, an optional **"what about" note** (up to 140 characters; seen by the seeker's Host Admins and admins; short, nothing sensitive).

## Phase B (later): "Message the center" in Copilot
- One conversation per seeker with the **center** (not person-to-person). Their Host Admin answers in /srm; Admins can step in.
- Unread badges; an email notice "You have a new message" without the message text; push notifications later.
- Doubles as the SRM question log (open, answered). Under-18s left out. Code of conduct and a Report button. Messages kept 12 months.
- To be specified after the Phase A trial.

## Build and release log
- **v0.47-b2 (built Dec 22, 2026; planned as v0.48):** migration `0038_srm_portal.sql` (`user_hosts`, `user_days`, `contacts`; earlier follow-ups sent by email/text/WhatsApp moved into the contact log). API: `/api/srm/me|seekers|followups|contacts`, `/api/visit`, `/api/admin/hosts`, `/api/admin/hosts/assign`, `/api/admin/users/:id/hosts`; admin Follow-ups scoped for Host Admins. sosmn.org: `/srm/` (Follow-ups, Seekers, How to reach out), "My seekers (SRM)" in the account menu, the once-a-day visit note, privacy notice lines. Admin: Host Admins on a person's page, People → Assign Host Admins. Follow-up messages shared between admin and the portal (`js/types.js`). Tests: unit 37, API 41, e2e 49.
  Build description: *v0.47 SRM portal at sosmn.org/srm: Host Admins sign in with Google only, see just their assigned seekers with engagement (check-ins, RSVPs, days active), reach out by email, text or WhatsApp from their own accounts with a contact log and a once-a-week check; admins assign Host Admins.*
- **v0.48 (built Dec 23, 2026):** migration `0039_merge_checkin_history.sql` (`user_aliases`, `dup_dismissed`, `contacts.note`). API: `/api/srm/checkin/events|search`, `POST|DELETE /api/srm/checkin`, notes and 90 days on `/api/srm/contacts`, `/api/admin/people/duplicates` (GET, POST = not the same person); merge of two signed-in accounts by the Super Admin (`confirm: true`) with an alias; sign-in through an alias; `mergeUser` now also moves Host Admins, days active, the contact log and aliases. Portal: Check in tab; Check in and History (90 days) on seeker cards; "What about?" note. Admin: "Also signs in with" and "Same person as another account? Merge…" (Super Admin) on a person's page; People → Possible duplicates. Tests: unit 39, API 43, e2e 50.
  Build description: *v0.48 SRM: Check in tab (search anyone, only part of the email, add walk-ins), check in and 90-day contact history with notes on seeker cards; one person with several accounts: Super Admin merges with the old sign-in kept as an alias, and a Possible duplicates list.*
