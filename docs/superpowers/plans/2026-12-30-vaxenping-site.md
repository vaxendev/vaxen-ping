# VaxenPing Site Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give VaxenPing a landing page at `/`, clear login and register screens, one name everywhere and a readable README.

**Architecture:** The landing page is a route in the existing Nuxt app and reuses the app's monitoring components with constant sample data. The brand mark is one component shared by the landing page, the auth layout and the sidebar. The rename changes texts only, queue names stay.

**Tech Stack:** Nuxt 4.7, Vue 3, TypeScript, Nuxt UI 4.13 (bundles `@nuxt/fonts`), Tailwind CSS 4, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-30-vaxenping-site-design.md`

## Global Constraints

- No new dependencies. pnpm only. `pnpm-lock.yaml` does not change.
- No comments in code. 4 spaces, no semicolons in Vue and TypeScript files, single quotes, as in the existing files.
- Product name `VaxenPing`, package name `vaxen-ping`, repository `https://github.com/vaxendev/VaxenPing`.
- UI copy in English and exactly as given here. "Log in" is the verb, never "Sign in".
- Primary stays `red`, neutral stays `zinc`. Primary buttons use the auth screens' classes `bg-red-500 hover:bg-red-600 font-semibold text-white`.
- `i-lucide-*` icons only. No emoji, gradient, glow, glass, or cards around landing content. Radius `rounded-md` at most. Sections are divided by `border-default` 1px lines.
- Archivo only on the landing page and auth screens.
- UI must work in light and dark mode and at 375 px. UI tasks load the `impeccable:impeccable` skill if it is available.
- BullMQ queue names `api-monitor-checks`, `api-monitor-webhooks` and `api-monitor-notifications` never change.
- Tests are `node --test` and import `.ts` files directly. A tested file has no Nuxt auto-imports and no `#shared` value imports. No new test framework.
- Tasks 1 and 2 do not touch `README.md`, `app/pages/(app)/`, `app/components/dashboard/`, `app/components/monitoring/`, `app/components/settings/`, `AppSidebar.vue` or `AppHeader.vue`. Another session works there. Using those components is fine.
- Never print or commit `.env` values.
- Each task ends with `pnpm test`, `pnpm typecheck` and `pnpm build` passing, then a conventional commit ending with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus

1. **The database is down and the visitor has a session cookie:** `/` must answer 200 with "Log in". Checked in Task 1, Step 6.
2. **A logged-in visitor reloads `/`:** "Dashboard" is there from the first paint, with no flicker or hydration warning. Checked in Task 1, Step 7.
3. **Someone uses only the keyboard, or opens `/#alerts` directly:** Page Down and Space scroll right after load, and the section is in view, although `body` cannot scroll. Checked in Task 1, Step 7.
4. **The server's alert wording changes later:** the landing page must not keep showing old texts. The comparison test in Task 1, Step 1 fails.
5. **Jobs are waiting in Redis during the update:** they must still run after the rename. Test in Task 3, Step 1.

---

### Task 1: Brand mark and landing page

**Files:**
- Create: `app/components/brand/BrandMark.vue`, `app/components/brand/BrandLink.vue`
- Create: `app/components/landing/SampleMonitorList.vue`, `app/components/landing/SampleAlert.vue`
- Create: `app/utils/landingSample.ts`, `public/favicon.svg`
- Modify: `app/pages/index.vue`, `app/assets/css/main.css`, `nuxt.config.ts`
- Delete: `public/favicon.ico` (the Nuxt default)
- Test: `tests/landingSample.test.mjs`

**Interfaces:**
- Consumes (auto-imported): `EndpointStatusBadge` `{ status }`, `UptimeHistory` `{ uptime, blocks }`, `ResponseTimeSparkline` `{ history }`, `intervalOptions` and `timeoutOptions` (`{ label, value }[]`), `useAuth()`. Also `retentionDays` from `#shared/utils/settings`.
- Produces: `<BrandMark />` (decorative SVG, sized by class), `<BrandLink />` (mark and "VaxenPing", links to `/`), CSS class `font-brand`, and:

```ts
export interface SampleEndpoint {
    name: string
    url: string
    status: 'ONLINE' | 'OFFLINE'
    responseTime: number | null
    history: number[]
    uptime: { online: number, total: number }
    blocks: ('online' | 'offline' | 'unknown')[]
}

export interface SampleAlert {
    title: string
    request: string
    fields: { name: string, value: string }[]
}

export const sampleEndpoints: SampleEndpoint[]
export const sampleAlerts: { offline: SampleAlert, recovered: SampleAlert }
```

- [ ] **Step 1: Write the failing tests** in `tests/landingSample.test.mjs`, importing `sampleEndpoints`, `sampleAlerts` and `buildWebhookMessage` from `../server/utils/webhookMessage.ts`.

`'The sample list has four example.com endpoints and one is offline'`:

```js
assert.equal(sampleEndpoints.length, 4)
assert.equal(sampleEndpoints.filter(({ status }) => status === 'OFFLINE').length, 1)
for (const { url } of sampleEndpoints) assert.match(new URL(url).hostname, /^(.+\.)?example\.com$/)
```

`'The sample figures fit together'`, for every endpoint:

```js
assert.equal(blocks.length, 24)
assert.ok(history.length >= 2)
assert.equal(uptime.total, 1440)
assert.equal(uptime.online === uptime.total, !blocks.includes('offline'))
assert.equal(blocks.at(-1), status === 'OFFLINE' ? 'offline' : 'online')
assert.equal(responseTime === null, status === 'OFFLINE')
```

`'The sample alerts match what the server sends'`:

```js
const endpoint = { id: 'e1', name: 'Orders API', url: 'https://orders.example.com/health', method: 'GET' }
const checkedAt = '2026-12-30T10:00:00.000Z'
const checks = {
    offline: ['ENDPOINT_OFFLINE', { status: 'OFFLINE', previousStatus: 'ONLINE', statusCode: 503, responseTime: 212, error: 'The server answered with HTTP 503', checkedAt }],
    recovered: ['ENDPOINT_RECOVERED', { status: 'ONLINE', previousStatus: 'OFFLINE', statusCode: 200, responseTime: 184, error: null, checkedAt, downtimeMs: 720_000 }]
}

for (const [key, [event, check]] of Object.entries(checks)) {
    const { embeds: [embed] } = buildWebhookMessage('discord', event, { endpoint, check }, new Date(checkedAt))

    assert.deepEqual(sampleAlerts[key], {
        title: embed.title,
        request: embed.description,
        fields: embed.fields.map(({ name, value }) => ({ name, value }))
    })
}
```

- [ ] **Step 2: Run** `node --test tests/landingSample.test.mjs`. Expected: FAIL, module `landingSample.ts` not found.

- [ ] **Step 3: Write `app/utils/landingSample.ts`** with literal values only, no `Math.random` or `Date`. `history` has 12 values close to the response time.

| Name | URL | Status | Response time | Online of 1440 | Offline blocks (index) |
| --- | --- | --- | --- | --- | --- |
| Public API | `https://api.example.com/health` | ONLINE | 142 | 1440 | none |
| Website | `https://www.example.com/` | ONLINE | 86 | 1438 | 9 |
| Orders API | `https://orders.example.com/health` | OFFLINE | `null` | 1428 | 23 |
| Docs | `https://docs.example.com/` | ONLINE | 64 | 1440 | none |

Run Step 2 again. Expected: 3 tests pass.

- [ ] **Step 4: Add the brand.**
  - `BrandMark.vue`: `viewBox="0 0 24 24"`, path `M2 7h5l5 10 5-10h5`, `fill="none"`, `stroke="currentColor"`, `stroke-width="2"`, round caps and joins, `aria-hidden="true"`.
  - `BrandLink.vue`: `NuxtLink` to `/` with the mark and the text "VaxenPing" at weight 600.
  - `favicon.svg`: 32 by 32, `rect` with `rx="6"` and fill `#18181b`, the same path in white with `transform="translate(4 4)"` and `stroke-width="2.5"`. In `nuxt.config.ts` add `link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }]` to `app.head`. Delete `favicon.ico`.
  - `main.css`: class `.font-brand` with the literal declaration `font-family: 'Archivo', ui-sans-serif, system-ui, sans-serif`. `@nuxt/fonts` finds only literal `font-family` declarations here, not CSS variables. The existing overflow rule stays.

- [ ] **Step 5: Build the page** in `app/pages/index.vue`, keeping `layout: false`.
  - Session: `await callOnce('landing-session', ..., { mode: 'navigation' })` around `fetchSession()` when `initialized` is false, with errors swallowed. `callOnce` keeps the client from asking again during hydration.
  - Root: `font-brand h-dvh overflow-y-auto`, `tabindex="-1"`, no outline. On mount it takes focus with `preventScroll: true` if `document.activeElement` is `body`, so that scroll keys work.
  - Structure: "Skip to content" link, `header`, `main id="content"`, `footer`. One `h1`, an `h2` per section. Links to a place in this page are plain `<a>`, because the router scrolls the window and not this container.
  - Header: `BrandLink`, then GitHub (`i-lucide-github`, below `sm` icon only with `aria-label="GitHub"`), then "Log in" (`/login`) or "Dashboard" (`/dashboard`).
  - Hero: heading, text and buttons verbatim from the spec. The primary button follows the session like the header.
  - `SampleMonitorList.vue`: visible label "Sample data", one row per endpoint divided by lines: name, URL, `EndpointStatusBadge`, response time, `ResponseTimeSparkline`, `UptimeHistory`. The offline row shows "No response" in place of time and sparkline, as `MonitoringCard` does. Rows stack at 375 px.
  - Section `checks`, heading "Checks": interval and timeout values come from `intervalOptions` and `timeoutOptions`. Methods "GET or HEAD". Expected status "2xx or 3xx, 2xx only, or one exact status code".
  - Section `alerts`, heading "Alerts": `SampleAlert` (prop `alert: SampleAlert`) for `offline` and `recovered`, plus "Discord and Slack get a formatted message. Any other HTTPS address gets JSON." and "Sent when an endpoint goes offline, recovers or answers slowly."
  - Section `history`, heading "History": response times "Last hour, 6 hours, 24 hours or 7 days", uptime "24 hours, 7 days or 30 days", "CSV export", and log retention from `retentionDays`.
  - Section `self-host`, heading "Run it yourself": "MIT licensed. You need Node.js, pnpm, PostgreSQL and Redis.", the commands below, and the link "Read the setup guide" to `https://github.com/vaxendev/VaxenPing#getting-started`.

```bash
git clone https://github.com/vaxendev/VaxenPing.git
cd VaxenPing
pnpm install
cp .env.example .env
```

  - Footer: "GitHub" and "MIT License" (`https://github.com/vaxendev/VaxenPing/blob/main/LICENSE`).
  - Metadata: `title` and `ogTitle` "VaxenPing - Know when your API goes down", `description` and `ogDescription` equal to the hero text, `ogType` "website". Set `titleTemplate: null` with `useHead` so that `app.vue` does not append a second name.

- [ ] **Step 6: Check the server output.** Run `pnpm test`, `pnpm typecheck`, `pnpm build`. Then start the build on a free port with `MONITORING_ROLE=web` and an unreachable database: `DATABASE_URL=postgresql://x:x@127.0.0.1:1/x`. Take the other variables from the worktree's `.env` with `--env-file`; variables already set in the shell win.
  - `curl -s -o /dev/null -w "%{http_code}" -H "Cookie: session=x" <url>/api/auth/session` prints `500`, which proves the failure.
  - The same request to `/` prints `200`, and the HTML contains `href="/login"`.
  - The HTML has exactly one `<title>`, reading `VaxenPing - Know when your API goes down`, plus the description and three `og:` tags.
  - Stop only the server you started.

- [ ] **Step 7: Check in the browser** with `pnpm dev`, in light, dark and at 375 px:
  - Archivo is loaded on `/` and not on `/dashboard`. No horizontal scrolling.
  - Page Down and Space scroll right after loading. `/#alerts` opens at the section, also with a full reload. Focus is visible on every link and button.
  - With a session: "Dashboard" in the header and hero after a reload, no hydration warning in the console. After logging out and opening `/`: "Log in".
  - `/dashboard`, `/logs` and `/login` scroll as before.

- [ ] **Step 8: Commit** `feat: add the VaxenPing landing page`.

---

### Task 2: Login and register screens

**Files:**
- Modify: `app/layouts/auth.vue`, `app/pages/(auth)/login.vue`, `register.vue`, `forgot-password.vue`, `reset-password.vue`, `app/pages/verify-email.vue` (it uses the auth layout too)

**Interfaces:**
- Consumes: `<BrandLink />` and the class `font-brand` from Task 1.
- Produces: nothing for later tasks.

- [ ] **Step 1: Change the layout.** Add `font-brand` to the root, and `BrandLink` centred above the slot. The column stays vertically centred and still scrolls when the register form is taller than the screen.

- [ ] **Step 2: Change the texts.**

| File | Now | New |
| --- | --- | --- |
| `login.vue` | Sign in to your account to continue. | Log in to your account to continue. |
| `login.vue` | button and page title "Sign in" | Log in |
| `login.vue` | link "Create account" | Register |
| `register.vue` | Get started with API Monitor. | Get started with VaxenPing. |
| `register.vue` | link "Sign in" | Log in |
| `forgot-password.vue`, `reset-password.vue` | Back to sign in | Back to log in |
| `reset-password.vue` | Sign in with your new password. | Log in with your new password. |
| `verify-email.vue` | Sign in to send a new one. | Log in to send a new one. |
| `verify-email.vue` | button "Sign in" | Log in |

The sentences before the links stay: "Don't have an account?" and "Already have an account?". The register button stays "Create account".

- [ ] **Step 3: Verify.** `git grep -n "[Ss]ign in" -- "app/pages/(auth)" app/pages/verify-email.vue app/layouts` prints nothing. `pnpm test`, `pnpm typecheck` and `pnpm build` pass.

- [ ] **Step 4: Check in the browser**, light, dark and 375 px: from `/` to Log in, Register and back to Log in. The brand link returns to `/` from `/login`, `/register`, `/forgot-password`, `/reset-password` and `/verify-email`. On a 375 by 600 screen the brand link and the register button can both be reached by scrolling.

- [ ] **Step 5: Commit** `feat: link the auth screens to the landing page`.

---

### Task 3: Rename to VaxenPing

**Starts only after the monitoring-alerts work is on `origin/main` and merged into this branch.** Run the search in Step 3 first: that work may have added more places with the old name.

**Files:**
- Modify: `package.json`, `.env.example`, `app/app.vue`, `app/error.vue`, `app/components/layout/AppHeader.vue`, `app/components/layout/AppSidebar.vue`, `server/api/logs/export.get.ts`, `server/services/webhooks.ts`, `server/utils/mailContent.ts`, `server/utils/webhookMessage.ts`
- Test: `tests/webhookMessage.test.mjs`, `tests/webhookDelivery.test.mjs`, `tests/mailContent.test.mjs`, new `tests/queueNames.test.mjs`

**Interfaces:**
- Consumes: `<BrandMark />` from Task 1.
- Produces: the final names that Task 4 documents.

- [ ] **Step 1: Change the tests first.**
  - `webhookMessage.test.mjs`: both test titles become `'VaxenPing test message'`.
  - `webhookDelivery.test.mjs`: `'User-Agent': 'vaxen-ping'`.
  - `mailContent.test.mjs`, new test `'The mails name the product'`: `buildMail('PASSWORD_RESET', input).subject` is `'Reset your VaxenPing password'`, `buildMail('EMAIL_VERIFICATION', input).subject` is `'Verify your email address for VaxenPing'`, and neither `text` matches `/API Monitor/`.
  - `queueNames.test.mjs`, `'The queue names stay, so that waiting jobs are found after an update'`: read `server/queues/monitoringQueue.ts` and `server/queues/notificationsQueue.ts` as text and assert that they contain `'api-monitor-checks'`, `'api-monitor-webhooks'` and `'api-monitor-notifications'`. Reading avoids opening a Redis connection.

- [ ] **Step 2: Run** `pnpm test`. Expected: the renamed texts fail, the queue name test passes.

- [ ] **Step 3: Rename.** "API Monitor" becomes "VaxenPing" in the listed files. `package.json` name `vaxen-ping`, `User-Agent` `vaxen-ping`, CSV file `vaxen-ping-logs-<date>.csv`. In `AppSidebar.vue`, `BrandMark` replaces the `i-lucide-activity` icon next to the name, with the same size and colour. Then run:

```bash
git grep -niE "api.?monitor" -- . ':!docs' ':!README.md'
```

Expected: only the queue names in `server/queues/` and `tests/queueNames.test.mjs`.

- [ ] **Step 4: Verify.** `pnpm test`, `pnpm typecheck` and `pnpm build` pass. In the browser: `/login` has the title "Log in - VaxenPing", an unknown address has "Page not found - VaxenPing", `/` still has the name once, the sidebar shows mark and name, and the CSV export has the new file name.

- [ ] **Step 5: Commit** `feat: rename the app to VaxenPing`.

---

### Task 4: README and reference docs

**Starts after Task 3, so the same precondition applies.** Features merged from monitoring-alerts must be described too. Check every statement against the code.

**Files:**
- Modify: `README.md`
- Create: `docs/api.md`, `docs/limits.md`, `docs/images/dashboard-light.png`, `docs/images/dashboard-dark.png`

**Interfaces:**
- Consumes: the names from Task 3. The landing page links to `#getting-started`, so that heading stays "Getting started".
- Produces: nothing.

- [ ] **Step 1: Take the screenshots** of `/dashboard` at 1440 by 900 in light and dark, from a throwaway account in the worktree's database. Use only `example.com` addresses, with one endpoint offline (a path that answers 404). No real username, email or endpoint may be visible.

- [ ] **Step 2: Move the reference material.**
  - `docs/api.md`: authentication note, the route table, and from Webhooks the JSON payload, its field notes, and the delivery and retry rules.
  - `docs/limits.md`: the limits table, session and link lifetimes, outgoing request rules, retention of logs and deliveries.

- [ ] **Step 3: Rewrite `README.md`** in this order:
  1. `# VaxenPing` and "VaxenPing is a self-hosted app that checks your HTTP endpoints on a schedule and tells you when one goes down." No status badge.
  2. The screenshot as `<picture>` with a `prefers-color-scheme: dark` source and an `alt` text.
  3. `## Features`: short list. Response times for 1 hour, 6 hours, 24 hours and 7 days, uptime for 24 hours, 7 days and 30 days.
  4. `## Getting started`: prerequisites, install (`git clone https://github.com/vaxendev/VaxenPing.git`, `cd VaxenPing`), environment table, migration, run, first admin.
  5. `## Running in production`: proxy, build and start, web and worker, Redis, mail, updating, including the warning to back up the database.
  6. `## How it works`: the diagram, when a check is due, expected status, when a webhook is sent, link to `docs/api.md`.
  7. `## Security and limits`: a few sentences and a link to `docs/limits.md`.
  8. `## Development`: tech stack, scripts, project structure with `VaxenPing/` as root.
  9. `## License`.

  Remove Project status and Roadmap.

- [ ] **Step 4: Verify that nothing is lost.** Go through `git show HEAD:README.md` section by section. Every fact is in one of the three files, except Project status, Roadmap and the "in development" badge. Then:
  - `git grep -niE "api.?monitor" -- README.md docs/api.md docs/limits.md` prints nothing.
  - Every relative link and image path exists, and every `#` link has its heading.
  - Every route in `server/api/` is in `docs/api.md`, and every value in `docs/limits.md` matches the code.
  - `pnpm test`, `pnpm typecheck` and `pnpm build` pass.

- [ ] **Step 5: Commit** `docs: rewrite the README for VaxenPing`.
