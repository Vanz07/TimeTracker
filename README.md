# TimeTracker: Screen Time for Chrome

A lightweight Chrome extension that shows where your browsing time goes,
laid out like the Screen Time screen on iPhone. It also lets you block websites
and set daily time allowances.

- Tracks time per website and per category, including **incognito** windows.
- Daily and weekly charts, Most Used sites, pickups.
- **Block** websites and set **Time Allowances** for sites, categories or everything else.
- **Timers:** a timer starts when you open a chosen site. When it runs out, an alarm rings (your own MP3 if you like) and the site is blocked for a cool-down.
- Plain JavaScript, HTML and CSS: **no frameworks, no npm packages, no build step**.
- **Private:** all data stays in your Chrome profile. Nothing is sent anywhere.

<p align="center">
  <img src="docs/screenshots/dashboard.png" width="380" alt="Dashboard, light mode">
  <img src="docs/screenshots/dashboard-dark.png" width="380" alt="Dashboard, dark mode">
</p>

## Features

### Activity
- **Week and Day views** with stacked bar charts. The top 3 categories are coloured, and a dashed line marks the daily average.
- **Daily average** compared with last week.
- **Most Used** websites or categories. Click a site for its own chart, visit count and category.
- **Pickups** (coming back to Chrome) and **First Used After Pickup**.
- An **All / Normal / Incognito** filter.
- A toolbar **popup** with today at a glance.
- Light and dark mode follow your system.

### Limit Usage
| Apps & Websites | Time Allowances |
|---|---|
| <img src="docs/screenshots/apps-and-websites.png" width="360" alt="Apps & Websites"> | <img src="docs/screenshots/time-allowances.png" width="360" alt="Time Allowances"> |

- **Apps & Websites:** Allowed and Blocked lists, A–Z, with search.
  - **+** blocks any address.
  - **Select** blocks or unblocks several sites at once.
  - Blocking a site also blocks its subdomains.
- **Time Allowances:** a daily allowance with − / + for a single website, a
  whole category (Social, Entertainment, …) or **All Others**.
  - A site uses its own allowance first, then its category's, then All Others.
  - Allowances reset at midnight.
- **Time Limit page:** when an allowance runs out, the site is replaced by this
  page, with **One More Minute** (once a day) and **Ignore Limit for Today**.
- **Screen Time Passcode** (optional, 4 digits):
  - Needed to unblock a site, give yourself more time, or ignore a limit.
  - Blocking a site or lowering a limit never needs it.

<p align="center">
  <img src="docs/screenshots/time-limit.png" width="380" alt="Time Limit page">
  <img src="docs/screenshots/popup.png" width="250" alt="Toolbar popup">
</p>

### Timers
| Timers | Timer finished |
|---|---|
| <img src="docs/screenshots/timers.png" width="360" alt="Timers page"> | <img src="docs/screenshots/timer-finished.png" width="360" alt="Your 20 min timer has finished"> |

- Pick websites and give each a **timer** and a **cool-down** with − / +.
- The timer starts by itself when you open the site (subdomains included).
- It keeps counting if you switch away, but it only **goes off while you're
  looking at that site**, so two alarms never ring at once.
- When it goes off:
  - an alarm rings until you press **Stop Alarm** (or close the tab, or 5 minutes pass);
  - the site is blocked like a blocked website, with **"Your 20 min timer has finished"**;
  - after the cool-down, the site opens again and your next visit starts a new timer.
- **Alarm sound:** a built-in chime, or **Choose Your Own Sound…** to use any
  MP3 / audio file (up to 20 MB, stored on your computer only).
- With a passcode set, removing a timer, making it longer, shortening a
  cool-down or **End Cool-down** need the passcode.

### Categories
About 300 popular websites come pre-sorted into 12 categories. Any site can be
moved to a different category from its page or from Settings, and the change
applies to past days too.

## Install

TimeTracker isn't on the Chrome Web Store. Load it as an unpacked extension:

1. Download **`TimeTracker-v1.1.0.zip`** from the
   [latest release](https://github.com/Vanz07/TimeTracker/releases/latest) and unzip it.
   (Or `git clone` this repository.)
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and select the unzipped `TimeTracker` folder (the one that contains `manifest.json`).
   Keep the folder: Chrome loads the extension from it each time it starts.
4. Optional, to track incognito windows:
   1. Click **Details** on TimeTracker.
   2. Turn on **Allow in Incognito**.
5. Pin it from the puzzle-piece menu so the popup is one click away.

Works in Chrome 120+, and should work in other Chromium browsers (Edge, Brave).

## How it works

**Tracking.**
- A Manifest V3 **service worker** (`background.js`) keeps one *current session*: a site, whether it's incognito, and a start time.
- Chrome wakes the worker on events: switching tabs, a URL change, focus moving to or from Chrome, going idle, and a 1-minute alarm.
- On each event the worker adds `now − start` to that site, split per hour, and starts a new session.
- Between events the worker is asleep and uses no memory.

**Time pauses** when:
- another app is in front;
- there's no mouse or keyboard input for 2 minutes, unless the tab is playing sound (so videos still count);
- the screen is locked;
- the computer sleeps.

**Blocking.**
- Blocks and used-up allowances become Chrome `declarativeNetRequest` rules (`buildRules` in `lib/limits.js`).
- Chrome checks these rules on every page load, even while the worker sleeps.
- When a site's allowance is about to run out, the worker sets an alarm for that moment, rewrites the rules, and moves the tab to the Time Limit page.
- Timers (`lib/timers.js`) work the same way: a site that's cooling down gets a block rule, and the worker wakes up exactly when a timer or cool-down ends.

**The alarm sound.** A service worker can't play audio, so when a timer goes
off the worker opens an invisible *offscreen document* (`offscreen/alarm.html`)
that plays the sound, and closes it to stop. Your own sound file is kept in the
extension's IndexedDB (`lib/sound-store.js`); the default chime is generated
with the Web Audio API, so no audio file ships with the extension.

**Lightweight by design.**
- No content scripts: nothing is injected into the pages you visit.
- No libraries: the charts are about 150 lines of hand-written SVG.
- Site icons come from Chrome's own favicon cache, with no network requests.

### Permissions

| Permission | Why |
|---|---|
| `tabs` | Read the active tab's address to know which site you're on |
| `storage` | Save your history and settings locally |
| `idle` | Pause when you're away or the screen is locked |
| `alarms` | The 1-minute checkpoint, allowances and timers |
| `favicon` | Show site icons from Chrome's cache |
| `declarativeNetRequest` | Block websites and sites that are out of time |
| `offscreen` | Play the alarm sound when a timer finishes |

## Project structure

```
manifest.json          Extension config (Manifest V3)
background.js          Tracking engine and enforcement (service worker)
lib/
  domain.js            URL → site name (www.youtube.com/watch → youtube.com)
  time.js              Day keys, splitting time per hour and across midnight
  tracker-core.js      Sleep/suspend guard
  record.js            Shape of one day's data
  storage.js           chrome.storage.local helpers
  categories.js        12 categories and the built-in site list
  aggregate.js         Raw days → totals, per-hour bars, categories
  limits.js            Blocking and Time Allowance rules
  timers.js            Site Timer rules
  sound-store.js       Your alarm sound (IndexedDB)
  alarm-sound.js       Plays your sound or the generated chime
  passcode.js          Salted SHA-256 passcode hashing
  dialog.js, ui.js     Passcode/text dialogs, DOM helpers
dashboard/             Full Screen Time page, SVG charts, limit pages (views/)
popup/                 Toolbar popup
blocked/               "Blocked" / "Time Limit" / "Timer finished" page
offscreen/             Invisible page that plays the timer alarm
settings/              Categories, passcode, retention, export, delete
tests/                 Unit tests (node --test)
dev/                   Preview the pages with fake data (not used by the extension)
```

## Development

```sh
node --test                    # unit tests (Node 20+; no packages to install)
python -m http.server 8123     # then open http://localhost:8123/dev/dashboard.html
```

- **Dev preview:** `dev/` swaps the `chrome.*` APIs for an in-memory fake with two weeks of sample data, so the UI can be worked on in a normal tab.
  - `?today=full` fills all of today with data.
  - `?incognito=off` shows the incognito banner.
- **After editing:** press ↻ on the extension's card in `chrome://extensions`.
- **Debugging:** click **service worker** on that card to open the background
  console. There:
  - `await chrome.storage.session.get('st')` shows the current session;
  - `await chrome.storage.local.get(null)` shows all stored data.

## Limitations

- The passcode is a self-control lock, not real security. Anyone at the computer
  can remove the extension in `chrome://extensions`.
- In incognito tabs Chrome may refuse to show the extension's own Time Limit
  page. The site is still blocked, but you see Chrome's built-in
  "blocked by an extension" page instead.
- Allowances and timers are applied within about 30 seconds of running out,
  which is how precise Chrome's alarms are.
- When you're not touching the mouse or keyboard for 2 minutes and the tab is
  silent, you count as away, so a timer that ends then rings when you're back.
- Only top-level pages are blocked, so a blocked site embedded inside another
  page (for example a YouTube video on a blog) still plays.
