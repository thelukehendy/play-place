/** Web Audio synth + iOS/Android haptics helpers (zero asset files). */
import { getSettings } from './settings';

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (!getSettings().sound) return null;
  try {
    if (!ctx) {
      const AC =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

let iosHapticLabel: HTMLLabelElement | null = null;

function iosTick() {
  try {
    if (!iosHapticLabel) {
      const label = document.createElement('label');
      label.setAttribute('aria-hidden', 'true');
      label.style.cssText =
        'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;pointer-events:none;';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.setAttribute('switch', '');
      input.tabIndex = -1;
      label.appendChild(input);
      document.body.appendChild(label);
      iosHapticLabel = label;
    }
    iosHapticLabel.click();
  } catch {
    /* ignore */
  }
}

export function haptic(pattern: number | number[] = 10) {
  if (!getSettings().haptics) return;
  try {
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
      return;
    }
  } catch {
    /* fall through */
  }
  if (Array.isArray(pattern)) {
    let at = 0;
    pattern.forEach((ms, i) => {
      if (i % 2 === 0) window.setTimeout(iosTick, at);
      at += ms;
    });
  } else {
    iosTick();
  }
}

function beep(
  freq: number,
  durationMs: number,
  gain = 0.075,
  type: OscillatorType = 'triangle',
  delayMs = 0,
  slideTo?: number,
) {
  const ac = audio();
  if (!ac) return;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  const t = ac.currentTime + delayMs / 1000;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), t + durationMs / 1000);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + durationMs / 1000);
  osc.connect(g);
  g.connect(ac.destination);
  osc.start(t);
  osc.stop(t + durationMs / 1000 + 0.02);
}

export function sfxUi() {
  haptic(5);
  beep(420, 40, 0.04, 'sine');
}

export function sfxTap() {
  haptic(6);
  beep(560, 45, 0.055, 'triangle');
}

export function sfxPop() {
  haptic(8);
  beep(320, 85, 0.07, 'sine', 0, 740);
}

export function sfxGood() {
  haptic(12);
  beep(640, 75, 0.07, 'triangle');
  beep(880, 100, 0.07, 'triangle', 60);
}

export function sfxCombo(combo = 1) {
  const c = Math.min(8, Math.max(1, combo));
  const base = 480 * Math.pow(1.09, c - 1);
  haptic(12);
  beep(base, 80, 0.075, 'triangle', 0);
  beep(base * 1.25, 110, 0.075, 'triangle', 55);
}

export function sfxBad() {
  haptic([28, 28, 28]);
  beep(230, 170, 0.08, 'sawtooth', 0, 130);
}

export function sfxAttack() {
  haptic([18, 25, 22]);
  beep(320, 90, 0.08, 'square', 0, 620);
  beep(660, 120, 0.07, 'triangle', 80, 920);
}

export function sfxBoom() {
  haptic([45, 40, 60]);
  beep(160, 260, 0.12, 'sawtooth', 0, 45);
  beep(110, 300, 0.1, 'square', 30, 42);
}

export function sfxEmote(kind: string) {
  haptic(7);
  switch (kind) {
    case 'laugh':
      beep(540, 60, 0.06, 'sine', 0);
      beep(680, 60, 0.06, 'sine', 65);
      beep(820, 80, 0.06, 'sine', 130);
      break;
    case 'fire':
      beep(420, 130, 0.07, 'triangle', 0, 880);
      break;
    case 'shock':
      beep(780, 140, 0.07, 'sine', 0, 340);
      break;
    case 'clap':
      beep(520, 45, 0.06, 'triangle', 0);
      beep(580, 55, 0.06, 'triangle', 85);
      break;
    case 'devil':
      beep(340, 100, 0.07, 'sawtooth', 0, 260);
      beep(280, 120, 0.07, 'sawtooth', 100, 420);
      break;
    default:
      beep(620, 80, 0.06, 'triangle', 0, 840);
  }
}

export function sfxCountdown(n: number) {
  haptic(10);
  beep(400 + (4 - Math.min(3, Math.max(1, n))) * 110, 110, 0.085, 'triangle');
}

export function sfxGo() {
  haptic([20, 30, 25]);
  beep(784, 90, 0.09, 'triangle', 0);
  beep(1047, 170, 0.095, 'triangle', 75);
}

export function sfxWin() {
  haptic([20, 35, 20, 35, 50]);
  [523, 659, 784, 1047].forEach((f, i) => beep(f, 160, 0.085, 'triangle', i * 95));
}

export function sfxLose() {
  haptic([35, 55]);
  [392, 349, 277].forEach((f, i) => beep(f, 190, 0.07, 'sine', i * 130));
}

export function sfxUnlock() {
  haptic([15, 25, 15, 25, 45]);
  [587, 740, 880, 1175].forEach((f, i) => beep(f, 150, 0.085, 'triangle', i * 80));
}

export function installGlobalFeedback() {
  document.addEventListener(
    'click',
    (e) => {
      const target = e.target as HTMLElement | null;
      const btn = target?.closest?.('button') as HTMLButtonElement | null;
      if (!btn || btn.disabled) return;
      if (btn.closest('[data-sfx="off"]')) return;
      if (btn.classList.contains('btn-3d') || btn.classList.contains('nav-tab')) sfxUi();
      else sfxTap();
    },
    { capture: true },
  );
}
