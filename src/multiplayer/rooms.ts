import {
  get,
  onDisconnect,
  onValue,
  push,
  ref,
  remove,
  runTransaction,
  set,
  update,
  type Unsubscribe,
} from 'firebase/database';
import type { AvatarConfig } from '../lib/avatar';
import { makeBotAvatar } from '../lib/avatar';
import { randomSeed, roomCode as makeCode } from '../lib/random';
import { ensureAnonAuth, getFirebase, isFirebaseConfigured } from './firebase';

export type RoomStatus = 'lobby' | 'countdown' | 'playing' | 'results';
export type CupPhase = 'lobby' | 'voting' | 'playing' | 'podium' | 'champion';
export type RoomMode = 'cup3' | 'cup5' | 'free';
export type PlayerPresence = 'lobby' | 'playing' | 'spectating';

export type RoomPlayer = {
  id: string;
  name: string;
  avatar: AvatarConfig;
  connected: boolean;
  joinedAt: number;
  lastSeenAt: number;
  presence: PlayerPresence;
  ready: boolean;
  isBot?: boolean;
  isLocal?: boolean;
  botIndex?: number;
};

export type PlayerScore = {
  primary: number;
  label: string;
  lowerIsBetter?: boolean;
  progress?: number;
};

export type ReactionItem = {
  id: string;
  fromId: string;
  fromName: string;
  kind: string;
  emoji: string;
  label?: string;
  at: number;
};

export type ChatItem = {
  id: string;
  fromId: string;
  fromName: string;
  text: string;
  at: number;
};

export type AttackEvent = {
  id: string;
  fromId: string;
  fromName: string;
  targetId: string;
  amount: number;
  kind: string;
  at: number;
};

export type RoundStanding = {
  playerId: string;
  name: string;
  avatar: AvatarConfig;
  rank: number;
  roundPts: number;
  totalPts: number;
  scoreLabel: string;
  award?: string;
};

export type CupState = {
  mode: RoomMode;
  phase: CupPhase;
  roundIndex: number;
  totalRounds: number;
  choices?: string[];
  votes?: Record<string, string>;
  voteEndsAt?: number;
  totals: Record<string, number>;
  history?: { gameId: string; winnerId: string; standings: RoundStanding[] }[];
  lastStandings?: RoundStanding[];
};

export type RoomData = {
  code: string;
  hostId: string;
  gameId: string;
  status: RoomStatus;
  seed: number;
  createdAt: number;
  players: Record<string, RoomPlayer>;
  scores: Record<string, PlayerScore>;
  finished: Record<string, boolean>;
  gameState: Record<string, unknown> | null;
  winnerId?: string | null;
  countdownEndsAt?: number | null;
  cup: CupState;
  reactions?: Record<string, ReactionItem>;
  chat?: Record<string, ChatItem>;
  attacks?: Record<string, AttackEvent>;
};

export const MAX_PLAYERS = 6;
export const HEARTBEAT_MS = 4_000;
export const AWAY_MS = 22_000;

const LOCAL_ROOMS_KEY = 'playplace.v2.localRooms';
const BOT_NAMES = ['Byte', 'Pixel', 'Biscuit', 'Gizmo', 'Ziggy', 'MochiBot'];

function nowMs() {
  return Date.now();
}

function readLocal(): Record<string, RoomData> {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_ROOMS_KEY) || '{}') as Record<string, RoomData>;
  } catch {
    return {};
  }
}

function writeLocal(store: Record<string, RoomData>) {
  try {
    localStorage.setItem(LOCAL_ROOMS_KEY, JSON.stringify(store));
    window.dispatchEvent(new CustomEvent('playplace-v2-rooms'));
  } catch {
    /* ignore */
  }
}

export function normalizeRoom(raw: RoomData | null | undefined): RoomData | null {
  if (!raw || !raw.code) return null;
  return {
    ...raw,
    players: raw.players ?? {},
    scores: raw.scores ?? {},
    finished: raw.finished ?? {},
    gameState: raw.gameState ?? null,
    cup: {
      mode: raw.cup?.mode ?? 'cup3',
      phase: raw.cup?.phase ?? 'lobby',
      roundIndex: raw.cup?.roundIndex ?? 1,
      totalRounds: raw.cup?.totalRounds ?? 3,
      choices: raw.cup?.choices ?? [],
      votes: raw.cup?.votes ?? {},
      voteEndsAt: raw.cup?.voteEndsAt,
      totals: raw.cup?.totals ?? {},
      history: raw.cup?.history ?? [],
      lastStandings: raw.cup?.lastStandings ?? [],
    },
    reactions: raw.reactions ?? {},
    chat: raw.chat ?? {},
    attacks: raw.attacks ?? {},
  };
}

export function isPlayerOnline(p: RoomPlayer, t = nowMs()): boolean {
  if (p.isBot || p.isLocal) return true;
  if (!p.connected) return false;
  return t - (p.lastSeenAt || 0) < AWAY_MS;
}

export function orderedPlayers(room: RoomData): RoomPlayer[] {
  return Object.values(room.players ?? {}).sort((a, b) => a.joinedAt - b.joinedAt);
}

export function activePlayers(room: RoomData): RoomPlayer[] {
  return orderedPlayers(room).filter((p) => p.ready || p.id === room.hostId || p.isBot || p.isLocal);
}

async function armDisconnect(code: string, playerId: string) {
  if (!isFirebaseConfigured()) return;
  try {
    const { db } = getFirebase();
    await onDisconnect(ref(db, `rooms/${code}/players/${playerId}/connected`)).set(false);
    await onDisconnect(ref(db, `rooms/${code}/players/${playerId}/lastSeenAt`)).set(nowMs());
  } catch {
    /* ignore */
  }
}

export async function createRoom(
  host: { id: string; name: string; avatar: AvatarConfig },
  opts: { gameId?: string; mode?: RoomMode; withBot?: boolean } = {},
): Promise<RoomData> {
  const code = makeCode(5);
  const t = nowMs();
  const mode = opts.mode ?? 'cup3';
  const totalRounds = mode === 'cup5' ? 5 : mode === 'cup3' ? 3 : 1;

  const players: Record<string, RoomPlayer> = {
    [host.id]: {
      id: host.id,
      name: host.name,
      avatar: host.avatar,
      connected: true,
      joinedAt: t,
      lastSeenAt: t,
      presence: 'lobby',
      ready: true,
    },
  };

  if (opts.withBot) {
    const botId = `bot_${makeCode(4)}`;
    players[botId] = {
      id: botId,
      name: BOT_NAMES[0],
      avatar: makeBotAvatar(0),
      connected: true,
      joinedAt: t + 1,
      lastSeenAt: t,
      presence: 'lobby',
      ready: true,
      isBot: true,
      botIndex: 0,
    };
  }

  const room: RoomData = {
    code,
    hostId: host.id,
    gameId: opts.gameId ?? 'duo-drop',
    status: 'lobby',
    seed: randomSeed(),
    createdAt: t,
    players,
    scores: {},
    finished: {},
    gameState: null,
    winnerId: null,
    countdownEndsAt: null,
    cup: {
      mode,
      phase: 'lobby',
      roundIndex: 1,
      totalRounds,
      totals: {},
    },
  };

  if (!isFirebaseConfigured()) {
    const store = readLocal();
    store[code] = room;
    writeLocal(store);
    return room;
  }

  await ensureAnonAuth();
  const { db } = getFirebase();
  await set(ref(db, `rooms/${code}`), room);
  await armDisconnect(code, host.id);
  return room;
}

export async function joinRoom(
  rawCode: string,
  player: { id: string; name: string; avatar: AvatarConfig },
): Promise<RoomData> {
  const code = rawCode.trim().toUpperCase();
  if (!code) throw new Error('Enter a 5-letter party code.');

  if (!isFirebaseConfigured()) {
    const store = readLocal();
    const room = normalizeRoom(store[code]);
    if (!room) throw new Error(`Party ${code} not found.`);
    const existing = room.players[player.id];
    const count = Object.keys(room.players).length;
    if (!existing && count >= MAX_PLAYERS) {
      throw new Error(`Party ${code} is full (${MAX_PLAYERS} max).`);
    }
    const t = nowMs();
    room.players[player.id] = {
      id: player.id,
      name: player.name,
      avatar: player.avatar,
      connected: true,
      joinedAt: existing?.joinedAt ?? t,
      lastSeenAt: t,
      presence: room.status === 'playing' || room.status === 'countdown' ? 'spectating' : 'lobby',
      ready: true,
    };
    store[code] = room;
    writeLocal(store);
    return room;
  }

  await ensureAnonAuth();
  const { db } = getFirebase();
  const snap = await get(ref(db, `rooms/${code}`));
  if (!snap.exists()) throw new Error(`Party ${code} not found — check the code!`);
  const room = normalizeRoom(snap.val() as RoomData)!;
  const existing = room.players[player.id];
  const count = Object.keys(room.players).length;
  if (!existing && count >= MAX_PLAYERS) {
    throw new Error(`Party ${code} is full (${MAX_PLAYERS} players max).`);
  }

  const t = nowMs();
  const nextPlayer: RoomPlayer = {
    id: player.id,
    name: player.name,
    avatar: player.avatar,
    connected: true,
    joinedAt: existing?.joinedAt ?? t,
    lastSeenAt: t,
    presence: room.status === 'playing' || room.status === 'countdown' ? 'spectating' : 'lobby',
    ready: true,
  };
  await set(ref(db, `rooms/${code}/players/${player.id}`), nextPlayer);
  await armDisconnect(code, player.id);

  room.players[player.id] = nextPlayer;
  return room;
}

export function subscribeRoom(
  rawCode: string,
  onData: (room: RoomData | null) => void,
): Unsubscribe {
  const code = rawCode.trim().toUpperCase();
  if (!isFirebaseConfigured()) {
    const emit = () => {
      const store = readLocal();
      onData(normalizeRoom(store[code]));
    };
    emit();
    const onCustom = () => emit();
    const onStorage = (e: StorageEvent) => {
      if (e.key === LOCAL_ROOMS_KEY) emit();
    };
    window.addEventListener('playplace-v2-rooms', onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('playplace-v2-rooms', onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }

  const { db } = getFirebase();
  return onValue(ref(db, `rooms/${code}`), (snap) => {
    onData(snap.exists() ? normalizeRoom(snap.val() as RoomData) : null);
  });
}

export async function heartbeat(code: string, playerId: string) {
  const c = code.trim().toUpperCase();
  const t = nowMs();
  if (!isFirebaseConfigured()) {
    const store = readLocal();
    const r = store[c];
    if (!r?.players?.[playerId]) return;
    r.players[playerId].connected = true;
    r.players[playerId].lastSeenAt = t;
    writeLocal(store);
    return;
  }
  const { db } = getFirebase();
  await update(ref(db, `rooms/${c}/players/${playerId}`), {
    connected: true,
    lastSeenAt: t,
  });
}

export async function updatePlayerProfile(
  code: string,
  playerId: string,
  patch: { name?: string; avatar?: AvatarConfig; ready?: boolean },
) {
  const c = code.trim().toUpperCase();
  if (!isFirebaseConfigured()) {
    const store = readLocal();
    const r = store[c];
    if (!r?.players?.[playerId]) return;
    r.players[playerId] = { ...r.players[playerId], ...patch };
    writeLocal(store);
    return;
  }
  const { db } = getFirebase();
  await update(ref(db, `rooms/${c}/players/${playerId}`), patch);
}

export async function addBot(code: string) {
  const c = code.trim().toUpperCase();
  const t = nowMs();
  if (!isFirebaseConfigured()) {
    const store = readLocal();
    const r = normalizeRoom(store[c]);
    if (!r || Object.keys(r.players).length >= MAX_PLAYERS) return;
    const usedBots = Object.values(r.players).filter((p) => p.isBot).length;
    const idx = usedBots % BOT_NAMES.length;
    const id = `bot_${makeCode(4)}`;
    r.players[id] = {
      id,
      name: BOT_NAMES[idx],
      avatar: makeBotAvatar(idx),
      connected: true,
      joinedAt: t,
      lastSeenAt: t,
      presence: 'lobby',
      ready: true,
      isBot: true,
      botIndex: idx,
    };
    store[c] = r;
    writeLocal(store);
    return;
  }

  const { db } = getFirebase();
  const snap = await get(ref(db, `rooms/${c}/players`));
  const players = (snap.exists() ? snap.val() : {}) as Record<string, RoomPlayer>;
  if (Object.keys(players).length >= MAX_PLAYERS) return;
  const usedBots = Object.values(players).filter((p) => p.isBot).length;
  const idx = usedBots % BOT_NAMES.length;
  const id = `bot_${makeCode(4)}`;
  const bot: RoomPlayer = {
    id,
    name: BOT_NAMES[idx],
    avatar: makeBotAvatar(idx),
    connected: true,
    joinedAt: t,
    lastSeenAt: t,
    presence: 'lobby',
    ready: true,
    isBot: true,
    botIndex: idx,
  };
  await set(ref(db, `rooms/${c}/players/${id}`), bot);
}

export async function addLocalPlayer(code: string, name: string, avatar: AvatarConfig) {
  const c = code.trim().toUpperCase();
  const t = nowMs();
  const id = `local_${makeCode(4)}`;
  const player: RoomPlayer = {
    id,
    name: name.trim() || 'Couch Friend',
    avatar,
    connected: true,
    joinedAt: t,
    lastSeenAt: t,
    presence: 'lobby',
    ready: true,
    isLocal: true,
  };

  if (!isFirebaseConfigured()) {
    const store = readLocal();
    const r = normalizeRoom(store[c]);
    if (!r || Object.keys(r.players).length >= MAX_PLAYERS) return;
    r.players[id] = player;
    store[c] = r;
    writeLocal(store);
    return;
  }

  const { db } = getFirebase();
  const snap = await get(ref(db, `rooms/${c}/players`));
  const players = (snap.exists() ? snap.val() : {}) as Record<string, RoomPlayer>;
  if (Object.keys(players).length >= MAX_PLAYERS) return;
  await set(ref(db, `rooms/${c}/players/${id}`), player);
}

export async function removePlayer(code: string, playerId: string) {
  const c = code.trim().toUpperCase();
  if (!isFirebaseConfigured()) {
    const store = readLocal();
    const r = normalizeRoom(store[c]);
    if (!r) return;
    delete r.players[playerId];
    delete r.scores[playerId];
    delete r.finished[playerId];
    const rest = orderedPlayers(r).filter((p) => !p.isBot && !p.isLocal);
    if (rest.length === 0) {
      delete store[c];
      writeLocal(store);
      return;
    }
    if (r.hostId === playerId) r.hostId = rest[0].id;
    store[c] = r;
    writeLocal(store);
    return;
  }

  const { db } = getFirebase();
  const snap = await get(ref(db, `rooms/${c}`));
  if (!snap.exists()) return;
  const r = normalizeRoom(snap.val() as RoomData)!;
  try {
    await onDisconnect(ref(db, `rooms/${c}/players/${playerId}/connected`)).cancel();
  } catch {
    /* ignore */
  }
  await remove(ref(db, `rooms/${c}/players/${playerId}`));
  await remove(ref(db, `rooms/${c}/scores/${playerId}`));
  await remove(ref(db, `rooms/${c}/finished/${playerId}`));

  const restHumans = orderedPlayers(r).filter(
    (p) => p.id !== playerId && !p.isBot && !p.isLocal,
  );
  if (restHumans.length === 0) {
    await remove(ref(db, `rooms/${c}`));
    return;
  }
  if (r.hostId === playerId) {
    await update(ref(db, `rooms/${c}`), { hostId: restHumans[0].id });
  }
}

export async function transferHost(code: string, newHostId: string) {
  const c = code.trim().toUpperCase();
  if (!isFirebaseConfigured()) {
    const store = readLocal();
    if (store[c]?.players?.[newHostId]) {
      store[c].hostId = newHostId;
      writeLocal(store);
    }
    return;
  }
  const { db } = getFirebase();
  await update(ref(db, `rooms/${c}`), { hostId: newHostId });
}

export async function setRoomMode(code: string, mode: RoomMode) {
  const c = code.trim().toUpperCase();
  const totalRounds = mode === 'cup5' ? 5 : mode === 'cup3' ? 3 : 1;
  if (!isFirebaseConfigured()) {
    const store = readLocal();
    const r = normalizeRoom(store[c]);
    if (!r) return;
    r.cup = { ...r.cup, mode, totalRounds, roundIndex: 1, totals: {}, history: [] };
    store[c] = r;
    writeLocal(store);
    return;
  }
  const { db } = getFirebase();
  await update(ref(db, `rooms/${c}/cup`), {
    mode,
    totalRounds,
    roundIndex: 1,
    totals: {},
    history: [],
  });
}

export async function setRoomGame(code: string, gameId: string) {
  const c = code.trim().toUpperCase();
  if (!isFirebaseConfigured()) {
    const store = readLocal();
    const r = normalizeRoom(store[c]);
    if (!r) return;
    r.gameId = gameId;
    r.status = 'lobby';
    r.cup.phase = 'lobby';
    writeLocal(store);
    return;
  }
  const { db } = getFirebase();
  await update(ref(db, `rooms/${c}`), {
    gameId,
    status: 'lobby',
    'cup/phase': 'lobby',
  });
}

export async function startCupVote(code: string, choices: string[], resetCup = false) {
  const c = code.trim().toUpperCase();
  const voteEndsAt = nowMs() + 10_000;
  if (!isFirebaseConfigured()) {
    const store = readLocal();
    const r = normalizeRoom(store[c]);
    if (!r) return;
    r.status = 'lobby';
    r.cup = {
      ...r.cup,
      phase: 'voting',
      choices,
      votes: {},
      voteEndsAt,
      ...(resetCup ? { roundIndex: 1, totals: {}, history: [] } : {}),
    };
    store[c] = r;
    writeLocal(store);
    return;
  }
  const { db } = getFirebase();
  const updates: Record<string, unknown> = {
    status: 'lobby',
    'cup/phase': 'voting',
    'cup/choices': choices,
    'cup/votes': null,
    'cup/voteEndsAt': voteEndsAt,
  };
  if (resetCup) {
    updates['cup/roundIndex'] = 1;
    updates['cup/totals'] = {};
    updates['cup/history'] = [];
  }
  await update(ref(db, `rooms/${c}`), updates);
}

export async function castVote(code: string, playerId: string, gameId: string) {
  const c = code.trim().toUpperCase();
  if (!isFirebaseConfigured()) {
    const store = readLocal();
    const r = normalizeRoom(store[c]);
    if (!r) return;
    r.cup.votes = { ...(r.cup.votes ?? {}), [playerId]: gameId };
    store[c] = r;
    writeLocal(store);
    return;
  }
  const { db } = getFirebase();
  await set(ref(db, `rooms/${c}/cup/votes/${playerId}`), gameId);
}

export async function startMatch(
  code: string,
  gameId: string,
  opts: { initialGameState?: Record<string, unknown> | null; resetCup?: boolean } = {},
) {
  const c = code.trim().toUpperCase();
  const seed = randomSeed();
  const countdownEndsAt = nowMs() + 3000;

  if (!isFirebaseConfigured()) {
    const store = readLocal();
    const r = normalizeRoom(store[c]);
    if (!r) return;
    r.gameId = gameId;
    r.seed = seed;
    r.status = 'countdown';
    r.countdownEndsAt = countdownEndsAt;
    r.scores = {};
    r.finished = {};
    r.winnerId = null;
    r.gameState = opts.initialGameState ?? null;
    r.attacks = {};
    r.cup.phase = 'playing';
    if (opts.resetCup) {
      r.cup.roundIndex = 1;
      r.cup.totals = {};
      r.cup.history = [];
    }
    for (const p of Object.values(r.players)) {
      p.presence = p.ready || p.id === r.hostId || p.isBot || p.isLocal ? 'playing' : 'spectating';
    }
    store[c] = r;
    writeLocal(store);
    return;
  }

  const { db } = getFirebase();
  const snap = await get(ref(db, `rooms/${c}/players`));
  const players = (snap.exists() ? snap.val() : {}) as Record<string, RoomPlayer>;
  const updates: Record<string, unknown> = {
    gameId,
    seed,
    status: 'countdown',
    countdownEndsAt,
    scores: null,
    finished: null,
    winnerId: null,
    gameState: opts.initialGameState ?? null,
    attacks: null,
    'cup/phase': 'playing',
  };
  if (opts.resetCup) {
    updates['cup/roundIndex'] = 1;
    updates['cup/totals'] = {};
    updates['cup/history'] = [];
  }
  for (const [id, p] of Object.entries(players)) {
    updates[`players/${id}/presence`] =
      p.ready || id === players[id]?.id ? (p.ready || p.isBot || p.isLocal ? 'playing' : 'spectating') : 'playing';
  }
  // Ensure host is always playing
  const hostSnap = await get(ref(db, `rooms/${c}/hostId`));
  if (hostSnap.exists()) {
    updates[`players/${String(hostSnap.val())}/presence`] = 'playing';
  }
  await update(ref(db, `rooms/${c}`), updates);
}

export async function promoteCountdownToPlaying(code: string) {
  const c = code.trim().toUpperCase();
  if (!isFirebaseConfigured()) {
    const store = readLocal();
    const r = normalizeRoom(store[c]);
    if (!r || r.status !== 'countdown') return;
    if (r.countdownEndsAt && nowMs() < r.countdownEndsAt) return;
    r.status = 'playing';
    store[c] = r;
    writeLocal(store);
    return;
  }
  const { db } = getFirebase();
  const snap = await get(ref(db, `rooms/${c}`));
  if (!snap.exists()) return;
  const r = normalizeRoom(snap.val() as RoomData)!;
  if (r.status !== 'countdown') return;
  if (r.countdownEndsAt && nowMs() < r.countdownEndsAt) return;
  await update(ref(db, `rooms/${c}`), { status: 'playing' });
}

export async function updatePlayerScore(code: string, playerId: string, score: PlayerScore) {
  const c = code.trim().toUpperCase();
  if (!isFirebaseConfigured()) {
    const store = readLocal();
    const r = normalizeRoom(store[c]);
    if (!r) return;
    r.scores[playerId] = score;
    store[c] = r;
    writeLocal(store);
    return;
  }
  const { db } = getFirebase();
  await set(ref(db, `rooms/${c}/scores/${playerId}`), score);
}

export async function markPlayerFinished(code: string, playerId: string, score?: PlayerScore) {
  const c = code.trim().toUpperCase();
  if (!isFirebaseConfigured()) {
    const store = readLocal();
    const r = normalizeRoom(store[c]);
    if (!r) return;
    if (score) r.scores[playerId] = score;
    r.finished[playerId] = true;
    store[c] = r;
    writeLocal(store);
    return;
  }
  const { db } = getFirebase();
  const updates: Record<string, unknown> = {
    [`finished/${playerId}`]: true,
  };
  if (score) updates[`scores/${playerId}`] = score;
  await update(ref(db, `rooms/${c}`), updates);
}

export async function patchGameState(code: string, pathUpdates: Record<string, unknown>) {
  const c = code.trim().toUpperCase();
  if (!isFirebaseConfigured()) {
    const store = readLocal();
    const r = normalizeRoom(store[c]);
    if (!r) return;
    const gs = { ...(r.gameState ?? {}) } as Record<string, unknown>;
    for (const [k, v] of Object.entries(pathUpdates)) {
      const parts = k.split('/');
      let cur: Record<string, unknown> = gs;
      for (let i = 0; i < parts.length - 1; i++) {
        const key = parts[i];
        if (!cur[key] || typeof cur[key] !== 'object') cur[key] = {};
        cur = cur[key] as Record<string, unknown>;
      }
      if (v === null) delete cur[parts[parts.length - 1]];
      else cur[parts[parts.length - 1]] = v;
    }
    r.gameState = gs;
    store[c] = r;
    writeLocal(store);
    return;
  }
  const { db } = getFirebase();
  const prefixed: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(pathUpdates)) {
    prefixed[`gameState/${k}`] = v;
  }
  await update(ref(db, `rooms/${c}`), prefixed);
}

export async function transactGameState<T extends Record<string, unknown>>(
  code: string,
  fn: (cur: T | null) => T | undefined,
): Promise<boolean> {
  const c = code.trim().toUpperCase();
  if (!isFirebaseConfigured()) {
    const store = readLocal();
    const r = normalizeRoom(store[c]);
    if (!r) return false;
    const next = fn((r.gameState as T | null) ?? null);
    if (next === undefined) return false;
    r.gameState = next;
    store[c] = r;
    writeLocal(store);
    return true;
  }
  const { db } = getFirebase();
  const res = await runTransaction(ref(db, `rooms/${c}/gameState`), (cur) => fn(cur as T | null));
  return res.committed;
}

export async function finishRound(
  code: string,
  standings: RoundStanding[],
  winnerId: string,
) {
  const c = code.trim().toUpperCase();
  if (!isFirebaseConfigured()) {
    const store = readLocal();
    const r = normalizeRoom(store[c]);
    if (!r || r.status === 'results') return;
    const nextTotals = { ...(r.cup.totals ?? {}) };
    for (const row of standings) {
      nextTotals[row.playerId] = (nextTotals[row.playerId] ?? 0) + row.roundPts;
      row.totalPts = nextTotals[row.playerId];
    }
    const isCupEnd = r.cup.mode !== 'free' && r.cup.roundIndex >= r.cup.totalRounds;
    r.status = 'results';
    r.winnerId = winnerId;
    r.cup = {
      ...r.cup,
      phase: isCupEnd ? 'champion' : 'podium',
      totals: nextTotals,
      lastStandings: standings,
      history: [...(r.cup.history ?? []), { gameId: r.gameId, winnerId, standings }],
    };
    store[c] = r;
    writeLocal(store);
    return;
  }

  const { db } = getFirebase();
  const snap = await get(ref(db, `rooms/${c}`));
  if (!snap.exists()) return;
  const r = normalizeRoom(snap.val() as RoomData)!;
  if (r.status === 'results') return;

  const nextTotals = { ...(r.cup.totals ?? {}) };
  for (const row of standings) {
    nextTotals[row.playerId] = (nextTotals[row.playerId] ?? 0) + row.roundPts;
    row.totalPts = nextTotals[row.playerId];
  }
  const isCupEnd = r.cup.mode !== 'free' && r.cup.roundIndex >= r.cup.totalRounds;
  const history = [...(r.cup.history ?? []), { gameId: r.gameId, winnerId, standings }];

  await update(ref(db, `rooms/${c}`), {
    status: 'results',
    winnerId,
    'cup/phase': isCupEnd ? 'champion' : 'podium',
    'cup/totals': nextTotals,
    'cup/lastStandings': standings,
    'cup/history': history,
  });
}

export async function backToLobby(code: string, nextRound = false) {
  const c = code.trim().toUpperCase();
  if (!isFirebaseConfigured()) {
    const store = readLocal();
    const r = normalizeRoom(store[c]);
    if (!r) return;
    r.status = 'lobby';
    r.scores = {};
    r.finished = {};
    r.gameState = null;
    r.winnerId = null;
    r.countdownEndsAt = null;
    r.cup.phase = 'lobby';
    if (nextRound) r.cup.roundIndex = (r.cup.roundIndex || 1) + 1;
    for (const p of Object.values(r.players)) p.presence = 'lobby';
    store[c] = r;
    writeLocal(store);
    return;
  }
  const { db } = getFirebase();
  const snap = await get(ref(db, `rooms/${c}`));
  if (!snap.exists()) return;
  const r = normalizeRoom(snap.val() as RoomData)!;
  const updates: Record<string, unknown> = {
    status: 'lobby',
    scores: null,
    finished: null,
    gameState: null,
    winnerId: null,
    countdownEndsAt: null,
    'cup/phase': 'lobby',
  };
  if (nextRound) updates['cup/roundIndex'] = (r.cup.roundIndex || 1) + 1;
  for (const id of Object.keys(r.players)) {
    updates[`players/${id}/presence`] = 'lobby';
  }
  await update(ref(db, `rooms/${c}`), updates);
}

export async function advanceCupToNextVote(code: string, choices: string[]) {
  const c = code.trim().toUpperCase();
  const voteEndsAt = nowMs() + 10_000;
  if (!isFirebaseConfigured()) {
    const store = readLocal();
    const r = normalizeRoom(store[c]);
    if (!r) return;
    r.status = 'lobby';
    r.scores = {};
    r.finished = {};
    r.gameState = null;
    r.cup = {
      ...r.cup,
      phase: 'voting',
      roundIndex: (r.cup.roundIndex || 1) + 1,
      choices,
      votes: {},
      voteEndsAt,
    };
    for (const p of Object.values(r.players)) p.presence = 'lobby';
    store[c] = r;
    writeLocal(store);
    return;
  }
  const { db } = getFirebase();
  const snap = await get(ref(db, `rooms/${c}`));
  if (!snap.exists()) return;
  const r = normalizeRoom(snap.val() as RoomData)!;
  const updates: Record<string, unknown> = {
    status: 'lobby',
    scores: null,
    finished: null,
    gameState: null,
    'cup/phase': 'voting',
    'cup/roundIndex': (r.cup.roundIndex || 1) + 1,
    'cup/choices': choices,
    'cup/votes': null,
    'cup/voteEndsAt': voteEndsAt,
  };
  for (const id of Object.keys(r.players)) {
    updates[`players/${id}/presence`] = 'lobby';
  }
  await update(ref(db, `rooms/${c}`), updates);
}

export async function sendReaction(
  code: string,
  fromId: string,
  fromName: string,
  kind: string,
  emoji: string,
  label?: string,
) {
  const c = code.trim().toUpperCase();
  const id = `r_${nowMs()}_${makeCode(3)}`;
  const item: ReactionItem = { id, fromId, fromName, kind, emoji, ...(label ? { label } : {}), at: nowMs() };
  if (!isFirebaseConfigured()) {
    const store = readLocal();
    const r = normalizeRoom(store[c]);
    if (!r) return;
    const list = Object.values(r.reactions ?? {}).slice(-10);
    r.reactions = Object.fromEntries([...list, item].map((x) => [x.id, x]));
    store[c] = r;
    writeLocal(store);
    return;
  }
  const { db } = getFirebase();
  await set(ref(db, `rooms/${c}/reactions/${id}`), item);
}

export async function sendChat(code: string, fromId: string, fromName: string, text: string) {
  const clean = text.trim().slice(0, 140);
  if (!clean) return;
  const c = code.trim().toUpperCase();
  const at = nowMs();
  if (!isFirebaseConfigured()) {
    const store = readLocal();
    const r = normalizeRoom(store[c]);
    if (!r) return;
    const id = `c_${at}_${makeCode(3)}`;
    const list = Object.values(r.chat ?? {}).slice(-25);
    r.chat = Object.fromEntries([...list, { id, fromId, fromName, text: clean, at }].map((x) => [x.id, x]));
    store[c] = r;
    writeLocal(store);
    return;
  }
  const { db } = getFirebase();
  const p = push(ref(db, `rooms/${c}/chat`));
  await set(p, { id: p.key ?? `c_${at}`, fromId, fromName, text: clean, at });
}

export async function sendAttack(
  code: string,
  fromId: string,
  fromName: string,
  targetId: string,
  amount: number,
  kind: string,
) {
  const c = code.trim().toUpperCase();
  const at = nowMs();
  const id = `a_${at}_${makeCode(3)}`;
  const ev: AttackEvent = { id, fromId, fromName, targetId, amount, kind, at };
  if (!isFirebaseConfigured()) {
    const store = readLocal();
    const r = normalizeRoom(store[c]);
    if (!r) return;
    r.attacks = { ...(r.attacks ?? {}), [id]: ev };
    store[c] = r;
    writeLocal(store);
    return;
  }
  const { db } = getFirebase();
  await set(ref(db, `rooms/${c}/attacks/${id}`), ev);
}
