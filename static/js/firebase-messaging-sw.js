/* FarmPulse AI Service Worker for Background FCM & Web Push Notifications */

self.addEventListener("install", () => {
    self.skipWaiting();
});

self.addEventListener("activate", (event) => {
    event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
    let payload = {};
    try {
        payload = event.data ? event.data.json() : {};
    } catch {
        payload = {
            notification: {
                title: "🚨 FarmPulse AI Alert",
                body: event.data ? event.data.text() : "New agricultural alert."
            }
        };
    }

    const notif = payload.notification || {};
    const data = payload.data || {};
    const title = notif.title || data.title || "🚨 Over-Irrigation Alert!";
    const body = notif.body || data.body || "Review your field alert details.";
    const targetUrl = data.url || (data.alert_id ? `/alerts/${data.alert_id}` : "/#alerts");

    const options = {
        body,
        icon: notif.icon || "/static/icons/farmpulse-192.svg",
        badge: "/static/icons/farmpulse-192.svg",
        vibrate: [200, 100, 200],
        requireInteraction: true,
        tag: data.alert_id || "farmpulse-alert",
        renotify: false,
        data: {
            url: targetUrl,
            alert_id: data.alert_id || null
        },
        actions: [
            { action: "view_details", title: "View Details" }
        ]
    };

    event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
    event.notification.close();
    const targetUrl = (event.notification.data && event.notification.data.url) || "/#alerts";

    event.waitUntil(
        self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
            for (const client of clientList) {
                if ("focus" in client) {
                    client.navigate(targetUrl);
                    return client.focus();
                }
            }
            if (self.clients.openWindow) {
                return self.clients.openWindow(targetUrl);
            }
            return null;
        })
    );
});
