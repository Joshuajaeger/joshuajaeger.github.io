import { createSwarm, type Swarm } from './swarm';

/*
 * The Computational Curiosity game.
 *
 * 1. On load the title gathers out of scattered particles.
 * 2. Rest the pointer on the title to send it flying as a black flock. The hover needed
 *    before each of the four flights is 10, 5, 5, then 2 seconds. A flight lasts 10 s the
 *    first time, then 5-20 s; a click on empty space lands it early.
 *    On touch screens there are three flights, started by tapping the title 2, 4, then 7
 *    times; while it flies, drag a finger and the flock follows (it lands on its own).
 * 3. Then the title turns shy and skips instantly away from the pointer (4 skips). On touch
 *    screens the 8th tap in a row makes the first skip, then every touch does (8 skips).
 * 4. After the skips it becomes a terminal and types a question. Five seconds later it
 *    glitches away in three cyan/pink chroma bursts. After three seconds of blank screen
 *    the title glitches back in with four bursts.
 * 5. The game starts over.
 */

// ---------------------------------------------------------------- settings

/** Hover needed before each of the four flights, in ms. */
const HOVER_WAIT = [10_000, 5_000, 5_000, 2_000];
/** Touch screens: taps on the title needed before each of the three flights. */
const TAPS = [2, 4, 7];
/** Touch screens: after the flights, the title skips away for the first time on this tap. */
const SHY_TAPS = 8;
/** Taps further apart than this (ms) start counting again. */
const TAP_GAP = 1_500;
/** First flight length, then a random length for the later ones, in ms. */
const FIRST_FLIGHT = 10_000;
const laterFlight = () => 5_000 + Math.random() * 15_000;
/** Skips away from the pointer before the terminal appears (mouse / touch screen). */
const SKIPS = 4;
const SKIPS_TOUCH = 8;
/** The question the terminal types. */
const QUESTION = 'do you miss to play with me?';
/** Wait after the question is typed before it glitches away, in ms. */
const BEFORE_GLITCH = 5_000;
/** Chroma glitch bursts as the question disappears, and as the title comes back. */
const GLITCHES_OUT = 3;
const GLITCHES_IN = 4;
/** Blank screen between the question vanishing and the title coming back, in ms. */
const BLANK_MS = 3_000;

// ---------------------------------------------------------------- setup

const title = document.getElementById('t') as HTMLElement;
const ORIGINAL = title.textContent ?? '';

let swarm: Swarm | null = null;
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  try {
    swarm = createSwarm({
      targets: title,
      trigger: 'land',
      touchLands: false, // on phones a touch is for dragging the flock, not landing it
      maxGrains: innerWidth < 700 ? 350_000 : 900_000,
    });
  } catch (err) {
    console.warn(err);
  }
}
if (!swarm) title.classList.remove('swarm-hidden'); // no WebGL2: just show the title

// ---------------------------------------------------------------- game state

let flights = 0;          // flights in this round
let flying = false;
let terminalMode = false;
let skips = 0;
let hoverTimer = 0;
let flightTimer = 0;
let landedAt = 0;
let lastSkip = 0;
let busyUntil = 0;
let hoverNeeded = HOVER_WAIT[0];
let taps = 0;            // touch: taps on the title so far
let lastTap = 0;

const cancelHover = () => { clearTimeout(hoverTimer); hoverTimer = 0; };

const overTitle = (x: number, y: number) => {
  const r = title.getBoundingClientRect();
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
};

const moveTitle = (dx: number, dy: number) => {
  title.style.transition = 'none';
  title.style.transform = dx || dy ? `translate(${dx}px, ${dy}px)` : '';
};

function landed(): void {
  flying = false;
  clearTimeout(flightTimer);
  hoverNeeded = HOVER_WAIT[flights] ?? laterFlight();
  landedAt = Date.now();
  taps = 0;
}

function startFlight(): void {
  hoverTimer = 0;
  if (!swarm || flying) return;
  swarm.fly();
  flying = true;
  flights++;
  const s = swarm;
  flightTimer = window.setTimeout(() => { landed(); s.land(); }, flights === 1 ? FIRST_FLIGHT : laterFlight());
}

/** Jump instantly to a random spot on screen that the pointer is not touching. */
function skipAway(px: number, py: number): void {
  const baseX = title.offsetLeft, baseY = title.offsetTop;
  const w = title.offsetWidth, h = title.offsetHeight, margin = 12;
  let pick: [number, number] | null = null, farthest: [number, number] = [baseX, baseY], best = -1;
  for (let i = 0; i < 60; i++) {
    const x = margin + Math.random() * Math.max(0, innerWidth - w - 2 * margin);
    const y = margin + Math.random() * Math.max(0, innerHeight - h - 2 * margin);
    const cx = Math.max(x, Math.min(px, x + w)), cy = Math.max(y, Math.min(py, y + h));
    const d = Math.hypot(px - cx, py - cy);
    if (d > best) { best = d; farthest = [x, y]; }
    if (d > 70) { pick = [x, y]; break; }
  }
  const [x, y] = pick ?? farthest;
  moveTitle(x - baseX, y - baseY);
}

// ---------------------------------------------------------------- terminal and ending glitch

function resetRound(fadeIn = true): void {
  title.classList.remove('term');
  title.textContent = ORIGINAL;
  moveTitle(0, 0);
  if (fadeIn) {
    title.style.opacity = '0';
    title.style.transition = 'opacity .8s';
    requestAnimationFrame(() => requestAnimationFrame(() => { title.style.opacity = '1'; }));
  }
  flying = false; flights = 0; skips = 0; terminalMode = false; taps = 0;
  hoverNeeded = HOVER_WAIT[0];
  busyUntil = Date.now() + 900;
  landedAt = 0;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** One random frame of the glitch: where the cyan and pink copies tear to, and how the text jolts. */
function glitchFrame(): void {
  const st = title.style;
  const top = rand(0, 60), slice = Math.random() < 0.3 ? 100 - top : rand(8, 100 - top);
  st.setProperty('--cx', `${-rand(0.03, 0.13).toFixed(3)}em`);
  st.setProperty('--cy', `${rand(-0.025, 0.025).toFixed(3)}em`);
  st.setProperty('--c1', `${top.toFixed(0)}%`);
  st.setProperty('--c2', `${(100 - top - slice).toFixed(0)}%`);
  const ptop = rand(0, 60), pslice = Math.random() < 0.3 ? 100 - ptop : rand(8, 100 - ptop);
  st.setProperty('--px', `${rand(0.03, 0.13).toFixed(3)}em`);
  st.setProperty('--py', `${rand(-0.025, 0.025).toFixed(3)}em`);
  st.setProperty('--p1', `${ptop.toFixed(0)}%`);
  st.setProperty('--p2', `${(100 - ptop - pslice).toFixed(0)}%`);
  st.setProperty('--mx', `${rand(-0.045, 0.045).toFixed(3)}em`);
  st.setProperty('--sk', `${rand(-9, 9).toFixed(1)}deg`);
  st.setProperty('--mo', Math.random() < 0.25 ? rand(0.2, 0.6).toFixed(2) : '1');
  // sometimes a horizontal band of the black text drops out
  const y = rand(15, 80), h = rand(3, 12);
  st.setProperty('--mclip', Math.random() < 0.55
    ? `polygon(0 0,100% 0,100% ${y}%,0 ${y}%,0 ${y + h}%,100% ${y + h}%,100% 100%,0 100%)`
    : 'none');
}

/**
 * Neon chroma glitch: `bursts` short, random bursts in which cyan and pink copies of the
 * text tear off sideways in slices and the black text jolts ("zzz zzz zzz").
 * The look is the .zz class in styles.css; every frame is randomised here.
 */
function chromaGlitch(bursts: number, done?: () => void): void {
  title.dataset.text = title.firstChild?.textContent ?? title.textContent ?? '';
  let n = 0;
  const burst = () => {
    title.classList.add('zz');
    const frames = 3 + Math.floor(Math.random() * 4);
    let f = 0;
    const frame = () => {
      glitchFrame();
      if (++f < frames) { setTimeout(frame, rand(30, 75)); return; }
      setTimeout(() => {
        title.classList.remove('zz');
        if (++n < bursts) setTimeout(burst, rand(140, 520));
        else done?.();
      }, rand(30, 70));
    };
    frame();
  };
  burst();
}

/**
 * The ending: a while after the question is typed it glitches 3 times and is gone. Three
 * seconds of blank screen, then the title glitches back in with 4 bursts and settles.
 */
function ending(): void {
  busyUntil = Infinity;
  chromaGlitch(GLITCHES_OUT, () => {
    title.style.visibility = 'hidden';
    setTimeout(() => {
      resetRound(false);
      title.style.visibility = '';
      busyUntil = Infinity;
      chromaGlitch(GLITCHES_IN, () => { busyUntil = Date.now() + 600; });
    }, BLANK_MS);
  });
}

function terminal(): void {
  terminalMode = true;
  cancelHover();
  moveTitle(0, 0);
  title.classList.add('term');
  title.textContent = '';
  const text = document.createTextNode('');
  const caret = document.createElement('span');
  caret.className = 'cur';
  title.append(text, caret);
  let i = 0;
  const type = () => {
    if (i < QUESTION.length) {
      text.data += QUESTION[i++];
      setTimeout(type, 55 + Math.random() * 95);
    } else {
      setTimeout(ending, BEFORE_GLITCH);
    }
  };
  setTimeout(type, 1100);
}

// ---------------------------------------------------------------- input

function onPointer(e: PointerEvent): void {
  if (flying || terminalMode || Date.now() < busyUntil) return;
  if (!overTitle(e.clientX, e.clientY)) { cancelHover(); return; }
  const touch = e.pointerType !== 'mouse';
  if (touch && e.type !== 'pointerdown') return; // touch screens only count taps
  const now = Date.now();
  if (flights >= (touch ? TAPS.length : HOVER_WAIT.length)) {
    // shy: skip away (once the last flight has fully landed)
    cancelHover();
    if (now - landedAt <= 4_500 || now - lastSkip <= 150) return;
    if (touch && skips === 0) {
      // on touch the first skip only comes on the SHY_TAPS-th tap in a row
      if (now - lastTap > TAP_GAP) taps = 0;
      lastTap = now;
      if (++taps < SHY_TAPS) return;
      taps = 0;
    }
    lastSkip = now;
    skipAway(e.clientX, e.clientY);
    if (++skips >= (touch ? SKIPS_TOUCH : SKIPS)) { terminalMode = true; setTimeout(terminal, 700); }
    return;
  }
  if (touch) {
    // touch screens have no hover: count taps on the title instead
    if (now - lastTap > TAP_GAP) taps = 0;
    lastTap = now;
    if (++taps >= TAPS[flights]) { taps = 0; startFlight(); }
    return;
  }
  if (!hoverTimer) hoverTimer = window.setTimeout(startFlight, hoverNeeded);
}

addEventListener('pointermove', onPointer);
addEventListener('pointerdown', onPointer);
// a mouse click on empty space lands a flight early (the swarm does the landing itself)
addEventListener('pointerdown', e => { if (flying && !terminalMode && e.pointerType === 'mouse' && !title.contains(e.target as Node)) landed(); });
addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') cancelHover(); });
addEventListener('pointercancel', cancelHover);
document.documentElement.addEventListener('mouseleave', cancelHover);
addEventListener('blur', cancelHover);
addEventListener('resize', () => { if (!terminalMode) moveTitle(0, 0); });
