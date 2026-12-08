/*!
 * DeepSeek Whale-Girl Live2D Mascot (Lusion Dark-Studio Integration)
 * Model Attribution (CC BY-NC-SA 4.0, Non-Commercial):
 *   - Original Character "溟月": 上善无形 (https://space.bilibili.com/4456176)
 *   - DeepSeek Whale-Girl Redesign: ZipZipPipe (https://space.bilibili.com/4168597)
 *   - Live2D Rig & Motions: 氵六青 (https://space.bilibili.com/11272072)
 *   - Web Cubism4 Model Packaging: Andersen216 (dsh-whale-girl-live2d, MIT)
 */
(function () {
  'use strict';

  const BASE = '/static/whale-live2d';
  const STORAGE_KEY = 'yesord_whale_hidden';
  const prefersReduced =
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const ACTIONS = [
    { group: 'splash', line: '（喷水）噗—— 鲸鱼是会喷水的！' },
    { group: 'bubble', line: '吹个泡泡放松一下~' },
    { group: 'selfie', line: '咔嚓！记录今天的科研日常~' },
    { group: 'openLid', line: '头顶的小鲸鱼在打招呼哦！' },
    { group: 'ketchup', line: '休息一会儿，别一直盯着屏幕啦~' },
    { group: 'aidale', line: '哎呀，戳到我啦！' }
  ];

  const GREETINGS = [
    '你好呀，欢迎来到 Yesord 的博客~',
    '拖动背景可以涂抹油画哦！',
    '点我可以触发小动作，顶栏鲸鱼按钮可以随时呼唤我~',
    'El Psy Congroo！今天科研顺利吗？'
  ];

  let app = null;
  let model = null;
  let loaded = false;
  let loading = false;
  let hidden = false;
  let actionIdx = 0;
  let bubbleTimer = null;

  let rootEl = null;
  let stageEl = null;
  let bubbleEl = null;
  let summonBtn = null;

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector('script[src="' + src + '"]');
      if (existing && existing.dataset.loaded === '1') {
        resolve();
        return;
      }
      const s = document.createElement('script');
      s.src = src;
      s.async = false;
      s.onload = () => {
        s.dataset.loaded = '1';
        resolve();
      };
      s.onerror = () => reject(new Error('Failed to load ' + src));
      document.head.appendChild(s);
    });
  }

  function showBubble(text, ms) {
    if (!bubbleEl || hidden) return;
    bubbleEl.textContent = text;
    bubbleEl.classList.add('is-open');
    if (bubbleTimer) clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => {
      if (bubbleEl) bubbleEl.classList.remove('is-open');
    }, ms || 3200);
  }

  function playNextMotion() {
    if (!model) return;
    const act = ACTIONS[actionIdx % ACTIONS.length];
    actionIdx++;
    try {
      // Force priority (3) so click reactions play immediately
      model.motion(act.group, 0, 3);
    } catch (e) {}
    showBubble(act.line, 3200);
  }

  function fitModel() {
    if (!app || !model || !stageEl) return;
    const w = 232;
    const h = 232;
    app.renderer.resize(w, h);

    const im = model.internalModel;
    const baseW = im.width || im.originalWidth || 1000;
    const baseH = im.height || im.originalHeight || 1000;
    // Frame cleanly so head whale, hair ribbons, and desk silhouette are never clipped
    const scale = Math.min((w * 0.98) / baseW, (h * 0.98) / baseH);
    model.scale.set(scale);
    model.anchor.set(0.5, 0.5);
    model.position.set(w * 0.5, h * 0.53);
  }

  async function initLive2D() {
    if (loaded || loading) return;
    loading = true;

    try {
      await loadScript(BASE + '/vendor/live2dcubismcore.min.js');
      await loadScript(BASE + '/vendor/pixi.min.js');
      await loadScript(BASE + '/vendor/cubism4.min.js');

      if (!window.PIXI || !window.PIXI.live2d || !stageEl) {
        loading = false;
        return;
      }

      const PIXI = window.PIXI;
      const { Live2DModel } = PIXI.live2d;
      Live2DModel.registerTicker(PIXI.Ticker);

      app = new PIXI.Application({
        width: 232,
        height: 232,
        backgroundAlpha: 0,
        antialias: true,
        autoDensity: true,
        resolution: Math.min(window.devicePixelRatio || 1, 1.5),
        powerPreference: 'low-power'
      });
      // Cap at 30 FPS so Live2D looks buttery while keeping blog scrolling locked at 60 FPS
      app.ticker.maxFPS = 30;
      stageEl.innerHTML = '';
      stageEl.appendChild(app.view);

      model = await Live2DModel.from(BASE + '/model/c_0120.model3.json', {
        autoInteract: false,
        autoUpdate: true
      });
      app.stage.addChild(model);
      fitModel();

      loaded = true;
      loading = false;

      if (hidden) {
        app.ticker.stop();
      } else {
        setTimeout(() => {
          showBubble(
            GREETINGS[Math.floor(Math.random() * GREETINGS.length)],
            3800
          );
        }, 700);
      }
    } catch (err) {
      loading = false;
      console.warn('[WhaleMascot] Live2D init failed:', err);
    }
  }

  function notifyState() {
    window.dispatchEvent(new CustomEvent('whale:statechange', { detail: { hidden: hidden } }));
  }

  function setHidden(nextHidden, persist) {
    hidden = !!nextHidden;
    if (persist) {
      try {
        localStorage.setItem(STORAGE_KEY, hidden ? '1' : '0');
      } catch (e) {}
    }

    if (rootEl) rootEl.classList.toggle('is-hidden', hidden);
    if (summonBtn) summonBtn.classList.toggle('is-visible', hidden);

    notifyState();
    if (hidden) {
      if (bubbleEl) bubbleEl.classList.remove('is-open');
      if (app && app.ticker) app.ticker.stop();
    } else {
      if (app && app.ticker) app.ticker.start();
      if (!loaded && !loading) {
        initLive2D();
      } else {
        showBubble('我回来啦~', 2200);
      }
    }
  }

  window.WhaleMascot = Object.freeze({
    isHidden: () => hidden,
    toggle: () => setHidden(!hidden, true),
    setHidden: (value) => setHidden(value, true)
  });

  function mountUI() {
    if (document.getElementById('lusion-whale-root')) return;

    // Determine initial hidden state (respect user choice; default collapsed on narrow phones)
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === '1') hidden = true;
      else if (saved === '0') hidden = false;
      else hidden = window.innerWidth < 680 || prefersReduced;
    } catch (e) {
      hidden = window.innerWidth < 680 || prefersReduced;
    }

    rootEl = document.createElement('aside');
    rootEl.id = 'lusion-whale-root';
    rootEl.setAttribute('aria-label', 'DeepSeek 鲸鱼娘看板娘');
    if (hidden) rootEl.classList.add('is-hidden');

    rootEl.innerHTML =
      '<div class="whale-bubble" role="status" aria-live="polite"></div>' +
      '<div class="whale-stage" title="点击互动 · DeepSeek 鲸鱼娘（上善无形 / ZipZipPipe / 氵六青）"></div>' +
      '<div class="whale-controls">' +
        '<button type="button" class="whale-btn whale-act" title="切换动作">✦ 互动</button>' +
        '<button type="button" class="whale-btn whale-hide" title="隐藏看板娘">隐藏 ×</button>' +
      '</div>';

    summonBtn = document.createElement('button');
    summonBtn.id = 'lusion-whale-summon';
    summonBtn.type = 'button';
    summonBtn.title = '显示 DeepSeek 鲸鱼娘看板娘';
    if (hidden) summonBtn.classList.add('is-visible');
    summonBtn.innerHTML =
      '<img src="' + BASE + '/model/icon.png" alt="鲸鱼娘" />' +
      '<span>鲸鱼娘</span>';

    document.body.appendChild(rootEl);
    document.body.appendChild(summonBtn);

    stageEl = rootEl.querySelector('.whale-stage');
    bubbleEl = rootEl.querySelector('.whale-bubble');

    const actBtn = rootEl.querySelector('.whale-act');
    const hideBtn = rootEl.querySelector('.whale-hide');

    if (stageEl) {
      stageEl.addEventListener('click', playNextMotion);
    }
    if (actBtn) {
      actBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        playNextMotion();
      });
    }
    if (hideBtn) {
      hideBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        setHidden(true, true);
      });
    }
    summonBtn.addEventListener('click', () => {
      setHidden(false, true);
    });

    // Gentle mouse gaze tracking (throttled passively, 0 work when hidden)
    let lastFocus = 0;
    window.addEventListener(
      'mousemove',
      (e) => {
        if (hidden || !model || !stageEl || document.hidden) return;
        const now = performance.now();
        if (now - lastFocus < 48) return;
        lastFocus = now;
        const r = stageEl.getBoundingClientRect();
        if (!r.width) return;
        try {
          model.focus(e.clientX - r.left, e.clientY - r.top);
        } catch (err) {}
      },
      { passive: true }
    );

    document.addEventListener('visibilitychange', () => {
      if (!app || !app.ticker) return;
      if (document.hidden || hidden) app.ticker.stop();
      else app.ticker.start();
    });

    notifyState();
    if (!hidden) {
      // The opening gate waits for the visible mascot's model and textures too.
      const ready = initLive2D();
      if (window.SiteLoader) window.SiteLoader.track(ready);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountUI, { once: true });
  } else {
    mountUI();
  }
})();
