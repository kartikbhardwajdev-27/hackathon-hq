// Keeps the app usable without internet: the pass, the scanner and the schedule
// open from this cache. API answers are never stored here.
const CACHE = "hackathon-hq-v2";
const OFFLINE_SCREENS = ["/", "/now", "/pass", "/scan", "/duty", "/rest"];
const SLOW_NETWORK = 4000;

const OFFLINE_PAGE = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width"><title>You are offline</title>
<body style="font-family:system-ui;padding:24px"><h1>You are offline</h1>
<p>This screen was not saved on this phone. Your pass, scanner and schedule still work.</p>
<p><a href="/">Open Hackathon HQ</a></p>`;

/** Saves a screen together with the scripts, styles and fonts it needs. */
async function saveScreen(cache, path) {
  const response = await fetch(path, { cache: "reload" });
  if (!response.ok) return;
  const html = await response.clone().text();
  await cache.put(path, response);
  const assets = new Set(html.match(/\/_next\/static\/[^"'\\\s)]+/g) ?? []);
  await Promise.allSettled([...assets].map((asset) => saveAsset(cache, asset)));
}

async function saveAsset(cache, path) {
  if (await cache.match(path)) return;
  const response = await fetch(path);
  if (!response.ok) return;
  await cache.put(path, response.clone());
  if (path.includes(".css")) {
    const css = await response.text();
    // Only the Latin font is needed. Others load by themselves if they are used.
    const fonts = [...css.matchAll(/url\(([^)]+latin-wdth-normal[^)]+)\)/g)].map(
      ([, url]) => new URL(url.replace(/["']/g, ""), new URL(path, self.location.origin)).pathname,
    );
    const latin = fonts.filter((font) => !font.includes("latin-ext"));
    await Promise.allSettled(latin.map((font) => saveAsset(cache, font)));
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => Promise.allSettled(OFFLINE_SCREENS.map((path) => saveScreen(cache, path))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

/** The newest screen if the network answers in time, or else the saved one. */
async function openScreen(event, url) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(url.pathname);
  const fromNetwork = fetch(event.request).then((response) => {
    // Addresses with parameters can hold sign-in codes, so they are never saved.
    if (response.ok && !response.redirected && !url.search) {
      event.waitUntil(cache.put(url.pathname, response.clone()));
    }
    return response;
  });
  if (!saved) {
    return fromNetwork.catch(
      () => new Response(OFFLINE_PAGE, { headers: { "Content-Type": "text/html; charset=utf-8" } }),
    );
  }
  event.waitUntil(fromNetwork.catch(() => undefined));
  const tooSlow = new Promise((resolve) => setTimeout(() => resolve(saved), SLOW_NETWORK));
  return Promise.race([fromNetwork.catch(() => saved), tooSlow]);
}

async function openAsset(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate") event.respondWith(openScreen(event, url));
  // These file names change with every release, so a saved copy is never old.
  else if (url.pathname.startsWith("/_next/static/")) event.respondWith(openAsset(request));
});
