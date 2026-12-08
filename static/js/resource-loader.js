/* Resource gate: installed in <head> before the Aurora application starts. */
(function () {
  'use strict';
  const root = document.documentElement;
  const MAX_WAIT = 30000;
  const QUIET_TIME = 500;
  const reducedMotion = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const CLOSE_TIME = reducedMotion ? 0 : 680;
  const OPEN_TIME = reducedMotion ? 0 : 1100;
  let phase = 'loading';
  let closePromise;
  let openTimer;
  let hookedRouter;
  let preparedRoute = null;
  let navigationSource = '';
  let sourceTime = 0;
  let lockedApp;
  let previousInert = false;
  let loadingWord = 'HELLO';
  let displayedProgress = 0;
  let active = false;
  let cycle = 0;
  let total = 0;
  let completed = 0;
  let lastActivity = 0;
  let startedAt = 0;
  let timer;
  let deadline;
  let curtain;
  let observer;
  let seenImages;
  let seenBackgrounds;
  let loaded = document.readyState === 'complete';
  let route = location.pathname + location.search;

  function touch() { lastActivity = Date.now(); }
  function renderProgress(progress) {
    if (!curtain) return;
    const word = curtain.querySelector('.resource-word');
    const glyphs = word.querySelectorAll('.resource-glyph');
    word.setAttribute('aria-valuenow', String(Math.floor(progress * 100)));
    glyphs.forEach((glyph, i) => {
      const fill = Math.max(0, Math.min(1, progress * glyphs.length - i));
      glyph.style.setProperty('--letter-fill', Number((fill * 100).toFixed(2)) + '%');
    });
  }
  function setWord(word) {
    loadingWord = word;
    displayedProgress = 0;
    if (!curtain) return;
    const label = curtain.querySelector('.resource-word');
    label.replaceChildren();
    label.setAttribute('aria-label', word + '，正在加载页面资源');
    for (const letter of word) {
      const glyph = document.createElement('span');
      glyph.className = 'resource-glyph';
      glyph.textContent = letter;
      glyph.dataset.letter = letter;
      glyph.style.setProperty('--letter-fill', '0%');
      label.appendChild(glyph);
    }
    renderProgress(0);
  }
  function paint() {
    if (!curtain || !loaded || !document.querySelector('.app-wrapper') || preparedRoute) return;
    // Resources can be discovered as Vue mounts. Never erase already revealed letters.
    displayedProgress = Math.max(displayedProgress, Math.min(.99, total ? completed / total : 0));
    renderProgress(displayedProgress);
  }
  function track(promise) {
    if (!active) return promise;
    const ownCycle = cycle;
    total++;
    touch();
    paint();
    const settle = () => {
      if (!active || cycle !== ownCycle) return;
      completed++;
      touch();
      paint();
    };
    Promise.resolve(promise).then(settle, settle);
    return promise;
  }
  window.SiteLoader = { track };

  function lockInput() {
    root.classList.add('site-transitioning');
    if (document.body) document.body.setAttribute('aria-busy', 'true');
    const app = document.getElementById('app');
    if (app && !lockedApp) {
      lockedApp = app;
      previousInert = Boolean(app.inert);
      app.inert = true;
    }
  }

  function setPhase(next) {
    phase = next;
    if (!curtain) return;
    curtain.dataset.phase = next;
    curtain.classList.toggle('is-open', next === 'opening' || next === 'idle');
    curtain.classList.toggle('is-idle', next === 'idle');
    curtain.setAttribute('aria-hidden', next === 'idle' ? 'true' : 'false');
  }

  function mount() {
    if (!document.body) return;
    if (!curtain) {
      curtain = document.createElement('div');
      curtain.id = 'site-resource-loader';
      const seam = [0, .2, -.3, .6, -.5, 1.2, -.8, 2.2, -1.4, 2.8, -2.1, 1.5,
        -2.8, 2.1, -.9, 1.8, -1.2, .8, -.6, .4, -.3, .2, -.1, 0];
      const panels = document.createElement('div');
      panels.className = 'resource-panels';
      panels.setAttribute('aria-hidden', 'true');
      seam.forEach((offset, i) => {
        const distance = Math.abs(i + .5 - seam.length / 2) / (seam.length / 2);
        ['top', 'bottom'].forEach(side => {
          const slat = document.createElement('span');
          slat.className = 'resource-shutter resource-shutter-' + side;
          slat.style.setProperty('--column', String(i));
          slat.style.setProperty('--seam', offset + 'vh');
          slat.style.setProperty('--open-delay', Math.round(Math.pow(distance, 1.5) * 170 + (i % 3) * 8) + 'ms');
          slat.style.setProperty('--close-delay', Math.round((1 - distance) * 100) + 'ms');
          panels.appendChild(slat);
        });
      });
      const content = document.createElement('div');
      content.className = 'resource-content';
      content.innerHTML = '<div class="resource-word" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"></div>';
      curtain.appendChild(panels);
      curtain.appendChild(content);
      document.body.appendChild(curtain);
      setWord(loadingWord);
      setPhase(phase);
    }
    lockInput();
  }

  function stopWaiting() {
    active = false;
    clearInterval(timer);
    clearTimeout(deadline);
    if (observer) observer.disconnect();
  }

  function closeShutters() {
    if (phase === 'closing') return closePromise;
    clearTimeout(openTimer);
    if (phase === 'loading') return Promise.resolve();
    stopWaiting();
    cycle++;
    root.classList.add('site-shutter-route');
    mount();
    setPhase('closing');
    closePromise = new Promise(resolve => {
      setTimeout(() => {
        setPhase('loading');
        root.classList.add('site-loading');
        resolve();
      }, CLOSE_TIME);
    });
    return closePromise;
  }

  function routeKey(value) {
    const url = new URL(value, location.origin);
    return url.pathname + url.search;
  }

  function connectRouter() {
    if (hookedRouter) return;
    // Vue exposes the app on its mount element; the router API itself is public.
    const app = document.getElementById('app');
    const vue = app && app.__vue_app__;
    const router = vue && vue.config.globalProperties.$router;
    if (!router || typeof router.beforeEach !== 'function') return;
    hookedRouter = router;
    router.beforeEach(async (to, from) => {
      const destination = routeKey(to.fullPath);
      const fromHeader = navigationSource === 'header' && Date.now() - sourceTime < 2000;
      navigationSource = '';
      if (destination === routeKey(from.fullPath) || !fromHeader || destination.startsWith('/post/')) return;
      preparedRoute = destination;
      await closeShutters();
      begin('LOADING');
      // Vue now commits the new route under fully closed shutters.
    });
    router.afterEach((to, from, failure) => {
      if (failure && preparedRoute === routeKey(to.fullPath)) {
        preparedRoute = null;
        finish(false);
      }
    });
    if (typeof router.onError === 'function') router.onError(() => {
      if (preparedRoute) { preparedRoute = null; finish(true); }
    });
  }

  // Keep article-card navigation free for the existing cover expansion animation.
  window.addEventListener('click', event => {
    const target = event.target && event.target.closest ? event.target : null;
    navigationSource = target && target.closest('.site-header, #App-Mobile-Profile') ? 'header' : 'content';
    sourceTime = Date.now();
  }, true);

  function waitImage(img) {
    return new Promise(resolve => {
      const cleanup = () => {
        img.removeEventListener('load', ready);
        img.removeEventListener('error', broken);
      };
      const broken = () => { cleanup(); resolve(); };
      const ready = () => {
        cleanup();
        if (typeof img.decode === 'function') img.decode().catch(() => {}).then(resolve);
        else resolve();
      };
      img.addEventListener('load', ready, { once: true });
      img.addEventListener('error', broken, { once: true });
      if (img.complete) ready();
    });
  }

  function scan() {
    if (!active || !document.body) return;
    mount();
    connectRouter();
    document.querySelectorAll('img').forEach(img => {
      if (curtain.contains(img)) return;
      img.loading = 'eager';
      // Also support native/data-attribute lazy loaders, in addition to Aurora's directive below.
      if (img.dataset.srcset && !img.getAttribute('srcset')) img.setAttribute('srcset', img.dataset.srcset);
      if (img.dataset.src && (!img.getAttribute('src') || img.getAttribute('src').startsWith('data:'))) img.src = img.dataset.src;
      const key = (img.getAttribute('src') || img.currentSrc || '') + '|' + (img.srcset || '');
      if (!key || key === '|' || seenImages.get(img) === key) return;
      seenImages.set(img, key);
      track(waitImage(img));
    });
    // CSS covers and avatars do not appear in document.images.
    document.querySelectorAll('body, body *').forEach(el => {
      if (el === curtain || curtain.contains(el) || /^(SCRIPT|STYLE|LINK)$/.test(el.tagName)) return;
      const background = getComputedStyle(el).backgroundImage;
      if (!background || background === 'none') return;
      const urls = background.matchAll(/url\(["']?([^"')]+)["']?\)/g);
      for (const match of urls) {
        const url = match[1];
        if (seenBackgrounds.has(url)) continue;
        seenBackgrounds.add(url);
        const image = new Image();
        image.src = url;
        track(waitImage(image));
      }
    });
  }

  function finish(timedOut) {
    if (!active) return;
    stopWaiting();
    root.classList.remove('site-loading');
    if (curtain) {
      if (!timedOut) renderProgress(1);
      curtain.querySelector('.resource-word').setAttribute('aria-label', timedOut ? '网络较慢，先进入页面' : loadingWord + '，准备就绪');
    }
    setPhase('opening');
    const ownCycle = cycle;
    openTimer = setTimeout(() => {
      if (cycle !== ownCycle || phase !== 'opening') return;
      setPhase('idle');
      root.classList.remove('site-transitioning', 'site-shutter-route');
      if (document.body) document.body.removeAttribute('aria-busy');
      if (lockedApp) { lockedApp.inert = previousInert; lockedApp = null; }
    }, OPEN_TIME);
    window.dispatchEvent(new CustomEvent('site:ready', { detail: { timedOut } }));
  }

  function begin(word = 'HELLO') {
    cycle++;
    clearTimeout(openTimer);
    setPhase('loading');
    active = true;
    total = completed = 0;
    startedAt = Date.now();
    touch();
    seenImages = new WeakMap();
    seenBackgrounds = new Set();
    root.classList.add('site-loading');
    lockInput();
    clearInterval(timer);
    clearTimeout(deadline);
    if (observer) observer.disconnect();
    mount();
    setWord(word);
    connectRouter();
    if (document.fonts) track(document.fonts.ready);
    observer = new MutationObserver(records => {
      if (records.some(r => !curtain || (r.target !== curtain && !curtain.contains(r.target)))) {
        touch();
        scan();
      }
    });
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'srcset', 'data-src', 'data-srcset'] });
    scan();
    timer = setInterval(() => {
      connectRouter();
      if (!document.querySelector('.app-wrapper')) return;
      if (loaded && completed === total && Date.now() - lastActivity >= QUIET_TIME && Date.now() - startedAt >= 700) finish(false);
    }, 100);
    deadline = setTimeout(() => finish(true), MAX_WAIT);
  }

  // Aurora's vue3-lazyload keeps the real URL inside its observer callback.
  // Trigger only image lazy-load observers; scroll reveals keep their native behavior.
  if (window.IntersectionObserver) {
    const NativeObserver = window.IntersectionObserver;
    window.IntersectionObserver = class extends NativeObserver {
      constructor(callback, options) {
        super(callback, options);
        this.loadCallback = callback;
      }
      observe(target) {
        super.observe(target);
        if (active && target.matches('img[lazy]')) {
          Promise.resolve().then(() => {
            if (!target.isConnected) return;
            const rect = target.getBoundingClientRect();
            this.loadCallback([{ target, isIntersecting: true, intersectionRatio: 1, boundingClientRect: rect, intersectionRect: rect, rootBounds: null, time: performance.now() }], this);
          });
        }
      }
    };
  }

  // Wait for asynchronous page API bodies too, not analytics or long-lived connections.
  if (window.fetch) {
    const nativeFetch = window.fetch;
    window.fetch = function (input, options) {
      const response = nativeFetch.apply(this, arguments);
      try {
        const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url, location.href);
        if (active && url.origin === location.origin && url.pathname.startsWith('/api/')) {
          track(response.then(result => result.clone().arrayBuffer()));
        }
      } catch (error) { /* Unusual Request inputs still use native fetch unchanged. */ }
      return response;
    };
  }

  // Aurora uses Axios' XHR adapter for its page JSON on older browsers.
  if (window.XMLHttpRequest) {
    const requests = new WeakMap();
    const proto = window.XMLHttpRequest.prototype;
    const nativeOpen = proto.open;
    const nativeSend = proto.send;
    proto.open = function (method, url) {
      requests.delete(this);
      try {
        const parsed = new URL(url, location.href);
        requests.set(this, parsed.origin === location.origin && parsed.pathname.startsWith('/api/'));
      } catch (error) { /* Keep native validation for malformed URLs. */ }
      return nativeOpen.apply(this, arguments);
    };
    proto.send = function () {
      if (active && requests.get(this)) {
        track(new Promise(resolve => this.addEventListener('loadend', resolve, { once: true })));
      }
      return nativeSend.apply(this, arguments);
    };
  }

  function routeChanged() {
    const nextRoute = location.pathname + location.search;
    if (nextRoute === route) return;
    route = nextRoute;
    if (preparedRoute === nextRoute) { preparedRoute = null; touch(); }
    // Content links (especially posts) keep their original transition.
    // Header changes are already gated by the router guard before the URL commits.
  }
  ['pushState', 'replaceState'].forEach(method => {
    const nativeMethod = history[method];
    history[method] = function () {
      const result = nativeMethod.apply(this, arguments);
      routeChanged();
      return result;
    };
  });
  window.addEventListener('popstate', routeChanged);
  window.addEventListener('pageshow', event => {
    if (event.persisted && active) finish(false);
  });
  window.addEventListener('load', () => {
    loaded = true;
    touch();
    if (active && document.fonts) track(document.fonts.ready);
    if (active) paint();
  }, { once: true });
  document.addEventListener('DOMContentLoaded', scan, { once: true });
  begin();
})();
