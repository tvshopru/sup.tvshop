// Service Worker for TV Shop Portal
const CACHE_NAME = 'tv-shop-cache-v2';
const ASSETS = [
    '/sup.tvshop/',
    '/sup.tvshop/index.html',
    '/sup.tvshop/app_logo.png?v=2',
    '/sup.tvshop/config.json'
];

self.addEventListener('install', event => {
    self.skipWaiting();
    event.waitUntil(
        caches.open(CACHE_NAME).then(cache => {
            return cache.addAll(ASSETS).catch(err => {
                console.warn('Failed to cache assets during install:', err);
            });
        })
    );
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys().then(keys => {
            return Promise.all(
                keys.map(key => {
                    if (key !== CACHE_NAME) {
                        return caches.delete(key);
                    }
                })
            );
        }).then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', event => {
    // Always bypass Service Worker for GitHub API, admin studio, and CDN requests
    if (
        event.request.method !== 'GET' ||
        event.request.url.includes('api.github.com') ||
        event.request.url.includes('admin.html')
    ) {
        return;
    }

    // Network first, fallback to cache
    event.respondWith(
        fetch(event.request)
            .catch(() => {
                return caches.match(event.request);
            })
    );
});

// Import OneSignal SDK Worker to handle push notifications in the background
try {
    importScripts('https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js');
} catch (err) {
    console.error('Failed to import OneSignal script in Service Worker:', err);
}
