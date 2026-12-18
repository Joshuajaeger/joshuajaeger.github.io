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
 *    implodes in cyan and neon pink, holds, and explodes straight off the screen. After
 *    two seconds of nothing the title returns with four cyan/pink chroma glitches.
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
/** Wait after typing before the ending, in ms. */
const BEFORE_BOOM = 5_000;
/** Empty screen between the explosion and the title coming back, in ms. */
const BREAK_MS = 2_000;
/** Length of the cyan/pink chroma glitch on the title, in ms (match .zz in styles.css). */
const GLITCH_MS = 1_400;
/** Accent colours for the ending. */
const CYAN = '#00e5ff';
const PINK = '#ff2bd6';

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
      tint: [CYAN, PINK],
      tintStrength: 0,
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
  swarm.tint(0); // ordinary flights are always black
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

/**
 * Neon chroma glitch on the real title: cyan and pink copies tear off sideways in three
 * short bursts ("zzz zzz zzz"), then it settles. The look is the .zz class in styles.css.
 */
function chromaGlitch(): void {
  title.dataset.text = title.textContent ?? '';
  title.classList.remove('zz');
  void title.offsetWidth; // restart the animation
  title.classList.add('zz');
  busyUntil = Date.now() + GLITCH_MS + 300;
  setTimeout(() => title.classList.remove('zz'), GLITCH_MS);
}

/**
 * The ending: the question implodes into its centre, holds there trembling, then BAM - the
 * particles shoot straight out past the edges and are gone. Two seconds of empty screen,
 * then the title comes back with four cyan/pink chroma glitches.
 */
function ending(): void {
  title.querySelector('.cur')?.remove();
  const s = swarm;
  const comeBack = () => {
    title.style.visibility = 'hidden';
    resetRound(false);
    busyUntil = Date.now() + BREAK_MS + GLITCH_MS + 300;
    setTimeout(() => { title.style.visibility = ''; chromaGlitch(); }, BREAK_MS);
  };
  if (!s) { comeBack(); return; }
  s.tint(1); // cyan and pink, with the implode/explode motion
  s.fly();
  flying = true;
  const started = Date.now();
  const tick = () => {
    const t = s.flightTime(), late = Date.now() - started > 9_000;
    if (t > 2.3 || t < 0 || late) { // everything has flown off the screen
      comeBack();
      s.stop();
      return;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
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
      setTimeout(ending, BEFORE_BOOM);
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
