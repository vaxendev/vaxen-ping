# VaxenPing site: design

## Problem

The product is now called VaxenPing and its repository is `vaxendev/VaxenPing`, but the app still says API Monitor. `/` only redirects, so a visitor sees a login form with no explanation of what the product is. The README is long, still lists a finished roadmap and clones from the old address.

## Goal

A developer who opens `/` understands what VaxenPing does, sees what it looks like, and can log in or open the repository. The product has one name everywhere. The README gets someone from clone to a running app without reading reference tables.

## Audience and direction

Developers who want to monitor their own APIs. VaxenPing belongs to the same family as VaxenDesk: neutral background, sections divided by 1px lines, small corner radius, Archivo type with headings at weight 600. Light and dark follow the system. Primary stays red. No cards around content, no gradient, glow or glass, no emoji. Icons are Lucide.

## Approaches

| Approach | Decision | Reason |
| --- | --- | --- |
| Landing page at `/` in the same Nuxt app | **Chosen** | One deployment, and Login is next to it |
| Separate static site, like VaxenDesk | Rejected | Needs its own hosting and is apart from the login |

Known consequence: everyone who hosts VaxenPing also gets this page as their home page. The user has been told.

## Design

### Brand

The mark is one stroke in `currentColor`: a flat line, a V-shaped dip, a flat line. It reads as the letter V and as an outage. It is a reusable component, and the favicon is the same mark in white on a zinc-900 square. The current `favicon.ico` is the Nuxt default and is removed.

Archivo is used on the landing page and the auth screens only. The app keeps its font.

### Landing page

**Top bar.** Mark and "VaxenPing" on the left, GitHub and "Log in" on the right. With a session, "Dashboard" (`/dashboard`) replaces "Log in", in the hero too.

**Hero.** Heading: "Know when your API goes down". Text: "VaxenPing checks your HTTP endpoints on a schedule, records the status and response time of every check, and posts to Discord, Slack or your own webhook when something breaks." Buttons: "Log in" (primary) and "View on GitHub" (neutral outline). There is no register button here, registration is reached from the login screen.

**Sample list.** Four endpoints on `example.com` addresses, one of them offline, drawn with the app's own status badge, sparkline and uptime history, under a visible "Sample data" label. The data is constant, so server and client render the same.

**Sections.**

| Section | Content |
| --- | --- |
| Checks | Every 30 seconds, 1, 5 or 30 minutes. GET or HEAD. Timeout of 5, 10, 15 or 30 seconds. Expects 2xx or 3xx, 2xx only, or one exact status code |
| Alerts | An offline and a recovered message with the exact texts the server sends. Discord and Slack get a formatted message, any other HTTPS address gets JSON. Events: offline, recovered, slow response |
| History | Response times per endpoint for the last hour, 6 hours, 24 hours or 7 days. Uptime for 24 hours, 7 days or 30 days. CSV export. Logs kept for 7, 14, 30 or 90 days |
| Run it yourself | MIT licensed. Needs Node.js, pnpm, PostgreSQL and Redis. The first commands from the README, and a link to the full setup guide |

**Footer.** GitHub and MIT License.

**Session check.** It decides only which button is shown. If the request fails, the visitor counts as logged out and the page still opens.

**Scrolling.** `main.css` hides overflow on `html`, `body` and `#__nuxt` for the app screens, and that stays. The landing page is its own scroll container, like the auth layout. Keys such as Page Down and Space, and links to a section, must work in it.

**Metadata.** Title, description, `og:title`, `og:description` and `og:type`. The title contains the product name once.

### Auth screens

The auth layout shows the mark and name above the card, linking to `/`, so every auth screen has it. Under the login form: "Don't have an account? Register". Under the register form: "Already have an account? Log in". These screens say "Log in" everywhere instead of "Sign in".

### Name

VaxenPing replaces API Monitor in the interface, mails, webhook messages, the error page, `.env.example` and tests. The package and the webhook `User-Agent` become `vaxen-ping`, and the CSV file becomes `vaxen-ping-logs-<date>.csv`.

The BullMQ queue names (`api-monitor-*`) do not change. Renaming them would strand the jobs already waiting in Redis.

### README

Plain English in this order: name and one sentence, screenshot (light and dark), Features, Getting started, Running in production, How it works, Security and limits (summary), Development, License. The API table and webhook payload move to `docs/api.md`, and the detailed limits to `docs/limits.md`. No information is lost. The finished Roadmap and Project status sections go. The chart ranges and the clone address are corrected.

## Order

The rename and the README touch files that the parallel monitoring-alerts work also changes, so they start after it is on `origin/main` and merged into this branch. The landing page and auth screens do not touch those files.

## Testing

`node --test` covers the sample data, including a comparison of the sample alerts with the server's real message builder, and the renamed texts. Pages are checked with typecheck, build and the browser: light, dark, 375 px, keyboard, with and without a session, and with a failing database.
