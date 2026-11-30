const CACHE_NAME = "privacyshield-pwa-v5";
const pendingShares = new Map();

self.addEventListener("install", (event) => {
  event.waitUntil(precache());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter(
              (name) =>
                name.startsWith("privacyshield-pwa-") && name !== CACHE_NAME,
            )
            .map((name) => caches.delete(name)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.method === "POST" && url.pathname === "/share-target/") {
    const share = storeShare(request);
    event.respondWith(
      share
        .then(({ token }) =>
          Response.redirect(
            new URL(
              `/?share=${encodeURIComponent(token)}`,
              self.location.origin,
            ),
            303,
          ),
        )
        .catch(
          () =>
            new Response("Unsupported or oversized shared content.", {
              status: 400,
              headers: { "content-type": "text/plain; charset=utf-8" },
            }),
        ),
    );
    event.waitUntil(
      share.then(({ token }) => waitForShare(token)).catch(() => {}),
    );
    return;
  }

  if (request.method !== "GET") return;
  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request));
  } else if (isStaticAsset(url.pathname)) {
    event.respondWith(cacheFirst(request));
  } else {
    event.respondWith(fetch(request));
  }
});

self.addEventListener("message", (event) => {
  if (
    event.data?.type !== "privacyShield:share:ready" ||
    typeof event.data.token !== "string"
  ) {
    return;
  }
  const pending = pendingShares.get(event.data.token);
  if (
    !pending ||
    !event.source ||
    typeof event.source.postMessage !== "function"
  ) {
    return;
  }
  event.source.postMessage({
    type: "privacyShield:share:data",
    token: event.data.token,
    text: pending.text,
    files: pending.files,
  });
  pendingShares.delete(event.data.token);
  pending.resolve?.();
});

async function precache() {
  const response = await fetch("/build-manifest.json");
  const assets = new Set([
    "/",
    "/manifest.webmanifest",
    "/icons/privacyshield.svg",
  ]);
  if (response.ok) {
    const manifest = await response.json();
    for (const entry of Object.values(manifest)) {
      if (entry.file) assets.add(`/${entry.file}`);
      for (const file of [...(entry.css ?? []), ...(entry.assets ?? [])]) {
        assets.add(`/${file}`);
      }
    }
  }

  const cache = await caches.open(CACHE_NAME);
  for (const asset of assets) {
    const assetResponse = await fetch(asset);
    if (!assetResponse.ok) {
      throw new Error(`Could not cache local PWA asset: ${asset}`);
    }
    await cache.put(asset, cacheableResponse(assetResponse));
  }
  await self.skipWaiting();
}

async function networkFirst(request) {
  try {
    const response = await fetch(request);
    if (response.ok && new URL(request.url).pathname === "/") {
      const cache = await caches.open(CACHE_NAME);
      await cache.put("/", cacheableResponse(response.clone()));
    }
    return response;
  } catch {
    return (
      (await caches.match("/")) ?? new Response("Offline", { status: 503 })
    );
  }
}

function isStaticAsset(pathname) {
  return (
    pathname === "/manifest.webmanifest" ||
    pathname === "/build-manifest.json" ||
    pathname === "/icons/privacyshield.svg" ||
    pathname.startsWith("/assets/") ||
    pathname.startsWith("/models/") ||
    pathname.startsWith("/vision/")
  );
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(request, cacheableResponse(response.clone()));
  }
  return response;
}

function cacheableResponse(response) {
  const headers = new Headers(response.headers);
  headers.delete("content-encoding");
  headers.delete("content-length");
  headers.delete("transfer-encoding");
  headers.delete("vary");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function storeShare(request) {
  const form = await request.formData();
  const textParts = [form.get("text"), form.get("url")].filter(
    (value) => typeof value === "string" && value.length > 0,
  );
  const text = textParts.join("\n");
  const files = form.getAll("images").filter((value) => value instanceof File);
  if (text.length > 1_000_000) throw new Error("Shared text is too large.");
  if (files.some((file) => file.size > 20 * 1024 * 1024)) {
    throw new Error("Shared image is too large.");
  }
  if (!text && files.length === 0)
    throw new Error("No supported share content.");

  const token = crypto.randomUUID();
  pendingShares.set(token, { text, files });
  return { token };
}

function waitForShare(token) {
  const pending = pendingShares.get(token);
  if (!pending) return Promise.resolve();
  return new Promise((resolve) => {
    pending.resolve = resolve;
    pending.timeout = setTimeout(() => {
      pendingShares.delete(token);
      resolve();
    }, 30_000);
  }).finally(() => clearTimeout(pending.timeout));
}
