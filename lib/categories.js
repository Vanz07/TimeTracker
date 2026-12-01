// Categories, in the style of Apple's Screen Time, plus a built-in map of
// popular sites. Anything not listed is "Other" until you pick a category
// for it (on the site's detail page or in Settings). Your choice is saved
// in storage as an "override" and always wins over this list.

import { LOCAL_FILES } from './domain.js';

export const CATEGORIES = [
  { id: 'social', name: 'Social', icon: '💬' },
  { id: 'entertainment', name: 'Entertainment', icon: '🍿' },
  { id: 'productivity', name: 'Productivity & Finance', icon: '📊' },
  { id: 'creativity', name: 'Creativity', icon: '🎨' },
  { id: 'education', name: 'Education', icon: '🎓' },
  { id: 'reading', name: 'Information & Reading', icon: '📖' },
  { id: 'games', name: 'Games', icon: '🎮' },
  { id: 'health', name: 'Health & Fitness', icon: '❤️' },
  { id: 'shopping', name: 'Shopping & Food', icon: '🛍️' },
  { id: 'travel', name: 'Travel', icon: '🧳' },
  { id: 'utilities', name: 'Utilities', icon: '🧰' },
  { id: 'other', name: 'Other', icon: '🧩' },
];

const BY_ID = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));
export const categoryInfo = (id) => BY_ID[id] || BY_ID.other;

// Space-separated lists keep this readable. A listed domain also covers its
// subdomains ("youtube.com" covers "music.youtube.com"), unless a more specific
// entry exists ("mail.google.com" beats "google.com").
const SITES = {
  social: `facebook.com instagram.com x.com twitter.com reddit.com linkedin.com tiktok.com
    snapchat.com pinterest.com tumblr.com threads.net threads.com bsky.app mastodon.social
    discord.com whatsapp.com telegram.org messenger.com quora.com vk.com weibo.com
    sharechat.com tinder.com bumble.com`,
  entertainment: `youtube.com netflix.com primevideo.com hotstar.com jiocinema.com jiohotstar.com
    disneyplus.com hulu.com max.com hbomax.com twitch.tv kick.com spotify.com soundcloud.com
    crunchyroll.com imdb.com vimeo.com dailymotion.com 9gag.com sonyliv.com zee5.com gaana.com
    jiosaavn.com letterboxd.com rottentomatoes.com peacocktv.com paramountplus.com
    music.apple.com tv.apple.com music.amazon.com`,
  productivity: `mail.google.com docs.google.com drive.google.com calendar.google.com
    meet.google.com keep.google.com gemini.google.com outlook.live.com outlook.office.com
    office.com microsoft365.com onedrive.live.com teams.microsoft.com copilot.microsoft.com
    notion.so notion.site slack.com zoom.us trello.com asana.com atlassian.net atlassian.com
    github.com gitlab.com bitbucket.org stackoverflow.com stackexchange.com vercel.com
    netlify.com dropbox.com box.com airtable.com clickup.com linear.app monday.com
    todoist.com evernote.com miro.com chatgpt.com openai.com claude.ai anthropic.com
    perplexity.ai overleaf.com replit.com npmjs.com aws.amazon.com cloud.google.com
    console.cloud.google.com portal.azure.com localhost paypal.com zerodha.com groww.in
    coinbase.com binance.com robinhood.com onlinesbi.sbi hdfcbank.com icicibank.com
    chase.com bankofamerica.com wellsfargo.com intuit.com`,
  creativity: `figma.com canva.com behance.net dribbble.com adobe.com photopea.com unsplash.com
    pexels.com deviantart.com artstation.com codepen.io midjourney.com excalidraw.com
    tldraw.com photos.google.com`,
  education: `coursera.org udemy.com edx.org khanacademy.org duolingo.com brilliant.org
    leetcode.com hackerrank.com geeksforgeeks.org w3schools.com codecademy.com
    freecodecamp.org classroom.google.com scholar.google.com quizlet.com chegg.com
    byjus.com unacademy.com pw.live nptel.ac.in swayam.gov.in arxiv.org researchgate.net
    jstor.org wolframalpha.com desmos.com instructure.com blackboard.com brainly.com
    studocu.com developer.mozilla.org`,
  reading: `google.com bing.com duckduckgo.com wikipedia.org medium.com substack.com
    nytimes.com bbc.com bbc.co.uk theguardian.com cnn.com reuters.com bloomberg.com wsj.com
    washingtonpost.com ndtv.com thehindu.com indiatimes.com hindustantimes.com
    indianexpress.com news.google.com ycombinator.com theverge.com techcrunch.com wired.com
    arstechnica.com economist.com forbes.com apnews.com aljazeera.com goodreads.com
    archive.org wattpad.com`,
  games: `chess.com lichess.org roblox.com steampowered.com steamcommunity.com epicgames.com
    miniclip.com poki.com crazygames.com itch.io friv.com agar.io slither.io geoguessr.com
    ea.com xbox.com playstation.com minecraft.net krunker.io coolmathgames.com`,
  health: `myfitnesspal.com strava.com fitbit.com healthline.com webmd.com mayoclinic.org
    headspace.com calm.com practo.com 1mg.com nhs.uk cult.fit healthifyme.com`,
  shopping: `amazon.com amazon.in amazon.co.uk flipkart.com myntra.com ebay.com etsy.com
    walmart.com target.com aliexpress.com meesho.com ajio.com nykaa.com swiggy.com
    zomato.com blinkit.com zeptonow.com bigbasket.com ubereats.com doordash.com
    instacart.com bestbuy.com ikea.com shein.com temu.com nike.com croma.com tatacliq.com`,
  travel: `booking.com airbnb.com makemytrip.com goibibo.com expedia.com tripadvisor.com
    irctc.co.in uber.com olacabs.com skyscanner.net skyscanner.co.in kayak.com agoda.com
    cleartrip.com redbus.in ixigo.com trivago.com maps.google.com`,
  utilities: `weather.com accuweather.com translate.google.com speedtest.net fast.com
    timeanddate.com apple.com icloud.com support.google.com accounts.google.com
    myaccount.google.com 1password.com bitwarden.com lastpass.com ilovepdf.com smallpdf.com
    remove.bg wetransfer.com chromewebstore.google.com`,
};

export const DOMAIN_MAP = { [LOCAL_FILES]: 'utilities' };
for (const [cat, list] of Object.entries(SITES)) {
  for (const domain of list.trim().split(/\s+/)) DOMAIN_MAP[domain] = cat;
}

/** "a.b.example.com" -> ["a.b.example.com", "b.example.com", "example.com"] */
export function candidates(domain) {
  const parts = domain.split('.');
  if (parts.length < 2) return [domain];
  const out = [];
  for (let i = 0; i < parts.length - 1; i++) out.push(parts.slice(i).join('.'));
  return out;
}

/**
 * Category id for a site. Most specific name first; at each level your own
 * override beats the built-in list.
 */
export function categoryOf(domain, overrides = {}) {
  for (const c of candidates(domain)) {
    if (overrides[c]) return overrides[c];
    if (DOMAIN_MAP[c]) return DOMAIN_MAP[c];
  }
  return 'other';
}
