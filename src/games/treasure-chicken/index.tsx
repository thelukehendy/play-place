import { useEffect, useMemo, useRef, useState } from 'react';
import { makeBotAvatar } from '../../lib/avatar';
import { createRng } from '../../lib/random';
import { sfxBoom, sfxGood, sfxPop } from '../../lib/sfx';
import { patchGameState } from '../../multiplayer/rooms';
import { Character } from '../../ui/Character';
import { buildStandings, type GameParticipant, type GameStageProps } from '../types';

type CardReveal = {
  kind: 'gems' | 'hazard';
  amount?: number;
  hazard?: string;
  label: string;
};

type ChickenState = {
  round: number;
  step: number;
  pot: number;
  hazards: string[];
  reveal: CardReveal | null;
  inCave: Record<string, boolean>;
  stash: Record<string, number>;
  banked: Record<string, number>;
  choices: Record<string, 'push' | 'out'>;
  stepEndsAt: number;
  banner: string;
  done?: boolean;
};

const MAX_ROUNDS = 5;
const HAZARDS = ['🕷️', '🐍', '🔥'];

function makeSoloRoster(me: GameParticipant): GameParticipant[] {
  return [
    me,
    { id: 'bot_1', name: 'Byte', avatar: makeBotAvatar(0), isBot: true },
    { id: 'bot_2', name: 'Pixel', avatar: makeBotAvatar(1), isBot: true },
    { id: 'bot_3', name: 'Gizmo', avatar: makeBotAvatar(2), isBot: true },
  ];
}

function initChicken(roster: GameParticipant[]): ChickenState {
  const inCave: Record<string, boolean> = {};
  const stash: Record<string, number> = {};
  const banked: Record<string, number> = {};
  for (const p of roster) {
    inCave[p.id] = true;
    stash[p.id] = 0;
    banked[p.id] = 0;
  }
  return {
    round: 1,
    step: 0,
    pot: 0,
    hazards: [],
    reveal: { kind: 'gems', amount: 16, label: '💎 Cave entrance glitters!' },
    inCave,
    stash,
    banked,
    choices: {},
    stepEndsAt: Date.now() + 5500,
    banner: 'Round 1/5 — Push deeper or Cash Out?',
  };
}

export function TreasureChickenGame({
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

  const [localState, setLocalState] = useState<ChickenState>(() => initChicken(roster));
  const [now, setNow] = useState(Date.now());
  const doneRef = useRef(false);

  const state: ChickenState =
    mode === 'party' && room?.gameState && (room.gameState as ChickenState).round
      ? (room.gameState as ChickenState)
      : localState;

  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    doneRef.current = false;
    if (mode === 'solo') {
      setLocalState(initChicken(roster));
    } else if (isHost && room && !(room.gameState as ChickenState | null)?.round) {
      void patchGameState(room.code, initChicken(roster) as unknown as Record<string, unknown>);
    }
  }, [mode, seed, isHost, room?.code]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 120);
    return () => clearInterval(id);
  }, []);

  const commit = (next: ChickenState) => {
    if (mode === 'solo') setLocalState(next);
    else if (room) void patchGameState(room.code, next as unknown as Record<string, unknown>);
  };

  const pickChoice = (choice: 'push' | 'out') => {
    const cur = stateRef.current;
    if (cur.done || !cur.inCave[myId]) return;
    if (choice === 'out') sfxGood();
    else sfxPop();
    if (mode === 'solo') {
      setLocalState((s) => ({ ...s, choices: { ...s.choices, [myId]: choice } }));
    } else if (room) {
      void patchGameState(room.code, { [`choices/${myId}`]: choice });
    }
  };

  // Host / Solo resolution loop
  useEffect(() => {
    if (mode === 'party' && !isHost) return;
    const id = window.setInterval(() => {
      const cur = stateRef.current;
      if (cur.done || doneRef.current) return;

      const active = roster.filter((p) => cur.inCave[p.id]);
      const t = Date.now();

      // Auto-pick for bots after 1.1s
      const nextChoices = { ...cur.choices };
      let botsUpdated = false;
      if (t > cur.stepEndsAt - 4200) {
        for (const p of active) {
          if (p.isBot && !nextChoices[p.id]) {
            const greedy = (p.id.charCodeAt(4) || 2) % 2 === 0;
            const risk = cur.hazards.length * 0.25 + cur.step * 0.1;
            const bail = Math.random() < (greedy ? risk * 0.75 : risk * 1.15);
            nextChoices[p.id] = bail && cur.stash[p.id] > 0 ? 'out' : 'push';
            botsUpdated = true;
          }
        }
      }

      const everyonePicked = active.every((p) => Boolean(nextChoices[p.id]));
      const timedOut = t >= cur.stepEndsAt;

      if (!everyonePicked && !timedOut) {
        if (botsUpdated) commit({ ...cur, choices: nextChoices });
        return;
      }

      // Resolve step!
      const inCave = { ...cur.inCave };
      const stash = { ...cur.stash };
      const banked = { ...cur.banked };

      const cashers = active.filter((p) => nextChoices[p.id] === 'out');
      const pushers = active.filter((p) => nextChoices[p.id] !== 'out');

      for (const c of cashers) {
        inCave[c.id] = false;
        banked[c.id] = (banked[c.id] ?? 0) + (stash[c.id] ?? 0);
        stash[c.id] = 0;
      }

      if (pushers.length === 0 || cur.step >= 5) {
        // Any remaining pushers bank safely at end of cave!
        for (const p of pushers) {
          banked[p.id] = (banked[p.id] ?? 0) + (stash[p.id] ?? 0) + (pushers.length === 1 ? 15 : 0);
          stash[p.id] = 0;
        }
        if (cur.round >= MAX_ROUNDS) {
          doneRef.current = true;
          const standings = buildStandings(
            roster.map((p) => ({
              participant: p,
              metric: banked[p.id] ?? 0,
              scoreLabel: `${banked[p.id] ?? 0} 💎`,
            })),
          );
          if (standings[0]) standings[0].award = 'Diamond Baron';
          commit({ ...cur, banked, stash, inCave, done: true });
          onComplete({
            winnerId: standings[0]?.playerId ?? myId,
            standings,
            summary: `${standings[0]?.name} looted ${standings[0]?.scoreLabel}!`,
            soloScore:
              mode === 'solo'
                ? { primary: banked[myId] ?? 0, label: `${banked[myId] ?? 0} 💎` }
                : undefined,
          });
          return;
        }

        // Start next round
        const freshCave: Record<string, boolean> = {};
        for (const p of roster) freshCave[p.id] = true;
        commit({
          round: cur.round + 1,
          step: 0,
          pot: 0,
          hazards: [],
          reveal: { kind: 'gems', amount: 16, label: `Round ${cur.round + 1} begins!` },
          inCave: freshCave,
          stash,
          banked,
          choices: {},
          stepEndsAt: t + 5500,
          banner: `Round ${cur.round + 1}/${MAX_ROUNDS} — Fresh cave!`,
        });
        return;
      }

      // Reveal next card for pushers
      const rng = createRng(seed ^ (cur.round * 101) ^ (cur.step * 37) ^ t);
      const isHazard = cur.step > 0 && rng() < 0.34;

      if (isHazard) {
        const hz = HAZARDS[Math.floor(rng() * HAZARDS.length)];
        const newHazards = [...cur.hazards, hz];
        const snapped = cur.hazards.includes(hz);
        if (snapped) {
          sfxBoom();
          for (const p of pushers) stash[p.id] = 0;
          if (cur.round >= MAX_ROUNDS) {
            doneRef.current = true;
            const standings = buildStandings(
              roster.map((p) => ({
                participant: p,
                metric: banked[p.id] ?? 0,
                scoreLabel: `${banked[p.id] ?? 0} 💎`,
              })),
            );
            commit({ ...cur, banked, stash, done: true });
            onComplete({
              winnerId: standings[0]?.playerId ?? myId,
              standings,
              summary: `Trap snapped! ${standings[0]?.name} won with ${standings[0]?.scoreLabel}!`,
              soloScore:
                mode === 'solo'
                  ? { primary: banked[myId] ?? 0, label: `${banked[myId] ?? 0} 💎` }
                  : undefined,
            });
            return;
          }
          const freshCave: Record<string, boolean> = {};
          for (const p of roster) freshCave[p.id] = true;
          commit({
            round: cur.round + 1,
            step: 0,
            pot: 0,
            hazards: [],
            reveal: { kind: 'hazard', hazard: hz, label: `${hz} TRAP SNAPPED! Unbanked gems lost!` },
            inCave: freshCave,
            stash,
            banked,
            choices: {},
            stepEndsAt: t + 5500,
            banner: `💥 Double ${hz}! Starting Round ${cur.round + 1}/${MAX_ROUNDS}`,
          });
          return;
        }
        commit({
          ...cur,
          step: cur.step + 1,
          hazards: newHazards,
          reveal: { kind: 'hazard', hazard: hz, label: `Warning: ${hz} spotted! Next ${hz} springs the trap!` },
          inCave,
          stash,
          banked,
          choices: {},
          stepEndsAt: t + 5500,
          banner: `${cashers.length ? `${cashers.length} cashed out! ` : ''}Danger ${hz} — stay or run?`,
        });
        return;
      }

      // Gems revealed!
      const totalGems = 16 + cur.step * 8 + Math.floor(rng() * 14);
      const share = Math.max(4, Math.floor(totalGems / pushers.length));
      const soloBonus = pushers.length === 1 ? 10 : 0;
      for (const p of pushers) {
        stash[p.id] = (stash[p.id] ?? 0) + share + soloBonus;
      }
      sfxGood();
      commit({
        ...cur,
        step: cur.step + 1,
        pot: cur.pot + totalGems,
        reveal: {
          kind: 'gems',
          amount: share + soloBonus,
          label: `💎 +${share + soloBonus} gems each${soloBonus ? ' (Brave Solo +10!)' : ''}!`,
        },
        inCave,
        stash,
        banked,
        choices: {},
        stepEndsAt: t + 5500,
        banner: `${pushers.length} still in the cave — Push or Cash Out?`,
      });
    }, 240);
    return () => clearInterval(id);
  }, [mode, isHost, roster, seed, myId]); // eslint-disable-line react-hooks/exhaustive-deps

  const myInCave = Boolean(state.inCave[myId]);
  const myChoice = state.choices[myId];
  const secsLeft = Math.max(0, Math.ceil((state.stepEndsAt - now) / 1000));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="pp-hud-row">
        <span className="pp-stat-pill">Round {state.round}/{MAX_ROUNDS}</span>
        <span className="pp-stat-pill">Hazards: {state.hazards.length ? state.hazards.join(' ') : 'None'}</span>
        <span className="pp-stat-pill">⏱ {secsLeft}s</span>
      </div>

      <div
        className="card"
        style={{
          background: state.reveal?.kind === 'hazard' ? '#fee2e2' : '#fef9c3',
          color: '#1b2434',
          textAlign: 'center',
          padding: 12,
        }}
      >
        <div style={{ fontSize: 22, fontWeight: 900 }}>{state.reveal?.label}</div>
        <div style={{ fontSize: 13, fontWeight: 800, marginTop: 4 }}>{state.banner}</div>
      </div>

      <div className="pp-roster-grid">
        {roster.map((p) => {
          const inCave = state.inCave[p.id];
          const picked = state.choices[p.id];
          return (
            <div key={p.id} className={`pp-player-tile ${p.id === myId ? 'is-me' : ''}`}>
              <Character
                config={p.avatar}
                size={42}
                mood={!inCave ? 'smug' : state.hazards.length > 0 ? 'sweat' : 'excited'}
              />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 900, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {p.name}
                </div>
                <div style={{ fontSize: 12, fontWeight: 800 }}>
                  🏦 {state.banked[p.id] ?? 0} · 🎒 {state.stash[p.id] ?? 0}
                </div>
                <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--muted)' }}>
                  {!inCave ? '🏕️ Safe at Camp' : picked ? '✅ Locked' : '🤔 Deciding'}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {myInCave && !state.done ? (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <button
            type="button"
            className={`btn-3d ${myChoice === 'push' ? 'gold' : 'sky'}`}
            onClick={() => pickChoice('push')}
          >
            💎 PUSH ON {myChoice === 'push' ? '✓' : ''}
          </button>
          <button
            type="button"
            className={`btn-3d ${myChoice === 'out' ? 'gold' : 'mint'}`}
            onClick={() => pickChoice('out')}
          >
            🏃 CASH OUT (+{state.stash[myId] ?? 0}) {myChoice === 'out' ? '✓' : ''}
          </button>
        </div>
      ) : (
        <div className="pp-stat-pill" style={{ textAlign: 'center' }}>
          🏕️ Safely at camp with {state.banked[myId] ?? 0} 💎! Watching the brave ones...
        </div>
      )}

      <p className="pp-rule-line">Two matching hazards snap the trap! Cash out to bank your gems.</p>
    </div>
  );
}
