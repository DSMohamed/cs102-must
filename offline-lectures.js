/* ==========================================================================
   CS 102 - MUST IT - offline lecture files
   --------------------------------------------------------------------------
   Two jobs, both automatic and invisible to the student:

   1. Keep the last lecture list we loaded from Supabase in localStorage, so
      lectures.html can draw the real cards when there is no connection.
   2. Copy every lecture / summary / section file into the cache named
      "cs102-lecture-files" in the background. That cache name is fixed on
      purpose: the service worker never deletes it, so the copies survive
      every deploy. The service worker then answers a lecture link from that
      cache, which is what makes "قراءة أونلاين" work offline.

   Only files the browser is allowed to read can be copied. A file on a host
   that does not send Access-Control-Allow-Origin cannot be read by a page,
   so it is skipped quietly and tried again on the next visit.
   ========================================================================== */
(function () {
    'use strict';

    const CACHE_NAME = 'cs102-lecture-files';
    const LIST_KEY = 'cs102_lectures_list_v1';
    const FILE_FIELDS = ['lecture_pdf_url', 'summary_pdf_url', 'pptx_url'];
    const STATUS_ID = 'offlineStatus';

    let running = false;

    function readList() {
        try {
            const parsed = JSON.parse(localStorage.getItem(LIST_KEY) || 'null');
            if (parsed && Array.isArray(parsed.items) && parsed.items.length) return parsed;
        } catch (e) { /* corrupt cache: fall through */ }
        return null;
    }

    function writeList(items) {
        try {
            localStorage.setItem(LIST_KEY, JSON.stringify({ savedAt: Date.now(), items: items }));
        } catch (e) { /* storage full: the live list still renders */ }
    }

    function resolve(url) {
        try {
            return new URL(url, location.href).href;
        } catch (e) {
            return null;
        }
    }

    function fileUrls(items) {
        const seen = {};
        const list = [];
        (items || []).forEach(function (item) {
            FILE_FIELDS.forEach(function (field) {
                const raw = item && item[field];
                if (!raw) return;
                const url = resolve(raw);
                if (!url || seen[url]) return;
                seen[url] = true;
                list.push(url);
            });
        });
        return list;
    }

    function setStatus(text, tone) {
        const el = document.getElementById(STATUS_ID);
        if (!el) return;
        el.textContent = text;
        el.style.color = tone || '#94a3b8';
    }

    async function countSaved(urls) {
        try {
            const cache = await caches.open(CACHE_NAME);
            let saved = 0;
            for (const url of urls) {
                if (await cache.match(url, { ignoreSearch: true })) saved++;
            }
            return saved;
        } catch (e) {
            return 0;
        }
    }

    async function reportStatus(urls) {
        if (!urls.length) {
            setStatus('');
            return;
        }
        const saved = await countSaved(urls);
        if (saved === 0) {
            setStatus('بنحفظ ملفات المحاضرات أوفلاين في الخلفية...');
        } else if (saved < urls.length) {
            setStatus('محفوظ أوفلاين: ' + saved + ' من ' + urls.length + ' ملف');
        } else {
            setStatus('كل ملفات المحاضرات والملخصات محفوظة أوفلاين (' + saved + ' ملف)', '#34d399');
        }
    }

    /* Copy every readable file into the offline cache, one at a time so the
       student's connection is not saturated. Resolves when the pass is done. */
    async function cacheFiles(urls) {
        if (!urls.length || running) return { skipped: 'busy' };
        if (!navigator.onLine) return { skipped: 'offline' };
        const connection = navigator.connection || {};
        if (connection.saveData) return { skipped: 'saveData' };
        if (connection.effectiveType === 'slow-2g' || connection.effectiveType === '2g') {
            return { skipped: 'slow' };
        }

        running = true;
        let saved = 0;
        let present = 0;
        let failed = 0;
        let quotaHit = false;
        try {
            const cache = await caches.open(CACHE_NAME);
            for (const url of urls) {
                if (quotaHit) break;
                try {
                    if (await cache.match(url, { ignoreSearch: true })) {
                        present++;
                        continue;
                    }
                    const response = await fetch(url, { mode: 'cors', credentials: 'omit' });
                    if (!response.ok) {
                        failed++;
                        continue;
                    }
                    const blob = await response.blob();
                    if (!blob.size) {
                        failed++;
                        continue;
                    }
                    const type = response.headers.get('content-type') || 'application/octet-stream';
                    await cache.put(url, new Response(blob, { headers: { 'Content-Type': type } }));
                    saved++;
                    reportStatus(urls);
                } catch (err) {
                    if (err && err.name === 'QuotaExceededError') {
                        quotaHit = true;
                    } else {
                        failed++;
                    }
                }
            }
        } finally {
            running = false;
        }
        await reportStatus(urls);
        return { saved: saved, present: present, failed: failed, quota: quotaHit, total: urls.length };
    }

    async function start(items) {
        const urls = fileUrls(items);
        await reportStatus(urls);
        /* Let the page settle first: the cards, fonts and the list come first. */
        const run = function () {
            cacheFiles(urls).catch(function () { /* never break the page */ });
        };
        if (document.readyState === 'complete') {
            setTimeout(run, 1500);
        } else {
            window.addEventListener('load', function () { setTimeout(run, 1500); });
        }
        return urls;
    }

    window.OfflineLectures = {
        cacheName: CACHE_NAME,
        readList: readList,
        writeList: writeList,
        fileUrls: fileUrls,
        cacheFiles: cacheFiles,
        countSaved: countSaved,
        start: start
    };
})();
