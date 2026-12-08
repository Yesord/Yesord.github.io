/* Lightweight Valine -> Vercel comment email notification hook.
 * Only sends { objectId, serverUrl }; the serverless function verifies the record
 * directly against LeanCloud before sending any email. */
(function () {
  'use strict';

  const COMMENT_POST_RE = /\/1\.1\/classes\/Comment(?:\?|$)/i;
  const sentIds = new Set();

  function getEndpoint() {
    if (typeof window.YESORD_COMMENT_NOTIFY_URL === 'string' && window.YESORD_COMMENT_NOTIFY_URL.trim()) {
      return window.YESORD_COMMENT_NOTIFY_URL.trim();
    }
    const scriptEl = document.currentScript || document.querySelector('script[data-comment-notify]');
    return (scriptEl?.dataset?.endpoint || '').trim();
  }

  function extractOrigin(url) {
    try {
      return new URL(url, window.location.href).origin;
    } catch (_) {
      return '';
    }
  }

  function dispatchNotification(objectId, sourceUrl) {
    const endpoint = getEndpoint();
    if (!endpoint || !objectId || sentIds.has(objectId)) return;
    sentIds.add(objectId);

    const payload = JSON.stringify({
      objectId: String(objectId),
      serverUrl: extractOrigin(sourceUrl)
    });

    try {
      const nativeFetch = window.__yesordNativeFetch || window.fetch;
      if (typeof nativeFetch === 'function') {
        nativeFetch.call(window, endpoint, {
          method: 'POST',
          mode: 'cors',
          keepalive: true,
          headers: { 'Content-Type': 'application/json' },
          body: payload
        }).catch(() => {});
      }
    } catch (_) {}
  }

  function inspectResponseText(text, sourceUrl) {
    if (!text) return;
    try {
      const data = JSON.parse(text);
      if (data && typeof data.objectId === 'string' && data.objectId.trim()) {
        dispatchNotification(data.objectId.trim(), sourceUrl);
      }
    } catch (_) {}
  }

  if (typeof window.fetch === 'function' && !window.__yesordCommentNotifyInstalled) {
    window.__yesordCommentNotifyInstalled = true;
    const origFetch = window.fetch;
    window.__yesordNativeFetch = origFetch;

    window.fetch = function (input, init) {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      const method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
      const promise = origFetch.apply(this, arguments);

      if (method === 'POST' && COMMENT_POST_RE.test(url)) {
        promise
          .then(res => {
            if (!res || !res.ok || typeof res.clone !== 'function') return;
            return res.clone().text().then(text => inspectResponseText(text, url));
          })
          .catch(() => {});
      }
      return promise;
    };
  }

  if (typeof window.XMLHttpRequest === 'function' && !window.XMLHttpRequest.prototype.__yesordCommentNotify) {
    const proto = window.XMLHttpRequest.prototype;
    proto.__yesordCommentNotify = true;
    const origOpen = proto.open;
    const origSend = proto.send;

    proto.open = function (method, url) {
      this.__yesordMethod = String(method || 'GET').toUpperCase();
      this.__yesordUrl = String(url || '');
      return origOpen.apply(this, arguments);
    };

    proto.send = function () {
      if (this.__yesordMethod === 'POST' && COMMENT_POST_RE.test(this.__yesordUrl)) {
        const sourceUrl = this.__yesordUrl;
        this.addEventListener(
          'load',
          function () {
            if (this.status >= 200 && this.status < 300) {
              inspectResponseText(this.responseText, sourceUrl);
            }
          },
          { once: true }
        );
      }
      return origSend.apply(this, arguments);
    };
  }
})();
