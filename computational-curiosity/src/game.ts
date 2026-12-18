import { createSwarm, type Swarm } from './swarm';

/*
 * The Computational Curiosity game.
 *
 * 1. On load the title gathers out of scattered particles.
 * 2. Rest the pointer on the title to send it flying as a black flock. The hover needed
 *    before each of the four flights is 10, 5, 5, then 2 seconds. A flight lasts 10 s the
 *    first time, then 5-20 s; a click on empty space lands it early.
 *    On touch screens: tap the title 4, 5, 5, then 4 times instead; while it flies, drag a
 *    finger and the flock follows (touches don't land it, it lands on its own).
 * 3. After four flights the title turns shy and skips instantly away from the pointer
 *    (or from a finger touching it: 8 skips on touch screens, 4 with a mouse).
 * 4. After four skips it becomes a terminal and types a question. Five seconds later it
 *    spirals into a cyan and neon-pink vortex, explodes, and fades into nothing.
 * 5. The title fades back in and the game starts over.
 */

// ---------------------------------------------------------------- settings

/** Hover needed before each of the four flights, in ms. */
const HOVER_WAIT = [10_000, 5_000, 5_000, 2_000];
/** Touch screens: taps on the title needed before each of the four flights. */
const TAPS = [4, 5, 5, 4];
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
/** Wait after typing before the vortex, in ms. */
const BEFORE_BOOM = 5_000;
/** Accent colours for the vortex explosion. */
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

// ---------------------------------------------------------------- terminal and vortex

function resetRound(): void {
  title.classList.remove('term');
  title.textContent = ORIGINAL;
  moveTitle(0, 0);
  title.style.opacity = '0';
  title.style.transition = 'opacity .8s';
  requestAnimationFrame(() => requestAnimationFrame(() => { title.style.opacity = '1'; }));
  flying = false; flights = 0; skips = 0; terminalMode = false; taps = 0;
  hoverNeeded = HOVER_WAIT[0];
  busyUntil = Date.now() + 900;
  landedAt = 0;
}

function vortex(): void {
  title.querySelector('.cur')?.remove();
  const s = swarm;
  if (!s) { resetRound(); return; }
  s.tint(1); // colour and vortex
  s.fly();
  flying = true;
  const canvas = [...document.querySelectorAll<HTMLCanvasElement>('body > canvas')].pop();
  const started = Date.now();
  let fading = false;
  // follow the animation's own clock: fade right after the explosion, then clear everything
  const tick = () => {
    const t = s.flightTime(), late = Date.now() - started > 9_000;
    if (!fading && (t > 1.7 || late)) {
      fading = true;
      if (canvas) { canvas.style.transition = 'opacity .9s'; canvas.style.opacity = '0'; }
    }
    if (fading && (t > 2.75 || t < 0 || late)) {
      resetRound();
      s.stop();
      setTimeout(() => { if (canvas) { canvas.style.transition = 'none'; canvas.style.opacity = ''; } }, 120);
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
      setTimeout(vortex, BEFORE_BOOM);
    }
  };
  setTimeout(type, 1100);
}

// ---------------------------------------------------------------- input

function onPointer(e: PointerEvent): void {
  if (flying || terminalMode || Date.now() < busyUntil) return;
  if (!overTitle(e.clientX, e.clientY)) { cancelHover(); return; }
  if (flights >= 4) {
    // shy: skip away (once the last flight has fully landed)
    cancelHover();
    const now = Date.now();
    if (now - landedAt > 4_500 && now - lastSkip > 150) {
      lastSkip = now;
      skipAway(e.clientX, e.clientY);
      if (++skips >= (e.pointerType === 'mouse' ? SKIPS : SKIPS_TOUCH)) { terminalMode = true; setTimeout(terminal, 700); }
    }
    return;
  }
  if (e.pointerType !== 'mouse') {
    // touch screens have no hover: count taps on the title instead
    if (e.type !== 'pointerdown') return;
    const now = Date.now();
    if (now - lastTap > TAP_GAP) taps = 0;
    lastTap = now;
    if (++taps >= (TAPS[flights] ?? 1)) { taps = 0; startFlight(); }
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
