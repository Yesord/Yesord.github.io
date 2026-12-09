/* Header, search and friend directory refinements. Keeps Aurora's search/router/theme state. */
(function () {
  'use strict';
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = !window.matchMedia || window.matchMedia('(pointer: fine)').matches;
  const APPLY = '/page/friend-apply';
  const sun = '<circle cx="12" cy="12" r="3.7"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>';
  const moon = '<path d="M20.3 13.1A8.5 8.5 0 0 1 10.9 3a8.6 8.6 0 1 0 9.4 10.1Z"/>';
  function icon(paths, cls) { return '<svg class="' + cls + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>'; }
  const whaleIcon = '<svg viewBox="0 0 24 24" class="header-whale-icon" aria-hidden="true"><use href="/static/img/deepseek-outline.svg#deepseek-outline"/></svg>';
  let sourceRect = null;
  let currentPanel = null;
  let panelAnimation = null;
  let themeObserver = null;
  let themeRoot = null;
  let scheduled = false;
  let active = true;
  let friendHero = null;

  function whaleState() {
    const button = document.getElementById('header-whale-toggle');
    if (!button) return;
    const visible = window.WhaleMascot ? !window.WhaleMascot.isHidden() : !document.querySelector('#lusion-whale-root.is-hidden');
    button.setAttribute('aria-pressed', String(visible));
    button.setAttribute('aria-label', visible ? '关闭 DeepSeek 鲸鱼娘' : '开启 DeepSeek 鲸鱼娘');
    button.title = visible ? '关闭鲸鱼娘' : '开启鲸鱼娘';
  }
  function themeState() {
    document.querySelectorAll('[data-dia="light-switch"] .toggler').forEach(button => {
      const dark = !!button.closest('.theme-dark');
      button.setAttribute('aria-checked', String(dark));
      button.setAttribute('aria-label', dark ? '切换为浅色主题' : '切换为深色主题');
      button.title = dark ? '浅色主题' : '深色主题';
    });
  }
  function enhanceHeader() {
    document.querySelectorAll('.header-controls').forEach(controls => {
      controls.querySelectorAll('[data-dia="language"]').forEach(el => (el.closest('.ob-dropdown') || el).remove());
      const search = controls.querySelector('[data-dia="search"]');
      if (search && !search.dataset.studioReady) {
        search.dataset.studioReady = '1';
        search.setAttribute('role', 'button'); search.tabIndex = 0;
        search.setAttribute('aria-label', '搜索文章'); search.setAttribute('aria-haspopup', 'dialog');
        search.title = '搜索 · ⌘ / Ctrl K';
        search.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); search.click(); } });
      }
      const left = controls.querySelector('.left-control');
      if (left && !controls.querySelector('#header-whale-toggle')) {
        const button = document.createElement('button');
        button.id = 'header-whale-toggle'; button.type = 'button'; button.className = 'header-glass-button';
        button.innerHTML = whaleIcon;
        button.addEventListener('click', () => { if (window.WhaleMascot) window.WhaleMascot.toggle(); whaleState(); });
        left.appendChild(button);
        document.documentElement.classList.add('has-header-whale');
        whaleState();
      }
      const toggle = controls.querySelector('[data-dia="light-switch"] .toggler');
      if (toggle && !toggle.dataset.studioReady) {
        toggle.dataset.studioReady = '1'; toggle.tabIndex = 0; toggle.setAttribute('role', 'switch');
        toggle.insertAdjacentHTML('beforeend', icon(sun, 'header-theme-icon header-sun') + icon(moon, 'header-theme-icon header-moon'));
        toggle.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); toggle.click(); } });
      }
    });
    const root = document.querySelector('#App-Wrapper');
    if (root && root !== themeRoot) {
      if (themeObserver) themeObserver.disconnect();
      themeRoot = root;
      themeObserver = new MutationObserver(themeState);
      themeObserver.observe(root, { attributes: true, attributeFilter: ['class'] });
    }
    themeState();
  }

  function searchOrigin(panel) {
    const source = sourceRect || document.querySelector('[data-dia="search"]')?.getBoundingClientRect();
    const box = panel.getBoundingClientRect();
    if (!source) return { x: 0, y: -80 };
    return { x: source.left + source.width / 2 - box.left - box.width / 2, y: source.top + source.height / 2 - box.top - box.height / 2 };
  }
  function animateSearch(panel, closing) {
    if (panelAnimation) panelAnimation.cancel();
    panel.dataset.motion = closing ? 'closing' : 'opening';
    if (reduced || !panel.animate) { panel.dataset.motion = closing ? 'closing' : 'open'; return; }
    const { x, y } = searchOrigin(panel);
    const small = 'translate3d(' + x + 'px,' + y + 'px,0) scale(.07,.13)';
    const full = 'translate3d(0,0,0) scale(1,1)';
    const frames = closing ? [
      { transform: full, opacity: 1 }, { transform: small, opacity: 0 }
    ] : [
      { transform: small, opacity: 0, offset: 0 },
      { transform: 'translate3d(' + (-x * .012) + 'px,' + (-y * .012) + 'px,0) scale(1.022,.977)', opacity: 1, offset: .65 },
      { transform: 'translate3d(0,0,0) scale(.994,1.009)', opacity: 1, offset: .84 },
      { transform: full, opacity: 1, offset: 1 }
    ];
    const animation = panelAnimation = panel.animate(frames, { duration: closing ? 180 : 640, easing: closing ? 'cubic-bezier(.4,0,.8,.4)' : 'cubic-bezier(.16,1,.3,1)', fill: 'both' });
    animation.finished.then(() => {
      if (panelAnimation !== animation || closing) return;
      panel.dataset.motion = 'open'; animation.cancel(); panelAnimation = null;
    }).catch(() => {});
  }
  function closeMotion() {
    const panel = document.querySelector('#search-container');
    if (!panel || panel.dataset.motion === 'closing') return;
    animateSearch(panel, true);
    const modal = panel.closest('#search-modal');
    modal?.classList.add('studio-search-closing');
    setTimeout(() => {
      if (!modal?.isConnected || panel.dataset.motion !== 'closing') return;
      modal.style.pointerEvents = 'none';
      if (document.activeElement && modal.contains(document.activeElement)) document.querySelector('[data-dia="search"]')?.focus();
    }, reduced ? 0 : 185);
  }
  function enhanceSearch() {
    const panel = document.querySelector('#search-container');
    if (!panel) { currentPanel = null; return; }
    if (panel !== currentPanel) {
      currentPanel = panel;
      panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true'); panel.setAttribute('aria-label', '搜索文章');
      panel.classList.add('studio-search');
      const heading = document.createElement('div'); heading.className = 'studio-search-heading';
      heading.innerHTML = '<span>SEARCH <i>✦</i> THE ARCHIVE</span><button type="button" data-search-close aria-label="关闭搜索">ESC <span aria-hidden="true">×</span></button>';
      heading.querySelector('button').addEventListener('click', () => panel.closest('#search-modal')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
      heading.querySelector('button').addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); e.currentTarget.click(); }
      });
      panel.prepend(heading);
      const input = panel.querySelector('#search-input');
      if (input) { input.placeholder = 'Search notes, ideas, experiments…'; input.setAttribute('aria-label', '搜索文章或关键词'); input.autocomplete = 'off'; }
      animateSearch(panel, false);
    }
    panel.querySelectorAll('.search-logo').forEach(el => el.remove());
    panel.querySelectorAll('.search-startscreen p').forEach(el => {
      if (el.textContent === 'No recent searches.') el.textContent = '从一个关键词，发现一些新想法。';
      if (el.textContent === 'No records found.') el.textContent = '暂时没有找到，换个关键词试试。';
    });
  }

  function navigate(event, href) {
    if (event.button > 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const router = document.querySelector('#app')?.__vue_app__?.config.globalProperties.$router;
    if (!router) return;
    event.preventDefault(); event.stopImmediatePropagation(); router.push(href);
  }
  // React Bits Magnet interaction adapted to Aurora's existing Vue-owned anchors.
  function resetFriendButton(button) {
    button.classList.remove('is-magnetic');
    button.style.setProperty('--button-x', '0px');
    button.style.setProperty('--button-y', '0px');
  }
  function enhanceFriendButtons(actions) {
    actions?.querySelectorAll('a').forEach(button => {
      if (button.classList.contains('friend-action')) return;
      button.classList.add('friend-action');
      let bounce = null;
      const press = () => {
        if (reduced || !button.animate) return;
        if (bounce) bounce.cancel();
        bounce = button.animate([{scale:'1'}, {scale:'.94',offset:.28}, {scale:'1.025',offset:.7}, {scale:'1'}], {
          duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)'
        });
      };
      button.addEventListener('pointermove', event => {
        if (reduced || !finePointer || event.pointerType === 'touch') return;
        const rect = button.getBoundingClientRect();
        // Compensate for the previous pull so pointer movement cannot feed back into itself.
        const x = parseFloat(button.style.getPropertyValue('--button-x')) || 0;
        const y = parseFloat(button.style.getPropertyValue('--button-y')) || 0;
        const dx = event.clientX - rect.left + x - rect.width / 2;
        const dy = event.clientY - rect.top + y - rect.height / 2;
        button.classList.add('is-magnetic');
        button.style.setProperty('--button-x', Math.max(-7, Math.min(7, dx * .18)) + 'px');
        button.style.setProperty('--button-y', Math.max(-4, Math.min(4, dy * .18)) + 'px');
        button.style.setProperty('--button-light-x', Math.max(0, Math.min(100, (event.clientX - rect.left) / rect.width * 100)) + '%');
        button.style.setProperty('--button-light-y', Math.max(0, Math.min(100, (event.clientY - rect.top) / rect.height * 100)) + '%');
      }, {passive:true});
      button.addEventListener('pointerleave', () => resetFriendButton(button));
      button.addEventListener('pointercancel', () => { resetFriendButton(button); if (bounce) bounce.cancel(); });
      button.addEventListener('pointerdown', event => { if (event.button === 0) press(); }, {passive:true});
      if (!button.hasAttribute('href')) { button.tabIndex = 0; button.setAttribute('role','button'); }
      button.addEventListener('keydown', event => {
        if (event.repeat || (event.key !== 'Enter' && event.key !== ' ')) return;
        press();
        if (!button.hasAttribute('href') || event.key === ' ') {
          event.preventDefault(); event.stopPropagation(); button.click();
        }
      });
    });
  }
  function enhanceUnlistedPages() {
    const path = location.pathname;
    const label = /^\/archives\/?$/.test(path) ? 'Archives' : (/^\/tags\/?$/.test(path) ? 'Tags' : '');
    if (!label) return;
    const title = document.querySelector('.post-header .post-title');
    if (title && !title.textContent.trim()) title.textContent = label;
    const crumb = document.querySelector('.breadcrumbs li:last-child');
    if (crumb && !crumb.textContent.trim()) crumb.textContent = label;
    if (document.title && !document.title.toLowerCase().includes(label.toLowerCase())) {
      document.title = label + ' | ' + document.title.replace(/^\s*\|\s*/, '');
    }
  }
  function enhanceFriends() {
    const isLinks = /^\/links\/?$/.test(location.pathname);
    document.documentElement.classList.toggle('studio-is-links', isLinks);
    document.querySelectorAll('[data-studio-route]').forEach(a => {
      if (a.dataset.studioReady) return;
      a.dataset.studioReady = '1'; a.addEventListener('click', e => navigate(e, a.pathname));
    });
    const applyPage = document.querySelector('.friend-apply-page');
    if (applyPage) {
      applyPage.querySelectorAll('[data-copy-target], [data-copy-value]').forEach(button => {
        if (button.dataset.studioReady) return;
        button.dataset.studioReady = '1';
        const defaultLabel = button.textContent.trim() || 'COPY ↗';
        button.addEventListener('click', async () => {
          const target = button.dataset.copyTarget ? document.getElementById(button.dataset.copyTarget) : null;
          const text = target ? target.textContent.trim() : (button.dataset.copyValue || '').trim();
          if (!text) return;
          let copied = false;
          try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
              await navigator.clipboard.writeText(text);
              copied = true;
            }
          } catch (_) {}
          if (!copied) {
            try {
              const ta = document.createElement('textarea');
              ta.value = text;
              ta.setAttribute('readonly', '');
              ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0';
              document.body.appendChild(ta);
              ta.select();
              copied = document.execCommand('copy');
              ta.remove();
            } catch (_) {}
          }
          if (copied) {
            button.textContent = '已复制 ✓';
            button.classList.add('is-copied');
          } else {
            if (target) {
              const selection = window.getSelection(); const range = document.createRange(); range.selectNodeContents(target); selection.removeAllRanges(); selection.addRange(range);
            }
            button.textContent = '已选中 · 请复制';
          }
          setTimeout(() => {
            if (button.isConnected) {
              button.textContent = defaultLabel;
              button.classList.remove('is-copied');
            }
          }, 2200);
        });
      });
    }
    enhanceUnlistedPages();
    if (!isLinks) { friendHero = null; return; }
    const wrapper = document.querySelector('.link-group-wrapper');
    const plate = wrapper?.closest('.ob-gradient-plate');
    if (!plate) return;
    friendHero = plate.parentElement;
    if (friendHero.dataset.studioReady) return;
    friendHero.dataset.studioReady = '1'; friendHero.classList.add('friend-hero');
    plate.classList.add('friend-hero-surface');
    const inner = plate.firstElementChild; inner?.classList.add('friend-hero-inner');
    const heading = inner?.querySelector('.top-6'); heading?.classList.add('friend-hero-heading');
    const actions = inner?.querySelector('.right-8'); actions?.classList.add('friend-hero-actions');
    const apply = actions?.querySelectorAll('a')[1];
    if (apply) {
      apply.href = APPLY; apply.dataset.friendApply = '1'; apply.setAttribute('aria-label', '申请友链');
      apply.addEventListener('click', e => {
        if (e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) { e.stopImmediatePropagation(); return; }
        e.preventDefault(); e.stopImmediatePropagation();
        const router = document.querySelector('#app')?.__vue_app__?.config.globalProperties.$router;
        if (router) router.push(APPLY); else location.assign(APPLY);
      }, true);
    }
    enhanceFriendButtons(actions);
  }
  function friendPointer(event) {
    if (!friendHero?.isConnected || reduced || !finePointer) return;
    const r = friendHero.getBoundingClientRect();
    const dx = Math.max(r.left - event.clientX, 0, event.clientX - r.right);
    const dy = Math.max(r.top - event.clientY, 0, event.clientY - r.bottom);
    const strength = Math.max(0, 1 - Math.hypot(dx, dy) / 100);
    friendHero.style.setProperty('--friend-glow', String(strength * .7));
    friendHero.style.setProperty('--friend-x', event.clientX - r.left + 'px');
    friendHero.style.setProperty('--friend-y', event.clientY - r.top + 'px');
    friendHero.style.setProperty('--friend-tilt-x', (-(event.clientY - r.top - r.height / 2) / Math.max(r.height,1) * 1.2 * strength) + 'deg');
    friendHero.style.setProperty('--friend-tilt-y', ((event.clientX - r.left - r.width / 2) / Math.max(r.width,1) * 1.2 * strength) + 'deg');
  }
  function scan() {
    scheduled = false; if (!active || !document.body) return; enhanceHeader(); enhanceSearch(); enhanceFriends();
  }
  function schedule() { if (!scheduled) { scheduled = true; queueMicrotask(scan); } }
  let activeScrollRaf = 0;
  function smoothScrollToTarget(targetId) {
    const target = document.getElementById(targetId) || document.getElementById('comments');
    if (!target) return;
    if (activeScrollRaf) { cancelAnimationFrame(activeScrollRaf); activeScrollRaf = 0; }
    const startY = window.scrollY || window.pageYOffset || 0;
    const targetY = Math.max(0, target.getBoundingClientRect().top + startY - 92);
    if (reduced || typeof window.requestAnimationFrame !== 'function') {
      window.scrollTo(0, targetY);
      return;
    }
    const duration = 950;
    const t0 = performance.now();
    const easeInOutCubic = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const stop = () => {
      if (activeScrollRaf) { cancelAnimationFrame(activeScrollRaf); activeScrollRaf = 0; }
      window.removeEventListener('wheel', stop);
      window.removeEventListener('touchstart', stop);
    };
    window.addEventListener('wheel', stop, { passive: true, once: true });
    window.addEventListener('touchstart', stop, { passive: true, once: true });
    function step(now) {
      const p = Math.min(1, (now - t0) / duration);
      const y = startY + (targetY - startY) * easeInOutCubic(p);
      try { window.scrollTo({ top: y, behavior: 'instant' }); } catch (_) { window.scrollTo(0, y); }
      if (p < 1) {
        activeScrollRaf = window.requestAnimationFrame(step);
      } else {
        activeScrollRaf = 0;
        window.removeEventListener('wheel', stop);
        window.removeEventListener('touchstart', stop);
      }
    }
    activeScrollRaf = window.requestAnimationFrame(step);
  }
  function boot() {
    const observer = new MutationObserver(schedule);
    const observe = () => observer.observe(document.body, {childList:true,subtree:true});
    observe();
    window.addEventListener('pagehide', () => { active = false; observer.disconnect(); if (themeObserver) themeObserver.disconnect(); });
    window.addEventListener('pageshow', () => { active = true; observe(); themeRoot = null; schedule(); });
    window.addEventListener('whale:statechange', whaleState);
    window.addEventListener('pointermove', friendPointer, { passive: true });
    window.addEventListener('blur', () => { if (friendHero) { friendHero.style.setProperty('--friend-glow','0'); friendHero.style.setProperty('--friend-tilt-x','0deg'); friendHero.style.setProperty('--friend-tilt-y','0deg'); friendHero.querySelectorAll('.friend-action').forEach(resetFriendButton); } });
    document.addEventListener('click', e => {
      const target = e.target instanceof Element ? e.target : e.target.parentElement;
      const scrollTrigger = target?.closest('[data-scroll-target]');
      if (scrollTrigger) {
        e.preventDefault();
        smoothScrollToTarget(scrollTrigger.dataset.scrollTarget);
        return;
      }
      const search = target?.closest('[data-dia="search"]');
      if (search) sourceRect = search.getBoundingClientRect();
      if (target?.id === 'search-modal' || target?.closest('.search-hit a')) closeMotion();
    }, true);
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && document.querySelector('#search-modal')) closeMotion();
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault(); e.stopPropagation();
        const modal = document.querySelector('#search-modal');
        if (modal) modal.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
        else document.querySelector('[data-dia="search"]')?.click();
      }
      const panel = document.querySelector('#search-container');
      if (e.key === 'Tab' && panel && panel.dataset.motion !== 'closing') {
        const items = Array.from(panel.querySelectorAll('button,input,a[href],[tabindex="0"]')).filter(el => !el.disabled && el.getClientRects().length);
        if (!items.length) return;
        const first = items[0], last = items[items.length - 1];
        if (e.shiftKey && (document.activeElement === first || !panel.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    }, true);
    scan();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, {once:true}); else boot();
})();
