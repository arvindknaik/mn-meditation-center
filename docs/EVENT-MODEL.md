# Event model: audience, type, channel, location

**Status:** agreed with Arvind on Dec 21, 2026 (place on cards: option A). **Built in v0.46.** The repo copy is `docs/EVENT-MODEL.md`.

Every event on sosmn.org and in Meditation Copilot has exactly one **audience**, one **type**, one **channel** and, for in-person and hybrid events, one **location**. The same words are used on sosmn.org, in Copilot and in admin.

## 1. Audience (who can see the event and RSVP)

| Audience | Stored as | Who sees it on the calendar, and can RSVP |
|---|---|---|
| **Public** | `public` | Everyone, signed in or not. RSVP needs sign-in. |
| **Community** | `satsang` | Signed-in people marked **Satsangi** or **Initiate** |
| **Initiates** | `initiates` | Signed-in people marked **Initiate** only |

- Admins see all events.
- Everyone starts as a **Seeker** at first sign-in. An admin marks people as Satsangi or Initiate (already built).
- People who may not see an event never receive it from the server (not just hidden on screen).
- v0.45 labelled Community as "Satsang"; v0.46 changes it back to **Community**.
- **v0.50 (B-063):** on event cards (sosmn.org and Copilot) Community shows as a small icon (people holding hands inside a closed circle) instead of the word; tapping it says "For Satsangis and Initiates, not open to the public. Please don't share it outside the satsang community." Initiates stays a text tag. Event pages keep the words, with a colour icon. The server already sends Community programs only to Satsangis, Initiates and admins.
- **Partner-only programs are not posted** on the sosmn.org calendar. A partner program is posted only when we want our own people to join, and then its audience is one of the three above; only its location differs (see 4).
- **Not in v0.46:** inviting specific people to a Community event (needs more thought).

## 2. Program type

| Type | Stored as | Meaning |
|---|---|---|
| Talk | `talk` | A single speaker. Was "Public Intro" (`intro`); a public intro is now a Talk with audience Public. |
| Symposium | `symposium` | Several speakers |
| Workshop | `workshop` | Interactive |
| Satsang | `satsang` | The template satsang program |
| Darshan | `darshan` | Darshan; its own type, never mixed with Satsang |
| Celebration | `celebration` | A celebration, usually with meditation and satsang |
| Retreat | `retreat` | Longer meditation with one or more facilitators |
| Camp | `camp` | A day of mixed activities, indoor or outdoor |
| Cooking | `cooking` | A cooking demo or class, with or without participation. Which one goes in the description; there is no separate setting. |
| Festival | `festival` | Usually outdoors, with stalls and parallel activities, usually open to the public |

- Existing events: `intro` becomes `talk`; all other existing types keep their type.
- The type label "Satsang program" (v0.45) goes back to **Satsang**.
- **Roadmap counts:** attending a **Talk or a Workshop** counts as an **intro**. Workshops are still also counted as workshops. Satsang, Darshan and Retreat counts are unchanged.

## 3. Channel

| Channel | Stored as | Rule |
|---|---|---|
| In person | `in_person` | Has a location. Never shows a join link (a link is removed on save). |
| Online | `online` | Has a join link (required). No location. |
| Hybrid | `hybrid` | Has a location and a join link (required). |

- The join link is shown only to signed-in people who may attend the event (as today).
- Times: in-person and hybrid events show the center's time ("CT" added when the viewer is in another time zone); online events show the viewer's own time (v0.45).

## 4. Location (in-person and hybrid only)

| Location kind | Stored as | What is entered | What everyone who can see the event sees |
|---|---|---|---|
| SOS Minneapolis Meditation Center (default) | `center` | Nothing (name and address are fixed) | Name, address, map |
| Private home | `home` | **City only** | "Private home · <city>". The street address is **never entered, stored or shown**: admin has no box for it, and the server drops one if sent. The hosts share it privately by call or text. No map link. |
| Partner organization | `partner` | Organization name and address (e.g. Hindu Temple, Maple Grove) | Name, address, map |
| Other place | `other` | Place name and address (e.g. Nokomis Community Center, a park) | Name, address, map |

- Admin keeps a list of **saved places** (partner organizations and other places) to pick from, so addresses are typed once. Private homes are never saved. More location kinds can be added later.
- **A Private home cannot have the audience Public.** Admin and the server refuse it ("Choose the audience Community or Initiates"), also when an existing home event is changed to Public.
- Existing events: those at the center become `center`; any others become `other` with their current name and address, for an admin to review and switch to Partner where it applies.
- **Event cards (option A):** when the event isn't at the center, the place is on its own line with a pin, under the day, time and labels: the place name, or "Private home · <city>". Center events have no extra line.
- Calendar files and Google Calendar links for a home event say "Private home, <city>".
- Check-in (QR and one tap) works the same at every location.

## Not in v0.46 (later)
- Invites to specific people for Community events.
- A speakers field for Talks and Symposiums.
- Multi-day events (dates across days, check-in each day).
- Listing partner-only programs.

## Build and release log
- **v0.46 (built Dec 22, 2026):** migration `0036_event_model.sql` (location kind, city, saved place on events; `places` table; `intro` → `talk`; center/other set for existing events). API: channel and location rules on create and edit, saved places (`/api/admin/places`), `locationKind` and `city` on events, Talk + Workshop count as intros. Admin: Location picker (Meditation Center, Private home with City only, Partner organization, Other place), saved places picker and "Saved places" manager, the ten types, Community label. sosmn.org and Copilot: place line on cards (option A), event page shows "Private home · city" without address or map, Community label, new type icons. Tests: API 39/39, e2e 47/47 (also in America/Chicago).
  Build description: *v0.46 Event model: ten program types (Public Intro → Talk), Community audience, join link rules, locations (center, private home city-only, partner, other) with saved places, and the place line on event cards.*
