import { useEffect, useMemo, useRef, useState } from 'react';
import { makeBotAvatar } from '../../lib/avatar';
import { createRng } from '../../lib/random';
import { sfxAttack, sfxBoom, sfxGood } from '../../lib/sfx';
import { patchGameState } from '../../multiplayer/rooms';
import { Character } from '../../ui/Character';
import { buildStandings, type GameParticipant, type GameStageProps } from '../types';

type BombState = {
  holderId: string;
  fuseEndsAt: number;
  fuseTotalMs: number;
  round: number;
  hearts: Record<string, number>;
  lastEvent: string;
  lastThrowAt: number;
  burstAt: number | null;
  done?: boolean;
};

function makeLocalBots(me: GameParticipant): GameParticipant[] {
  return [
    me,
    { id: 'bot_1', name: 'Byte', avatar: makeBotAvatar(0), isBot: true },
    { id: 'bot_2', name: 'Pixel', avatar: makeBotAvatar(1), isBot: true },
    { id: 'bot_3', name: 'Gizmo', avatar: makeBotAvatar(2), isBot: true },
  ];
}

function initState(roster: GameParticipant[], seed: number): BombState {
  const rng = createRng(seed);
  const startHearts = roster.length === 2 ? 3 : 2;
  const hearts: Record<string, number> = {};
  for (const p of roster) hearts[p.id] = startHearts;
  const starter = roster[Math.floor(rng() * roster.length)].id;
  const fuseTotalMs = 6500 + Math.floor(rng() * 3500);
  return {
    holderId: starter,
    fuseEndsAt: Date.now() + fuseTotalMs,
    fuseTotalMs,
    round: 1,
    hearts,
    lastEvent: 'Hot bomb! Tap a friend to throw it!',
    lastThrowAt: 0,
    burstAt: null,
  };
}

export function BombPassGame({
  mode,
  seed,
  myId,
  isHost,
  participants,
  room,
  onComplete,
}: GameStageProps) {
  const roster = useMemo(
    () => (mode === 'solo' && participants.length < 2 ? makeLocalBots(participants[0]) : participants),
    [mode, participants],
  );

  const [localState, setLocalState] = useState<BombState>(() => initState(roster, seed));
  const [now, setNow] = useState(Date.now());
  const [shake, setShake] = useState(false);
  const doneRef = useRef(false);
  const lastBurstRef = useRef<number | null>(null);

  const state: BombState =
    mode === 'party' && room?.gameState && (room.gameState as BombState).holderId
      ? (room.gameState as BombState)
      : localState;

  const stateRef = useRef(state);
  stateRef.current = state;

  // Host initializes party state
  useEffect(() => {
    doneRef.current = false;
    lastBurstRef.current = null;
    if (mode === 'solo') {
      setLocalState(initState(roster, seed));
    } else if (isHost && room && !(room.gameState as BombState | null)?.holderId) {
      void patchGameState(room.code, initState(roster, seed) as unknown as Record<string, unknown>);
    }
  }, [mode, seed, isHost, room?.code]); // eslint-disable-line react-hooks/exhaustive-deps

  // Smooth ticker for fuse & timing meter
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60);
    return () => clearInterval(id);
  }, []);

  // Explosion shake/SFX observer
  useEffect(() => {
    if (state.burstAt && state.burstAt !== lastBurstRef.current) {
      lastBurstRef.current = state.burstAt;
      sfxBoom();
      setShake(true);
      window.setTimeout(() => setShake(false), 400);
    }
  }, [state.burstAt]);

  const commitState = (next: BombState) => {
    if (mode === 'solo') {
      setLocalState(next);
    } else if (room) {
      void patchGameState(room.code, next as unknown as Record<string, unknown>);
    }
  };

  const passTo = (targetId: string, timingScore: number) => {
    const cur = stateRef.current;
    if (cur.done || cur.burstAt) return;
    if ((cur.hearts[targetId] ?? 0) <= 0) return;
    const isSweet = timingScore >= 34 && timingScore <= 66;
    const shave = isSweet ? 650 : 0;
    const remaining = Math.max(1200, cur.fuseEndsAt - Date.now() - shave);
    const passer = roster.find((p) => p.id === cur.holderId)?.name ?? 'Someone';
    const receiver = roster.find((p) => p.id === targetId)?.name ?? 'Friend';
    if (isSweet) sfxAttack();
    else sfxGood();

    commitState({
      ...cur,
      holderId: targetId,
      fuseEndsAt: Date.now() + remaining,
      lastThrowAt: Date.now(),
      lastEvent: isSweet
        ? `⚡ SPEED THROW! ${passer} zipped it to ${receiver}!`
        : `${passer} tossed the bomb to ${receiver}!`,
    });
  };

  // Authority loop (Solo or Party Host): handles bot throws + fuse explosion
  useEffect(() => {
    if (mode === 'party' && !isHost) return;
    const id = window.setInterval(() => {
      const cur = stateRef.current;
      if (cur.done || doneRef.current) return;
      const t = Date.now();

      // Recovery after explosion
      if (cur.burstAt) {
        if (t - cur.burstAt < 1200) return;
        const alive = roster.filter((p) => (cur.hearts[p.id] ?? 0) > 0);
        if (alive.length <= 1) {
          doneRef.current = true;
          const winner = alive[0] ?? roster[0];
          const standings = buildStandings(
            roster.map((p) => ({
              participant: p,
              metric: (cur.hearts[p.id] ?? 0) * 100 + (p.id === winner.id ? 50 : 0),
              scoreLabel: (cur.hearts[p.id] ?? 0) > 0 ? `${cur.hearts[p.id]} ❤️ left` : 'Boomed!',
              award: p.id === winner.id ? 'Bomb Dodger' : undefined,
            })),
          );
          commitState({ ...cur, done: true });
          onComplete({
            winnerId: winner.id,
            standings,
            summary: `${winner.name} survived Bomb Pass!`,
            soloScore:
              mode === 'solo'
                ? {
                    primary: (cur.hearts[myId] ?? 0) * 100 + cur.round * 25,
                    label: `${cur.hearts[myId] ?? 0} ❤️ · ${cur.round} rounds`,
                  }
                : undefined,
          });
          return;
        }
        const nextHolder = alive[Math.floor(Math.random() * alive.length)].id;
        const nextFuse = 6000 + Math.floor(Math.random() * 3500);
        commitState({
          ...cur,
          holderId: nextHolder,
          fuseEndsAt: t + nextFuse,
          fuseTotalMs: nextFuse,
          round: cur.round + 1,
          burstAt: null,
          lastEvent: `Round ${cur.round + 1}! Pass it fast!`,
        });
        return;
      }

      // Check fuse expiry
      if (t >= cur.fuseEndsAt) {
        const victim = roster.find((p) => p.id === cur.holderId);
        const nextHearts = {
          ...cur.hearts,
          [cur.holderId]: Math.max(0, (cur.hearts[cur.holderId] ?? 1) - 1),
        };
        commitState({
          ...cur,
          hearts: nextHearts,
          burstAt: t,
          lastEvent: `💥 KABOOM on ${victim?.name ?? 'Player'}!`,
        });
        return;
      }

      // Bot holder throws after 0.8s–1.6s
      const holder = roster.find((p) => p.id === cur.holderId);
      if (holder?.isBot && t - cur.lastThrowAt > 950) {
        const targets = roster.filter((p) => p.id !== holder.id && (cur.hearts[p.id] ?? 0) > 0);
        if (targets.length > 0) {
          const pick = targets[Math.floor(Math.random() * targets.length)];
          passTo(pick.id, Math.random() > 0.7 ? 50 : 15);
        }
      }
    }, 180);
    return () => clearInterval(id);
  }, [mode, isHost, roster, myId]); // eslint-disable-line react-hooks/exhaustive-deps

  const iHoldBomb = state.holderId === myId && !state.burstAt && !state.done;
  const aliveTargets = roster.filter((p) => p.id !== myId && (state.hearts[p.id] ?? 0) > 0);
  const fusePct = Math.max(
    0,
    Math.min(100, ((state.fuseEndsAt - now) / Math.max(1, state.fuseTotalMs)) * 100),
  );
  const meterPos = Math.abs(((now / 10) % 200) - 100); // 0..100 triangle wave

  return (
    <div className={`pp-bomb-stage ${shake ? 'shake-hit' : ''}`}>
      <div className="pp-hud-row" style={{ width: '100%' }}>
        <span className="pp-stat-pill">Round {state.round}</span>
        <span className="pp-stat-pill" style={{ color: fusePct < 30 ? 'var(--coral)' : undefined }}>
          {state.burstAt ? '💥 BOOM!' : `💣 ${((Math.max(0, state.fuseEndsAt - now)) / 1000).toFixed(1)}s`}
        </span>
      </div>

      <div
        style={{
          width: '100%',
          height: 12,
          borderRadius: 999,
          border: '2.5px solid var(--border)',
          background: 'var(--surface-alt)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${fusePct}%`,
            height: '100%',
            background: fusePct < 30 ? 'var(--coral)' : fusePct < 60 ? 'var(--gold)' : 'var(--mint)',
            transition: 'width 60ms linear',
          }}
        />
      </div>

      <div className="pp-stat-pill" style={{ width: '100%', textAlign: 'center' }}>
        {state.lastEvent}
      </div>

      <div className="pp-bomb-ring">
        {roster.map((p) => {
          const hearts = state.hearts[p.id] ?? 0;
          const isHolder = state.holderId === p.id;
          const canTap = iHoldBomb && p.id !== myId && hearts > 0;
          return (
            <button
              key={p.id}
              type="button"
              disabled={!canTap}
              onClick={() => canTap && passTo(p.id, meterPos)}
              className={`pp-bomb-seat ${isHolder ? 'has-bomb' : ''} ${hearts <= 0 ? 'out' : ''}`}
              style={canTap ? { cursor: 'pointer', background: 'var(--surface-tint)' } : undefined}
            >
              <Character
                config={p.avatar}
                size={56}
                mood={
                  hearts <= 0
                    ? 'dizzy'
                    : isHolder && state.burstAt
                      ? 'shock'
                      : isHolder
                        ? 'sweat'
                        : 'idle'
                }
              />
              <div style={{ fontWeight: 900, fontSize: 13 }}>
                {p.name} {p.id === myId ? '(You)' : ''}
              </div>
              <div style={{ fontSize: 14 }}>{hearts > 0 ? '❤️'.repeat(hearts) : '💀 Out'}</div>
              {isHolder && !state.burstAt ? (
                <div style={{ fontSize: 22 }}>{fusePct < 30 ? '💥' : '💣'}</div>
              ) : null}
              {canTap ? <span className="pp-mini-badge">TAP TO THROW!</span> : null}
            </button>
          );
        })}
      </div>

      {iHoldBomb && aliveTargets.length > 0 ? (
        <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 12, fontWeight: 800, textAlign: 'center', color: 'var(--muted)' }}>
            Hit the green zone for a ⚡ Speed Throw!
          </div>
          <div
            style={{
              position: 'relative',
              height: 18,
              borderRadius: 999,
              border: '2.5px solid var(--border)',
              background: 'linear-gradient(90deg, #fee2e2 0%, #fee2e2 34%, #4ade80 34%, #4ade80 66%, #fee2e2 66%, #fee2e2 100%)',
            }}
          >
            <span
              style={{
                position: 'absolute',
                top: -3,
                left: `calc(${meterPos}% - 6px)`,
                width: 12,
                height: 20,
                borderRadius: 6,
                background: '#1b2434',
              }}
            />
          </div>
          {aliveTargets.length === 1 ? (
            <button
              type="button"
              className="btn-3d coral"
              onClick={() => passTo(aliveTargets[0].id, meterPos)}
            >
              💣 THROW TO {aliveTargets[0].name.toUpperCase()}!
            </button>
          ) : null}
        </div>
      ) : null}

      <p className="pp-rule-line">Don&apos;t hold the bomb when the fuse hits zero! Hit the green zone to speed it up.</p>
    </div>
  );
}
