import { VS_QUAD, FS_SIM, FS_DIFF, VS_GRAIN, FS_GRAIN, FS_COMP } from './shaders';

/*
 * Swarm — make the text of any element take off as a flock of grains.
 *
 *   import { createSwarm } from './swarm';
 *   const swarm = createSwarm({ targets: 'h1', trigger: 'land' });
 *   swarm.fly();  swarm.land();  swarm.destroy();
 *
 * How it works: a transparent canvas is laid over the viewport. The target elements keep
 * their layout but their glyphs are made transparent; each glyph is re-drawn at the exact
 * spot the browser placed it onto a 2D canvas, and every inked pixel of that picture becomes
 * one grain in a WebGL2 simulation. Needs WebGL2 + EXT_color_buffer_float; without them
 * createSwarm returns null and the page is left untouched.
 */

export interface SwarmOptions {
  /** Elements (or a CSS selector) whose text becomes the flock. */
  targets: string | Element | Element[];
  /**
   * 'click': click empty space to fly, again to land.
   * 'land':  a click on empty space only lands a flight; start flights with fly().
   * 'none':  call fly()/land() yourself.
   */
  trigger?: 'click' | 'land' | 'none';
  /**
   * On load, the grains start scattered at random over the screen and gather into the text.
   * Put class="swarm-hidden" on the targets in your HTML so the text does not flash first.
   * Default true.
   */
  intro?: boolean;
  /** How long the gathering intro runs, in ms. Default 5600. */
  introMs?: number;
  /** While flying, the flock follows the pointer. Default true. */
  chase?: boolean;
  /** Whether a touch (not a mouse click) on empty space lands a flight. Default true. */
  touchLands?: boolean;
  /** Upper bound on grains; lower it for weak GPUs. Default 900 000. */
  maxGrains?: number;
  /** Two CSS colours the grains take on while in flight, e.g. ['#00e5ff', '#ff2bd6']. */
  tint?: [string, string];
  /** 0..1, how strongly flying grains take the tint. Default 1. */
  tintStrength?: number;
  /** z-index of the overlay canvas. Default 2147483000. */
  zIndex?: number;
}

export interface Swarm {
  fly(from?: Element): void;
  land(): void;
  /**
   * 0..1: how strongly the next flights take the tint colours. Above 0, a flight becomes the
   * glitch: grains implode into the centre, explode out to the edges, hang there, and snap
   * back into the letters (about 2 s; call stop() after that).
   */
  tint(strength: number): void;
  /** End any flight at once: grains vanish, the real text shows again. */
  stop(): void;
  /** Seconds since the current flight began, by the animation's own clock; -1 when not flying. */
  flightTime(): number;
  /** Re-read the text (call after you change it by script). */
  refresh(): void;
  destroy(): void;
}

type Prog = { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> };
type State = { pos: WebGLTexture; vel: WebGLTexture; fb: WebGLFramebuffer };
type Mode = 'rest' | 'fly' | 'land';

const HAZE: [number, number, number] = [0.72, 0.74, 0.82];
const MAX_ACC_PIXELS = 4.4e6;
const HIDE_CLASS = 'swarm-hidden';

export function createSwarm(opts: SwarmOptions): Swarm | null {
  const targets: HTMLElement[] =
    typeof opts.targets === 'string' ? Array.from(document.querySelectorAll<HTMLElement>(opts.targets))
    : Array.isArray(opts.targets) ? (opts.targets as HTMLElement[]) : [opts.targets as HTMLElement];
  if (!targets.length) return null;
  const trigger = opts.trigger ?? 'click';
  const maxGrains = opts.maxGrains ?? 900_000;
  const rgb = (c: string): [number, number, number] => {
    const x = document.createElement('canvas').getContext('2d')!;
    x.fillStyle = c; x.fillRect(0, 0, 1, 1);
    const d = x.getImageData(0, 0, 1, 1).data;
    return [d[0] / 255, d[1] / 255, d[2] / 255];
  };
  const tintA = opts.tint ? rgb(opts.tint[0]) : [0, 0, 0] as [number, number, number];
  const tintB = opts.tint ? rgb(opts.tint[1]) : tintA;
  let tintK = opts.tint ? (opts.tintStrength ?? 1) : 0;
  let boom = false; // vortex implosion + explosion at the start of tinted flights
  const chase = opts.chase ?? true;

  const canvas = document.createElement('canvas');
  Object.assign(canvas.style, {
    position: 'fixed', left: '0', top: '0', width: '100%', height: '100%',
    pointerEvents: 'none', zIndex: String(opts.zIndex ?? 2147483000),
  });
  const maybeGl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
  if (!maybeGl || !maybeGl.getExtension('EXT_color_buffer_float')) return null;
  const gl: WebGL2RenderingContext = maybeGl;
  document.body.appendChild(canvas);

  // The real text keeps its layout (and stays editable) but draws nothing: the canvas draws it.
  const style = document.createElement('style');
  style.textContent = `.${HIDE_CLASS}, .${HIDE_CLASS} * { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; text-decoration-color: transparent !important; }`;
  document.head.appendChild(style);
  // At rest the real text shows as usual; only while grains are off home does the canvas draw it.
  const savedCaret = targets.map(el => el.style.caretColor);
  // Only targets on screen when a flight starts take part; the rest stay ordinary text.
  let hidden = false;
  let active: HTMLElement[] = [];
  const inView = (el: Element) => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
  const setHidden = (h: boolean) => {
    if (h === hidden) return;
    hidden = h;
    if (h) {
      active = targets.filter(inView);
      active.forEach(el => { el.style.caretColor = getComputedStyle(el).color; el.classList.add(HIDE_CLASS); });
    } else {
      targets.forEach((el, i) => { el.classList.remove(HIDE_CLASS); el.style.caretColor = savedCaret[i]; });
      active = [];
    }
  };

  // ------------------------------------------------------------ GL helpers

  const compile = (type: number, src: string): WebGLShader => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
    return s;
  };
  const program = (vs: string, fs: string): Prog => {
    const p = gl.createProgram()!;
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
    const u: Prog['u'] = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < n; i++) {
      const name = gl.getActiveUniform(p, i)!.name.replace(/\[0\]$/, '');
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p, u };
  };
  const setParams = (filter: number) => {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  };
  const tex = (w: number, h: number, internal: number, filter: number): WebGLTexture => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, internal, w, h);
    setParams(filter);
    return t;
  };
  const fbo = (ts: WebGLTexture[]): WebGLFramebuffer => {
    const f = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    ts.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
    gl.drawBuffers(ts.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    return f;
  };
  const bind = (unit: number, t: WebGLTexture | null) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };
  const quad = () => gl.drawArrays(gl.TRIANGLES, 0, 3);

  const pSim = program(VS_QUAD, FS_SIM), pDiff = program(VS_QUAD, FS_DIFF);
  const pGrain = program(VS_GRAIN, FS_GRAIN), pComp = program(VS_QUAD, FS_COMP);
  gl.bindVertexArray(gl.createVertexArray());

  // ------------------------------------------------------------ sizes and buffers

  let W = 0, H = 0, PW = 0, PH = 0, dpr = 1;
  let cell = 1, GW = 0, GH = 0, D = 1000;
  let state: State[] = [], cur = 0;
  let acc: { t: WebGLTexture; fb: WebGLFramebuffer } | null = null, accW = 0, accH = 0;
  const pageTex = [gl.createTexture()!, gl.createTexture()!];
  let pageCur = 0, pageReady = false;
  const pageCanvas = document.createElement('canvas');
  const pctx = pageCanvas.getContext('2d')!;

  function allocate(): void {
    state.forEach(s => { gl.deleteTexture(s.pos); gl.deleteTexture(s.vel); gl.deleteFramebuffer(s.fb); });
    if (acc) { gl.deleteTexture(acc.t); gl.deleteFramebuffer(acc.fb); }
    cell = Math.max(1, Math.sqrt((W * H) / maxGrains));
    GW = Math.ceil(W / cell); GH = Math.ceil(H / cell);
    D = H * 1.35;
    state = [0, 1].map(() => {
      const pos = tex(GW, GH, gl.RGBA16F, gl.NEAREST), vel = tex(GW, GH, gl.RGBA16F, gl.NEAREST);
      const fb = fbo([pos, vel]);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      return { pos, vel, fb };
    });
    const k = Math.min(1, Math.sqrt(MAX_ACC_PIXELS / (PW * PH)));
    accW = Math.max(2, Math.round(PW * k)); accH = Math.max(2, Math.round(PH * k));
    const t = tex(accW, accH, gl.RGBA16F, gl.LINEAR);
    acc = { t, fb: fbo([t]) };
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // ------------------------------------------------------------ text -> picture

  // Each text node's real colour, read with the hiding class briefly lifted.
  function readColors(): Map<Element, string> {
    const map = new Map<Element, string>();
    active.forEach(el => el.classList.remove(HIDE_CLASS));
    for (const el of active) {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const p = n.parentElement!;
        if (!map.has(p)) map.set(p, getComputedStyle(p).color);
      }
    }
    if (hidden) active.forEach(el => el.classList.add(HIDE_CLASS));
    return map;
  }

  // Draw every glyph of the targets exactly where the browser laid it out.
  function rasterize(): void {
    pageCanvas.width = PW; pageCanvas.height = PH;
    pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    pctx.clearRect(0, 0, W, H);
    pctx.textBaseline = 'alphabetic';
    const colors = readColors();
    const range = document.createRange();
    for (const el of active) {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
        const p = node.parentElement!;
        const cs = getComputedStyle(p);
        if (cs.visibility === 'hidden' || cs.display === 'none') continue;
        pctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        pctx.fillStyle = colors.get(p) ?? '#000';
        const ascent = pctx.measureText('Hg').fontBoundingBoxAscent;
        const text = node.data;
        for (let i = 0; i < text.length; i++) {
          const ch = text[i];
          if (/\s/.test(ch)) continue;
          range.setStart(node, i); range.setEnd(node, i + 1);
          const r = range.getClientRects()[0];
          if (!r || r.bottom < 0 || r.top > H || r.right < 0 || r.left > W) continue;
          pctx.fillText(ch, r.left, r.top + ascent);
        }
      }
    }
  }

  function upload(): void {
    if (!W || !H) return;
    rasterize();
    pageCur = 1 - pageCur;
    const put = (t: WebGLTexture) => {
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pageCanvas);
      setParams(gl.LINEAR);
    };
    put(pageTex[pageCur]);
    if (!pageReady) { put(pageTex[1 - pageCur]); pageReady = true; } // nothing counts as changed the first time
  }

  // ------------------------------------------------------------ state

  let mode: Mode = 'rest', clock = 0, modeT = 0, simNow = 0, activeUntil = 0;
  let idle = true, intro = false, touched = false, nextSpell = 6.2, seed = 1;
  let origin: [number, number] = [0, 0];
  let lastNow = 0, scheduled = false, pendingDiff = false, dead = false;
  let scatterNow = false, homeK = 1; // intro: scatter once, then home at half speed
  const ptr = { x: -1e4, y: -1e4, t: 0, strike: 0 };
  const chaser = { x: 0, y: 0, w: 0 }; // smoothed pointer the flock steers towards
  const typing = { el: null as HTMLElement | null, until: 0, w: 0 };
  const hold = new Float32Array(4);
  const write = { x: 0, y: 0, z: 0, tx: 0, ty: 0 };

  const rectOf = (el: Element): [number, number, number, number] => {
    const r = el.getBoundingClientRect();
    return [r.left, r.top, r.width, r.height];
  };
  const request = () => {
    if (scheduled || dead) return;
    scheduled = true;
    requestAnimationFrame(frame);
  };
  const wake = (ms: number) => { activeUntil = Math.max(activeUntil, performance.now() + ms); idle = false; request(); };

  function fly(from: Element = targets[0]): void {
    if (mode === 'fly') return;
    homeK = 1;
    setHidden(true); upload();
    mode = 'fly'; modeT = 0; idle = false; clock = 2.5; nextSpell = 6.2;
    const r = rectOf(from); origin = [r[0] + r[2] / 2, r[1] + r[3] / 2];
    request();
  }
  function land(): void {
    if (mode !== 'fly') return;
    mode = 'land'; modeT = 0; intro = false;
    request();
  }

  // ------------------------------------------------------------ passes

  const simTarget = () => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, state[1 - cur].fb);
    gl.viewport(0, 0, GW, GH); gl.disable(gl.BLEND);
  };
  const bindState = (p: Prog) => {
    bind(0, state[cur].pos); bind(1, state[cur].vel);
    gl.uniform1i(p.u.uPos, 0); gl.uniform1i(p.u.uVel, 1);
  };

  function updateHold(dt: number): void {
    const want = typing.el && simNow < typing.until;
    typing.w = want ? Math.min(1, typing.w + dt * 1.5) : typing.w * (1 - Math.min(1, dt * 2.2));
    if (typing.el) {
      const t = rectOf(typing.el);
      hold.set([t[0] - 8, t[1] - 4, t[2] + 16, t[3] + 8]);
      // lift the words towards the viewer so they fill the sky without leaving it
      const sc = Math.max(1, Math.min(1.5, (0.84 * W) / t[2], (0.46 * H) / t[3]));
      write.x = t[0] + t[2] / 2; write.y = t[1] + t[3] / 2; write.z = D * (1 - 1 / sc);
      write.tx = W / 2; write.ty = H * 0.4;
    }
  }

  function step(dt: number): void {
    clock += dt; modeT += dt; simNow += dt;
    updateHold(dt);
    simTarget();
    gl.useProgram(pSim.p); bindState(pSim);
    const u = pSim.u;
    gl.uniform2f(u.uSize, W, H); gl.uniform2f(u.uOrigin, origin[0], origin[1]);
    gl.uniform1f(u.uCell, cell); gl.uniform1f(u.uD, D); gl.uniform1f(u.uTime, clock); gl.uniform1f(u.uDt, dt);
    gl.uniform1f(u.uFlyT, mode === 'fly' ? modeT : -1); gl.uniform1f(u.uLandT, mode === 'land' ? modeT : -1);
    gl.uniform4fv(u.uHold, hold); gl.uniform1f(u.uHoldW, typing.w < 0.003 ? 0 : typing.w);
    const age = (performance.now() - ptr.t) / 1000;
    const strength = Math.max(0, 1 - age / 1.6) * 9000 + ptr.strike * 60000;
    ptr.strike *= Math.pow(0.02, dt);
    gl.uniform4f(u.uPtr, ptr.x, ptr.y, strength, 120 + 160 * Math.min(1, ptr.strike * 3 + 0.25));
    gl.uniform4f(u.uWrite, write.x, write.y, write.z, mode === 'fly' ? 1 : 0);
    gl.uniform2f(u.uWriteTo, write.tx, write.ty);
    gl.uniform1f(u.uScatter, typing.el && mode === 'fly' && simNow > typing.until ? Math.max(0, 1 - (simNow - typing.until) / 0.9) : 0);
    gl.uniform1f(u.uScat, scatterNow ? 1 : 0); scatterNow = false;
    gl.uniform1f(u.uHomeK, homeK);
    gl.uniform1f(u.uBoom, boom && mode === 'fly' && modeT < 3 ? modeT : -1);
    // the flock eases towards the pointer while flying
    const on = chase && ptr.x > -5000 && mode === 'fly' ? 1 : 0;
    if (ptr.x > -5000) {
      if (chaser.w < 0.01) { chaser.x = ptr.x; chaser.y = ptr.y; }
      const k = Math.min(1, dt * 2.5);
      chaser.x += (ptr.x - chaser.x) * k; chaser.y += (ptr.y - chaser.y) * k;
    }
    chaser.w += (on - chaser.w) * Math.min(1, dt * 1.5);
    gl.uniform3f(u.uChase, chaser.x, chaser.y, chaser.w);
    quad(); cur = 1 - cur;

    if (mode === 'land' && modeT > 4.2) { mode = 'rest'; activeUntil = performance.now() + 600; }
    // every so often the first target writes itself across the sky
    if (mode === 'fly' && !intro && simNow > typing.until + 3 && modeT > nextSpell) {
      typing.el = targets[0]; typing.until = simNow + 2.6; nextSpell = modeT + 13;
    }
  }

  function clearState(): void {
    for (const s of state) { gl.bindFramebuffer(gl.FRAMEBUFFER, s.fb); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
    idle = true;
  }

  function diffKick(): void {
    simTarget(); gl.useProgram(pDiff.p); bindState(pDiff);
    bind(2, pageTex[pageCur]); bind(3, pageTex[1 - pageCur]);
    gl.uniform1i(pDiff.u.uPage, 2); gl.uniform1i(pDiff.u.uPrev, 3);
    gl.uniform2f(pDiff.u.uSize, W, H); gl.uniform1f(pDiff.u.uCell, cell); gl.uniform1i(pDiff.u.uSeed, 20 + (seed++ % 1000));
    quad(); cur = 1 - cur;
  }

  function draw(): void {
    if (!idle) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, acc!.fb); gl.viewport(0, 0, accW, accH);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(pGrain.p);
      bind(0, state[cur].pos); bind(1, state[cur].vel); bind(2, pageTex[pageCur]);
      const g = pGrain.u;
      gl.uniform1i(g.uPos, 0); gl.uniform1i(g.uVel, 1); gl.uniform1i(g.uPage, 2);
      gl.uniform2f(g.uSize, W, H); gl.uniform2i(g.uGrid, GW, GH);
      gl.uniform1f(g.uCell, cell); gl.uniform1f(g.uD, D); gl.uniform1f(g.uPx, accW / W);
      gl.uniform3f(g.uHaze, ...HAZE);
      gl.uniform3f(g.uTintA, ...tintA); gl.uniform3f(g.uTintB, ...tintB); gl.uniform1f(g.uTint, tintK);
      gl.drawArrays(gl.POINTS, 0, GW * GH);
      gl.disable(gl.BLEND);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, PW, PH);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(pComp.p);
    bind(0, state[cur].pos); bind(2, pageTex[pageCur]); bind(5, acc!.t);
    const c = pComp.u;
    gl.uniform1i(c.uPos, 0); gl.uniform1i(c.uPage, 2); gl.uniform1i(c.uAcc, 5);
    gl.uniform2f(c.uRes, PW, PH); gl.uniform2f(c.uSize, W, H); gl.uniform1f(c.uCell, cell);
    gl.uniform2i(c.uGrid, GW, GH); gl.uniform1f(c.uIdle, idle ? 1 : 0); gl.uniform1f(c.uShow, hidden ? 1 : 0);
    quad();
  }

  function frame(now: number): void {
    scheduled = false;
    if (!W || dead) return;
    if (pendingDiff) { pendingDiff = false; if (mode !== 'fly') { diffKick(); wake(1900); } }
    const animating = mode !== 'rest' || now < activeUntil;
    if (animating) step(Math.min(1 / 30, Math.max(1 / 240, (now - lastNow) / 1000)));
    else if (!idle) { clearState(); setHidden(false); }
    lastNow = now;
    draw();
    if (animating) request();
  }

  // ------------------------------------------------------------ input

  const isTarget = (n: EventTarget | null) => n instanceof Node && targets.some(t => t.contains(n));
  const onKey = (e: KeyboardEvent) => {
    touched = true;
    if (mode === 'fly') intro = false;
    if (e.key === 'Escape') land();
  };
  const onMove = (e: PointerEvent) => { ptr.x = e.clientX; ptr.y = e.clientY; ptr.t = performance.now(); };
  const onDown = (e: PointerEvent) => {
    touched = true;
    onMove(e);
    const el = e.target as Element;
    if (isTarget(el) || mode === 'fly') ptr.strike = mode === 'fly' ? 1 : 0;
    if (trigger === 'none' || isTarget(el) || el.closest('a,button,input,textarea,select,label,[contenteditable]')) return;
    if (mode === 'fly') { if (e.pointerType === 'mouse' || opts.touchLands !== false) land(); }
    else if (mode === 'rest' && trigger === 'click') fly();
  };
  const onInput = (e: Event) => {
    if (!isTarget(e.target)) return;
    upload();
    if (mode === 'fly') {
      typing.el = targets.find(t => t.contains(e.target as Node)) ?? null;
      typing.until = simNow + 2.6;
    } else if (hidden) pendingDiff = true; // at rest the edit is just ordinary HTML
    request();
  };
  // Layout can move under us (scrolling, fonts, resizes): re-read the text when it settles.
  let reTimer = 0;
  const refreshSoon = () => { clearTimeout(reTimer); reTimer = window.setTimeout(() => { if (hidden) { upload(); request(); } }, 60); };

  addEventListener('keydown', onKey, true);
  addEventListener('pointermove', onMove);
  addEventListener('pointerdown', onDown);
  document.addEventListener('input', onInput);
  addEventListener('scroll', refreshSoon, true);

  // ------------------------------------------------------------ size and start

  let first = true;
  function resize(pw: number, ph: number): void {
    W = canvas.clientWidth; H = canvas.clientHeight; PW = pw; PH = ph; dpr = pw / W;
    if (!W || !H) return;
    canvas.width = PW; canvas.height = PH;
    allocate();
    upload();
    mode = 'rest'; idle = true; activeUntil = 0; setHidden(false);
    request();
    if (first) { first = false; start(); }
  }
  const ro = new ResizeObserver(entries => {
    const e = entries[0];
    const b = e.devicePixelContentBoxSize?.[0];
    if (b) resize(b.inlineSize, b.blockSize);
    else resize(Math.round(e.contentRect.width * devicePixelRatio), Math.round(e.contentRect.height * devicePixelRatio));
  });
  ro.observe(canvas);
  const ro2 = new ResizeObserver(refreshSoon);
  targets.forEach(t => ro2.observe(t));

  function start(): void {
    const showText = () => targets.forEach(t => { if (!hidden) t.classList.remove(HIDE_CLASS); });
    if (opts.intro === false || matchMedia('(prefers-reduced-motion: reduce)').matches) { showText(); return; }
    // the opening: grains start scattered over the whole screen and gather into the text
    const introMs = opts.introMs ?? 5600;
    const go = () => {
      if (mode !== 'rest') { showText(); return; }
      setHidden(true); upload();
      scatterNow = true; homeK = 0.5;
      setTimeout(() => { homeK = 1; }, introMs);
      wake(introMs);
    };
    (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => setTimeout(go, 120));
  }
  document.fonts?.ready.then(refreshSoon);

  return {
    fly, land,
    tint(strength: number) { tintK = strength; boom = strength > 0; },
    stop() { mode = 'rest'; activeUntil = 0; intro = false; clearState(); setHidden(false); request(); },
    flightTime: () => (mode === 'fly' ? modeT : -1),
    refresh: () => { upload(); request(); },
    destroy() {
      dead = true;
      removeEventListener('keydown', onKey, true);
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerdown', onDown);
      document.removeEventListener('input', onInput);
      removeEventListener('scroll', refreshSoon, true);
      ro.disconnect(); ro2.disconnect();
      setHidden(false);
      style.remove(); canvas.remove();
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
