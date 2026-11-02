// 긴급 알림 받기 (W-18, 데이터 형식 18장). 사이트가 닫혀 있어도 브라우저가 알림을 띄운다

self.addEventListener("push", (event) => {
  const data = event.data ? event.data.json() : {};
  event.waitUntil(
    self.registration.showNotification(data.title || "긴급 사진", {
      body: data.body,
      icon: "/icon",
      badge: "/icon",
      tag: data.tag,
      requireInteraction: true,
      data: { url: data.url || "/sites" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(clients.openWindow(event.notification.data.url));
});
