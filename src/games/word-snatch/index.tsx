import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isScrabbleWord, loadWordDict } from '../../lib/dictionary';
import { createRng } from '../../lib/random';
import { sfxBad, sfxCombo, sfxPop } from '../../lib/sfx';
import { transactGameState, updatePlayerScore } from '../../multiplayer/rooms';
import { Character } from '../../ui/Character';
import { buildStandings, type GameStageProps } from '../types';

const DURATION_MS = 60_000;
const VOWELS = 'AEIOUAEIOU';
const CONS = 'RSTLNMCDPBGHFKYWV';

type ClaimEntry = { word: string; byId: string; byName: string; pts: number; at: number };

type WordState = {
  letters: string[];
  claimed: Record<string, ClaimEntry>;
  scores: Record<string, number>;
  endsAt: number;
  done?: boolean;
};

function makeGrid(seed: number): string[] {
  const rng = createRng(seed);
  const out: string[] = [];
  for (let i = 0; i < 16; i++) {
    const isVowel = i % 3 === 1 || rng() < 0.34;
    const pool = isVowel ? VOWELS : CONS;
    out.push(pool[Math.floor(rng() * pool.length)]);
  }
  return out;
}

function isAdjacent(a: number, b: number): boolean {
  const dr = Math.abs(Math.floor(a / 4) - Math.floor(b / 4));
  const dc = Math.abs((a % 4) - (b % 4));
  return a !== b && dr <= 1 && dc <= 1;
}

function initWord(seed: number): WordState {
  return {
    letters: makeGrid(seed),
    claimed: {},
    scores: {},
    endsAt: Date.now() + DURATION_MS,
  };
}

export function WordSnatchGame({
  mode,
  seed,
  myId,
  isHost,
  participants,
  room,
  onLiveScore,
  onComplete,
}: GameStageProps) {
  const [localState, setLocalState] = useState<WordState>(() => initWord(seed));
  const [path, setPath] = useState<number[]>([]);
  const [statusMsg, setStatusMsg] = useState('Tap adjacent letters to build a 3+ letter word!');
  const [dictReady, setDictReady] = useState(false);
  const [now, setNow] = useState(Date.now());
  const doneRef = useRef(false);

  const state: WordState =
    mode === 'party' && room?.gameState && Array.isArray((room.gameState as WordState).letters)
      ? (room.gameState as WordState)
      : localState;

  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    void loadWordDict().then(() => setDictReady(true)).catch(() => setDictReady(true));
  }, []);

  useEffect(() => {
    doneRef.current = false;
    setPath([]);
    if (mode === 'solo') setLocalState(initWord(seed));
    else if (isHost && room && !Array.isArray((room.gameState as WordState | null)?.letters)) {
      void transactGameState<WordState>(room.code, (cur) => cur ?? initWord(seed));
    }
  }, [mode, seed, isHost, room?.code]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 120);
    return () => clearInterval(id);
  }, []);

  // End-of-timer authority
  useEffect(() => {
    if (mode === 'party' && !isHost) return;
    const id = window.setInterval(() => {
      const cur = stateRef.current;
      if (cur.done || doneRef.current) return;
      if (Date.now() < cur.endsAt) return;

      doneRef.current = true;
      const standings = buildStandings(
        participants.map((p) => ({
          participant: p,
          metric: cur.scores?.[p.id] ?? 0,
          scoreLabel: `${cur.scores?.[p.id] ?? 0} pts`,
        })),
      );
      if (standings[0]) standings[0].award = 'Word Wizard';

      if (mode === 'solo') {
        setLocalState((s) => ({ ...s, done: true }));
      } else if (room) {
        void transactGameState<WordState>(room.code, (g) => (g ? { ...g, done: true } : undefined));
      }

      onComplete({
        winnerId: standings[0]?.playerId ?? myId,
        standings,
        summary: `${standings[0]?.name} snatched ${standings[0]?.scoreLabel}!`,
        soloScore:
          mode === 'solo'
            ? {
                primary: cur.scores?.[myId] ?? 0,
                label: `${cur.scores?.[myId] ?? 0} pts · ${Object.keys(cur.claimed ?? {}).length} words`,
              }
            : undefined,
      });
    }, 250);
    return () => clearInterval(id);
  }, [mode, isHost, participants, myId, room, onComplete]);

  const word = useMemo(
    () => path.map((idx) => state.letters[idx] ?? '').join(''),
    [path, state.letters],
  );

  const toggleCell = (idx: number) => {
    if (state.done || Date.now() >= state.endsAt) return;
    if (path.length && path[path.length - 1] === idx) {
      sfxPop();
      setPath((p) => p.slice(0, -1));
      return;
    }
    if (path.includes(idx)) return;
    if (path.length > 0 && !isAdjacent(path[path.length - 1], idx)) {
      sfxBad();
      return;
    }
    sfxPop();
    setPath((p) => [...p, idx]);
  };

  const submitWord = useCallback(async () => {
    const cur = stateRef.current;
    if (cur.done || Date.now() >= cur.endsAt) return;
    if (word.length < 3) {
      sfxBad();
      setStatusMsg('Need at least 3 letters!');
      return;
    }
    if (!dictReady || !isScrabbleWord(word)) {
      sfxBad();
      setStatusMsg(`"${word}" is not in the word list`);
      setPath([]);
      return;
    }
    if (cur.claimed?.[word]) {
      sfxBad();
      setStatusMsg(`${cur.claimed[word].byName} already snatched ${word}!`);
      setPath([]);
      return;
    }

    const pts = (word.length - 2) * 25 + (word.length >= 5 ? 30 : 0);
    const myName = participants.find((p) => p.id === myId)?.name ?? 'You';
    const entry: ClaimEntry = { word, byId: myId, byName: myName, pts, at: Date.now() };

    if (mode === 'solo') {
      const nextScore = (cur.scores?.[myId] ?? 0) + pts;
      setLocalState((s) => ({
        ...s,
        claimed: { ...s.claimed, [word]: entry },
        scores: { ...s.scores, [myId]: nextScore },
      }));
      onLiveScore?.({ primary: nextScore, label: `${nextScore} pts` });
      sfxCombo(word.length - 2);
      setStatusMsg(`✨ Snatched ${word} +${pts}!`);
      setPath([]);
      return;
    }

    if (room) {
      let snatched = false;
      await transactGameState<WordState>(room.code, (g) => {
        if (!g || g.done) return g ?? undefined;
        if (g.claimed?.[word]) return undefined;
        snatched = true;
        const nextScore = (g.scores?.[myId] ?? 0) + pts;
        return {
          ...g,
          claimed: { ...(g.claimed ?? {}), [word]: entry },
          scores: { ...(g.scores ?? {}), [myId]: nextScore },
        };
      });
      if (snatched) {
        const nextScore = (stateRef.current.scores?.[myId] ?? 0) + pts;
        void updatePlayerScore(room.code, myId, { primary: nextScore, label: `${nextScore} pts` });
        sfxCombo(word.length - 2);
        setStatusMsg(`🔥 Snatched ${word} +${pts}!`);
      } else {
        sfxBad();
        setStatusMsg(`Too slow — ${word} was just snatched!`);
      }
      setPath([]);
    }
  }, [word, dictReady, participants, myId, mode, room, onLiveScore]);

  const recentClaims = useMemo(
    () => Object.values(state.claimed ?? {}).sort((a, b) => b.at - a.at).slice(0, 4),
    [state.claimed],
  );

  const secs = Math.max(0, Math.ceil((state.endsAt - now) / 1000));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="pp-hud-row">
        <span className="pp-stat-pill">You: {state.scores?.[myId] ?? 0} pts</span>
        <span className="pp-stat-pill">⏱ {secs}s</span>
      </div>

      {participants.length > 1 ? (
        <div className="pp-rival-strip">
          {participants.map((p) => (
            <div key={p.id} className="pp-rival-pill">
              <Character config={p.avatar} size={28} mood="happy" />
              <div>
                <div style={{ fontSize: 12, fontWeight: 900 }}>{p.name}</div>
                <div style={{ fontSize: 11, fontWeight: 800 }}>{state.scores?.[p.id] ?? 0} pts</div>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      <div className="pp-stat-pill" style={{ textAlign: 'center', fontSize: 20, minHeight: 42 }}>
        {word || <span style={{ color: 'var(--muted)', fontSize: 14 }}>{statusMsg}</span>}
      </div>

      <div className="pp-word-grid" data-sfx="off">
        {state.letters.map((ch, idx) => {
          const picked = path.includes(idx);
          return (
            <button
              key={idx}
              type="button"
              onClick={() => toggleCell(idx)}
              className={`pp-letter-tile ${picked ? 'picked' : ''}`}
            >
              {ch}
            </button>
          );
        })}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 8 }}>
        <button type="button" className="btn-3d" onClick={() => setPath([])}>
          Clear
        </button>
        <button type="button" className="btn-3d mint" disabled={word.length < 3} onClick={() => void submitWord()}>
          Snatch {word ? `"${word}"` : 'Word'}
        </button>
      </div>

      {recentClaims.length > 0 ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
          {recentClaims.map((c) => (
            <span key={c.word} className="pp-mini-badge">
              {c.byName}: {c.word} +{c.pts}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
