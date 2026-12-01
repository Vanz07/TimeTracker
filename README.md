# Screen Time for Chrome

A lightweight Chrome extension that tracks how long you spend on each website,
groups sites into categories, and shows it in a dashboard laid out like
Apple's Screen Time. It also tracks incognito windows if you allow it.
Everything stays on your computer.

- Plain JavaScript, HTML and CSS. No frameworks, no npm packages, no build step.
- No content scripts: nothing is injected into the pages you visit.
- The background worker sleeps whenever nothing is happening.

## Install

1. Open `chrome://extensions` and turn on **Developer mode** (top right).
2. Click **Load unpacked** and pick this folder.
3. Click **Details** on "Screen Time" and turn on **Allow in Incognito** to
   track incognito windows too.
4. Pin the extension (puzzle-piece icon) so its popup is one click away.

After editing the code, press the reload ↻ button on the extension's card.

## Project map

| File | What it does |
|------|--------------|
| `manifest.json` | Tells Chrome what the extension is: permissions, worker, popup, incognito mode |
| `background.js` | The tracking engine (service worker). Start reading here |
| `lib/domain.js` | URL → site name (`https://www.youtube.com/x` → `youtube.com`) |
| `lib/time.js` | Day keys, splitting time across hours and midnight, formatting |
| `lib/tracker-core.js` | The sleep/suspend guard |
| `lib/record.js` | Shape of one day's data and the functions that update it |
| `lib/storage.js` | Reading and writing `chrome.storage.local` |
| `lib/categories.js` | The 12 categories and about 300 built-in sites |
| `lib/aggregate.js` | Turns raw days into totals, per-hour bars, categories |
| `lib/limits.js` | Blocking and Time Allowance rules (pure, tested) |
| `lib/passcode.js`, `lib/dialog.js` | Passcode hashing; passcode and text dialogs |
| `blocked/` | The "Time Limit" / "Blocked" page shown instead of a site |
| `dashboard/views/` | Apps & Websites and Time Allowances pages |
| `lib/ui.js` | Small DOM helpers shared by the pages |
| `dashboard/` | The full "See All Activity" page, with `charts.js` for hand-drawn SVG charts |
| `popup/` | The toolbar popup (today at a glance) |
| `settings/` | Category editor, retention, export, delete |
| `tests/` | Unit tests for the pure functions |
| `dev/` | Preview the pages with fake data in a normal tab (not used by the extension) |

## How tracking works

The background worker keeps one "current session" (`site`, `incognito`,
`start`) in `chrome.storage.session`. When something happens (a tab switch, a
URL change, Chrome gaining or losing focus, going idle, or the 1-minute alarm)
it:

1. adds `now - start` to that site in today's record (split per hour),
2. checks what is in front of you now (focused window → active tab), and
3. starts a new session from `now`.

Time pauses when another app is in front, after 2 minutes with no input
(unless the tab is playing sound), when the screen locks, and when the computer
sleeps.

## Blocking and Time Allowances

On the dashboard home page, **Limit Usage** has two entries:

- **Apps & Websites:** an Allowed / Blocked list. Press **+** to block any
  address, or **Select** to block or unblock several sites at once. Blocking a
  site also blocks its subdomains.
- **Time Allowances:** a daily allowance for single sites, whole categories, and
  **All Others**, set with − / +. A site uses its own allowance first, then its
  category's, then All Others. Everything resets at midnight.

When an allowance runs out, the site is replaced by a **Time Limit** page with
**One More Minute** (once per day) and **Ignore Limit for Today**.

How it works:

- The blocking itself uses Chrome's `declarativeNetRequest` rules
  (`buildRules` in `lib/limits.js`). Chrome checks them on every page load,
  even while the background worker sleeps.
- The worker only rewrites the rules when something changes, and sets an alarm
  for the moment the site you're on runs out.

**Screen Time Passcode** (Settings) is optional:

- It's needed to unblock a site, raise or remove an allowance, or ignore a
  limit. Blocking a site or lowering a limit never asks for it.
- Only a salted hash of it is stored.
- It's a self-control lock, not real security: the extension can always be
  removed in `chrome://extensions`.

## Develop

```sh
npm test                      # or: node --test   (Node 20+, no packages needed)
python -m http.server 8123    # then open http://localhost:8123/dev/dashboard.html
```

To watch the tracker work, open `chrome://extensions` → Screen Time →
**service worker** link. In that console, run
`chrome.storage.session.get('st')` to see the current session, and
`chrome.storage.local.get(null)` to see all stored data.
