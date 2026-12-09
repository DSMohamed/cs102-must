/* TEMPORARY TEST SERVICE WORKER - remove after the opaque-cache experiment.
   Checks whether a cross-origin file fetched with mode:'no-cors' can be stored
   as an opaque response and served back for a real page request. */
const CACHE = 'opaque-test';
const LOG = 'opaque-test-log';
const TARGETS = [
    'https://cdn.cs102-must.sytharia.com/materials/1791547323485-lect_3-Fall_2026-2027.pdf'
];

async function log(entry) {
    try {
        const cache = await caches.open(LOG);
        const key = new Request('./__opaque-log-' + Date.now() + '-' + Math.random().toString(36).slice(2));
        await cache.put(key, new Response(JSON.stringify(entry), { headers: { 'Content-Type': 'application/json' } }));
    } catch (e) { /* ignore */ }
}

self.addEventListener('install', event => {
    event.waitUntil((async () => {
        const cache = await caches.open(CACHE);
        for (const url of TARGETS) {
            try {
                /* cache.add() rejects opaque responses (status 0), so fetch then put. */
                const response = await fetch(new Request(url, { mode: 'no-cors' }));
                await cache.put(url, response);
                const stored = await cache.match(url);
                await log({
                    step: 'add',
                    url: url,
                    ok: true,
                    fetchedType: response.type,
                    fetchedStatus: response.status,
                    storedType: stored ? stored.type : null,
                    storedStatus: stored ? stored.status : null
                });
            } catch (err) {
                await log({ step: 'add', url: url, ok: false, error: String(err) });
            }
        }
        await self.skipWaiting();
    })());
});

self.addEventListener('activate', event => {
    event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', event => {
    const url = event.request.url;
    if (TARGETS.indexOf(url) === -1) return;
    event.respondWith((async () => {
        const cache = await caches.open(CACHE);
        const hit = await cache.match(event.request, { ignoreSearch: true });
        await log({
            step: 'serve',
            url: url,
            mode: event.request.mode,
            destination: event.request.destination,
            hit: Boolean(hit),
            type: hit ? hit.type : null,
            status: hit ? hit.status : null,
            time: new Date().toISOString()
        });
        if (hit) return hit;
        return fetch(event.request);
    })());
});
