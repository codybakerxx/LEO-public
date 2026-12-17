// LEO service worker: shows notifications sent by the LEO server (free web push).
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let msg = { title: "LEO", body: "" };
  try { msg = { ...msg, ...event.data.json() }; } catch { if (event.data) msg.body = event.data.text(); }
  event.waitUntil((async () => {
    // Tell any open LEO page to update now, then show the notification (iPhone requires one for every push).
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const w of wins) w.postMessage({ type: "leo-changed" });
    // Put a dot on the LEO Home Screen icon right away, so you can see something new arrived.
    try { await self.navigator.setAppBadge?.(1); } catch {}
    await self.registration.showNotification(msg.title, {
      body: msg.body, icon: "/icon-512.png", badge: "/icon-512.png", tag: msg.tag, data: { url: msg.url || "/" },
    });
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/";
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const w of wins) { if ("focus" in w) { w.navigate?.(url); return w.focus(); } }
    return self.clients.openWindow(url);
  })());
});
