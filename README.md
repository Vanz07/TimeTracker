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

After editing the code, press the reload â†» button on the extension's card.

## Project map

| File | What it does |
|------|--------------|
| `manifest.json` | Tells Chrome what the extension is: permissions, worker, popup, incognito mode |
| `background.js` | The tracking engine (service worker). Start reading here |
| `lib/domain.js` | URL â†’ site name (`https://www.youtube.com/x` â†’ `youtube.com`) |
| `lib/time.js` | Day keys, splitting time across hours and midnight, formatting |
| `lib/tracker-core.js` | The sleep/suspend guard |
| `lib/record.js` | Shape of one day's data and the functions that update it |
| `lib/storage.js` | Reading and writing `chrome.storage.local` |
| `lib/categories.js` | The 12 categories and about 300 built-in sites |
| `lib/aggregate.js` | Turns raw days into totals, per-hour bars, categories |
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
2. checks what is in front of you now (focused window â†’ active tab), and
3. starts a new session from `now`.

Time pauses when another app is in front, after 2 minutes with no input
(unless the tab is playing sound), when the screen locks, and when the computer
sleeps.

## Develop

```sh
npm test                      # or: node --test   (Node 20+, no packages needed)
python -m http.server 8123    # then open http://localhost:8123/dev/dashboard.html
```

To watch the tracker work, open `chrome://extensions` â†’ Screen Time â†’
**service worker** link. In that console, run
`chrome.storage.session.get('st')` to see the current session, and
`chrome.storage.local.get(null)` to see all stored data.
