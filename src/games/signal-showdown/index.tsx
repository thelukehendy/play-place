import { useEffect, useMemo, useRef, useState } from 'react';
import { makeBotAvatar } from '../../lib/avatar';
import { createRng } from '../../lib/random';
import { sfxBad, sfxGo, sfxGood } from '../../lib/sfx';
import { patchGameState } from '../../multiplayer/rooms';
import { Character } from '../../ui/Character';
import { buildStandings, type GameParticipant, type GameStageProps } from '../types';

const TOTAL_ROUNDS = 5;

type SignalState = {
  round: number;
  phase: 'wait' | 'fake' | 'go' | 'reveal';
  goAt: number;
  fakeAt: number | null;
  phaseEndsAt: number;
  taps: Record<string, number>; // ms reaction, or -1 for false start
  wins: Record<string, number>;
  bestMs: Record<string, number>;
  banner: string;
  done?: boolean;
};

function makeSoloRoster(me: GameParticipant): GameParticipant[] {
  return [
    me,
    { id: 'bot_1', name: 'Byte', avatar: makeBotAvatar(0), isBot: true },
    { id: 'bot_2', name: 'Pixel', avatar: makeBotAvatar(1), isBot: true },
    { id: 'bot_3', name: 'Gizmo', avatar: makeBotAvatar(2), isBot: true },
  ];
}

function makeRound(round: number, wins: Record<string, number>, bestMs: Record<string, number>, seed: number): SignalState {
  const rng = createRng(seed ^ (round * 73));
  const now = Date.now();
  const waitMs = 1700 + Math.floor(rng() * 2400);
  const hasFake = round >= 3 && rng() < 0.7;
  return {
    round,
    phase: 'wait',
    goAt: now + waitMs,
    fakeAt: hasFake ? now + Math.floor(waitMs * 0.55) : null,
    phaseEndsAt: now + waitMs + 2800,
    taps: {},
    wins,
    bestMs,
    banner: 'Wait for GREEN...',
  };
}

export function SignalShowdownGame({
  mode,
  seed,
  myId,
  isHost,
  participants,
  room,
  onComplete,
}: GameStageProps) {
  const roster = useMemo(
    () => (mode === 'solo' && participants.length < 2 ? makeSoloRoster(participants[0]) : participants),
    [mode, participants],
  );

  const [localState, setLocalState] = useState<SignalState>(() => {
    const wins: Record<string, number> = {};
    for (const p of roster) wins[p.id] = 0;
    return makeRound(1, wins, {}, seed);
  });
  const doneRef = useRef(false);
  const goSoundRef = useRef<number>(0);

  const state: SignalState =
    mode === 'party' && room?.gameState && (room.gameState as SignalState).round
      ? (room.gameState as SignalState)
      : localState;

  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    doneRef.current = false;
    const wins: Record<string, number> = {};
    for (const p of roster) wins[p.id] = 0;
    const init = makeRound(1, wins, {}, seed);
    if (mode === 'solo') setLocalState(init);
    else if (isHost && room && !(room.gameState as SignalState | null)?.round) {
      void patchGameState(room.code, init as unknown as Record<string, unknown>);
    }
  }, [mode, seed, isHost, room?.code]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (state.phase === 'go' && goSoundRef.current !== state.round) {
      goSoundRef.current = state.round;
      sfxGo();
    }
  }, [state.phase, state.round]);

  const commit = (next: SignalState) => {
    if (mode === 'solo') setLocalState(next);
    else if (room) void patchGameState(room.code, next as unknown as Record<string, unknown>);
  };

  const tapPad = () => {
    const cur = stateRef.current;
    if (cur.done || cur.phase === 'reveal' || cur.taps?.[myId] !== undefined) return;
    const t = Date.now();
    const val = cur.phase === 'go' ? Math.max(40, t - cur.goAt) : -1;
    if (val < 0) sfxBad();
    else sfxGood();

    if (mode === 'solo') {
      setLocalState((s) => ({ ...s, taps: { ...s.taps, [myId]: val } }));
    } else if (room) {
      void patchGameState(room.code, { [`taps/${myId}`]: val });
    }
  };

  // Host / Solo authority loop
  useEffect(() => {
    if (mode === 'party' && !isHost) return;
    const id = window.setInterval(() => {
      const cur = stateRef.current;
      if (cur.done || doneRef.current) return;
      const t = Date.now();

      if (cur.phase === 'wait' && cur.fakeAt && t >= cur.fakeAt && t < cur.goAt) {
        commit({ ...cur, phase: 'fake', banner: '⚠️ FAKE OUT! HOLD IT!' });
        return;
      }

      if ((cur.phase === 'wait' || cur.phase === 'fake') && t >= cur.goAt) {
        commit({ ...cur, phase: 'go', banner: '🟢 TAP NOW!!' });
        return;
      }

      if (cur.phase === 'go') {
        const nextTaps = { ...cur.taps };
        let changed = false;
        for (const p of roster) {
          if (p.isBot && nextTaps[p.id] === undefined) {
            const botDelay = 240 + ((p.id.charCodeAt(4) || 2) % 4) * 55 + cur.round * 10;
            if (t - cur.goAt >= botDelay) {
              nextTaps[p.id] = Math.round(botDelay + Math.random() * 45);
              changed = true;
            }
          }
        }
        const allTapped = roster.every((p) => nextTaps[p.id] !== undefined);
        if (!allTapped && t < cur.phaseEndsAt) {
          if (changed) commit({ ...cur, taps: nextTaps });
          return;
        }

        // Resolve round winner
        const clean = roster
          .map((p) => ({ p, ms: nextTaps[p.id] }))
          .filter((x) => x.ms !== undefined && x.ms > 0)
          .sort((a, b) => a.ms - b.ms);

        const nextWins = { ...cur.wins };
        const nextBest = { ...cur.bestMs };
        for (const c of clean) {
          if (!nextBest[c.p.id] || c.ms < nextBest[c.p.id]) nextBest[c.p.id] = c.ms;
        }

        let banner = 'Nobody got a clean tap!';
        if (clean[0]) {
          nextWins[clean[0].p.id] = (nextWins[clean[0].p.id] ?? 0) + 1;
          banner = `⚡ ${clean[0].p.name} wins Round ${cur.round} (${clean[0].ms} ms)!`;
        }
        commit({
          ...cur,
          taps: nextTaps,
          wins: nextWins,
          bestMs: nextBest,
          phase: 'reveal',
          phaseEndsAt: t + 2200,
          banner,
        });
        return;
      }

      if (cur.phase === 'reveal' && t >= cur.phaseEndsAt) {
        if (cur.round >= TOTAL_ROUNDS) {
          doneRef.current = true;
          const standings = buildStandings(
            roster.map((p) => ({
              participant: p,
              metric: (cur.wins[p.id] ?? 0) * 1000 - (cur.bestMs[p.id] ?? 999),
              scoreLabel: `${cur.wins[p.id] ?? 0} wins${cur.bestMs[p.id] ? ` · ${cur.bestMs[p.id]}ms` : ''}`,
            })),
          );
          if (standings[0]) standings[0].award = 'Lightning Reflex';
          commit({ ...cur, done: true });
          onComplete({
            winnerId: standings[0]?.playerId ?? myId,
            standings,
            summary: `${standings[0]?.name} owned Signal Showdown!`,
            soloScore:
              mode === 'solo'
                ? {
                    primary: (cur.wins[myId] ?? 0) * 100 + Math.max(0, 400 - (cur.bestMs[myId] ?? 400)),
                    label: `${cur.wins[myId] ?? 0}/${TOTAL_ROUNDS} wins · Best ${cur.bestMs[myId] ?? '—'}ms`,
                  }
                : undefined,
          });
          return;
        }
        commit(makeRound(cur.round + 1, cur.wins, cur.bestMs, seed));
      }
    }, 60);
    return () => clearInterval(id);
  }, [mode, isHost, roster, seed, myId]); // eslint-disable-line react-hooks/exhaustive-deps

  const myTap = state.taps?.[myId];
  const padClass =
    myTap === -1 ? 'locked' : state.phase === 'go' ? 'go' : state.phase === 'fake' ? 'fake' : 'wait';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="pp-hud-row">
        <span className="pp-stat-pill">Round {state.round}/{TOTAL_ROUNDS}</span>
        <span className="pp-stat-pill">Wins: {state.wins?.[myId] ?? 0}</span>
      </div>

      <div className="pp-rival-strip">
        {roster.map((p) => {
          const tap = state.taps?.[p.id];
          return (
            <div key={p.id} className="pp-rival-pill">
              <Character
                config={p.avatar}
                size={30}
                mood={tap === -1 ? 'dizzy' : tap && tap > 0 ? 'excited' : 'idle'}
              />
              <div>
                <div style={{ fontSize: 12, fontWeight: 900 }}>{p.name}</div>
                <div style={{ fontSize: 11, fontWeight: 800 }}>
                  {state.wins?.[p.id] ?? 0}W {tap === -1 ? '· ❌' : tap ? `· ${tap}ms` : ''}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <button
        type="button"
        data-sfx="off"
        onPointerDown={tapPad}
        className={`pp-signal-pad ${padClass}`}
      >
        <div>
          {myTap === -1
            ? '😵 FALSE START!'
            : myTap
              ? `⚡ ${myTap} ms!`
              : state.phase === 'go'
                ? '🟢 TAP NOW!!'
                : state.phase === 'fake'
                  ? '🟡 NOT GREEN!'
                  : '🔴 WAIT...'}
        </div>
        <div style={{ fontSize: 14, fontWeight: 800 }}>{state.banner}</div>
      </button>

      <p className="pp-rule-line">Tap on GREEN — watch out for yellow fake-outs in later rounds!</p>
    </div>
  );
}
