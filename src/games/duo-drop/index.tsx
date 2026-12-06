import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createRng, formatTime } from '../../lib/random';
import { sfxAttack, sfxBad, sfxCombo, sfxGood, sfxPop } from '../../lib/sfx';
import {
  markPlayerFinished,
  sendAttack,
  updatePlayerScore,
} from '../../multiplayer/rooms';
import { Character } from '../../ui/Character';
import { buildStandings, type GameStageProps } from '../types';

const COLS = 10;
const ROWS = 18;
const LINE_GOAL = 15;

type Cell = number; // 0 empty, 1..7 piece color, 8 garbage
type PieceId = 0 | 1 | 2 | 3 | 4 | 5 | 6;

const SHAPES: number[][][] = [
  [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]], // I
  [[1, 1], [1, 1]], // O
  [[0, 1, 0], [1, 1, 1], [0, 0, 0]], // T
  [[0, 0, 1], [1, 1, 1], [0, 0, 0]], // L
  [[1, 0, 0], [1, 1, 1], [0, 0, 0]], // J
  [[0, 1, 1], [1, 1, 0], [0, 0, 0]], // S
  [[1, 1, 0], [0, 1, 1], [0, 0, 0]], // Z
];

const COLORS = ['#1fa8eb', '#fbbf24', '#8b5cf6', '#fb923c', '#2563eb', '#22c55e', '#ff5b5b'];

type DropState = {
  seed: number;
  grid: Cell[];
  bag: PieceId[];
  bagIndex: number;
  cur: PieceId;
  next: PieceId;
  hold: PieceId | null;
  usedHold: boolean;
  rot: number;
  x: number;
  y: number;
  lines: number;
  score: number;
  combo: number;
  startedAt: number | null;
  finishedAt: number | null;
  topOut: boolean;
};

function rotateMatrix(m: number[][]): number[][] {
  const n = m.length;
  const out = Array.from({ length: n }, () => Array(n).fill(0));
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) out[c][n - 1 - r] = m[r][c];
  }
  return out;
}

function shapeOf(id: PieceId, rot: number): number[][] {
  let m = SHAPES[id].map((row) => [...row]);
  const n = Math.max(m.length, m[0].length);
  while (m.length < n) m.push(Array(m[0].length).fill(0));
  m = m.map((row) => {
    while (row.length < n) row.push(0);
    return row;
  });
  for (let i = 0; i < rot % 4; i++) m = rotateMatrix(m);
  return m;
}

function refillBag(rng: () => number): PieceId[] {
  const bag: PieceId[] = [0, 1, 2, 3, 4, 5, 6];
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  return bag;
}

function createInitialDrop(seed: number): DropState {
  const rng = createRng(seed);
  const bag = refillBag(rng);
  return {
    seed,
    grid: Array(COLS * ROWS).fill(0),
    bag,
    bagIndex: 2,
    cur: bag[0],
    next: bag[1],
    hold: null,
    usedHold: false,
    rot: 0,
    x: 3,
    y: 0,
    lines: 0,
    score: 0,
    combo: 0,
    startedAt: Date.now(),
    finishedAt: null,
    topOut: false,
  };
}

function cellsOf(id: PieceId, rot: number, x: number, y: number) {
  const m = shapeOf(id, rot);
  const out: { c: number; r: number }[] = [];
  for (let r = 0; r < m.length; r++) {
    for (let c = 0; c < m[r].length; c++) {
      if (m[r][c]) out.push({ c: x + c, r: y + r });
    }
  }
  return out;
}

function fits(grid: Cell[], id: PieceId, rot: number, x: number, y: number): boolean {
  for (const p of cellsOf(id, rot, x, y)) {
    if (p.c < 0 || p.c >= COLS || p.r >= ROWS) return false;
    if (p.r < 0) continue;
    if (grid[p.r * COLS + p.c]) return false;
  }
  return true;
}

function ghostY(s: DropState): number {
  let y = s.y;
  while (fits(s.grid, s.cur, s.rot, s.x, y + 1)) y++;
  return y;
}

function stackHeight(grid: Cell[]): number {
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (grid[r * COLS + c]) return ROWS - r;
    }
  }
  return 0;
}

function addGarbageRows(grid: Cell[], count: number, seedHint: number): Cell[] {
  if (count <= 0) return grid;
  const next = [...grid];
  const rng = createRng(seedHint);
  for (let k = 0; k < count; k++) {
    next.splice(0, COLS);
    const gap = Math.floor(rng() * COLS);
    for (let c = 0; c < COLS; c++) {
      next.push(c === gap ? 0 : 8);
    }
  }
  return next;
}

function gravityMs(elapsedMs: number): number {
  const s = elapsedMs / 1000;
  if (s < 12) return 560;
  if (s < 28) return 430;
  if (s < 50) return 310;
  if (s < 80) return 210;
  if (s < 120) return 145;
  return 95;
}

export function DuoDropGame({
  mode,
  seed,
  myId,
  isHost,
  participants,
  room,
  onLiveScore,
  onComplete,
}: GameStageProps) {
  const [state, setState] = useState<DropState>(() => createInitialDrop(seed));
  const [now, setNow] = useState(Date.now());
  const [incomingQueue, setIncomingQueue] = useState(0);
  const [alertText, setAlertText] = useState<string | null>(null);
  const [shake, setShake] = useState(false);

  const stateRef = useRef(state);
  const incomingRef = useRef(incomingQueue);
  const doneRef = useRef(false);
  const seenAttackIds = useRef(new Set<string>());
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  stateRef.current = state;
  incomingRef.current = incomingQueue;

  // Reset when seed changes
  useEffect(() => {
    doneRef.current = false;
    seenAttackIds.current.clear();
    setIncomingQueue(0);
    setAlertText(null);
    setState(createInitialDrop(seed));
  }, [seed]);

  // Clock ticker
  useEffect(() => {
    if (state.finishedAt) return;
    const id = window.setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, [state.finishedAt]);

  // Listen to incoming attacks in party mode
  useEffect(() => {
    if (mode !== 'party' || !room?.attacks) return;
    for (const ev of Object.values(room.attacks)) {
      if (seenAttackIds.current.has(ev.id)) continue;
      seenAttackIds.current.add(ev.id);
      if (ev.targetId === myId && ev.fromId !== myId) {
        setIncomingQueue((q) => q + ev.amount);
        setAlertText(`⚠️ ${ev.fromName} sent +${ev.amount} garbage!`);
        sfxBad();
        setShake(true);
        window.setTimeout(() => setShake(false), 380);
        window.setTimeout(() => setAlertText(null), 2200);
      }
    }
  }, [mode, room?.attacks, myId]);

  // Host simulates bots in party mode
  useEffect(() => {
    if (mode !== 'party' || !isHost || !room) return;
    const bots = participants.filter((p) => p.isBot);
    if (!bots.length) return;
    const startAt = Date.now();
    const id = window.setInterval(() => {
      if (doneRef.current) return;
      const elapsedSec = (Date.now() - startAt) / 1000;
      for (const b of bots) {
        if (room.finished?.[b.id]) continue;
        const speed = 0.28 + ((b.id.charCodeAt(4) || 3) % 4) * 0.05;
        const lines = Math.min(LINE_GOAL, Math.floor(elapsedSec * speed));
        const pts = lines * 145;
        const progress = Math.min(1, lines / LINE_GOAL);
        void updatePlayerScore(room.code, b.id, {
          primary: pts,
          label: `${lines}/${LINE_GOAL}L`,
          progress,
        });
        if (lines >= LINE_GOAL) {
          void markPlayerFinished(room.code, b.id, {
            primary: pts,
            label: `${lines} lines · ${pts} pts`,
            progress: 1,
          });
        }
      }
    }, 1800);
    return () => clearInterval(id);
  }, [mode, isHost, room, participants]);

  // Check party match end
  useEffect(() => {
    if (mode !== 'party' || !room || doneRef.current) return;
    const active = participants.filter((p) => !room.players?.[p.id]?.presence || room.players[p.id].presence === 'playing');
    const allFinished = active.length > 0 && active.every((p) => room.finished?.[p.id]);
    const someoneHitGoal = active.some((p) => {
      const sc = room.scores?.[p.id];
      return room.finished?.[p.id] && (sc?.progress ?? 0) >= 1 && (sc?.label ?? '').includes(`${LINE_GOAL}`);
    });
    if ((allFinished || someoneHitGoal) && isHost) {
      doneRef.current = true;
      const standings = buildStandings(
        participants.map((p) => {
          const sc = room.scores?.[p.id];
          return {
            participant: p,
            metric: sc?.primary ?? 0,
            scoreLabel: sc?.label ?? '0 pts',
          };
        }),
      );
      if (standings[0]) standings[0].award = 'Stack Master';
      onComplete({
        winnerId: standings[0]?.playerId ?? myId,
        standings,
        summary: `${standings[0]?.name ?? 'Winner'} dominated Duo Drop!`,
      });
    }
  }, [mode, room, participants, isHost, myId, onComplete]);

  const emitProgress = useCallback(
    (s: DropState, finished = false) => {
      const h = stackHeight(s.grid);
      const payload = {
        primary: s.score,
        label: finished ? `${s.lines}L · ${s.score}` : `${s.lines}/${LINE_GOAL}L`,
        progress: finished ? Math.max(1, h / ROWS) : Math.min(0.99, s.lines / LINE_GOAL),
      };
      onLiveScore?.(payload);
      if (mode === 'party' && room) {
        if (finished) {
          void markPlayerFinished(room.code, myId, {
            primary: s.score,
            label: `${s.lines} lines · ${s.score} pts`,
            progress: 1,
          });
        } else {
          void updatePlayerScore(room.code, myId, payload);
        }
      }
      if (finished && mode === 'solo' && !doneRef.current) {
        doneRef.current = true;
        const me = participants[0];
        const playMs = (s.finishedAt ?? Date.now()) - (s.startedAt ?? Date.now());
        const standings = buildStandings([
          {
            participant: me,
            metric: s.score,
            scoreLabel: `${s.lines} lines · ${formatTime(playMs)}`,
            award: s.topOut ? 'So Close!' : 'Line Crusher',
          },
        ]);
        onComplete({
          winnerId: me.id,
          standings,
          summary: s.topOut ? `Topped out at ${s.lines} lines` : `Cleared ${LINE_GOAL} lines in ${formatTime(playMs)}!`,
          soloScore: {
            primary: s.score,
            label: `${s.lines} lines · ${s.score} pts · ${formatTime(playMs)}`,
          },
        });
      }
    },
    [mode, room, myId, onLiveScore, onComplete, participants],
  );

  const lockCurrent = useCallback(
    (curState: DropState): DropState => {
      const grid = [...curState.grid];
      for (const p of cellsOf(curState.cur, curState.rot, curState.x, curState.y)) {
        if (p.r < 0) {
          const ended = { ...curState, grid, finishedAt: Date.now(), topOut: true };
          queueMicrotask(() => emitProgress(ended, true));
          return ended;
        }
        grid[p.r * COLS + p.c] = curState.cur + 1;
      }

      let cleared = 0;
      const nextGrid: Cell[] = [];
      for (let r = 0; r < ROWS; r++) {
        const row = grid.slice(r * COLS, r * COLS + COLS);
        if (row.every((v) => v > 0)) cleared++;
        else nextGrid.push(...row);
      }
      while (nextGrid.length < COLS * ROWS) nextGrid.unshift(0);

      const nextCombo = cleared > 0 ? curState.combo + 1 : 0;
      const linePoints = [0, 100, 300, 550, 900][cleared] ?? 900;
      const comboBonus = nextCombo > 1 ? (nextCombo - 1) * 75 : 0;
      const lines = curState.lines + cleared;
      const score = curState.score + linePoints + comboBonus + 4;

      // Counter or apply garbage
      let pendingGarbage = incomingRef.current;
      let attackOut = cleared >= 2 ? cleared - 1 : 0;
      if (nextCombo >= 3 && cleared >= 1) attackOut += 1;

      if (cleared > 0 && pendingGarbage > 0) {
        const blocked = Math.min(pendingGarbage, cleared);
        pendingGarbage -= blocked;
        setIncomingQueue(pendingGarbage);
      }

      let finalGrid = nextGrid;
      if (cleared === 0 && pendingGarbage > 0) {
        const applyNow = Math.min(4, pendingGarbage);
        finalGrid = addGarbageRows(nextGrid, applyNow, curState.seed ^ lines ^ Date.now());
        setIncomingQueue(pendingGarbage - applyNow);
      }

      if (cleared > 0) {
        sfxCombo(nextCombo);
        if (attackOut > 0 && mode === 'party' && room) {
          const rivals = participants.filter((p) => p.id !== myId && !room.finished?.[p.id]);
          if (rivals.length > 0) {
            const target = rivals[Math.floor(Math.random() * rivals.length)];
            const meName = participants.find((p) => p.id === myId)?.name ?? 'Friend';
            sfxAttack();
            void sendAttack(room.code, myId, meName, target.id, attackOut, 'garbage');
            setAlertText(`💥 Sent +${attackOut} lines to ${target.name}!`);
            window.setTimeout(() => setAlertText(null), 1600);
          }
        }
      } else {
        sfxPop();
      }

      let bag = curState.bag;
      let bagIndex = curState.bagIndex;
      if (bagIndex >= bag.length) {
        bag = refillBag(createRng(curState.seed ^ (lines * 997) ^ score ^ 17));
        bagIndex = 0;
      }
      const newCur = curState.next;
      const newNext = bag[bagIndex] as PieceId;
      bagIndex += 1;

      const spawned: DropState = {
        ...curState,
        grid: finalGrid,
        bag,
        bagIndex,
        cur: newCur,
        next: newNext,
        usedHold: false,
        rot: 0,
        x: 3,
        y: 0,
        lines,
        score,
        combo: nextCombo,
      };

      const topped = !fits(finalGrid, spawned.cur, 0, 3, 0);
      const goalHit = lines >= LINE_GOAL;
      if (topped || goalHit) {
        const ended = { ...spawned, finishedAt: Date.now(), topOut: topped };
        queueMicrotask(() => emitProgress(ended, true));
        return ended;
      }

      queueMicrotask(() => emitProgress(spawned, false));
      return spawned;
    },
    [emitProgress, mode, room, participants, myId],
  );

  // Gravity loop
  useEffect(() => {
    let cancelled = false;
    let tid = 0;
    const step = () => {
      if (cancelled || stateRef.current.finishedAt) return;
      setState((s) => {
        if (s.finishedAt) return s;
        if (fits(s.grid, s.cur, s.rot, s.x, s.y + 1)) {
          return { ...s, y: s.y + 1 };
        }
        return lockCurrent(s);
      });
      const elapsed = Date.now() - (stateRef.current.startedAt ?? Date.now());
      tid = window.setTimeout(step, gravityMs(elapsed));
    };
    tid = window.setTimeout(step, gravityMs(0));
    return () => {
      cancelled = true;
      clearTimeout(tid);
    };
  }, [seed, lockCurrent]);

  const move = useCallback((dx: number) => {
    setState((s) => {
      if (s.finishedAt) return s;
      if (!fits(s.grid, s.cur, s.rot, s.x + dx, s.y)) {
        sfxBad();
        return s;
      }
      sfxPop();
      return { ...s, x: s.x + dx };
    });
  }, []);

  const rotate = useCallback(() => {
    setState((s) => {
      if (s.finishedAt) return s;
      const rot = (s.rot + 1) % 4;
      for (const kick of [0, -1, 1, -2, 2]) {
        if (fits(s.grid, s.cur, rot, s.x + kick, s.y)) {
          sfxGood();
          return { ...s, rot, x: s.x + kick };
        }
      }
      sfxBad();
      return s;
    });
  }, []);

  const hardDrop = useCallback(() => {
    setState((s) => {
      if (s.finishedAt) return s;
      const y = ghostY(s);
      const dropped = Math.max(0, y - s.y);
      return lockCurrent({ ...s, y, score: s.score + dropped * 2 });
    });
  }, [lockCurrent]);

  const holdPiece = useCallback(() => {
    setState((s) => {
      if (s.finishedAt || s.usedHold) {
        sfxBad();
        return s;
      }
      sfxGood();
      if (s.hold === null) {
        let bag = s.bag;
        let bagIndex = s.bagIndex;
        if (bagIndex >= bag.length) {
          bag = refillBag(createRng(s.seed ^ s.score ^ 29));
          bagIndex = 0;
        }
        const nextPiece = bag[bagIndex] as PieceId;
        return {
          ...s,
          hold: s.cur,
          cur: s.next,
          next: nextPiece,
          bag,
          bagIndex: bagIndex + 1,
          usedHold: true,
          rot: 0,
          x: 3,
          y: 0,
        };
      }
      return {
        ...s,
        hold: s.cur,
        cur: s.hold,
        usedHold: true,
        rot: 0,
        x: 3,
        y: 0,
      };
    });
  }, []);

  // Desktop keyboard controls
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        move(-1);
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        move(1);
      } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        rotate();
      } else if (e.key === ' ' || e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        hardDrop();
      } else if (e.key === 'c' || e.key === 'C' || e.key === 'Shift') {
        e.preventDefault();
        holdPiece();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [move, rotate, hardDrop, holdPiece]);

  const liveCells = useMemo(
    () =>
      new Set(
        cellsOf(state.cur, state.rot, state.x, state.y)
          .filter((p) => p.r >= 0)
          .map((p) => p.r * COLS + p.c),
      ),
    [state.cur, state.rot, state.x, state.y],
  );

  const ghostCells = useMemo(() => {
    const gy = ghostY(state);
    return new Set(
      cellsOf(state.cur, state.rot, state.x, gy)
        .filter((p) => p.r >= 0)
        .map((p) => p.r * COLS + p.c),
    );
  }, [state]);

  const elapsed = (state.finishedAt ?? now) - (state.startedAt ?? now);
  const nextShape = shapeOf(state.next, 0);
  const holdShape = state.hold !== null ? shapeOf(state.hold, 0) : null;
  const rivals = participants.filter((p) => p.id !== myId);

  return (
    <div className={`dd-wrap ${shake ? 'shake-hit' : ''}`}>
      <div className="pp-hud-row" style={{ width: '100%' }}>
        <span className="pp-stat-pill">Lines: {state.lines}/{LINE_GOAL}</span>
        <span className="pp-stat-pill">Score: {state.score}</span>
        <span className="pp-stat-pill">{formatTime(elapsed)}</span>
      </div>

      {rivals.length > 0 ? (
        <div className="pp-rival-strip" style={{ width: '100%' }}>
          {rivals.map((r) => {
            const sc = room?.scores?.[r.id];
            const fin = room?.finished?.[r.id];
            const prog = sc?.progress ?? 0;
            return (
              <div key={r.id} className="pp-rival-pill">
                <Character
                  config={r.avatar}
                  size={34}
                  mood={fin ? 'happy' : prog > 0.7 ? 'sweat' : 'idle'}
                />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 12, fontWeight: 900, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {r.name}
                  </div>
                  <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--muted)' }}>
                    {sc?.label ?? '0/15L'}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {alertText ? <div className="dd-alert-banner">{alertText}</div> : null}
      {incomingQueue > 0 ? (
        <div className="dd-alert-banner">Incoming Garbage: +{incomingQueue} lines — clear a line to counter!</div>
      ) : null}

      <div className="dd-arena">
        <div
          className="dd-board"
          role="grid"
          aria-label="Duo Drop board"
          data-sfx="off"
          onPointerDown={(e) => {
            touchStart.current = { x: e.clientX, y: e.clientY };
          }}
          onPointerUp={(e) => {
            if (!touchStart.current) return;
            const dx = e.clientX - touchStart.current.x;
            const dy = e.clientY - touchStart.current.y;
            touchStart.current = null;
            if (Math.abs(dx) < 18 && Math.abs(dy) < 18) rotate();
            else if (Math.abs(dx) > Math.abs(dy)) move(dx > 0 ? 1 : -1);
            else if (dy > 24) hardDrop();
          }}
        >
          {state.grid.map((locked, i) => {
            const isLive = liveCells.has(i);
            const isGhost = !isLive && ghostCells.has(i);
            const isGarbage = !isLive && locked === 8;
            const colorIdx = isLive ? state.cur : locked - 1;
            return (
              <span
                key={i}
                className={`dd-cell ${locked || isLive ? 'on' : ''} ${isGarbage ? 'garbage' : ''} ${isGhost ? 'ghost' : ''}`}
                style={
                  !isGarbage && (locked || isLive)
                    ? ({ ['--c' as string]: COLORS[Math.max(0, colorIdx)] } as CSSProperties)
                    : undefined
                }
              />
            );
          })}
        </div>

        <div className="dd-side">
          <div className="dd-mini-box">
            <div className="dd-mini-label">Next</div>
            <div className="dd-mini-grid">
              {Array.from({ length: 8 }, (_, i) => {
                const on = nextShape[Math.floor(i / 4)]?.[i % 4] === 1;
                return (
                  <span
                    key={i}
                    className={`dd-mini-cell ${on ? 'on' : ''}`}
                    style={on ? ({ ['--c' as string]: COLORS[state.next] } as CSSProperties) : undefined}
                  />
                );
              })}
            </div>
          </div>

          <div className="dd-mini-box">
            <div className="dd-mini-label">Hold</div>
            <div className="dd-mini-grid">
              {Array.from({ length: 8 }, (_, i) => {
                const on = holdShape ? holdShape[Math.floor(i / 4)]?.[i % 4] === 1 : false;
                return (
                  <span
                    key={i}
                    className={`dd-mini-cell ${on ? 'on' : ''}`}
                    style={
                      on && state.hold !== null
                        ? ({ ['--c' as string]: COLORS[state.hold] } as CSSProperties)
                        : undefined
                    }
                  />
                );
              })}
            </div>
          </div>

          <div className="dd-mini-box">
            <div className="dd-mini-label">Combo</div>
            <div style={{ fontWeight: 900, fontSize: 16 }}>
              {state.combo > 0 ? `${state.combo}× 🔥` : '—'}
            </div>
          </div>
        </div>
      </div>

      {!state.finishedAt ? (
        <div className="dd-controls" data-sfx="off">
          <button type="button" className="dd-btn" aria-label="Move left" onPointerDown={() => move(-1)}>
            ◀
          </button>
          <button type="button" className="dd-btn rot" aria-label="Rotate" onPointerDown={rotate}>
            ↻
          </button>
          <button type="button" className="dd-btn" aria-label="Move right" onPointerDown={() => move(1)}>
            ▶
          </button>
          <button type="button" className="dd-btn hold" aria-label="Hold piece" onPointerDown={holdPiece}>
            HOLD
          </button>
          <button type="button" className="dd-btn drop" aria-label="Hard drop" onPointerDown={hardDrop}>
            ▼
          </button>
        </div>
      ) : (
        <div className="pp-stat-pill">
          {state.topOut ? 'Topped out — cheering on the party!' : `Cleared ${LINE_GOAL} lines! Waiting for rivals...`}
        </div>
      )}
      <p className="pp-rule-line">Clear 2+ lines to send garbage! Tap board to rotate, swipe to move/drop.</p>
    </div>
  );
}
