import { useEffect, useMemo, useRef, useState } from 'react';
import { makeBotAvatar } from '../../lib/avatar';
import { shuffle } from '../../lib/random';
import { createRng } from '../../lib/random';
import { sfxGood, sfxPop } from '../../lib/sfx';
import { patchGameState } from '../../multiplayer/rooms';
import { Character } from '../../ui/Character';
import { buildStandings, type GameParticipant, type GameStageProps } from '../types';

type Prompt = { q: string; opts: string[] };

const PROMPT_BANK: Prompt[] = [
  { q: 'Best late-night snack?', opts: ['🍕 Cold Pizza', '🌮 Street Tacos', '🍦 Ice Cream', '🍟 Loaded Fries'] },
  { q: 'Pick a superpower!', opts: ['✈️ Flight', '👻 Invisibility', '⏱️ Time Freeze', '⚡ Teleport'] },
  { q: 'Which pet rules the house?', opts: ['🐶 Goofy Dog', '🐱 Chaotic Cat', '🐸 Chill Frog', '🦎 Tiny Dino'] },
  { q: 'Ideal Sunday morning?', opts: ['🥞 Big Brunch', '🎮 Cozy Gaming', '🥾 Nature Hike', '😴 Sleep Til Noon'] },
  { q: 'Most dangerous game-night move?', opts: ['😈 Betraying Allies', '🤡 Bluffing Everything', '🐢 Playing Too Safe', '🎲 Pure Chaos'] },
  { q: 'Dream vacation spot?', opts: ['🏝️ Tropical Island', '🗼 Tokyo Neon', '🏔️ Cozy Cabin', '🎢 Theme Park'] },
  { q: 'Pick a breakfast champion:', opts: ['🧇 Waffles', '🥓 Crispy Bacon', '🍳 Breakfast Burrito', '🍩 Donuts'] },
  { q: 'Worst thing to step on barefoot?', opts: ['🧱 LEGO Brick', '🧊 Melting Ice Cube', '💧 Wet Sock', '🐾 Hairball'] },
  { q: 'Best movie snack combo?', opts: ['🍿 Butter Popcorn', '🍬 Sour Candy', '🥨 Pretzel Bites', '🧀 Nachos'] },
  { q: 'You find $100 on the street. First move?', opts: ['🍣 Fancy Dinner', '🛍️ Impulse Buy', '💰 Save It', '🎁 Treat Friends'] },
  { q: 'Pick a vibe for Friday night:', opts: ['🎉 House Party', '🍿 Couch Movie', '🎤 Karaoke', '🎲 Board Games'] },
  { q: 'Strongest arcade energy?', opts: ['🕹️ Button Masher', '🧠 Quiet Strategist', '📢 Trash Talker', '🍀 Lucky Beginner'] },
  { q: 'Go-to coffee/drink order?', opts: ['☕ Iced Coffee', '🧋 Boba Tea', '🍋 Lemonade', '🥤 Soda'] },
  { q: 'Which apocalypse skill do you bring?', opts: ['🍳 Campfire Chef', '🗺️ Navigator', '😂 Morale Booster', '🔧 MacGyver'] },
  { q: 'Best sound in the world?', opts: ['🌧️ Rain on Roof', '🎶 Favorite Song', '😂 Friend Laughing', '🔔 Level Up'] },
  { q: 'Pick a classic cartoon sidekick:', opts: ['🤖 Snarky Robot', '🐉 Tiny Dragon', '🦆 Chaotic Duck', '👻 Friendly Ghost'] },
];

type MeldState = {
  round: number;
  prompt: Prompt;
  vipId: string | null;
  picks: Record<string, number>;
  scores: Record<string, number>;
  phase: 'pick' | 'reveal';
  endsAt: number;
  done?: boolean;
};

const TOTAL_ROUNDS = 5;

function makeSoloRoster(me: GameParticipant): GameParticipant[] {
  return [
    me,
    { id: 'bot_1', name: 'Byte', avatar: makeBotAvatar(0), isBot: true },
    { id: 'bot_2', name: 'Pixel', avatar: makeBotAvatar(1), isBot: true },
    { id: 'bot_3', name: 'Gizmo', avatar: makeBotAvatar(2), isBot: true },
  ];
}

function buildPrompts(seed: number, roster: GameParticipant[]): Prompt[] {
  const rng = createRng(seed);
  const bank = shuffle(PROMPT_BANK, rng).slice(0, TOTAL_ROUNDS);
  if (roster.length >= 3) {
    const names = roster.slice(0, 4).map((p) => p.name);
    while (names.length < 4) names.push('Everyone');
    bank[TOTAL_ROUNDS - 1] = {
      q: 'Who in this party would survive a zombie movie longest?',
      opts: names.map((n) => `🏆 ${n}`),
    };
  }
  return bank;
}

function initMeld(roster: GameParticipant[], prompts: Prompt[]): MeldState {
  const scores: Record<string, number> = {};
  for (const p of roster) scores[p.id] = 0;
  return {
    round: 1,
    prompt: prompts[0],
    vipId: null,
    picks: {},
    scores,
    phase: 'pick',
    endsAt: Date.now() + 12_000,
  };
}

export function MindMeldGame({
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
  const prompts = useMemo(() => buildPrompts(seed, roster), [seed, roster]);

  const [localState, setLocalState] = useState<MeldState>(() => initMeld(roster, prompts));
  const [now, setNow] = useState(Date.now());
  const doneRef = useRef(false);

  const state: MeldState =
    mode === 'party' && room?.gameState && (room.gameState as MeldState).prompt
      ? (room.gameState as MeldState)
      : localState;

  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    doneRef.current = false;
    if (mode === 'solo') setLocalState(initMeld(roster, prompts));
    else if (isHost && room && !(room.gameState as MeldState | null)?.prompt) {
      void patchGameState(room.code, initMeld(roster, prompts) as unknown as Record<string, unknown>);
    }
  }, [mode, seed, isHost, room?.code]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 120);
    return () => clearInterval(id);
  }, []);

  const commit = (next: MeldState) => {
    if (mode === 'solo') setLocalState(next);
    else if (room) void patchGameState(room.code, next as unknown as Record<string, unknown>);
  };

  const choose = (optIdx: number) => {
    const cur = stateRef.current;
    if (cur.phase !== 'pick' || cur.done) return;
    sfxPop();
    if (mode === 'solo') {
      setLocalState((s) => ({ ...s, picks: { ...s.picks, [myId]: optIdx } }));
    } else if (room) {
      void patchGameState(room.code, { [`picks/${myId}`]: optIdx });
    }
  };

  // Host / Solo loop
  useEffect(() => {
    if (mode === 'party' && !isHost) return;
    const id = window.setInterval(() => {
      const cur = stateRef.current;
      if (cur.done || doneRef.current) return;
      const t = Date.now();

      if (cur.phase === 'pick') {
        const nextPicks = { ...cur.picks };
        let botsChanged = false;
        if (t > cur.endsAt - 10_200) {
          for (const p of roster) {
            if (p.isBot && nextPicks[p.id] === undefined) {
              // Bots lean slightly toward option 0 or 1 so crowd matching feels fun
              const bias = Math.random();
              nextPicks[p.id] = bias < 0.45 ? 0 : bias < 0.75 ? 1 : bias < 0.9 ? 2 : 3;
              botsChanged = true;
            }
          }
        }

        const allPicked = roster.every((p) => nextPicks[p.id] !== undefined);
        if (!allPicked && t < cur.endsAt) {
          if (botsChanged) commit({ ...cur, picks: nextPicks });
          return;
        }

        // Score round!
        const nextScores = { ...cur.scores };
        if (roster.length === 2 && cur.vipId) {
          // 2P VIP Mind Reader round
          const vipPick = nextPicks[cur.vipId];
          const guesser = roster.find((p) => p.id !== cur.vipId);
          if (guesser && vipPick !== undefined && nextPicks[guesser.id] === vipPick) {
            nextScores[guesser.id] = (nextScores[guesser.id] ?? 0) + 150;
            nextScores[cur.vipId] = (nextScores[cur.vipId] ?? 0) + 60;
          }
        } else {
          // Match the crowd!
          const counts = [0, 0, 0, 0];
          for (const p of roster) {
            const pk = nextPicks[p.id];
            if (pk !== undefined) counts[pk]++;
          }
          const maxCount = Math.max(...counts);
          for (const p of roster) {
            const pk = nextPicks[p.id];
            if (pk === undefined) continue;
            const mates = Math.max(0, counts[pk] - 1);
            const majBonus = counts[pk] === maxCount && maxCount > 1 ? 50 : 0;
            nextScores[p.id] = (nextScores[p.id] ?? 0) + mates * 75 + majBonus;
          }
        }

        sfxGood();
        commit({
          ...cur,
          picks: nextPicks,
          scores: nextScores,
          phase: 'reveal',
          endsAt: t + 3600,
        });
        return;
      }

      // Reveal phase done
      if (t >= cur.endsAt) {
        if (cur.round >= TOTAL_ROUNDS) {
          doneRef.current = true;
          const standings = buildStandings(
            roster.map((p) => ({
              participant: p,
              metric: cur.scores[p.id] ?? 0,
              scoreLabel: `${cur.scores[p.id] ?? 0} pts`,
            })),
          );
          if (standings[0]) standings[0].award = 'Mind Reader';
          commit({ ...cur, done: true });
          onComplete({
            winnerId: standings[0]?.playerId ?? myId,
            standings,
            summary: `${standings[0]?.name} read the room (${standings[0]?.scoreLabel})!`,
            soloScore:
              mode === 'solo'
                ? { primary: cur.scores[myId] ?? 0, label: `${cur.scores[myId] ?? 0} pts` }
                : undefined,
          });
          return;
        }

        const nextRound = cur.round + 1;
        const vipId =
          roster.length === 2 && nextRound % 2 === 0
            ? roster[(nextRound / 2) % 2].id
            : null;
        commit({
          round: nextRound,
          prompt: prompts[(nextRound - 1) % prompts.length],
          vipId,
          picks: {},
          scores: cur.scores,
          phase: 'pick',
          endsAt: t + 12_000,
        });
      }
    }, 220);
    return () => clearInterval(id);
  }, [mode, isHost, roster, prompts, myId]); // eslint-disable-line react-hooks/exhaustive-deps

  const myPick = state.picks[myId];
  const secs = Math.max(0, Math.ceil((state.endsAt - now) / 1000));
  const vipName = state.vipId ? roster.find((p) => p.id === state.vipId)?.name : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="pp-hud-row">
        <span className="pp-stat-pill">Round {state.round}/{TOTAL_ROUNDS}</span>
        <span className="pp-stat-pill">
          {state.phase === 'reveal' ? '✨ Reveal!' : `⏱ ${secs}s`}
        </span>
      </div>

      <div className="card" style={{ textAlign: 'center', background: 'var(--surface-tint)' }}>
        <div style={{ fontSize: 12, fontWeight: 900, textTransform: 'uppercase', color: 'var(--grape)' }}>
          {vipName
            ? state.vipId === myId
              ? '🌟 YOU are the VIP — pick your honest answer!'
              : `🔮 Guess what ${vipName} will pick!`
            : '🧠 Match the group to score big!'}
        </div>
        <h3 style={{ fontSize: 21, marginTop: 4 }}>{state.prompt.q}</h3>
      </div>

      <div className="pp-choice-grid" data-sfx="off">
        {state.prompt.opts.map((label, idx) => {
          const pickedBy =
            state.phase === 'reveal'
              ? roster.filter((p) => state.picks[p.id] === idx)
              : [];
          const isMine = myPick === idx;
          return (
            <button
              key={label}
              type="button"
              disabled={state.phase !== 'pick'}
              onClick={() => choose(idx)}
              className={`pp-choice-btn ${isMine ? 'picked' : ''}`}
            >
              <span>{label}</span>
              {state.phase === 'reveal' && pickedBy.length > 0 ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                  {pickedBy.map((p) => (
                    <span
                      key={p.id}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        background: 'var(--surface)',
                        color: 'var(--ink)',
                        padding: '2px 7px',
                        borderRadius: 999,
                        border: '2px solid var(--border)',
                        fontSize: 11,
                        fontWeight: 900,
                      }}
                    >
                      <Character config={p.avatar} size={22} mood="happy" />
                      {p.name}
                    </span>
                  ))}
                </div>
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="pp-rival-strip">
        {roster.map((p) => (
          <div key={p.id} className="pp-rival-pill">
            <Character config={p.avatar} size={30} mood={state.picks[p.id] !== undefined ? 'smug' : 'idle'} />
            <div>
              <div style={{ fontSize: 12, fontWeight: 900 }}>{p.name}</div>
              <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--muted)' }}>
                {state.scores[p.id] ?? 0} pts {state.phase === 'pick' && state.picks[p.id] !== undefined ? '✓' : ''}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
