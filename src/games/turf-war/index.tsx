import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { makeBotAvatar } from '../../lib/avatar';
import { sfxAttack, sfxBad, sfxGood, sfxPop } from '../../lib/sfx';
import { patchGameState } from '../../multiplayer/rooms';
import { Character } from '../../ui/Character';
import { buildStandings, type GameParticipant, type GameStageProps } from '../types';

const DURATION_MS = 35_000;
const PLAYER_COLORS = ['#ff5b5b', '#1fa8eb', '#22c55e', '#fbbf24', '#8b5cf6', '#ec4899'];
const SPAWNS = [0, 24, 4, 20, 2, 22];

type TurfState = {
  tiles: number[]; // -1 neutral, else index into roster
  pos: Record<string, number>;
  stunUntil: Record<string, number>;
  turboUntil: Record<string, number>;
  powerups: Record<string, 'bomb' | 'turbo'>;
  endsAt: number;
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

function initTurf(roster: GameParticipant[]): TurfState {
  const tiles = Array(25).fill(-1);
  const pos: Record<string, number> = {};
  roster.forEach((p, idx) => {
    const start = SPAWNS[idx % SPAWNS.length];
    pos[p.id] = start;
    tiles[start] = idx;
  });
  return {
    tiles,
    pos,
    stunUntil: {},
    turboUntil: {},
    powerups: { '12': 'bomb' },
    endsAt: Date.now() + DURATION_MS,
  };
}

function dist(a: number, b: number): number {
  return Math.abs(Math.floor(a / 5) - Math.floor(b / 5)) + Math.abs((a % 5) - (b % 5));
}

export function TurfWarGame({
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

  const [localState, setLocalState] = useState<TurfState>(() => initTurf(roster));
  const [now, setNow] = useState(Date.now());
  const doneRef = useRef(false);

  const state: TurfState =
    mode === 'party' && room?.gameState && Array.isArray((room.gameState as TurfState).tiles)
      ? (room.gameState as TurfState)
      : localState;

  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    doneRef.current = false;
    if (mode === 'solo') setLocalState(initTurf(roster));
    else if (isHost && room && !Array.isArray((room.gameState as TurfState | null)?.tiles)) {
      void patchGameState(room.code, initTurf(roster) as unknown as Record<string, unknown>);
    }
  }, [mode, seed, isHost, room?.code]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, []);

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const p of roster) map[p.id] = 0;
    for (const owner of state.tiles) {
      if (owner >= 0 && roster[owner]) map[roster[owner].id]++;
    }
    return map;
  }, [state.tiles, roster]);

  const stepActor = useCallback(
    (actorId: string, targetTile: number) => {
      const cur = stateRef.current;
      const t = Date.now();
      if (cur.done || t >= cur.endsAt) return;
      if ((cur.stunUntil?.[actorId] ?? 0) > t) {
        if (actorId === myId) sfxBad();
        return;
      }
      const actorIdx = roster.findIndex((p) => p.id === actorId);
      if (actorIdx < 0) return;
      const curPos = cur.pos[actorId] ?? 0;
      const maxRange = (cur.turboUntil?.[actorId] ?? 0) > t ? 2 : 1;
      const d = dist(curPos, targetTile);
      if (d === 0 || d > maxRange) return;

      const patch: Record<string, unknown> = {
        [`pos/${actorId}`]: targetTile,
        [`tiles/${targetTile}`]: actorIdx,
      };
      const nextTiles = [...cur.tiles];
      nextTiles[targetTile] = actorIdx;
      const nextPowerups = { ...(cur.powerups ?? {}) };
      const nextStun = { ...(cur.stunUntil ?? {}) };
      const nextTurbo = { ...(cur.turboUntil ?? {}) };

      // Check BONK on rival
      for (const rival of roster) {
        if (rival.id !== actorId && cur.pos[rival.id] === targetTile) {
          nextStun[rival.id] = t + 850;
          patch[`stunUntil/${rival.id}`] = t + 850;
          if (actorId === myId) sfxAttack();
        }
      }

      // Powerup pickup
      const pu = nextPowerups[String(targetTile)];
      if (pu === 'bomb') {
        delete nextPowerups[String(targetTile)];
        patch[`powerups/${targetTile}`] = null;
        const r0 = Math.floor(targetTile / 5);
        const c0 = targetTile % 5;
        for (let r = Math.max(0, r0 - 1); r <= Math.min(4, r0 + 1); r++) {
          for (let c = Math.max(0, c0 - 1); c <= Math.min(4, c0 + 1); c++) {
            const idx = r * 5 + c;
            nextTiles[idx] = actorIdx;
            patch[`tiles/${idx}`] = actorIdx;
          }
        }
        if (actorId === myId) sfxAttack();
      } else if (pu === 'turbo') {
        delete nextPowerups[String(targetTile)];
        patch[`powerups/${targetTile}`] = null;
        nextTurbo[actorId] = t + 5000;
        patch[`turboUntil/${actorId}`] = t + 5000;
        if (actorId === myId) sfxGood();
      } else if (actorId === myId) {
        sfxPop();
      }

      if (mode === 'solo') {
        setLocalState((s) => ({
          ...s,
          tiles: nextTiles,
          pos: { ...s.pos, [actorId]: targetTile },
          stunUntil: nextStun,
          turboUntil: nextTurbo,
          powerups: nextPowerups,
        }));
      } else if (room) {
        void patchGameState(room.code, patch);
      }
    },
    [mode, myId, room, roster],
  );

  // Keyboard support (Arrow / WASD)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const curPos = stateRef.current.pos[myId] ?? 0;
      const r = Math.floor(curPos / 5);
      const c = curPos % 5;
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        if (r > 0) stepActor(myId, (r - 1) * 5 + c);
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        if (r < 4) stepActor(myId, (r + 1) * 5 + c);
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        if (c > 0) stepActor(myId, r * 5 + (c - 1));
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        if (c < 4) stepActor(myId, r * 5 + (c + 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [myId, stepActor]);

  // Authority loop: bots + powerup spawn + match end
  useEffect(() => {
    if (mode === 'party' && !isHost) return;
    let ticks = 0;
    const id = window.setInterval(() => {
      const cur = stateRef.current;
      if (cur.done || doneRef.current) return;
      ticks++;
      const t = Date.now();

      if (t >= cur.endsAt) {
        doneRef.current = true;
        const tally: Record<string, number> = {};
        for (const p of roster) tally[p.id] = 0;
        for (const owner of cur.tiles) {
          if (owner >= 0 && roster[owner]) tally[roster[owner].id]++;
        }
        const standings = buildStandings(
          roster.map((p) => ({
            participant: p,
            metric: tally[p.id] ?? 0,
            scoreLabel: `${tally[p.id] ?? 0} tiles`,
          })),
        );
        if (standings[0]) standings[0].award = 'Turf Boss';
        if (mode === 'solo') setLocalState((s) => ({ ...s, done: true }));
        else if (room) void patchGameState(room.code, { done: true });

        onComplete({
          winnerId: standings[0]?.playerId ?? myId,
          standings,
          summary: `${standings[0]?.name} painted ${standings[0]?.scoreLabel}!`,
          soloScore:
            mode === 'solo'
              ? { primary: tally[myId] ?? 0, label: `${tally[myId] ?? 0} tiles` }
              : undefined,
        });
        return;
      }

      // Spawn powerup every ~5s
      if (ticks % 10 === 0 && Object.keys(cur.powerups ?? {}).length < 2) {
        const spot = Math.floor(Math.random() * 25);
        const kind = Math.random() < 0.55 ? 'bomb' : 'turbo';
        if (mode === 'solo') {
          setLocalState((s) => ({ ...s, powerups: { ...s.powerups, [String(spot)]: kind } }));
        } else if (room) {
          void patchGameState(room.code, { [`powerups/${spot}`]: kind });
        }
      }

      // Move bots
      for (const b of roster) {
        if (!b.isBot || (cur.stunUntil?.[b.id] ?? 0) > t) continue;
        const bIdx = roster.findIndex((x) => x.id === b.id);
        const pos = cur.pos[b.id] ?? 0;
        const r = Math.floor(pos / 5);
        const c = pos % 5;
        const nbrs = [
          r > 0 ? (r - 1) * 5 + c : -1,
          r < 4 ? (r + 1) * 5 + c : -1,
          c > 0 ? r * 5 + (c - 1) : -1,
          c < 4 ? r * 5 + (c + 1) : -1,
        ].filter((x) => x >= 0);
        const prefer = nbrs.filter((x) => cur.tiles[x] !== bIdx || Boolean(cur.powerups?.[String(x)]));
        const pool = prefer.length ? prefer : nbrs;
        const pick = pool[Math.floor(Math.random() * pool.length)];
        if (pick !== undefined) stepActor(b.id, pick);
      }
    }, 480);
    return () => clearInterval(id);
  }, [mode, isHost, roster, myId, room, stepActor]); // eslint-disable-line react-hooks/exhaustive-deps

  const myPos = state.pos[myId] ?? 0;
  const myTurbo = (state.turboUntil?.[myId] ?? 0) > now;
  const myStunned = (state.stunUntil?.[myId] ?? 0) > now;
  const secs = Math.max(0, Math.ceil((state.endsAt - now) / 1000));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="pp-hud-row">
        <span className="pp-stat-pill">⏱ {secs}s</span>
        <span className="pp-stat-pill">
          {myStunned ? '😵 BONKED!' : myTurbo ? '⚡ TURBO (2-tile hop!)' : 'Tap highlighted tiles!'}
        </span>
      </div>

      <div className="pp-rival-strip">
        {roster.map((p, idx) => (
          <div key={p.id} className="pp-rival-pill" style={{ borderColor: PLAYER_COLORS[idx % PLAYER_COLORS.length] }}>
            <span
              style={{
                width: 12,
                height: 12,
                borderRadius: 99,
                background: PLAYER_COLORS[idx % PLAYER_COLORS.length],
                border: '2px solid var(--border)',
                flexShrink: 0,
              }}
            />
            <Character config={p.avatar} size={30} mood={(state.stunUntil?.[p.id] ?? 0) > now ? 'dizzy' : 'idle'} />
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: 12, fontWeight: 900, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {p.name}
              </div>
              <div style={{ fontSize: 11, fontWeight: 800 }}>{counts[p.id] ?? 0} tiles</div>
            </div>
          </div>
        ))}
      </div>

      <div className="pp-arena-grid" data-sfx="off">
        {state.tiles.map((owner, idx) => {
          const d = dist(myPos, idx);
          const reachable = d > 0 && d <= (myTurbo ? 2 : 1) && !myStunned && !state.done;
          const occupant = roster.find((p) => state.pos[p.id] === idx);
          const pu = state.powerups?.[String(idx)];
          return (
            <button
              key={idx}
              type="button"
              disabled={!reachable}
              onPointerDown={() => reachable && stepActor(myId, idx)}
              className={`pp-turf-tile ${reachable ? 'adj' : ''}`}
              style={{
                background: owner >= 0 ? PLAYER_COLORS[owner % PLAYER_COLORS.length] : undefined,
              }}
            >
              {occupant ? (
                <Character
                  config={occupant.avatar}
                  size={38}
                  mood={(state.stunUntil?.[occupant.id] ?? 0) > now ? 'dizzy' : 'excited'}
                />
              ) : pu ? (
                <span style={{ fontSize: 22 }}>{pu === 'bomb' ? '💣' : '⚡'}</span>
              ) : (
                <span className="pp-cb-tag">{owner >= 0 ? owner + 1 : ''}</span>
              )}
            </button>
          );
        })}
      </div>

      <p className="pp-rule-line">Hop onto adjacent tiles (or use Arrow/WASD) to paint &amp; bonk rivals!</p>
    </div>
  );
}
