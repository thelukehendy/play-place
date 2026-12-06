import { useEffect, useMemo, useRef, useState } from 'react';
import { makeBotAvatar } from '../../lib/avatar';
import { sfxBad, sfxGood, sfxPop } from '../../lib/sfx';
import { patchGameState } from '../../multiplayer/rooms';
import { Character } from '../../ui/Character';
import { buildStandings, type GameParticipant, type GameStageProps } from '../types';

const DISC_COLORS = ['#ff5b5b', '#fbbf24', '#22c55e', '#8b5cf6', '#ec4899', '#1fa8eb'];
const TURN_MS = 15_000;

type C4State = {
  cols: number;
  rows: number;
  board: number[]; // -1 empty, else roster index
  turnIdx: number;
  turnEndsAt: number;
  winLine: number[];
  winnerIdx: number | null;
  done?: boolean;
};

function findWinLine(board: number[], cols: number, rows: number): { winnerIdx: number; line: number[] } | null {
  const dirs = [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1],
  ];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p = board[r * cols + c];
      if (p < 0) continue;
      for (const [dc, dr] of dirs) {
        const line = [r * cols + c];
        let ok = true;
        for (let k = 1; k < 4; k++) {
          const nr = r + dr * k;
          const nc = c + dc * k;
          if (nr < 0 || nr >= rows || nc < 0 || nc >= cols || board[nr * cols + nc] !== p) {
            ok = false;
            break;
          }
          line.push(nr * cols + nc);
        }
        if (ok) return { winnerIdx: p, line };
      }
    }
  }
  return null;
}

function dropRow(board: number[], cols: number, rows: number, col: number): number {
  for (let r = rows - 1; r >= 0; r--) {
    if (board[r * cols + col] < 0) return r;
  }
  return -1;
}

function pickSmartCol(board: number[], cols: number, rows: number, botIdx: number): number {
  const valid: number[] = [];
  for (let c = 0; c < cols; c++) if (dropRow(board, cols, rows, c) >= 0) valid.push(c);
  if (!valid.length) return -1;

  // 1. Winning move
  for (const c of valid) {
    const r = dropRow(board, cols, rows, c);
    const copy = [...board];
    copy[r * cols + c] = botIdx;
    if (findWinLine(copy, cols, rows)?.winnerIdx === botIdx) return c;
  }
  // 2. Block any opponent win
  for (const c of valid) {
    const r = dropRow(board, cols, rows, c);
    for (let opp = 0; opp < 6; opp++) {
      if (opp === botIdx) continue;
      const copy = [...board];
      copy[r * cols + c] = opp;
      if (findWinLine(copy, cols, rows)?.winnerIdx === opp) return c;
    }
  }
  // 3. Center bias
  const center = Math.floor(cols / 2);
  valid.sort((a, b) => Math.abs(a - center) - Math.abs(b - center));
  return Math.random() < 0.72 ? valid[0] : valid[Math.floor(Math.random() * valid.length)];
}

function initC4(rosterLen: number): C4State {
  const cols = rosterLen > 2 ? 8 : 7;
  const rows = rosterLen > 2 ? 7 : 6;
  return {
    cols,
    rows,
    board: Array(cols * rows).fill(-1),
    turnIdx: 0,
    turnEndsAt: Date.now() + TURN_MS,
    winLine: [],
    winnerIdx: null,
  };
}

export function ConnectFourGame({
  mode,
  seed,
  myId,
  isHost,
  participants,
  room,
  onComplete,
}: GameStageProps) {
  const roster = useMemo<GameParticipant[]>(() => {
    if (mode === 'solo' && participants.length < 2) {
      return [
        participants[0],
        { id: 'cpu_c4', name: 'RoboDrop', avatar: makeBotAvatar(0), isBot: true },
      ];
    }
    return participants;
  }, [mode, participants]);

  const [localState, setLocalState] = useState<C4State>(() => initC4(roster.length));
  const [now, setNow] = useState(Date.now());
  const doneRef = useRef(false);

  const state: C4State =
    mode === 'party' && room?.gameState && Array.isArray((room.gameState as C4State).board)
      ? (room.gameState as C4State)
      : localState;

  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    doneRef.current = false;
    if (mode === 'solo') setLocalState(initC4(roster.length));
    else if (isHost && room && !Array.isArray((room.gameState as C4State | null)?.board)) {
      void patchGameState(room.code, initC4(roster.length) as unknown as Record<string, unknown>);
    }
  }, [mode, seed, isHost, room?.code, roster.length]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 150);
    return () => clearInterval(id);
  }, []);

  const commit = (next: C4State) => {
    if (mode === 'solo') setLocalState(next);
    else if (room) void patchGameState(room.code, next as unknown as Record<string, unknown>);
  };

  const playColumn = (col: number, actorIdx: number) => {
    const cur = stateRef.current;
    if (cur.done || cur.turnIdx !== actorIdx) return;
    const r = dropRow(cur.board, cur.cols, cur.rows, col);
    if (r < 0) {
      sfxBad();
      return;
    }
    const nextBoard = [...cur.board];
    nextBoard[r * cur.cols + col] = actorIdx;
    const win = findWinLine(nextBoard, cur.cols, cur.rows);
    const full = nextBoard.every((v) => v >= 0);

    if (win || full) {
      sfxGood();
      const next: C4State = {
        ...cur,
        board: nextBoard,
        winLine: win?.line ?? [],
        winnerIdx: win?.winnerIdx ?? null,
        done: true,
      };
      commit(next);
      window.setTimeout(() => {
        if (doneRef.current) return;
        doneRef.current = true;
        const winPlayer = win ? roster[win.winnerIdx] : null;
        const standings = buildStandings(
          roster.map((p, i) => ({
            participant: p,
            metric: win ? (i === win.winnerIdx ? 100 : 20) : 50,
            scoreLabel: win ? (i === win.winnerIdx ? '4-in-a-row! 🏆' : 'Played') : 'Draw!',
            award: win && i === win.winnerIdx ? 'Connect Champ' : undefined,
          })),
        );
        onComplete({
          winnerId: winPlayer?.id ?? myId,
          standings,
          summary: winPlayer ? `${winPlayer.name} connected 4!` : 'Board filled — Draw!',
          soloScore:
            mode === 'solo'
              ? {
                  primary: win?.winnerIdx === 0 ? 100 : full ? 50 : 10,
                  label: win?.winnerIdx === 0 ? 'Beat RoboDrop!' : full ? 'Draw' : 'CPU won',
                }
              : undefined,
        });
      }, 1100);
      return;
    }

    sfxPop();
    commit({
      ...cur,
      board: nextBoard,
      turnIdx: (cur.turnIdx + 1) % roster.length,
      turnEndsAt: Date.now() + TURN_MS,
    });
  };

  // Bot & shot-clock authority
  useEffect(() => {
    if (mode === 'party' && !isHost) return;
    const id = window.setInterval(() => {
      const cur = stateRef.current;
      if (cur.done || doneRef.current) return;
      const activePlayer = roster[cur.turnIdx];
      if (!activePlayer) return;

      const isBotTurn = Boolean(activePlayer.isBot) && Date.now() > cur.turnEndsAt - (TURN_MS - 650);
      const timedOut = Date.now() >= cur.turnEndsAt;
      if (isBotTurn || timedOut) {
        const col = pickSmartCol(cur.board, cur.cols, cur.rows, cur.turnIdx);
        if (col >= 0) playColumn(col, cur.turnIdx);
      }
    }, 300);
    return () => clearInterval(id);
  }, [mode, isHost, roster]); // eslint-disable-line react-hooks/exhaustive-deps

  const currentActor = roster[state.turnIdx];
  const canLocalAct =
    !state.done &&
    currentActor &&
    (currentActor.id === myId || (Boolean(currentActor.isLocal) && isHost));
  const secs = Math.max(0, Math.ceil((state.turnEndsAt - now) / 1000));
  const winSet = useMemo(() => new Set(state.winLine ?? []), [state.winLine]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="pp-hud-row">
        <span className="pp-stat-pill">
          {state.done
            ? state.winnerIdx !== null
              ? `🏆 ${roster[state.winnerIdx]?.name} wins!`
              : '🤝 Draw!'
            : `Turn: ${currentActor?.name}`}
        </span>
        <span className="pp-stat-pill">⏱ {secs}s</span>
      </div>

      <div className="pp-rival-strip">
        {roster.map((p, idx) => (
          <div
            key={p.id}
            className={`pp-rival-pill ${state.turnIdx === idx && !state.done ? 'lead' : ''}`}
          >
            <span
              style={{
                width: 14,
                height: 14,
                borderRadius: 99,
                background: DISC_COLORS[idx % DISC_COLORS.length],
                border: '2px solid var(--border)',
                flexShrink: 0,
              }}
            />
            <Character
              config={p.avatar}
              size={30}
              mood={state.winnerIdx === idx ? 'excited' : state.turnIdx === idx ? 'happy' : 'idle'}
            />
            <div style={{ fontSize: 12, fontWeight: 900, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {p.name}
            </div>
          </div>
        ))}
      </div>

      <div
        className="pp-c4-board"
        style={{ gridTemplateColumns: `repeat(${state.cols}, 1fr)` }}
        data-sfx="off"
      >
        {state.board.map((val, i) => {
          const col = i % state.cols;
          return (
            <button
              key={i}
              type="button"
              disabled={!canLocalAct}
              onClick={() => canLocalAct && playColumn(col, state.turnIdx)}
              className={`pp-c4-cell ${winSet.has(i) ? 'win' : ''}`}
              style={
                val >= 0
                  ? { background: DISC_COLORS[val % DISC_COLORS.length], color: '#1b2434' }
                  : undefined
              }
              aria-label={`Column ${col + 1}`}
            >
              {val >= 0 ? <span className="pp-cb-tag">{val + 1}</span> : null}
            </button>
          );
        })}
      </div>

      <p className="pp-rule-line">Drop discs to connect 4! 15-second shot clock keeps turns snappy.</p>
    </div>
  );
}
