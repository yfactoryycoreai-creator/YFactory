/* YFactory AI Service Worker — Real OS Notifications & Push Ready */

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = {
    title: "YFactory AI",
    body: "Your task is ready!",
    section: "image",
    tag: "yfactory-push",
  };
  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === "object") {
        payload = {
          title: typeof parsed.title === "string" ? parsed.title : payload.title,
          body: typeof parsed.body === "string" ? parsed.body : payload.body,
          section: typeof parsed.section === "string" ? parsed.section : payload.section,
          tag: typeof parsed.tag === "string" ? parsed.tag : payload.tag,
        };
      }
    } catch {
      const txt = event.data.text();
      if (txt) payload.body = txt;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "./icon-192.png?v=5",
      badge: "./icon-192.png?v=5",
      vibrate: [140, 60, 140],
      tag: payload.tag,
      renotify: true,
      data: { section: payload.section, url: "./" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetSection = typeof data.section === "string" ? data.section : null;

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clients) => {
        for (const client of clients) {
          if ("focus" in client) {
            if (targetSection) {
              client.postMessage({
                type: "yfactory:navigate",
                section: targetSection,
              });
            }
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow("./");
        }
        return undefined;
      }),
  );
});
const SHARE_TARGET_CACHE = "yfactory-share-target-v1";

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "POST") return;
  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }
  if (!url.pathname.endsWith("/share-target")) return;

  event.respondWith(
    (async () => {
      try {
        const formData = await req.formData();
        const title = String(formData.get("title") || "").trim();
        const text = String(formData.get("text") || "").trim();
        const sharedUrl = String(formData.get("url") || "").trim();
        const rawFiles = formData.getAll("media");

        const cache = await caches.open(SHARE_TARGET_CACHE);
        const existingKeys = await cache.keys();
        await Promise.all(existingKeys.map((key) => cache.delete(key)));

        const filesMeta = [];
        let fileIndex = 0;
        for (const entry of rawFiles) {
          if (entry && typeof entry === "object" && typeof entry.arrayBuffer === "function") {
            const cachePath = `/__yfactory_shared__/file-${fileIndex}`;
            const mimeType = entry.type || "application/octet-stream";
            const fileName = entry.name || `shared-file-${fileIndex + 1}`;
            const buffer = await entry.arrayBuffer();
            await cache.put(
              cachePath,
              new Response(buffer, {
                headers: {
                  "Content-Type": mimeType,
                  "X-YFactory-Filename": encodeURIComponent(fileName),
                },
              }),
            );
            filesMeta.push({
              cachePath,
              name: fileName,
              type: mimeType,
              size: buffer.byteLength,
            });
            fileIndex += 1;
          }
        }

        await cache.put(
          "/__yfactory_shared__/meta.json",
          new Response(
            JSON.stringify({
              title,
              text,
              url: sharedUrl,
              files: filesMeta,
              receivedAt: Date.now(),
            }),
            {
              headers: { "Content-Type": "application/json" },
            },
          ),
        );
      } catch {
        // Redirect even if formData parsing fails so the user still lands in YFactory
      }
      return Response.redirect("/?share_target=1", 303);
    })(),
  );
});
