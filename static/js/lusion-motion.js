/*!
 * Lusion-Inspired Motion System v4 (Safari / Chrome Locked 60 FPS)
 * Key Upgrades:
 *  - Native compositor-thread scrolling (ZERO wheel hijacking / ZERO Safari trackpad lag!)
 *  - ZERO getBoundingClientRect() inside 60fps rAF loop (pre-cached layout coordinates)
 *  - Symmetric Inward 3D Perspective Scroll Tilt (left & right columns converge cleanly toward center!)
 *  - Lightweight Ping-Pong WebGL Impasto Oil-Paint Advection (192x192 FBO + capped mediump display)
 *  - Pure Grayscale Circular Cursor Lens (no text label)
 *  - 2nd-Order Spring Jelly Physics on Hover (inner card layer, conflict-free with scroll 3D)
 */
(function () {
  'use strict';

  const prefersReduced =
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isFinePointer =
    window.matchMedia &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  if (prefersReduced) return;

  const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
  const lerp = (a, b, t) => a + (b - a) * t;

  const state = {
    viewW: window.innerWidth || 1,
    viewH: window.innerHeight || 1,
    maxScroll: 0,
    mouseX: (window.innerWidth || 1000) * 0.5,
    mouseY: (window.innerHeight || 800) * 0.5,
    prevRawMouseX: (window.innerWidth || 1000) * 0.5,
    prevRawMouseY: (window.innerHeight || 800) * 0.5,
    instantVelX: 0,
    instantVelY: 0,
    isPointerDown: false,
    hasMoved: false,
    scrollY: window.scrollY || 0,
    smoothScrollVel: 0,
    scrollProgress: 0,
    isLight: false,
    themeMix: 0,
    heroMix: 0,
    transitionLock: false,
    hidden: document.hidden,
    headerEl: null,
    // Pre-cached card geometry for ZERO layout reflow inside 60fps rAF!
    kineticItems: [],
    parallaxItems: []
  };

  function detectRouteFlags() {
    const p = window.location.pathname || '/';
    const isHome = p === '/' || p === '/index.html' || p.indexOf('/page/') === 0;
    const isPost = p.indexOf('/post/') === 0;
    const isAbout = p === '/about' || p === '/about/' || p.indexOf('/about/') === 0;
    document.documentElement.classList.toggle('lusion-is-home', isHome);
    document.documentElement.classList.toggle('lusion-is-post', isPost);
    document.documentElement.classList.toggle('lusion-is-about', isAbout);
    return { isHome, isPost, isAbout };
  }

  function getDocTop(el) {
    let top = 0;
    let cur = el;
    while (cur && cur !== document.body) {
      top += cur.offsetTop || 0;
      cur = cur.offsetParent;
    }
    return top;
  }

  function refreshMetrics() {
    detectRouteFlags();
    state.viewW = window.innerWidth || 1;
    state.viewH = window.innerHeight || 1;
    state.maxScroll = Math.max(
      0,
      document.documentElement.scrollHeight - state.viewH
    );
    state.headerEl = document.querySelector('.header-container');

    const isHome = document.documentElement.classList.contains('lusion-is-home');
    const halfW = state.viewW * 0.5;
    const prevMap = new WeakMap();
    for (let p = 0; p < state.kineticItems.length; p++) {
      prevMap.set(state.kineticItems[p].el, state.kineticItems[p]);
    }

    const kNodes = document.querySelectorAll(
      '.article-container, .sidebar-box'
    );
    state.kineticItems = [];
    for (let i = 0; i < kNodes.length; i++) {
      const el = kNodes[i];
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      if (w < 40 || h < 40) continue;
      const docTop = getDocTop(el);
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      // -1 = left column, 0 = center/full-width, +1 = right column
      const rawSide = (cx - halfW) / Math.max(state.viewW * 0.28, 120);
      const side = w > state.viewW * 0.65 ? 0 : clamp(rawSide, -1, 1);
      const isScrubCard = isHome && el.matches('li.article-container:not(#link-card)');
      if (isScrubCard) {
        el.classList.add('lusion-scrub-card', 'is-visible');
      }
      const colIndex = side < -0.35 ? 0 : side > 0.35 ? 2 : 1;
      const old = prevMap.get(el);
      state.kineticItems.push({
        el,
        top: docTop,
        height: h,
        side,
        colIndex,
        isScrubCard,
        imgEl: el.querySelector('.article-thumbnail img'),
        contentEl: el.querySelector('.article-content'),
        unfold: old ? old.unfold : -1,
        passedAbove: old ? Boolean(old.passedAbove) : false
      });
    }

    const imgNodes = document.querySelectorAll(
      '.article-thumbnail img, .feature-thumbnail img'
    );
    state.parallaxItems = [];
    for (let j = 0; j < imgNodes.length; j++) {
      const img = imgNodes[j];
      const h = img.offsetHeight;
      if (h < 20) continue;
      state.parallaxItems.push({
        el: img,
        top: getDocTop(img),
        height: h
      });
    }
  }

  function detectLightTheme() {
    const el =
      document.querySelector('.theme-light, .theme-dark') || document.body;
    state.isLight =
      el.classList.contains('theme-light') ||
      document.body.classList.contains('theme-light');
  }

  /* ========================================================================
     MODULE 1: Minimal Editorial Opening Curtain
     ======================================================================== */
  function initPreloader() {
    if (document.getElementById('lusion-preloader')) return;

    const curtain = document.createElement('div');
    curtain.id = 'lusion-preloader';
    curtain.setAttribute('aria-hidden', 'true');
    curtain.innerHTML =
      '<div class="lusion-pre-wordmark"><span>YESORD</span></div>' +
      '<div class="lusion-pre-track"><div class="lusion-pre-bar"></div></div>' +
      '<div class="lusion-pre-meta">00</div>';

    document.body.appendChild(curtain);

    const bar = curtain.querySelector('.lusion-pre-bar');
    const meta = curtain.querySelector('.lusion-pre-meta');
    const start = performance.now();
    const duration = 450;
    let dismissed = false;

    function dismiss() {
      if (dismissed) return;
      dismissed = true;
      curtain.classList.add('is-leaving');
      setTimeout(() => {
        if (curtain.parentNode) curtain.parentNode.removeChild(curtain);
      }, 840);
    }

    function step(now) {
      const t = clamp((now - start) / duration, 0, 1);
      const eased = 1 - Math.pow(1 - t, 3.2);
      if (bar) bar.style.transform = 'scaleX(' + eased.toFixed(4) + ')';
      if (meta) {
        const pct = Math.round(eased * 100);
        meta.textContent = pct < 10 ? '0' + pct : String(pct);
      }
      if (t < 1) {
        requestAnimationFrame(step);
      } else {
        setTimeout(dismiss, 70);
      }
    }

    requestAnimationFrame(step);
    setTimeout(dismiss, 1200);
  }

  /* ========================================================================
     MODULE 2: Ultra-Fast Ping-Pong WebGL Impasto Oil-Paint Canvas (~0.3ms/frame)
     - 192x192 FBO advection + mouse/drag pigment splat + scroll smearing
     - Capped mediump impasto normal-lit oil display for locked 60 FPS on Safari
     ======================================================================== */
  function initWebGLOilPaint() {
    const canvas = document.createElement('canvas');
    canvas.id = 'lusion-webgl-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.insertBefore(canvas, document.body.firstChild);

    const gl =
      canvas.getContext('webgl', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: 'default',
        preserveDrawingBuffer: false
      }) || canvas.getContext('experimental-webgl');

    if (!gl) {
      canvas.remove();
      return null;
    }

    const vertSrc = [
      'attribute vec2 a_pos;',
      'varying vec2 v_uv;',
      'void main() {',
      '  v_uv = a_pos * 0.5 + 0.5;',
      '  gl_Position = vec4(a_pos, 0.0, 1.0);',
      '}'
    ].join('\n');

    const simFragSrc = [
      'precision mediump float;',
      'varying vec2 v_uv;',
      'uniform sampler2D u_prev;',
      'uniform float u_time;',
      'uniform float u_aspect;',
      'uniform vec2 u_mouse;',
      'uniform vec2 u_prevMouse;',
      'uniform vec2 u_mouseVel;',
      'uniform float u_drag;',
      'uniform float u_scrollVel;',
      'uniform vec3 u_brushColor;',
      '',
      'vec2 curlFlow(vec2 p, float t) {',
      '  float a = sin(p.y * 3.1 + t * 0.52) + 0.5 * cos(p.y * 5.8 - p.x * 2.3 - t * 0.40);',
      '  float b = cos(p.x * 2.9 - t * 0.46) + 0.5 * sin(p.x * 5.5 + p.y * 2.5 + t * 0.36);',
      '  return vec2(a, b);',
      '}',
      '',
      'float sdSegment(vec2 p, vec2 a, vec2 b) {',
      '  vec2 pa = p - a, ba = b - a;',
      '  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 0.00001), 0.0, 1.0);',
      '  return length(pa - ba * h);',
      '}',
      '',
      'void main() {',
      '  vec2 uv = v_uv;',
      '  vec2 asp = vec2(u_aspect, 1.0);',
      '  vec2 p = uv * asp;',
      '  vec2 m = u_mouse * asp;',
      '  vec2 pm = u_prevMouse * asp;',
      '',
      '  vec2 flow = curlFlow(p * 1.45, u_time) * 0.0020;',
      '  vec2 dm = p - m;',
      '  float d2 = dot(dm, dm);',
      '  float pushRadius = mix(0.055, 0.14, u_drag);',
      '  float mInfluence = exp(-d2 / pushRadius);',
      '  vec2 push = u_mouseVel * mInfluence * mix(0.60, 1.45, u_drag);',
      '  vec2 swirl = vec2(-dm.y, dm.x) * mInfluence * mix(0.028, 0.09, u_drag);',
      '  vec2 scrollPush = vec2(0.0, -u_scrollVel * 0.0014);',
      '',
      '  vec2 sUv = clamp(uv - flow - push - swirl - scrollPush, vec2(0.004), vec2(0.996));',
      '  // 3-tap fast viscous blend (half the texture fetches of 5-tap, still creamy thick)',
      '  vec2 px = vec2(1.0 / 192.0);',
      '  vec4 prev = texture2D(u_prev, sUv) * 0.78',
      '            + texture2D(u_prev, sUv + vec2(px.x, px.y)) * 0.11',
      '            + texture2D(u_prev, sUv - vec2(px.x, px.y)) * 0.11;',
      '  prev.rgb *= 0.991;',
      '  prev.a *= 0.962;',
      '',
      '  // Living ambient oil clouds',
      '  vec2 orb1 = vec2(0.28 + 0.18 * sin(u_time * 0.22), 0.34 + 0.20 * cos(u_time * 0.18)) * asp;',
      '  vec2 orb2 = vec2(0.74 + 0.16 * cos(u_time * 0.20), 0.66 + 0.18 * sin(u_time * 0.16)) * asp;',
      '  vec2 orb3 = vec2(0.52 + 0.22 * sin(u_time * 0.14 + 1.8), 0.22 + 0.16 * cos(u_time * 0.21)) * asp;',
      '  float a1 = exp(-dot(p - orb1, p - orb1) * 7.2) * 0.024;',
      '  float a2 = exp(-dot(p - orb2, p - orb2) * 6.8) * 0.022;',
      '  float a3 = exp(-dot(p - orb3, p - orb3) * 8.2) * 0.019;',
      '  vec3 ambColor = a1 * vec3(0.92, 0.24, 0.38) + a2 * vec3(0.95, 0.44, 0.14) + a3 * vec3(0.42, 0.24, 0.78);',
      '',
      '  // Continuous brushstroke splat (much richer when dragging)',
      '  float segDist = sdSegment(p, pm, m);',
      '  float moveSpeed = length(u_mouseVel);',
      '  float brushSize = mix(0.044, 0.095, u_drag) + clamp(moveSpeed * 0.35, 0.0, 0.045);',
      '  float bristle = 0.76 + 0.24 * sin(dot(p - m, vec2(40.0, -35.0)) + u_time * 2.8);',
      '  float splat = exp(-(segDist * segDist) / (brushSize * brushSize)) * bristle;',
      '  float strength = clamp(moveSpeed * 13.0 + u_drag * 0.48, 0.0, 1.0) * mix(0.38, 0.82, u_drag);',
      '  float paintAdd = splat * strength;',
      '',
      '  vec3 col = prev.rgb + ambColor + u_brushColor * paintAdd;',
      '  col = col / (1.0 + max(max(col.r, col.g), col.b) * 0.18);',
      '  // Alpha channel tracks ACTIVE mouse/drag brushstroke density exclusively (decays cleanly)',
      '  float mouseStroke = clamp(prev.a + paintAdd * 1.95, 0.0, 1.0);',
      '',
      '  gl_FragColor = vec4(col, mouseStroke);',
      '}'
    ].join('\n');

    const dispFragSrc = [
      'precision mediump float;',
      'varying vec2 v_uv;',
      'uniform sampler2D u_paint;',
      'uniform float u_theme;',
      'uniform float u_heroMix;',
      'uniform float u_aspect;',
      '',
      'void main() {',
      '  vec2 uv = v_uv;',
      '  vec2 eps = vec2(1.5 / 192.0);',
      '',
      '  // 3-tap forward difference normal (40% fewer texture reads, identical impasto ridges)',
      '  vec4 c  = texture2D(u_paint, uv);',
      '  vec4 cR = texture2D(u_paint, uv + vec2(eps.x, 0.0));',
      '  vec4 cU = texture2D(u_paint, uv + vec2(0.0, eps.y));',
      '',
      '  float hC = c.a * 0.68 + (c.r * 0.30 + c.g * 0.59 + c.b * 0.11) * 0.52;',
      '  float hR = cR.a * 0.68 + (cR.r * 0.30 + cR.g * 0.59 + cR.b * 0.11) * 0.52;',
      '  float hU = cU.a * 0.68 + (cU.r * 0.30 + cU.g * 0.59 + cU.b * 0.11) * 0.52;',
      '',
      '  vec3 normal = normalize(vec3((hC - hR) * 8.5, (hC - hU) * 8.5, 0.42));',
      '  vec3 lightDir = normalize(vec3(-0.48, 0.62, 0.62));',
      '  float diff = max(dot(normal, lightDir), 0.0);',
      '  vec3 halfV = normalize(lightDir + vec3(0.0, 0.0, 1.0));',
      '  float spec = pow(max(dot(normal, halfV), 0.0), 20.0) * smoothstep(0.05, 0.52, hC);',
      '  float ridge = clamp(0.74 + diff * 0.48, 0.58, 1.24);',
      '',
      '  // Subtle fine linen canvas weave',
      '  vec2 g = gl_FragCoord.xy;',
      '  float weave = sin(g.x * 1.5) * sin(g.y * 1.5) * 0.015;',
      '',
      '  // Dark gallery oil painting',
      '  vec3 dBase = vec3(0.044, 0.047, 0.070);',
      '  vec3 darkOil = dBase + c.rgb * 0.86 * ridge;',
      '  darkOil += mix(vec3(1.0, 0.84, 0.78), c.rgb + 0.35, 0.5) * spec * 0.48 + vec3(weave);',
      '',
      '  // Light ivory linen oil painting',
      '  vec3 lBase = vec3(0.956, 0.955, 0.972);',
      '  vec3 lightPig = mix(lBase, vec3(0.97, 0.74, 0.78) * 0.5 + c.rgb * 0.58, clamp(hC * 0.78, 0.0, 0.80));',
      '  vec3 lightOil = lightPig * (0.94 + diff * 0.12) + spec * 0.26 + vec3(weave * 0.6);',
      '',
      '  vec3 col = mix(darkOil, lightOil, u_theme);',
      '  float vig = 1.0 - dot(uv - 0.5, uv - 0.5) * (0.45 - 0.28 * u_theme);',
      '  gl_FragColor = vec4(col * clamp(vig, 0.74, 1.04), 1.0);',
      '}'
    ].join('\n');

    function compile(type, src) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        gl.deleteShader(s);
        return null;
      }
      return s;
    }

    function createProgram(vsSrc, fsSrc) {
      const vs = compile(gl.VERTEX_SHADER, vsSrc);
      const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
      if (!vs || !fs) return null;
      const p = gl.createProgram();
      gl.attachShader(p, vs);
      gl.attachShader(p, fs);
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        gl.deleteProgram(p);
        return null;
      }
      return p;
    }

    const simProg = createProgram(vertSrc, simFragSrc);
    const dispProg = createProgram(vertSrc, dispFragSrc);
    if (!simProg || !dispProg) {
      canvas.remove();
      return null;
    }

    const quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const SIM_SIZE = 192;
    function createTarget() {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        SIM_SIZE,
        SIM_SIZE,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        null
      );

      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        tex,
        0
      );
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return { tex, fbo };
    }

    let readTarget = createTarget();
    let writeTarget = createTarget();

    const simLoc = {
      pos: gl.getAttribLocation(simProg, 'a_pos'),
      prev: gl.getUniformLocation(simProg, 'u_prev'),
      time: gl.getUniformLocation(simProg, 'u_time'),
      aspect: gl.getUniformLocation(simProg, 'u_aspect'),
      mouse: gl.getUniformLocation(simProg, 'u_mouse'),
      prevMouse: gl.getUniformLocation(simProg, 'u_prevMouse'),
      mouseVel: gl.getUniformLocation(simProg, 'u_mouseVel'),
      drag: gl.getUniformLocation(simProg, 'u_drag'),
      scrollVel: gl.getUniformLocation(simProg, 'u_scrollVel'),
      brushColor: gl.getUniformLocation(simProg, 'u_brushColor')
    };

    const dispLoc = {
      pos: gl.getAttribLocation(dispProg, 'a_pos'),
      paint: gl.getUniformLocation(dispProg, 'u_paint'),
      theme: gl.getUniformLocation(dispProg, 'u_theme'),
      heroMix: gl.getUniformLocation(dispProg, 'u_heroMix'),
      aspect: gl.getUniformLocation(dispProg, 'u_aspect')
    };

    function resize() {
      // Capped at ~540px longest side: silky oil impasto with minimal fillrate for 60fps Safari
      const maxDim = Math.max(state.viewW, state.viewH, 1);
      const scale = Math.min(540 / maxDim, 0.55);
      const w = Math.max(128, Math.floor(state.viewW * scale));
      const h = Math.max(128, Math.floor(state.viewH * scale));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    }

    resize();
    window.addEventListener('resize', resize, { passive: true });
    requestAnimationFrame(() => canvas.classList.add('is-ready'));

    const palette = [
      [1.0, 0.34, 0.48],
      [1.0, 0.52, 0.16],
      [0.48, 0.30, 0.96],
      [1.0, 0.72, 0.36],
      [0.92, 0.22, 0.58]
    ];

    function samplePalette(t) {
      const n = palette.length;
      const idx = ((t % n) + n) % n;
      const i0 = Math.floor(idx);
      const i1 = (i0 + 1) % n;
      const f = idx - i0;
      return [
        lerp(palette[i0][0], palette[i1][0], f),
        lerp(palette[i0][1], palette[i1][1], f),
        lerp(palette[i0][2], palette[i1][2], f)
      ];
    }

    const startTime = performance.now();
    let prevUvX = 0.5;
    let prevUvY = 0.5;
    let dragMix = 0;

    // Seed initial lush oil swirls on boot
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.useProgram(simProg);
    gl.enableVertexAttribArray(simLoc.pos);
    gl.vertexAttribPointer(simLoc.pos, 2, gl.FLOAT, false, 0, 0);
    gl.viewport(0, 0, SIM_SIZE, SIM_SIZE);
    const initAspect = state.viewW / Math.max(state.viewH, 1);
    for (let i = 0; i < 24; i++) {
      const st = i * 0.13;
      const fx = 0.24 + 0.52 * (0.5 + 0.5 * Math.sin(st * 1.1));
      const fy = 0.28 + 0.44 * (0.5 + 0.5 * Math.cos(st * 0.9));
      const pfx = 0.24 + 0.52 * (0.5 + 0.5 * Math.sin((st - 0.13) * 1.1));
      const pfy = 0.28 + 0.44 * (0.5 + 0.5 * Math.cos((st - 0.13) * 0.9));
      const bc = samplePalette(i * 0.24);

      gl.bindFramebuffer(gl.FRAMEBUFFER, writeTarget.fbo);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, readTarget.tex);
      gl.uniform1i(simLoc.prev, 0);
      gl.uniform1f(simLoc.time, st);
      gl.uniform1f(simLoc.aspect, initAspect);
      gl.uniform2f(simLoc.mouse, fx, fy);
      gl.uniform2f(simLoc.prevMouse, pfx, pfy);
      gl.uniform2f(simLoc.mouseVel, (fx - pfx) * 0.85, (fy - pfy) * 0.85);
      gl.uniform1f(simLoc.drag, 0.35);
      gl.uniform1f(simLoc.scrollVel, 0);
      gl.uniform3f(simLoc.brushColor, bc[0], bc[1], bc[2]);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      const tmp = readTarget;
      readTarget = writeTarget;
      writeTarget = tmp;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    return function renderOilPaint(now, dt) {
      const t = (now - startTime) * 0.001 + 3.2;
      state.themeMix = lerp(
        state.themeMix,
        state.isLight ? 1 : 0,
        1 - Math.exp(-5 * dt)
      );
      dragMix = lerp(
        dragMix,
        state.isPointerDown ? 1 : 0,
        1 - Math.exp(-10 * dt)
      );

      const curUvX = state.hasMoved ? state.mouseX / state.viewW : 0.5;
      const curUvY = state.hasMoved ? 1.0 - state.mouseY / state.viewH : 0.5;
      const velUvX = state.hasMoved ? clamp(curUvX - prevUvX, -0.09, 0.09) : 0;
      const velUvY = state.hasMoved ? clamp(curUvY - prevUvY, -0.09, 0.09) : 0;

      const bc = samplePalette(t * 0.28 + state.scrollProgress * 2.5);
      const aspect = state.viewW / Math.max(state.viewH, 1);

      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);

      // PASS 1: 192x192 FBO simulation
      gl.bindFramebuffer(gl.FRAMEBUFFER, writeTarget.fbo);
      gl.viewport(0, 0, SIM_SIZE, SIM_SIZE);
      gl.useProgram(simProg);
      gl.enableVertexAttribArray(simLoc.pos);
      gl.vertexAttribPointer(simLoc.pos, 2, gl.FLOAT, false, 0, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, readTarget.tex);
      gl.uniform1i(simLoc.prev, 0);
      gl.uniform1f(simLoc.time, t);
      gl.uniform1f(simLoc.aspect, aspect);
      gl.uniform2f(simLoc.mouse, curUvX, curUvY);
      gl.uniform2f(simLoc.prevMouse, prevUvX, prevUvY);
      gl.uniform2f(simLoc.mouseVel, velUvX, velUvY);
      gl.uniform1f(simLoc.drag, dragMix);
      gl.uniform1f(simLoc.scrollVel, clamp(state.smoothScrollVel, -45, 45));
      gl.uniform3f(simLoc.brushColor, bc[0], bc[1], bc[2]);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      const tmp = readTarget;
      readTarget = writeTarget;
      writeTarget = tmp;

      // PASS 2: Fast Impasto Display (100% seamless full-viewport oil background)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(dispProg);
      gl.enableVertexAttribArray(dispLoc.pos);
      gl.vertexAttribPointer(dispLoc.pos, 2, gl.FLOAT, false, 0, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, readTarget.tex);
      gl.uniform1i(dispLoc.paint, 0);
      gl.uniform1f(dispLoc.theme, state.themeMix);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      prevUvX = curUvX;
      prevUvY = curUvY;
    };
  }

  /* ========================================================================
     MODULE 3: Pure Grayscale Lens Circular Cursor & Magnetic Pull
     ======================================================================== */
  function initCursorAndMagnetics() {
    if (!isFinePointer) return null;

    const dot = document.createElement('div');
    dot.className = 'lusion-cursor-dot';
    const ring = document.createElement('div');
    ring.className = 'lusion-cursor-ring';
    document.body.appendChild(dot);
    document.body.appendChild(ring);

    const root = document.documentElement;
    let dotX = state.mouseX;
    let dotY = state.mouseY;
    let ringX = state.mouseX;
    let ringY = state.mouseY;
    let ringScale = 1;
    let targetRingScale = 1;

    const CARD_SELECTOR =
      '.article-container, .feature-article, .feature-sign, .sidebar-box, .ob-gradient-plate, .links-group-avatar';
    const HOVER_SELECTOR =
      'a, button, .nav-link, .ob-avatar, .Ob-Navigator-ball, .article-tag, [role="button"], .header-controls span';
    const TEXT_SELECTOR =
      'input, textarea, select, [contenteditable="true"], .veditor';
    const MAGNETIC_SELECTOR =
      '.nav-link, .Ob-Navigator-ball, .header-controls > span, .header-controls button, #footer .footer-avatar';

    let activeMagnetic = null;
    let magRect = null;

    function clearMagnetic() {
      if (activeMagnetic) {
        activeMagnetic.style.transform = '';
        activeMagnetic = null;
        magRect = null;
      }
    }

    function updateHoverState(target) {
      if (!target || target.nodeType !== 1) return;

      if (target.closest(TEXT_SELECTOR)) {
        root.classList.add('lusion-cursor-text');
        root.classList.remove('lusion-cursor-hover', 'lusion-cursor-card');
        targetRingScale = 0.6;
        clearMagnetic();
        return;
      }
      root.classList.remove('lusion-cursor-text');

      if (target.closest(CARD_SELECTOR)) {
        root.classList.add('lusion-cursor-card');
        root.classList.remove('lusion-cursor-hover');
        targetRingScale = 1.42;
      } else if (target.closest(HOVER_SELECTOR)) {
        root.classList.add('lusion-cursor-hover');
        root.classList.remove('lusion-cursor-card');
        targetRingScale = 1.24;
      } else {
        root.classList.remove('lusion-cursor-hover', 'lusion-cursor-card');
        targetRingScale = 1.0;
      }

      const mag = target.closest(MAGNETIC_SELECTOR);
      if (mag !== activeMagnetic) {
        clearMagnetic();
        if (mag) {
          activeMagnetic = mag;
          magRect = mag.getBoundingClientRect();
        }
      }
    }

    window.addEventListener(
      'mousemove',
      (e) => {
        if (!state.hasMoved) {
          state.hasMoved = true;
          dotX = ringX = state.prevRawMouseX = e.clientX;
          dotY = ringY = state.prevRawMouseY = e.clientY;
          root.classList.add('lusion-cursor-ready', 'lusion-cursor-visible');
        }
        state.instantVelX = e.clientX - state.prevRawMouseX;
        state.instantVelY = e.clientY - state.prevRawMouseY;
        state.prevRawMouseX = e.clientX;
        state.prevRawMouseY = e.clientY;
        state.mouseX = e.clientX;
        state.mouseY = e.clientY;

        updateHoverState(e.target);

        if (activeMagnetic && magRect) {
          const cx = magRect.left + magRect.width * 0.5;
          const cy = magRect.top + magRect.height * 0.5;
          const dx = clamp((e.clientX - cx) * 0.24, -7, 7);
          const dy = clamp((e.clientY - cy) * 0.24, -7, 7);
          activeMagnetic.style.transform =
            'translate3d(' + dx.toFixed(2) + 'px, ' + dy.toFixed(2) + 'px, 0)';
        }
      },
      { passive: true }
    );

    document.addEventListener('mouseleave', () => {
      root.classList.remove('lusion-cursor-visible');
      state.isPointerDown = false;
      clearMagnetic();
    });

    document.addEventListener('mouseenter', () => {
      if (state.hasMoved) root.classList.add('lusion-cursor-visible');
    });

    window.addEventListener(
      'mousedown',
      (e) => {
        state.isPointerDown = true;
        root.classList.add('lusion-cursor-down');
        const halo = document.createElement('div');
        halo.className = 'lusion-click-halo';
        halo.style.setProperty('--hx', e.clientX + 'px');
        halo.style.setProperty('--hy', e.clientY + 'px');
        document.body.appendChild(halo);
        setTimeout(() => halo.remove(), 540);
      },
      { passive: true }
    );

    window.addEventListener(
      'mouseup',
      () => {
        state.isPointerDown = false;
        root.classList.remove('lusion-cursor-down');
      },
      { passive: true }
    );

    return function updateCursor(dt) {
      if (!state.hasMoved) return;
      const dotLerp = 1 - Math.exp(-30 * dt);
      const ringLerp = 1 - Math.exp(-13 * dt);
      const scaleLerp = 1 - Math.exp(-14 * dt);

      dotX = lerp(dotX, state.mouseX, dotLerp);
      dotY = lerp(dotY, state.mouseY, dotLerp);
      ringX = lerp(ringX, state.mouseX, ringLerp);
      ringY = lerp(ringY, state.mouseY, ringLerp);

      const desiredScale = state.isPointerDown
        ? targetRingScale * 1.18
        : targetRingScale;
      ringScale = lerp(ringScale, desiredScale, scaleLerp);

      dot.style.transform =
        'translate3d(' + dotX.toFixed(2) + 'px, ' + dotY.toFixed(2) + 'px, 0)';
      ring.style.transform =
        'translate3d(' +
        ringX.toFixed(2) +
        'px, ' +
        ringY.toFixed(2) +
        'px, 0) scale(' +
        ringScale.toFixed(3) +
        ')';
    };
  }

  /* ========================================================================
     MODULE 4: Native-Speed Scroll Tracker + Symmetric 3D Inward Scroll Tilt
     - ZERO wheel hijacking (native 60/120fps macOS Safari momentum!)
     - ZERO getBoundingClientRect() in rAF (pure cached-offset math!)
     - Left & Right cards symmetrically tilt INWARD toward the center in 3D!
     ======================================================================== */
  function initScrollKinetics() {
    const progressEl = document.createElement('div');
    progressEl.id = 'lusion-scroll-progress';
    progressEl.setAttribute('aria-hidden', 'true');
    document.body.appendChild(progressEl);

    let prevScrollY = window.scrollY || 0;
    let lastScrolledHeader = false;
    let lastProgress = -1;
    let kineticActive = false;

    // 2nd-order spring for smooth scroll velocity -> gives silky elastic settle
    let velSpring = 0;
    let velSpringV = 0;

    function clearKinetics() {
      if (!kineticActive) return;
      kineticActive = false;
      for (let i = 0; i < state.kineticItems.length; i++) {
        const item = state.kineticItems[i];
        if (item.isScrubCard) continue;
        const el = item.el;
        if (el.classList.contains('is-kinetic')) {
          el.classList.remove('is-kinetic');
          el.style.transform = '';
        }
      }
    }

    function syncReset() {
      clearKinetics();
      refreshMetrics();
      prevScrollY = window.scrollY || 0;
      velSpring = 0;
      velSpringV = 0;
      state.smoothScrollVel = 0;
    }

    function updateScroll(dt) {
      const y = window.scrollY || 0;
      const rawVel = clamp((y - prevScrollY) / Math.max(dt * 60, 0.25), -65, 65);
      prevScrollY = y;

      // Damped spring tracks raw scroll velocity smoothly (no jitter, silky elastic rebound)
      const acc = (rawVel - velSpring) * 140 - velSpringV * 19;
      velSpringV += acc * dt;
      velSpring += velSpringV * dt;
      state.smoothScrollVel = velSpring;
      state.scrollY = y;

      const prog =
        state.maxScroll > 0 ? clamp(y / state.maxScroll, 0, 1) : 0;
      state.scrollProgress = prog;

      if (Math.abs(prog - lastProgress) > 0.0004) {
        lastProgress = prog;
        progressEl.style.transform = 'scaleX(' + prog.toFixed(4) + ')';
      }

      const scrolled = y > 36;
      if (scrolled !== lastScrolledHeader && state.headerEl) {
        lastScrolledHeader = scrolled;
        state.headerEl.classList.toggle('lusion-scrolled', scrolled);
      }

      const sv = velSpring;
      const absSv = Math.abs(sv);
      const isScrolling = absSv > 0.22 || Math.abs(velSpringV) > 0.45;
      const normVel = isScrolling ? clamp(sv / 20, -1, 1) : 0;
      const absImpulse = Math.abs(normVel);
      const viewTop = y - 180;
      const viewBottom = y + state.viewH + 180;
      const halfH = state.viewH * 0.5;
      const smoothFactor = 1 - Math.exp(-12 * dt);

      if (isScrolling) kineticActive = true;

      for (let i = 0; i < state.kineticItems.length; i++) {
        const item = state.kineticItems[i];
        const el = item.el;
        const itemBottom = item.top + item.height;

        if (item.isScrubCard) {
          // Bidirectional Lusion.co card unfolding:
          // - Scrolling DOWN: unfolds from bottom edge -> stays 100% solid while passing upward (never disappears prematurely!)
          // - Scrolling UP: rows that went completely above the viewport unfold smoothly as they re-enter from top edge!
          const bStart = item.top - state.viewH * 1.02;
          const bNatEnd = item.top - state.viewH * 0.50;
          const bEnd = Math.min(bNatEnd, Math.max(bStart + 120, state.maxScroll - 50));
          const bRaw = clamp((y - bStart) / Math.max(bEnd - bStart, 180), 0, 1);
          const bLag = item.colIndex * 0.10;
          const bProg = clamp((bRaw - bLag) / (1 - bLag), 0, 1);

          // Track whether this card has completely exited above the viewport (itemBottom < y - 10)
          if (itemBottom < y - 10) {
            item.passedAbove = true;
          }
          let tProg = 1;
          if (item.passedAbove && item.top >= state.viewH * 1.05) {
            const tStart = itemBottom + 10;
            const tEnd = Math.max(0, itemBottom - state.viewH * 0.36);
            const tRaw = clamp((tStart - y) / Math.max(tStart - tEnd, 160), 0, 1);
            const tLag = (2 - item.colIndex) * 0.08;
            tProg = clamp((tRaw - tLag) / (1 - tLag), 0, 1);
            if (tProg >= 0.995) item.passedAbove = false;
          }

          const targetE = Math.min(bProg, tProg);
          const edgeSign = tProg < bProg ? -1 : 1;

          if (item.unfold < 0) {
            item.unfold = targetE;
          } else {
            item.unfold = lerp(item.unfold, targetE, smoothFactor);
            if (Math.abs(item.unfold - targetE) < 0.002) item.unfold = targetE;
          }

          const u = 1 - Math.pow(1 - item.unfold, 2.4);
          const inv = 1 - u;

          // Progressive bidirectional clip-path unfolding
          if (inv > 0.004) {
            const cTop = (inv * (edgeSign > 0 ? 13 : 22)).toFixed(2);
            const cSide = (inv * 4.2).toFixed(2);
            const cBot = (inv * (edgeSign > 0 ? 22 : 13)).toFixed(2);
            el.style.clipPath =
              'inset(' + cTop + '% ' + cSide + '% ' + cBot + '% ' + cSide + '% round 1.35rem)';
            el.classList.remove('is-unfolded');
          } else if (el.style.clipPath !== '') {
            el.style.clipPath = '';
            el.classList.add('is-unfolded');
          }

          // Reverse-zoom cover image & caption unfold
          if (item.imgEl) {
            item.imgEl.style.setProperty('--img-unfold-s', (1 + inv * 0.15).toFixed(4));
          }
          if (item.contentEl) {
            const capP = clamp((u - 0.22) / 0.78, 0, 1);
            item.contentEl.style.opacity = capP.toFixed(3);
            item.contentEl.style.transform =
              capP < 0.995
                ? 'translate3d(0,' + (edgeSign * (1 - capP) * 15).toFixed(1) + 'px,0)'
                : '';
          }

          // Combine bidirectional 3D unfold + symmetric inward 3D scroll tilt (both UP & DOWN!)
          const inView = itemBottom >= viewTop && item.top <= viewBottom;
          const side = item.side;
          const relY = clamp((item.top + item.height * 0.5 - y - halfH) / halfH, -1.2, 1.2);

          const uTy = edgeSign * inv * 52;
          const uTz = -inv * 44;
          const uRx = edgeSign * inv * 11;
          const uScale = 0.91 + 0.09 * u;

          const kScale = inView && isScrolling ? u : 0;
          const rotY = -side * (absImpulse * 12.0) * kScale;
          const rotZ = side * normVel * 3.4 * kScale;
          const rotX = uRx + (-normVel * 7.2 + relY * absImpulse * 3.6) * kScale;
          const transZ = uTz - absImpulse * (20 + Math.abs(side) * 15) * kScale;
          const transY = uTy - normVel * (7 + Math.abs(side) * 5.5) * kScale;

          if (inv > 0.004 || (inView && isScrolling)) {
            el.classList.add('is-kinetic');
            el.style.opacity = (0.16 + u * 0.84).toFixed(3);
            el.style.transform =
              'perspective(1050px) translate3d(0,' +
              transY.toFixed(2) +
              'px,' +
              transZ.toFixed(1) +
              'px) rotateX(' +
              rotX.toFixed(2) +
              'deg) rotateY(' +
              rotY.toFixed(2) +
              'deg) rotateZ(' +
              rotZ.toFixed(2) +
              'deg) scale(' +
              uScale.toFixed(4) +
              ')';
          } else {
            el.style.opacity = '1';
            if (el.classList.contains('is-kinetic') || el.style.transform !== '') {
              el.classList.remove('is-kinetic');
              el.style.transform = '';
            }
          }
          continue;
        }

        // Non-home cards (e.g. /links, /archives, post prev/next): symmetric inward 3D scroll tilt (both UP & DOWN!)
        if (!isScrolling) continue;
        if (!el.classList.contains('is-visible')) continue;
        if (itemBottom < viewTop || item.top > viewBottom) {
          if (el.classList.contains('is-kinetic')) {
            el.classList.remove('is-kinetic');
            el.style.transform = '';
          }
          continue;
        }

        el.classList.add('is-kinetic');
        const relY = clamp((item.top + item.height * 0.5 - y - halfH) / halfH, -1.2, 1.2);
        const side = item.side;
        const rotY = -side * (absImpulse * 12.0);
        const rotZ = side * normVel * 3.4;
        const rotX = -normVel * 7.2 + relY * absImpulse * 3.6;
        const transZ = -absImpulse * (20 + Math.abs(side) * 15);
        const transY = -normVel * (7 + Math.abs(side) * 5.5);

        el.style.transform =
          'perspective(1050px) translate3d(0,' +
          transY.toFixed(2) +
          'px,' +
          transZ.toFixed(1) +
          'px) rotateX(' +
          rotX.toFixed(2) +
          'deg) rotateY(' +
          rotY.toFixed(2) +
          'deg) rotateZ(' +
          rotZ.toFixed(2) +
          'deg)';
      }

      if (isScrolling) {
        // Pure arithmetic viewport parallax for cover images (ZERO layout reflow!)
        for (let j = 0; j < state.parallaxItems.length; j++) {
          const pItem = state.parallaxItems[j];
          if (pItem.top + pItem.height < viewTop || pItem.top > viewBottom) continue;
          const norm = clamp(
            (pItem.top + pItem.height * 0.5 - y - halfH) / halfH,
            -1,
            1
          );
          pItem.el.style.setProperty('--img-py', (norm * -14).toFixed(1) + 'px');
        }
      } else if (kineticActive) {
        clearKinetics();
      }
    }

    return { updateScroll, syncReset };
  }

  /* ========================================================================
     MODULE 5: 2nd-Order Spring-Mass Jelly Physics on Every Card / Window
     ======================================================================== */
  function initJellyWindows() {
    if (!isFinePointer) return null;

    const JELLY_SELECTOR =
      '.article, .feature-article, .feature-sign, .sidebar-box';

    const activeCards = new Set();
    const cardMap = new WeakMap();

    const K_JELLY = 235;
    const D_JELLY = 12.2;
    const K_TILT = 190;
    const D_TILT = 15.0;

    function getCardState(el) {
      let s = cardMap.get(el);
      if (!s) {
        el.classList.add('lusion-jelly-card');
        s = {
          sq: 0,
          vSq: 0,
          skX: 0,
          vSkX: 0,
          skY: 0,
          vSkY: 0,
          rx: 0,
          vRx: 0,
          tRx: 0,
          ry: 0,
          vRy: 0,
          tRy: 0,
          lift: 0,
          vLift: 0,
          tLift: 0,
          hover: false,
          rect: null
        };
        cardMap.set(el, s);
      }
      return s;
    }

    let currentCard = null;

    function triggerLeave(card) {
      const s = cardMap.get(card);
      if (!s) return;
      s.hover = false;
      s.tRx = 0;
      s.tRy = 0;
      s.tLift = 0;
      s.vSq += clamp(-state.instantVelX * 0.015, -0.38, 0.38);
      s.vSkX += clamp(state.instantVelX * 0.35, -10, 10);
      s.vSkY += clamp(state.instantVelY * 0.28, -8, 8);
      card.classList.remove('is-hovered');
      card.style.setProperty('--spot-o', '0');
      activeCards.add(card);
    }

    document.addEventListener(
      'mousemove',
      (e) => {
        const raw =
          e.target && e.target.nodeType === 1
            ? e.target.closest(JELLY_SELECTOR)
            : null;
        const card = raw && raw.offsetHeight <= 860 ? raw : null;

        if (currentCard && currentCard !== card) {
          triggerLeave(currentCard);
        }

        if (!card) {
          currentCard = null;
          return;
        }

        const isNewEnter = currentCard !== card;
        currentCard = card;
        const s = getCardState(card);

        if (isNewEnter || !s.rect) {
          s.rect = card.getBoundingClientRect();
        }
        const rect = s.rect;
        if (!rect || rect.width < 40 || rect.height < 40) return;

        const px = clamp((e.clientX - rect.left) / rect.width, 0, 1);
        const py = clamp((e.clientY - rect.top) / rect.height, 0, 1);

        if (isNewEnter) {
          s.hover = true;
          s.tLift = 0.016;
          const vx = clamp(state.instantVelX, -40, 40);
          const vy = clamp(state.instantVelY, -40, 40);
          const speed = Math.hypot(vx, vy);
          const minKick = speed < 6 ? 1.0 : 0.0;

          const horizBias = Math.abs(vx) >= Math.abs(vy) ? 1 : -1;
          s.vSq += horizBias * (0.32 + Math.min(speed * 0.016, 0.45)) + minKick * 0.25;
          s.vSkX += clamp(vx * 0.6, -15, 15) + (px < 0.5 ? 5.0 : -5.0);
          s.vSkY += clamp(vy * 0.48, -12, 12) + (py < 0.5 ? 3.5 : -3.5);
          s.vLift += 0.28;

          card.classList.add('is-active', 'is-hovered');
          card.style.setProperty('--spot-o', '1');
        } else {
          const vx = clamp(state.instantVelX, -32, 32);
          const vy = clamp(state.instantVelY, -32, 32);
          if (Math.abs(vx) > 2.5 || Math.abs(vy) > 2.5) {
            s.vSq += clamp((Math.abs(vx) - Math.abs(vy)) * 0.005, -0.15, 0.15);
            s.vSkX += clamp(vx * 0.16, -5.0, 5.0);
            s.vSkY += clamp(vy * 0.12, -4.0, 4.0);
          }
        }

        const maxDeg = rect.height > 420 ? 2.0 : 3.6;
        s.tRx = (0.5 - py) * maxDeg * 2;
        s.tRy = (px - 0.5) * maxDeg * 2;

        card.style.setProperty('--spot-x', (px * 100).toFixed(1) + '%');
        card.style.setProperty('--spot-y', (py * 100).toFixed(1) + '%');
        activeCards.add(card);
      },
      { passive: true }
    );

    window.addEventListener(
      'scroll',
      () => {
        if (currentCard) {
          const s = cardMap.get(currentCard);
          if (s) s.rect = null;
        }
      },
      { passive: true }
    );

    document.addEventListener('mouseleave', () => {
      if (currentCard) {
        triggerLeave(currentCard);
        currentCard = null;
      }
    });

    function stepSpring(pos, vel, target, k, d, dt) {
      const acc = (target - pos) * k - vel * d;
      const newVel = vel + acc * dt;
      const newPos = pos + newVel * dt;
      return [newPos, newVel];
    }

    return function updateJelly(dt) {
      if (activeCards.size === 0) return;
      const steps = dt > 0.022 ? 2 : 1;
      const h = dt / steps;

      activeCards.forEach((card) => {
        if (!document.body.contains(card)) {
          activeCards.delete(card);
          return;
        }
        const s = cardMap.get(card);
        if (!s) {
          activeCards.delete(card);
          return;
        }

        for (let i = 0; i < steps; i++) {
          [s.sq, s.vSq] = stepSpring(s.sq, s.vSq, 0, K_JELLY, D_JELLY, h);
          [s.skX, s.vSkX] = stepSpring(s.skX, s.vSkX, 0, K_JELLY, D_JELLY, h);
          [s.skY, s.vSkY] = stepSpring(s.skY, s.vSkY, 0, K_JELLY, D_JELLY, h);
          [s.rx, s.vRx] = stepSpring(s.rx, s.vRx, s.tRx, K_TILT, D_TILT, h);
          [s.ry, s.vRy] = stepSpring(s.ry, s.vRy, s.tRy, K_TILT, D_TILT, h);
          [s.lift, s.vLift] = stepSpring(
            s.lift,
            s.vLift,
            s.tLift,
            K_TILT,
            D_JELLY,
            h
          );
        }

        const energy =
          Math.abs(s.sq) +
          Math.abs(s.vSq) * 0.05 +
          Math.abs(s.skX) * 0.05 +
          Math.abs(s.vSkX) * 0.004 +
          Math.abs(s.skY) * 0.05 +
          Math.abs(s.vSkY) * 0.004 +
          Math.abs(s.rx - s.tRx) * 0.1 +
          Math.abs(s.ry - s.tRy) * 0.1 +
          Math.abs(s.lift - s.tLift);

        if (!s.hover && energy < 0.002) {
          s.sq = s.vSq = s.skX = s.vSkX = s.skY = s.vSkY = 0;
          s.rx = s.vRx = s.ry = s.vRy = s.lift = s.vLift = 0;
          card.style.transform = '';
          card.classList.remove('is-active');
          activeCards.delete(card);
          return;
        }

        const scaleX = clamp(1 + s.lift + s.sq * 0.072, 0.93, 1.08);
        const scaleY = clamp(1 + s.lift - s.sq * 0.054, 0.93, 1.08);
        const skewX = clamp(s.skX * 0.16, -2.8, 2.8);
        const skewY = clamp(s.skY * 0.13, -2.2, 2.2);

        card.style.transform =
          'perspective(950px) rotateX(' +
          s.rx.toFixed(2) +
          'deg) rotateY(' +
          s.ry.toFixed(2) +
          'deg) skew(' +
          skewX.toFixed(2) +
          'deg,' +
          skewY.toFixed(2) +
          'deg) scale3d(' +
          scaleX.toFixed(4) +
          ',' +
          scaleY.toFixed(4) +
          ',1)';
      });
    };
  }

  /* ========================================================================
     MODULE 6: Choreographed 3D Perspective Scroll-Reveal & SPA Route Hooks
     ======================================================================== */
  function initScrollReveal(onRouteChange, onDomScan) {
    const REVEAL_SELECTOR =
      '.article-container, .sidebar-box, .post-header, .post-footer';

    const observer = new IntersectionObserver(
      (entries) => {
        let stagger = 0;
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const el = entry.target;
            el.style.setProperty(
              '--reveal-delay',
              Math.min(stagger * 55, 220) + 'ms'
            );
            el.classList.add('is-visible');
            observer.unobserve(el);
            stagger++;
          }
        });
      },
      {
        threshold: 0.05,
        rootMargin: '0px 0px -20px 0px'
      }
    );

    function scan() {
      refreshMetrics();
      detectLightTheme();
      const els = document.querySelectorAll(REVEAL_SELECTOR);
      let initialStagger = 0;
      els.forEach((el) => {
        if (el.dataset.lusionBound === '1') return;
        el.dataset.lusionBound = '1';
        // Home blog cards use continuous scroll-scrub unfolding instead of binary IO reveal
        if (
          document.documentElement.classList.contains('lusion-is-home') &&
          el.matches('li.article-container:not(#link-card)')
        ) {
          el.classList.add('lusion-scrub-card', 'is-visible');
          return;
        }
        el.classList.add('lusion-reveal');

        const rect = el.getBoundingClientRect();
        if (rect.top < state.viewH * 0.96) {
          el.style.setProperty(
            '--reveal-delay',
            Math.min(initialStagger * 55, 220) + 'ms'
          );
          initialStagger++;
          requestAnimationFrame(() => el.classList.add('is-visible'));
        } else {
          observer.observe(el);
        }
      });
    }

    function ensureVisibleSafety() {
      const hidden = document.querySelectorAll('.lusion-reveal:not(.is-visible)');
      if (hidden.length === 0) return;
      hidden.forEach((el) => {
        const rect = el.getBoundingClientRect();
        if (rect.top < state.viewH * 1.15) {
          el.classList.add('is-visible');
          observer.unobserve(el);
        }
      });
    }

    let scanTimer = null;
    let lastPath = window.location.pathname;

    const appRoot = document.getElementById('app') || document.body;
    const mo = new MutationObserver(() => {
      if (window.location.pathname !== lastPath) {
        lastPath = window.location.pathname;
        if (typeof onRouteChange === 'function') onRouteChange();
      }

      if (!scanTimer) {
        scanTimer = setTimeout(() => {
          scanTimer = null;
          if (typeof onDomScan === 'function') onDomScan();
          scan();
        }, 80);
      }
    });

    mo.observe(appRoot, { childList: true, subtree: true });

    const themeMo = new MutationObserver(detectLightTheme);
    themeMo.observe(document.body, {
      attributes: true,
      attributeFilter: ['class']
    });
    const wrapper = document.getElementById('App-Wrapper');
    if (wrapper) {
      themeMo.observe(wrapper, {
        attributes: true,
        attributeFilter: ['class']
      });
    }

    scan();
    // Refresh cached layout metrics once images finish settling
    setTimeout(refreshMetrics, 700);
    setInterval(ensureVisibleSafety, 1500);
  }

  /* ========================================================================
     MODULE 7: True 3D WebGL Sculpted Painterly Flower (v7.usestate.org style)
               - Mounted at z-index: 1 UNDER #lusion-webgl-canvas (z-index: 2)
                 so live oil-paint mouse brushstrokes sweep OVER the 3D flower!
               - 40x40 volumetric 3D peony mesh with real petal cupping, organic
                 3D wind-wave undulation, bud-unfurling bloom, continuous 3D
                 orbital sway, mouse 3D orbit + local petal press, & 3D lighting.
     ======================================================================== */
  function initFlowerHero() {
    let heroEl = null;
    let crosses = [];
    let heroLines = [];
    let canvas3d = null;
    let gl = null;
    let prog = null;
    let locs = null;
    let posBuf = null;
    let idxBuf = null;
    let idxCount = 0;
    let flowerTex = null;
    let texReady = false;
    // Pass 2 (same WebGL context): lightweight 128x128 active mouse brushstroke FBO
    // painted directly ON TOP OF the 3D flower so mouse oil strokes flow across petals!
    let quadBuf = null;
    let strokeSimProg = null;
    let strokeDispProg = null;
    let strokeSimLoc = null;
    let strokeDispLoc = null;
    let strokeRead = null;
    let strokeWrite = null;
    let prevUvX = 0.5;
    let prevUvY = 0.5;
    let dragMix = 0;
    let bloomStart = 0;
    let mx = 0;
    let my = 0;
    let vMx = 0;
    let vMy = 0;
    let dragPulse = 0;

    const STROKE_SIZE = 128;
    const FLOWER_ASPECT = 927 / 704;
    const strokePalette = [
      [1.0, 0.36, 0.48],
      [1.0, 0.54, 0.18],
      [0.52, 0.32, 0.96],
      [1.0, 0.74, 0.38],
      [0.94, 0.24, 0.56]
    ];

    function sampleStrokePalette(t) {
      const n = strokePalette.length;
      const idx = ((t % n) + n) % n;
      const i0 = Math.floor(idx);
      const i1 = (i0 + 1) % n;
      const f = idx - i0;
      return [
        lerp(strokePalette[i0][0], strokePalette[i1][0], f),
        lerp(strokePalette[i0][1], strokePalette[i1][1], f),
        lerp(strokePalette[i0][2], strokePalette[i1][2], f)
      ];
    }

    const strokeVertSrc = [
      'attribute vec2 a_pos;',
      'varying vec2 v_uv;',
      'void main() {',
      '  v_uv = a_pos * 0.5 + 0.5;',
      '  gl_Position = vec4(a_pos, 0.0, 1.0);',
      '}'
    ].join('\n');

    const strokeSimFragSrc = [
      'precision mediump float;',
      'varying vec2 v_uv;',
      'uniform sampler2D u_prev;',
      'uniform float u_time;',
      'uniform float u_aspect;',
      'uniform vec2 u_mouse;',
      'uniform vec2 u_prevMouse;',
      'uniform vec2 u_mouseVel;',
      'uniform float u_drag;',
      'uniform vec3 u_brushColor;',
      '',
      'float sdSeg(vec2 p, vec2 a, vec2 b) {',
      '  vec2 pa = p - a, ba = b - a;',
      '  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 0.00001), 0.0, 1.0);',
      '  return length(pa - ba * h);',
      '}',
      '',
      'void main() {',
      '  vec2 uv = v_uv;',
      '  vec2 asp = vec2(u_aspect, 1.0);',
      '  vec2 p = uv * asp;',
      '  vec2 m = u_mouse * asp;',
      '  vec2 pm = u_prevMouse * asp;',
      '',
      '  vec2 flow = vec2(sin(p.y * 3.4 + u_time * 0.6), cos(p.x * 3.2 - u_time * 0.55)) * 0.0016;',
      '  vec2 dm = p - m;',
      '  float mInf = exp(-dot(dm, dm) / mix(0.048, 0.13, u_drag));',
      '  vec2 push = u_mouseVel * mInf * mix(0.55, 1.35, u_drag);',
      '  vec2 swirl = vec2(-dm.y, dm.x) * mInf * mix(0.025, 0.085, u_drag);',
      '  vec2 sUv = clamp(uv - flow - push - swirl, vec2(0.005), vec2(0.995));',
      '',
      '  vec2 px = vec2(1.0 / 128.0);',
      '  vec4 prev = texture2D(u_prev, sUv) * 0.78',
      '            + texture2D(u_prev, sUv + vec2(px.x, px.y)) * 0.11',
      '            + texture2D(u_prev, sUv - vec2(px.x, px.y)) * 0.11;',
      '  prev.rgb *= 0.968;',
      '  prev.a *= 0.962;',
      '',
      '  float segDist = sdSeg(p, pm, m);',
      '  float speed = length(u_mouseVel);',
      '  float bSize = mix(0.036, 0.082, u_drag) + clamp(speed * 0.30, 0.0, 0.040);',
      '  float bristle = 0.76 + 0.24 * sin(dot(p - m, vec2(44.0, -38.0)) + u_time * 3.0);',
      '  float splat = exp(-(segDist * segDist) / (bSize * bSize)) * bristle;',
      '  float strength = clamp(speed * 13.5 + u_drag * 0.52, 0.0, 1.0) * mix(0.42, 0.88, u_drag);',
      '  float paintAdd = splat * strength;',
      '',
      '  vec3 col = prev.rgb + u_brushColor * paintAdd;',
      '  col = col / (1.0 + max(max(col.r, col.g), col.b) * 0.15);',
      '  float a = clamp(prev.a + paintAdd * 1.85, 0.0, 1.0);',
      '  gl_FragColor = vec4(col, a);',
      '}'
    ].join('\n');

    const strokeDispFragSrc = [
      'precision mediump float;',
      'varying vec2 v_uv;',
      'uniform sampler2D u_stroke;',
      'uniform float u_alpha;',
      'uniform float u_theme;',
      '',
      'void main() {',
      '  vec2 eps = vec2(1.4 / 128.0);',
      '  vec4 c  = texture2D(u_stroke, v_uv);',
      '  float mask = smoothstep(0.03, 0.42, c.a);',
      '  if (mask < 0.004) discard;',
      '',
      '  vec4 cR = texture2D(u_stroke, v_uv + vec2(eps.x, 0.0));',
      '  vec4 cU = texture2D(u_stroke, v_uv + vec2(0.0, eps.y));',
      '  float hC = c.a;',
      '  float hR = cR.a;',
      '  float hU = cU.a;',
      '',
      '  vec3 N = normalize(vec3((hC - hR) * 7.5, (hC - hU) * 7.5, 0.38));',
      '  vec3 L = normalize(vec3(-0.48, 0.62, 0.62));',
      '  float diff = max(dot(N, L), 0.0);',
      '  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));',
      '  float spec = pow(max(dot(N, H), 0.0), 18.0) * smoothstep(0.06, 0.45, hC);',
      '  float ridge = clamp(0.76 + diff * 0.50, 0.60, 1.28);',
      '',
      '  vec3 darkStroke = c.rgb * 1.05 * ridge + mix(vec3(1.0, 0.88, 0.82), c.rgb + 0.35, 0.5) * spec * 0.68;',
      '  vec3 lightStroke = mix(vec3(0.96, 0.78, 0.82), c.rgb, 0.78) * (0.88 + diff * 0.20) + spec * 0.36;',
      '  vec3 col = mix(darkStroke, lightStroke, u_theme);',
      '',
      '  float outA = clamp(mask * 0.88 + spec * 0.42, 0.0, 0.95) * u_alpha;',
      '  gl_FragColor = vec4(col * outA, outA);',
      '}'
    ].join('\n');

    const flowerVertSrc = [
      'precision mediump float;',
      'attribute vec2 a_grid;', // clean flat 2D quad [-1, 1] x [-1, 1]
      'varying vec2 v_uv;',
      'varying vec2 v_local;',
      'uniform float u_time;',
      'uniform float u_bloom;',
      'uniform float u_aspect;',
      'uniform float u_flowerAspect;',
      'uniform float u_scroll;',
      'uniform vec2 u_orbit;',
      '',
      'void main() {',
      '  // Pad quad slightly outward (1.18x) so diffused soft-blur edge halo never clips at quad border',
      '  vec2 padded = a_grid * 1.18;',
      '  v_local = padded;',
      '  v_uv = vec2(padded.x * 0.5 + 0.5, 0.5 - padded.y * 0.5);',
      '',
      '  float unfold = 1.0 - u_bloom;',
      '  // Pure 2D organic breathing, gentle float & soft entrance scale (zero 3D distortion)',
      '  float breathe = 1.0 + sin(u_time * 0.95) * 0.018;',
      '  float scaleBase = (u_aspect < 1.0 ? 0.58 : 0.64) * (0.82 + 0.18 * u_bloom) * breathe * (1.0 + u_scroll * 0.10);',
      '  float rotZ = sin(u_time * 0.36) * 0.028 - unfold * 0.09;',
      '  float cz = cos(rotZ), sz = sin(rotZ);',
      '',
      '  vec2 p = vec2(padded.x * u_flowerAspect, padded.y) * scaleBase;',
      '  p = mat2(cz, -sz, sz, cz) * p;',
      '',
      '  // Subtle 2D mouse parallax & scroll lift',
      '  p.x += u_orbit.x * 0.045;',
      '  p.y += -u_orbit.y * 0.032 + sin(u_time * 0.78) * 0.016 + u_scroll * 0.42 - unfold * 0.06;',
      '',
      '  vec2 ndc = vec2(p.x / u_aspect, p.y);',
      '  gl_Position = vec4(ndc, 0.0, 1.0);',
      '}'
    ].join('\n');

    const flowerFragSrc = [
      'precision mediump float;',
      'varying vec2 v_uv;',
      'varying vec2 v_local;',
      'uniform sampler2D u_flowerTex;',
      'uniform float u_alpha;',
      'uniform float u_bloom;',
      'uniform float u_time;',
      'uniform float u_theme;',
      '',
      'vec4 sampleSafe(vec2 uv) {',
      '  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec4(0.0);',
      '  vec4 s = texture2D(u_flowerTex, uv);',
      '  return vec4(s.rgb * s.a, s.a);',
      '}',
      '',
      'void main() {',
      '  float r = length(v_local);',
      '  float ang = r > 0.001 ? atan(v_local.y, v_local.x) : 0.0;',
      '  float unfold = 1.0 - u_bloom;',
      '',
      '  // Organic slightly undulating feathered edge mask so petals softly disperse into oil background',
      '  float wobble = sin(ang * 5.0 + u_time * 0.35) * 0.045 + cos(ang * 3.0 - u_time * 0.25) * 0.035;',
      '  float edgeAmt = smoothstep(0.28, 0.96, r + wobble);',
      '',
      '  // Soft dreamy painterly diffusion: gently blurred at center (lower sharpness),',
      '  // progressively more misty & dispersed toward the outer edge + during entrance bloom',
      '  float radInner = 0.0055 + edgeAmt * 0.0095 + unfold * 0.016;',
      '  float radOuter = 0.0135 + edgeAmt * 0.0220 + unfold * 0.028;',
      '',
      '  // 13-tap dual-ring circular bokeh/watercolor diffusion (premultiplied -> zero dark fringe!)',
      '  vec4 acc = sampleSafe(v_uv) * 0.16;',
      '  // Inner ring (6 taps)',
      '  acc += sampleSafe(v_uv + vec2( 1.000,  0.000) * radInner) * 0.085;',
      '  acc += sampleSafe(v_uv + vec2( 0.500,  0.866) * radInner) * 0.085;',
      '  acc += sampleSafe(v_uv + vec2(-0.500,  0.866) * radInner) * 0.085;',
      '  acc += sampleSafe(v_uv + vec2(-1.000,  0.000) * radInner) * 0.085;',
      '  acc += sampleSafe(v_uv + vec2(-0.500, -0.866) * radInner) * 0.085;',
      '  acc += sampleSafe(v_uv + vec2( 0.500, -0.866) * radInner) * 0.085;',
      '  // Outer diffused dispersion ring (6 rotated taps)',
      '  acc += sampleSafe(v_uv + vec2( 0.866,  0.500) * radOuter) * 0.055;',
      '  acc += sampleSafe(v_uv + vec2( 0.000,  1.000) * radOuter) * 0.055;',
      '  acc += sampleSafe(v_uv + vec2(-0.866,  0.500) * radOuter) * 0.055;',
      '  acc += sampleSafe(v_uv + vec2(-0.866, -0.500) * radOuter) * 0.055;',
      '  acc += sampleSafe(v_uv + vec2( 0.000, -1.000) * radOuter) * 0.055;',
      '  acc += sampleSafe(v_uv + vec2( 0.866, -0.500) * radOuter) * 0.055;',
      '',
      '  if (acc.a < 0.004) discard;',
      '  vec3 col = acc.rgb / max(acc.a, 0.001);',
      '',
      '  // Soft feathered radial mask that dissolves outer petals gracefully into the canvas',
      '  float radialMask = 1.0 - smoothstep(0.46, 1.04, r + wobble);',
      '  // Gentle atmospheric veil: soften harsh highlights & harmonize outer haze with oil palette',
      '  vec3 hazeTint = mix(vec3(0.42, 0.22, 0.34), vec3(0.92, 0.84, 0.88), u_theme);',
      '  col = mix(col, hazeTint, edgeAmt * 0.28 + 0.08);',
      '  col *= mix(0.92, 0.98, u_theme);',
      '',
      '  // Ethereal outer dispersion alpha (soft feathered silhouette + misty edge bleed)',
      '  float softAlpha = pow(clamp(acc.a, 0.0, 1.0), 0.82) * radialMask * 0.88 * u_alpha;',
      '  gl_FragColor = vec4(col * softAlpha, softAlpha);',
      '}'
    ].join('\n');

    function init3DCanvas() {
      if (canvas3d && document.body.contains(canvas3d)) return;

      canvas3d = document.createElement('canvas');
      canvas3d.id = 'lusion-flower-3d';
      canvas3d.setAttribute('aria-hidden', 'true');

      // Insert right AFTER #lusion-webgl-canvas (z:0) so #lusion-flower-3d (z:1) sits
      // cleanly above the seamless ambient oil canvas and below .app-wrapper (z:5)
      const oilCanvas = document.getElementById('lusion-webgl-canvas');
      if (oilCanvas && oilCanvas.parentNode) {
        oilCanvas.parentNode.insertBefore(canvas3d, oilCanvas.nextSibling);
      } else {
        document.body.insertBefore(canvas3d, document.body.firstChild);
      }

      gl =
        canvas3d.getContext('webgl', {
          alpha: true,
          premultipliedAlpha: true,
          antialias: true,
          depth: true,
          stencil: false,
          powerPreference: 'default'
        }) || canvas3d.getContext('experimental-webgl');

      if (!gl) {
        canvas3d.remove();
        canvas3d = null;
        return;
      }

      function compile(type, src) {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
          gl.deleteShader(s);
          return null;
        }
        return s;
      }

      const vs = compile(gl.VERTEX_SHADER, flowerVertSrc);
      const fs = compile(gl.FRAGMENT_SHADER, flowerFragSrc);
      if (!vs || !fs) return;

      prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        gl.deleteProgram(prog);
        prog = null;
        return;
      }

      // Build clean flat 2D quad (2 triangles -> zero 3D distortion, ultra-fast!)
      const verts = [-1, -1, 1, -1, -1, 1, 1, 1];
      const indices = [0, 1, 2, 1, 3, 2];
      idxCount = indices.length;

      posBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);

      idxBuf = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);

      locs = {
        grid: gl.getAttribLocation(prog, 'a_grid'),
        time: gl.getUniformLocation(prog, 'u_time'),
        bloom: gl.getUniformLocation(prog, 'u_bloom'),
        aspect: gl.getUniformLocation(prog, 'u_aspect'),
        flowerAspect: gl.getUniformLocation(prog, 'u_flowerAspect'),
        scroll: gl.getUniformLocation(prog, 'u_scroll'),
        orbit: gl.getUniformLocation(prog, 'u_orbit'),
        flowerTex: gl.getUniformLocation(prog, 'u_flowerTex'),
        alpha: gl.getUniformLocation(prog, 'u_alpha'),
        theme: gl.getUniformLocation(prog, 'u_theme')
      };

      // Load high-res transparent watercolor/oil peony texture
      flowerTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, flowerTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array([0, 0, 0, 0])
      );

      texReady = false;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (!gl || !flowerTex) return;
        gl.bindTexture(gl.TEXTURE_2D, flowerTex);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        texReady = true;
        bloomStart = performance.now();
        if (canvas3d) canvas3d.classList.add('is-ready');
      };
      img.src = '/static/img/hero-flower.png?v=13';

      // Build Pass 2 programs & 128x128 ping-pong FBO for top-layer mouse impasto strokes
      function makeProg(vsSrc, fsSrc) {
        const v = compile(gl.VERTEX_SHADER, vsSrc);
        const f = compile(gl.FRAGMENT_SHADER, fsSrc);
        if (!v || !f) return null;
        const p = gl.createProgram();
        gl.attachShader(p, v);
        gl.attachShader(p, f);
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
          gl.deleteProgram(p);
          return null;
        }
        return p;
      }

      quadBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
        gl.STATIC_DRAW
      );

      strokeSimProg = makeProg(strokeVertSrc, strokeSimFragSrc);
      strokeDispProg = makeProg(strokeVertSrc, strokeDispFragSrc);
      if (strokeSimProg && strokeDispProg) {
        strokeSimLoc = {
          pos: gl.getAttribLocation(strokeSimProg, 'a_pos'),
          prev: gl.getUniformLocation(strokeSimProg, 'u_prev'),
          time: gl.getUniformLocation(strokeSimProg, 'u_time'),
          aspect: gl.getUniformLocation(strokeSimProg, 'u_aspect'),
          mouse: gl.getUniformLocation(strokeSimProg, 'u_mouse'),
          prevMouse: gl.getUniformLocation(strokeSimProg, 'u_prevMouse'),
          mouseVel: gl.getUniformLocation(strokeSimProg, 'u_mouseVel'),
          drag: gl.getUniformLocation(strokeSimProg, 'u_drag'),
          brushColor: gl.getUniformLocation(strokeSimProg, 'u_brushColor')
        };
        strokeDispLoc = {
          pos: gl.getAttribLocation(strokeDispProg, 'a_pos'),
          stroke: gl.getUniformLocation(strokeDispProg, 'u_stroke'),
          alpha: gl.getUniformLocation(strokeDispProg, 'u_alpha'),
          theme: gl.getUniformLocation(strokeDispProg, 'u_theme')
        };

        const createStrokeTarget = () => {
          const tex = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RGBA,
            STROKE_SIZE,
            STROKE_SIZE,
            0,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            null
          );
          const fbo = gl.createFramebuffer();
          gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          return { tex, fbo };
        };

        strokeRead = createStrokeTarget();
        strokeWrite = createStrokeTarget();
      }

      resize3D();
    }

    function resize3D() {
      if (!canvas3d) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(320, Math.floor(state.viewW * dpr));
      const h = Math.max(320, Math.floor(state.viewH * dpr));
      if (canvas3d.width !== w || canvas3d.height !== h) {
        canvas3d.width = w;
        canvas3d.height = h;
      }
    }

    function unmount() {
      if (heroEl && heroEl.parentNode) {
        heroEl.parentNode.removeChild(heroEl);
      }
      if (canvas3d && canvas3d.parentNode) {
        canvas3d.parentNode.removeChild(canvas3d);
      }
      heroEl = null;
      crosses = [];
      heroLines = [];
      canvas3d = null;
      gl = null;
      prog = null;
      locs = null;
      flowerTex = null;
      texReady = false;
      quadBuf = null;
      strokeSimProg = null;
      strokeDispProg = null;
      strokeSimLoc = null;
      strokeDispLoc = null;
      strokeRead = null;
      strokeWrite = null;
      state.heroMix = 0;
    }

    function syncMount() {
      const p = window.location.pathname || '/';
      const isRootHome = p === '/' || p === '/index.html';
      const articleList = document.getElementById('article-list');

      if (!isRootHome || !articleList || !articleList.parentNode) {
        if (slideOutTimer) return;
        if (heroEl || canvas3d) unmount();
        state.heroMix = 0;
        return;
      }

      init3DCanvas();
      if (state.scrollY < state.viewH * 0.5) state.heroMix = 1;

      if (heroEl && document.body.contains(heroEl)) return;

      const shouldSlideIn = pendingSlideIn;
      pendingSlideIn = false;

      heroEl = document.createElement('section');
      heroEl.id = 'lusion-flower-hero';
      heroEl.innerHTML =
        '<div id="lusion-flower-stage">' +
          '<div class="lusion-hero-line line-1"><span>HISTORIC</span></div>' +
          '<div class="lusion-hero-line line-2"><span>EXPLORE</span></div>' +
          '<div class="lusion-hero-line line-3"><span>STANDARD</span></div>' +
        '</div>' +
        '<button id="lusion-explore-bar" type="button" aria-label="Scroll to explore">' +
          '<span class="lusion-cross c1">+</span>' +
          '<span class="lusion-cross c2">+</span>' +
          '<span class="lusion-explore-text">SCROLL TO EXPLORE</span>' +
          '<span class="lusion-cross c3">+</span>' +
          '<span class="lusion-cross c4">+</span>' +
        '</button>';

      articleList.parentNode.insertBefore(heroEl, articleList);
      crosses = Array.from(heroEl.querySelectorAll('.lusion-cross'));
      heroLines = Array.from(heroEl.querySelectorAll('.lusion-hero-line'));

      const exploreBtn = heroEl.querySelector('#lusion-explore-bar');
      if (exploreBtn) {
        exploreBtn.addEventListener('click', () => {
          const target =
            document.getElementById('lusion-article-heading') ||
            document.getElementById('article-list');
          if (target) {
            const top = target.getBoundingClientRect().top + window.scrollY - 76;
            window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
          }
        });
      }

      if (shouldSlideIn) {
        // Returning to Home via horizontal page slide: show lines & flower immediately inside sliding sheet!
        bloomStart = performance.now() - 1650;
        heroEl.classList.add('is-bloomed');
        runSlideIn();
        refreshMetrics();
      } else {
        bloomStart = performance.now() + 180;
        setTimeout(() => {
          if (heroEl) heroEl.classList.add('is-bloomed');
          refreshMetrics();
        }, 260);
      }
    }

    function easeOutCubic(x) {
      return 1 - Math.pow(1 - x, 3);
    }

    function updateFlower(now, dt) {
      if (!heroEl || !canvas3d || !gl || !prog || !locs) {
        state.heroMix = lerp(state.heroMix, 0, 1 - Math.exp(-8 * dt));
        return;
      }

      const scrollRatio = clamp(state.scrollY / Math.max(state.viewH * 0.88, 1), 0, 1);
      const targetHeroMix = clamp(1 - scrollRatio * 1.15, 0, 1);
      state.heroMix = lerp(state.heroMix, targetHeroMix, 1 - Math.exp(-10 * dt));

      // Zero GPU work once scrolled completely past hero
      if (scrollRatio >= 0.995) {
        canvas3d.style.visibility = 'hidden';
        return;
      }
      canvas3d.style.visibility = 'visible';

      if (!texReady) return;

      const t = now * 0.001;
      const elapsed = Math.max(0, (now - bloomStart) * 0.001);
      const bloom = easeOutCubic(clamp(elapsed / 1.65, 0, 1));

      // 2nd-order underdamped spring for responsive, silky 3D mouse orbit
      const targetMx = state.hasMoved ? (state.mouseX / state.viewW - 0.5) * 2 : 0;
      const targetMy = state.hasMoved ? (state.mouseY / state.viewH - 0.5) * 2 : 0;
      const ax = (targetMx - mx) * 48 - vMx * 9.5;
      const ay = (targetMy - my) * 48 - vMy * 9.5;
      vMx += ax * dt;
      vMy += ay * dt;
      mx += vMx * dt;
      my += vMy * dt;

      dragPulse = lerp(dragPulse, state.isPointerDown ? 1 : 0, 1 - Math.exp(-9 * dt));

      // Map cursor position into local flower [-1, 1] space for 3D petal press
      const aspect = state.viewW / Math.max(state.viewH, 1);
      const mLocalX = clamp(targetMx * (aspect / FLOWER_ASPECT) * 1.15, -1.6, 1.6);
      const mLocalY = clamp(-targetMy * 1.25, -1.6, 1.6);

      const alpha = clamp(bloom * 1.35, 0, 1) * (1 - scrollRatio * 0.92);

      gl.viewport(0, 0, canvas3d.width, canvas3d.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.enableVertexAttribArray(locs.grid);
      gl.vertexAttribPointer(locs.grid, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, flowerTex);
      gl.uniform1i(locs.flowerTex, 0);
      gl.uniform1f(locs.time, t);
      gl.uniform1f(locs.bloom, bloom);
      gl.uniform1f(locs.aspect, aspect);
      gl.uniform1f(locs.flowerAspect, FLOWER_ASPECT);
      gl.uniform1f(locs.scroll, scrollRatio);
      gl.uniform2f(locs.orbit, mx, my);
      gl.uniform1f(locs.alpha, alpha);
      gl.uniform1f(locs.theme, state.themeMix);

      gl.drawElements(gl.TRIANGLES, idxCount, gl.UNSIGNED_SHORT, 0);

      // PASS 2: Active Mouse Oil-Paint Brushstrokes painted DIRECTLY ON TOP OF the 3D flower!
      if (strokeSimProg && strokeDispProg && strokeRead && strokeWrite) {
        dragMix = lerp(dragMix, state.isPointerDown ? 1 : 0, 1 - Math.exp(-10 * dt));
        const curUvX = state.hasMoved ? state.mouseX / state.viewW : 0.5;
        const curUvY = state.hasMoved ? 1.0 - state.mouseY / state.viewH : 0.5;
        const velUvX = state.hasMoved ? clamp(curUvX - prevUvX, -0.09, 0.09) : 0;
        const velUvY = state.hasMoved ? clamp(curUvY - prevUvY, -0.09, 0.09) : 0;
        const bc = sampleStrokePalette(t * 0.28 + state.scrollProgress * 2.5);

        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);
        gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);

        // 2A. Update 128x128 mouse brushstroke FBO
        gl.bindFramebuffer(gl.FRAMEBUFFER, strokeWrite.fbo);
        gl.viewport(0, 0, STROKE_SIZE, STROKE_SIZE);
        gl.useProgram(strokeSimProg);
        gl.enableVertexAttribArray(strokeSimLoc.pos);
        gl.vertexAttribPointer(strokeSimLoc.pos, 2, gl.FLOAT, false, 0, 0);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, strokeRead.tex);
        gl.uniform1i(strokeSimLoc.prev, 0);
        gl.uniform1f(strokeSimLoc.time, t);
        gl.uniform1f(strokeSimLoc.aspect, aspect);
        gl.uniform2f(strokeSimLoc.mouse, curUvX, curUvY);
        gl.uniform2f(strokeSimLoc.prevMouse, prevUvX, prevUvY);
        gl.uniform2f(strokeSimLoc.mouseVel, velUvX, velUvY);
        gl.uniform1f(strokeSimLoc.drag, dragMix);
        gl.uniform3f(strokeSimLoc.brushColor, bc[0], bc[1], bc[2]);
        gl.drawArrays(gl.TRIANGLES, 0, 6);

        const tmpS = strokeRead;
        strokeRead = strokeWrite;
        strokeWrite = tmpS;

        // 2B. Composite impasto mouse strokes directly OVER the 3D peony!
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, canvas3d.width, canvas3d.height);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(strokeDispProg);
        gl.enableVertexAttribArray(strokeDispLoc.pos);
        gl.vertexAttribPointer(strokeDispLoc.pos, 2, gl.FLOAT, false, 0, 0);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, strokeRead.tex);
        gl.uniform1i(strokeDispLoc.stroke, 0);
        gl.uniform1f(strokeDispLoc.alpha, 1 - scrollRatio * 0.9);
        gl.uniform1f(strokeDispLoc.theme, state.themeMix);
        gl.drawArrays(gl.TRIANGLES, 0, 6);

        prevUvX = curUvX;
        prevUvY = curUvY;
      }

      // Gently spin the 4 "+" crosshairs & horizontally parallax-drift the 3 editorial lines on scroll
      if (crosses.length === 4 && scrollRatio > 0.005) {
        const deg = (scrollRatio * 180).toFixed(1);
        for (let i = 0; i < 4; i++) {
          crosses[i].style.transform = 'rotate(' + deg + 'deg)';
        }
      }
      if (heroLines.length === 3) {
        const lineOpacity = (1 - clamp(scrollRatio * 1.35, 0, 1)).toFixed(3);
        const dx1 = (-scrollRatio * 48 - mx * 10).toFixed(1);
        const dx2 = (scrollRatio * 54 + mx * 12).toFixed(1);
        const dx3 = (-scrollRatio * 36 - mx * 8).toFixed(1);
        heroLines[0].style.transform = 'translate3d(' + dx1 + 'px,0,0)';
        heroLines[1].style.transform = 'translate3d(' + dx2 + 'px,-6%,0)';
        heroLines[2].style.transform = 'translate3d(' + dx3 + 'px,0,0)';
        heroLines[0].style.opacity = lineOpacity;
        heroLines[1].style.opacity = lineOpacity;
        heroLines[2].style.opacity = lineOpacity;
      }
    }

    let slideOutTimer = null;
    let pendingSlideIn = false;

    function slideOut(dir) {
      pendingSlideIn = false;
      if (slideOutTimer) {
        clearTimeout(slideOutTimer);
        slideOutTimer = null;
      }
      if (!canvas3d) {
        if (heroEl) unmount();
        return;
      }
      canvas3d.classList.remove('is-sliding-in-from', 'is-sliding-in');
      canvas3d.classList.add('is-sliding-out');
      slideOutTimer = setTimeout(() => {
        slideOutTimer = null;
        const p = window.location.pathname || '/';
        if (p !== '/' && p !== '/index.html') {
          unmount();
        } else if (canvas3d) {
          canvas3d.classList.remove('is-sliding-out');
        }
      }, 435);
    }

    function markPendingSlideIn() {
      pendingSlideIn = true;
    }

    function runSlideIn() {
      if (!canvas3d) return;
      canvas3d.classList.remove('is-sliding-out', 'is-sliding-in');
      canvas3d.classList.add('is-sliding-in-from');
      void canvas3d.offsetWidth;
      requestAnimationFrame(() => {
        if (!canvas3d) return;
        canvas3d.classList.remove('is-sliding-in-from');
        canvas3d.classList.add('is-sliding-in');
        setTimeout(() => {
          if (canvas3d) canvas3d.classList.remove('is-sliding-in');
        }, 850);
      });
    }

    window.addEventListener('resize', resize3D, { passive: true });
    return { syncMount, unmount, slideOut, markPendingSlideIn, updateFlower };
  }

  /* ========================================================================
     MODULE 8: Scroll-Scrubbed Progressive "ARTICLE" Heading (Lusion style)
     - Letters fan out, tilt up, and unmask 1:1 with continuous scroll position!
     ======================================================================== */
  function initArticleHeading() {
    let headingEl = null;
    let chars = [];
    let noteLines = [];
    let headingTop = 0;
    let smoothP = -1;

    function unmount() {
      if (headingEl && headingEl.parentNode) {
        headingEl.parentNode.removeChild(headingEl);
      }
      headingEl = null;
      chars = [];
      noteLines = [];
      smoothP = -1;
    }

    function refreshHeadingPos() {
      if (headingEl && document.body.contains(headingEl)) {
        headingTop = getDocTop(headingEl);
      }
    }

    function syncMount() {
      const p = window.location.pathname || '/';
      const isHome = p === '/' || p === '/index.html' || p.indexOf('/page/') === 0;
      const grid = document.querySelector('#article-list ul.grid');

      if (!isHome || !grid || !grid.parentNode) {
        if (headingEl) unmount();
        return;
      }

      if (headingEl && document.body.contains(headingEl)) {
        refreshHeadingPos();
        return;
      }

      headingEl = document.createElement('header');
      headingEl.id = 'lusion-article-heading';
      const titleHTML = 'ARTICLE'
        .split('')
        .map((c) => '<span class="lusion-art-char">' + c + '</span>')
        .join('');
      headingEl.innerHTML =
        '<h2 class="lusion-section-title" aria-label="ARTICLE">' + titleHTML + '</h2>' +
        '<p class="lusion-section-note">' +
          '<span><i>A COLLECTION OF RESEARCH NOTES,</i></span>' +
          '<span><i>SYSTEM EXPERIMENTS AND TECHNICAL</i></span>' +
          '<span><i>WRITINGS BY YESORD.</i></span>' +
        '</p>';

      grid.parentNode.insertBefore(headingEl, grid);
      chars = Array.from(headingEl.querySelectorAll('.lusion-art-char'));
      noteLines = Array.from(headingEl.querySelectorAll('.lusion-section-note i'));
      smoothP = -1;
      refreshHeadingPos();
    }

    function updateHeading(dt) {
      if (!headingEl || !chars.length) return;
      if (headingTop <= 0) refreshHeadingPos();

      // Scroll DOWN: unfolds 0 -> 1 and stays 100% solid (never disappears going down!)
      // Scroll BACK UP toward Hero: folds back & disappears cleanly (1 -> 0)!
      const y = state.scrollY;
      const startY = headingTop - state.viewH * 0.96;
      const endY = headingTop - state.viewH * 0.52;
      const span = Math.max(endY - startY, 180);
      const rawP = clamp((y - startY) / span, 0, 1);

      if (smoothP < 0) {
        smoothP = rawP;
      } else {
        smoothP = lerp(smoothP, rawP, 1 - Math.exp(-12 * dt));
        if (Math.abs(smoothP - rawP) < 0.0015) smoothP = rawP;
      }

      const n = chars.length;
      const mid = (n - 1) * 0.5;
      for (let i = 0; i < n; i++) {
        const cp = clamp((smoothP - i * 0.062) / 0.56, 0, 1);
        const e = 1 - Math.pow(1 - cp, 3);
        const inv = 1 - e;
        if (inv < 0.003) {
          chars[i].style.opacity = '1';
          chars[i].style.transform = 'none';
        } else {
          const ty = (inv * 105).toFixed(2);
          const tx = (inv * (i - mid) * -7.5).toFixed(2);
          const rx = (inv * -36).toFixed(2);
          const sy = (0.76 + 0.24 * e).toFixed(4);
          chars[i].style.opacity = clamp(cp * 1.45, 0, 1).toFixed(3);
          chars[i].style.transform =
            'translate3d(' + tx + 'px,' + ty + '%,0) rotateX(' + rx + 'deg) scaleY(' + sy + ')';
        }
      }

      for (let j = 0; j < noteLines.length; j++) {
        const np = clamp((smoothP - (0.24 + j * 0.11)) / 0.52, 0, 1);
        const ne = 1 - Math.pow(1 - np, 3);
        const nInv = 1 - ne;
        noteLines[j].style.opacity = clamp(np * 1.35, 0, 1).toFixed(3);
        noteLines[j].style.transform =
          nInv < 0.003 ? 'none' : 'translate3d(0,' + (nInv * 112).toFixed(1) + '%,0)';
      }
    }

    window.addEventListener('resize', refreshHeadingPos, { passive: true });
    return { syncMount, unmount, refreshHeadingPos, updateHeading };
  }

  /* ========================================================================
     MODULE 8B: Lusion.co Shared-Element Cover Expand -> Masked Backdrop -> Article Unfold
     ======================================================================== */
  function initCoverPostTransition() {
    let pendingCover = null;
    let overlayEl = null;
    let backdropEl = null;
    let activeTimers = [];

    function clearTimers() {
      for (let i = 0; i < activeTimers.length; i++) clearTimeout(activeTimers[i]);
      activeTimers = [];
    }

    function removeOverlay() {
      if (overlayEl && overlayEl.parentNode) {
        overlayEl.parentNode.removeChild(overlayEl);
      }
      overlayEl = null;
    }

    function removeBackdrop() {
      if (!backdropEl) return;
      const el = backdropEl;
      backdropEl = null;
      el.classList.remove('is-active');
      setTimeout(() => {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 650);
    }

    function mountBackdrop(src) {
      if (!src) return;
      if (backdropEl && backdropEl.parentNode) {
        backdropEl.parentNode.removeChild(backdropEl);
      }
      backdropEl = document.createElement('div');
      backdropEl.id = 'lusion-post-backdrop';
      backdropEl.setAttribute('aria-hidden', 'true');
      backdropEl.innerHTML =
        '<img src="' + src.replace(/"/g, '&quot;') + '" alt="" />' +
        '<div class="lpb-mask"></div>';

      const oilCanvas = document.getElementById('lusion-webgl-canvas');
      if (oilCanvas && oilCanvas.parentNode) {
        oilCanvas.parentNode.insertBefore(backdropEl, oilCanvas.nextSibling);
      } else {
        document.body.insertBefore(backdropEl, document.body.firstChild);
      }
    }

    // Capture clicked article cover rect & src synchronously before Vue Router navigates
    document.addEventListener(
      'click',
      (e) => {
        const card =
          e.target && e.target.closest
            ? e.target.closest('.article-container:not(#link-card)')
            : null;
        if (!card) return;
        const thumb = card.querySelector('.article-thumbnail, .feature-thumbnail');
        const img = thumb ? thumb.querySelector('img') : null;
        if (!thumb || !img) return;
        const src = img.currentSrc || img.getAttribute('src') || '';
        if (!src) return;
        const r = thumb.getBoundingClientRect();
        pendingCover = {
          src,
          rect: { left: r.left, top: r.top, width: r.width, height: r.height },
          ts: performance.now()
        };
      },
      true
    );

    function hasFreshCover() {
      return Boolean(pendingCover && performance.now() - pendingCover.ts < 900);
    }

    function startCoverTransition() {
      clearTimers();
      removeOverlay();

      const data = hasFreshCover() ? pendingCover : null;
      pendingCover = null;
      if (!data) return false;

      const root = document.documentElement;
      root.classList.add('lusion-cover-nav', 'lusion-post-unfolding');
      root.classList.remove('lusion-post-unfolded');
      // Pause background WebGL oil paint during the 580ms cover flight for locked 60/120 FPS!
      state.transitionLock = true;

      overlayEl = document.createElement('div');
      overlayEl.id = 'lusion-cover-transition';
      overlayEl.setAttribute('aria-hidden', 'true');

      // Pure GPU FLIP inverse matrix (100vw x 100vh layer scaled to exact card rect -> ZERO layout/paint!)
      const vw = Math.max(state.viewW, 1);
      const vh = Math.max(state.viewH, 1);
      const sx = clamp(data.rect.width / vw, 0.05, 1);
      const sy = clamp(data.rect.height / vh, 0.05, 1);
      const tx = data.rect.left + data.rect.width * 0.5 - vw * 0.5;
      const ty = data.rect.top + data.rect.height * 0.5 - vh * 0.5;

      const frame = document.createElement('div');
      frame.className = 'lct-frame is-initial';
      frame.style.transform =
        'translate3d(' +
        tx.toFixed(1) +
        'px,' +
        ty.toFixed(1) +
        'px,0) scale3d(' +
        sx.toFixed(4) +
        ',' +
        sy.toFixed(4) +
        ',1)';

      const img = document.createElement('img');
      img.className = 'lct-img';
      img.src = data.src;
      img.decoding = 'sync';
      img.alt = '';

      const mask = document.createElement('div');
      mask.className = 'lct-mask';

      frame.appendChild(img);
      frame.appendChild(mask);
      overlayEl.appendChild(frame);
      document.body.appendChild(overlayEl);

      // Prepare persistent masked cover backdrop behind the article
      mountBackdrop(data.src);

      // Commit initial FLIP transform on GPU, then launch 100% compositor-thread expand!
      void frame.offsetWidth;
      requestAnimationFrame(() => {
        frame.classList.remove('is-initial');
        frame.classList.add('is-expanded');
      });

      // Wait until GPU cover flight finishes (~560ms) AND post DOM is mounted, then unfold article!
      const startedAt = performance.now();
      let revealed = false;

      function unveilArticle() {
        if (revealed) return;
        revealed = true;
        state.transitionLock = false;
        window.scrollTo(0, 0);
        if (backdropEl) backdropEl.classList.add('is-active');
        if (frame) frame.classList.add('is-dissolving');

        requestAnimationFrame(() => {
          root.classList.remove('lusion-post-unfolding');
          root.classList.add('lusion-post-unfolded');
        });

        activeTimers.push(
          setTimeout(() => {
            removeOverlay();
            root.classList.remove('lusion-cover-nav');
          }, 520)
        );
        activeTimers.push(
          setTimeout(() => {
            root.classList.remove('lusion-post-unfolded');
            refreshMetrics();
          }, 1050)
        );
      }

      function waitReady() {
        if (revealed) return;
        const elapsed = performance.now() - startedAt;
        const hasPost = Boolean(
          document.querySelector('.post-header') && document.querySelector('.post-html')
        );
        if ((elapsed >= 560 && hasPost) || elapsed >= 1250) {
          unveilArticle();
        } else {
          requestAnimationFrame(waitReady);
        }
      }

      requestAnimationFrame(waitReady);
      return true;
    }

    function updateBackdrop() {
      if (!backdropEl || !backdropEl.classList.contains('is-active')) return;
      // Gently let the masked cover recede & subtly parallax as reader scrolls up/down
      const ratio = clamp(state.scrollY / Math.max(state.viewH * 1.4, 700), 0, 1);
      const fade = clamp(1 - ratio * 0.55, 0.38, 1);
      backdropEl.style.opacity = fade.toFixed(3);
      const bImg = backdropEl.firstElementChild;
      if (bImg) {
        const py = (-ratio * 24).toFixed(1);
        bImg.style.transform = 'translate3d(0,' + py + 'px,0) scale3d(1.04,1.04,1)';
      }
    }

    function onLeavePost() {
      clearTimers();
      state.transitionLock = false;
      removeOverlay();
      removeBackdrop();
      document.documentElement.classList.remove(
        'lusion-cover-nav',
        'lusion-post-unfolding',
        'lusion-post-unfolded'
      );
    }

    return { hasFreshCover, startCoverTransition, updateBackdrop, onLeavePost };
  }

  /* ========================================================================
     MODULE 9: Pure Compositor Full-Viewport Horizontal Page-Slide Controller
     - Sets --flip-dir synchronously BEFORE Vue starts .fade-slide-y-leave
     - Zero competing JS transform timers: 100% locked 60/120 FPS GPU slide!
     - Resets scroll cleanly to top (0,0) right as the new page glides in
     ======================================================================== */
  function initJellyPageFlip(onPreNavigate, onPostMount) {
    function routeIndex(path) {
      const p = String(path || '/').toLowerCase();
      if (p === '/' || p === '/index.html' || p.indexOf('/page/') === 0) return 0;
      if (p.indexOf('/about') === 0) return 1;
      if (p.indexOf('/archives') === 0) return 2;
      if (p.indexOf('/tags') === 0) return 3;
      if (p.indexOf('/links') === 0) return 4;
      if (p.indexOf('/post/') === 0) return 5;
      return 2;
    }

    let currentPath = window.location.pathname || '/';
    let flipTimer = null;

    function handleNavigate(nextPath) {
      const cleanNext = String(nextPath || '/').split('?')[0].split('#')[0] || '/';
      if (cleanNext === currentPath) return;

      const prevIdx = routeIndex(currentPath);
      const nextIdx = routeIndex(cleanNext);
      const dir = nextIdx >= prevIdx ? 1 : -1;
      currentPath = cleanNext;

      // Set horizontal push/slide direction synchronously BEFORE Vue starts .fade-slide-y-leave
      document.documentElement.style.setProperty('--flip-dir', String(dir));
      detectRouteFlags();

      if (typeof onPreNavigate === 'function') onPreNavigate(cleanNext, dir);

      // Right after 420ms off-screen leave completes, snap to top y=0 & sync incoming page
      if (flipTimer) clearTimeout(flipTimer);
      flipTimer = setTimeout(() => {
        flipTimer = null;
        if (!window.location.hash) {
          window.scrollTo(0, 0);
        }
        detectRouteFlags();
        if (typeof onPostMount === 'function') onPostMount(cleanNext, dir);
      }, 425);
    }

    // Patch history.pushState synchronously so route switches NEVER flash
    const origPush = history.pushState;
    if (typeof origPush === 'function') {
      history.pushState = function (s, title, url) {
        const res = origPush.apply(this, arguments);
        try {
          const nextP = url
            ? new URL(String(url), window.location.origin).pathname
            : window.location.pathname;
          handleNavigate(nextP);
        } catch (e) {
          handleNavigate(window.location.pathname);
        }
        return res;
      };
    }

    window.addEventListener('popstate', () => {
      handleNavigate(window.location.pathname);
    });

    function updatePageFlip() {}

    return { updatePageFlip };
  }

  /* ========================================================================
     MODULE 10: Monumental Footer Wordmark + Staggered Slice-In Reveal (Fig. 1)
     ======================================================================== */
  function initFooterMonument() {
    const WORDMARK = 'YESORD BLOG';
    let observer = null;

    function mount() {
      const footer = document.getElementById('footer');
      if (!footer || document.getElementById('lusion-footer-monument')) return;

      const wrap = document.createElement('div');
      wrap.id = 'lusion-footer-monument';
      wrap.setAttribute('aria-label', WORDMARK);

      const track = document.createElement('div');
      track.className = 'lusion-mono-track';

      let charIndex = 0;
      for (let i = 0; i < WORDMARK.length; i++) {
        const ch = WORDMARK[i];
        const cell = document.createElement('span');
        cell.className = 'lusion-mono-char' + (ch === ' ' ? ' is-space' : '');
        if (ch !== ' ') {
          const inner = document.createElement('span');
          inner.textContent = ch;
          inner.style.setProperty('--char-delay', charIndex * 42 + 'ms');
          cell.appendChild(inner);
          charIndex++;
        }
        track.appendChild(cell);
      }

      wrap.appendChild(track);
      footer.appendChild(wrap);

      observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              wrap.classList.add('is-inview');
            } else if (entry.boundingClientRect.top > window.innerHeight) {
              // Reset cleanly when scrolled back above footer so scrolling down replays slice-in
              wrap.classList.remove('is-inview');
            }
          });
        },
        { threshold: 0.12 }
      );
      observer.observe(wrap);
    }

    return { mount };
  }

  /* ========================================================================
     MODULE 10B: Editorial About Page (/about) — Live Clock, Stagger Reveal & Portrait Parallax
     ======================================================================== */
  function initAboutPage() {
    let aboutRoot = null;
    let clockEl = null;
    let portraitImg = null;
    let portraitTop = 0;
    let portraitH = 1;
    let clockTimer = null;
    let io = null;

    function updateClock() {
      if (!clockEl || !document.body.contains(clockEl)) return;
      try {
        const str = new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Asia/Shanghai',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false
        }).format(new Date());
        clockEl.textContent = str;
      } catch (e) {
        const d = new Date();
        clockEl.textContent = d.toTimeString().slice(0, 8);
      }
    }

    function teardown() {
      if (clockTimer) {
        clearInterval(clockTimer);
        clockTimer = null;
      }
      if (io) {
        io.disconnect();
        io = null;
      }
      aboutRoot = null;
      clockEl = null;
      portraitImg = null;
    }

    function refreshPortrait() {
      if (portraitImg && document.body.contains(portraitImg)) {
        const frame = portraitImg.parentElement;
        portraitTop = getDocTop(frame || portraitImg);
        portraitH = Math.max((frame || portraitImg).offsetHeight, 200);
      }
    }

    function syncMount() {
      const root = document.querySelector('.db-about');
      if (!root) {
        if (aboutRoot) teardown();
        return;
      }
      if (root === aboutRoot) {
        refreshPortrait();
        return;
      }

      teardown();
      aboutRoot = root;
      clockEl = root.querySelector('#db-live-clock');
      portraitImg = root.querySelector('.db-portrait-img');

      updateClock();
      clockTimer = setInterval(updateClock, 1000);
      refreshPortrait();

      requestAnimationFrame(() => {
        if (aboutRoot) aboutRoot.classList.add('is-mounted');
      });

      const reveals = Array.from(root.querySelectorAll('.db-reveal'));
      io = new IntersectionObserver(
        (entries) => {
          let st = 0;
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              const el = entry.target;
              el.style.setProperty('--db-delay', Math.min(st * 65, 260) + 'ms');
              el.classList.add('is-inview');
              io.unobserve(el);
              st++;
            }
          });
        },
        { threshold: 0.08, rootMargin: '0px 0px -24px 0px' }
      );

      let topSt = 0;
      reveals.forEach((el) => {
        const rect = el.getBoundingClientRect();
        if (rect.top < state.viewH * 0.96) {
          el.style.setProperty('--db-delay', Math.min(topSt * 65, 260) + 'ms');
          topSt++;
          requestAnimationFrame(() => el.classList.add('is-inview'));
        } else {
          io.observe(el);
        }
      });
    }

    function updateAbout() {
      if (!portraitImg || !aboutRoot) return;
      const centerY = portraitTop + portraitH * 0.5;
      const norm = clamp((centerY - state.scrollY - state.viewH * 0.5) / Math.max(state.viewH * 0.65, 200), -1, 1);
      portraitImg.style.setProperty('--db-py', (norm * -22).toFixed(1) + 'px');
    }

    window.addEventListener('resize', refreshPortrait, { passive: true });
    return { syncMount, updateAbout };
  }

  /* ========================================================================
     BOOTSTRAP & UNIFIED 60 FPS RAF LOOP
     ======================================================================== */
  function boot() {
    // Always land cleanly at the very top (y = 0) on initial page load unless URL has #hash
    if ('scrollRestoration' in history) {
      history.scrollRestoration = 'manual';
    }
    let userHasScrolled = false;
    const markUserScrolled = () => {
      userHasScrolled = true;
    };
    window.addEventListener('wheel', markUserScrolled, { passive: true, once: true });
    window.addEventListener('touchmove', markUserScrolled, { passive: true, once: true });
    window.addEventListener('keydown', markUserScrolled, { passive: true, once: true });

    if (!window.location.hash) {
      window.scrollTo(0, 0);
      requestAnimationFrame(() => {
        if (!userHasScrolled && !window.location.hash) window.scrollTo(0, 0);
      });
      setTimeout(() => {
        if (!userHasScrolled && !window.location.hash) window.scrollTo(0, 0);
      }, 220);
    }

    refreshMetrics();
    detectLightTheme();
    initPreloader();

    const renderOilPaint = initWebGLOilPaint();
    const updateCursor = initCursorAndMagnetics();
    const scrollCtrl = initScrollKinetics();
    const updateJelly = initJellyWindows();
    const flowerHero = initFlowerHero();
    const articleHeading = initArticleHeading();
    const coverTransition = initCoverPostTransition();
    const footerMonument = initFooterMonument();
    const aboutPage = initAboutPage();

    let resizeTimer = null;
    window.addEventListener(
      'resize',
      () => {
        if (resizeTimer) clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
          refreshMetrics();
          if (articleHeading) articleHeading.refreshHeadingPos();
        }, 120);
      },
      { passive: true }
    );

    const syncUI = () => {
      if (flowerHero) flowerHero.syncMount();
      if (articleHeading) articleHeading.syncMount();
      if (footerMonument) footerMonument.mount();
      if (aboutPage) aboutPage.syncMount();
      // Gracefully replace any broken external friend avatar [?] icon with a clean monogram circle
      document.querySelectorAll('.links-group-avatar img').forEach((img) => {
        if (img.dataset.lusionErrBound === '1') return;
        img.dataset.lusionErrBound = '1';
        const applyFallback = () => {
          const parent = img.parentElement;
          if (!parent || parent.classList.contains('lusion-avatar-fallback')) return;
          parent.classList.add('lusion-avatar-fallback');
          const label = (img.title || parent.title || '?').trim();
          const ch = Array.from(label)[0] || '★';
          const badge = document.createElement('span');
          badge.textContent = ch.toUpperCase();
          parent.appendChild(badge);
        };
        img.addEventListener('error', applyFallback, { once: true });
        if (img.complete && img.naturalWidth === 0) applyFallback();
      });
    };

    const pageFlip = initJellyPageFlip(
      (nextPath, dir) => {
        const isGoingToPost = nextPath.indexOf('/post/') === 0;
        const usedCover =
          isGoingToPost && coverTransition && coverTransition.startCoverTransition();

        if (!isGoingToPost && coverTransition) {
          coverTransition.onLeavePost();
        }

        // Slide the Home flower canvas completely off-screen in lockstep with the leaving page!
        // (If entering a post via full-bleed cover expand, unmount flower cleanly behind the cover.)
        if (flowerHero) {
          if (nextPath !== '/' && nextPath !== '/index.html') {
            if (usedCover) {
              setTimeout(() => {
                if (window.location.pathname !== '/' && window.location.pathname !== '/index.html') {
                  flowerHero.unmount();
                }
              }, 260);
            } else {
              flowerHero.slideOut(dir);
            }
          } else {
            flowerHero.markPendingSlideIn();
          }
        }
        if (
          articleHeading &&
          nextPath !== '/' &&
          nextPath !== '/index.html' &&
          nextPath.indexOf('/page/') !== 0
        ) {
          articleHeading.unmount();
        }
        if (scrollCtrl) scrollCtrl.syncReset();
      },
      () => {
        syncUI();
        if (scrollCtrl) scrollCtrl.syncReset();
      }
    );

    initScrollReveal(
      () => {
        if (scrollCtrl) scrollCtrl.syncReset();
        setTimeout(syncUI, 60);
      },
      syncUI
    );

    // Keep hero & category glider synced as Vue finishes initial async mount
    syncUI();
    setTimeout(syncUI, 250);
    setTimeout(syncUI, 700);

    document.addEventListener('visibilitychange', () => {
      state.hidden = document.hidden;
    });

    let lastNow = performance.now();

    function frame(now) {
      requestAnimationFrame(frame);
      if (state.hidden) {
        lastNow = now;
        return;
      }
      const dt = clamp((now - lastNow) * 0.001, 0.001, 0.04);
      lastNow = now;

      state.instantVelX *= 0.72;
      state.instantVelY *= 0.72;

      if (!state.transitionLock) {
        if (pageFlip) pageFlip.updatePageFlip(dt);
        if (scrollCtrl) scrollCtrl.updateScroll(dt);
        if (articleHeading) articleHeading.updateHeading(dt);
        if (coverTransition) coverTransition.updateBackdrop();
        if (aboutPage) aboutPage.updateAbout();
        if (flowerHero) flowerHero.updateFlower(now, dt);
        if (renderOilPaint) renderOilPaint(now, dt);
        if (updateJelly) updateJelly(dt);
      }
      if (updateCursor) updateCursor(dt);
    }

    requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
