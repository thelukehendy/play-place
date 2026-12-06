import { computeUnlocks, DEFAULT_AVATAR, randomAvatar, type AvatarConfig } from './avatar';
import { hashString } from './random';

const PROFILE_KEY = 'playplace.v2.profile';
const TAB_ID_KEY = 'playplace.v2.tabId';
const DAILY_KEY = 'playplace.v2.daily';

const ADJECTIVES = ['Zippy', 'Bouncy', 'Crispy', 'Turbo', 'Mochi', 'Sunny', 'Funky', 'Snappy', 'Cosmic', 'Peppy'];
const NOUNS = ['Panda', 'Pickle', 'Noodle', 'Comet', 'Otter', 'Waffle', 'Gecko', 'Sprout', 'Taco', 'Pixel'];

export function generateNickname(): string {
  const adj = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const noun = NOUNS[Math.floor(Math.random() * NOUNS.length)];
  return `${adj}${noun}`;
}

export type RecentMatch = {
  id: string;
  gameId: string;
  gameTitle: string;
  at: number;
  won: boolean;
  players: number;
  summary: string;
};

export type BestEntry = {
  primary: number;
  label: string;
  lowerIsBetter?: boolean;
  at: number;
};

export type PlayerProfile = {
  onboarded: boolean;
  name: string;
  avatar: AvatarConfig;
  xp: number;
  gamesPlayed: number;
  wins: number;
  dailiesCompleted: number;
  unlocked: string[];
  bests: Record<string, BestEntry>;
  recentMatches: RecentMatch[];
};

const listeners = new Set<() => void>();
let cachedProfile: PlayerProfile | null = null;

function defaultProfile(): PlayerProfile {
  const stats = { gamesPlayed: 0, wins: 0, dailiesCompleted: 0 };
  return {
    onboarded: false,
    name: generateNickname(),
    avatar: randomAvatar(new Set(computeUnlocks(stats))),
    xp: 0,
    gamesPlayed: 0,
    wins: 0,
    dailiesCompleted: 0,
    unlocked: computeUnlocks(stats),
    bests: {},
    recentMatches: [],
  };
}

export function getPlayerId(): string {
  try {
    let id = sessionStorage.getItem(TAB_ID_KEY);
    if (!id) {
      id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `p_${crypto.randomUUID().slice(0, 12)}`
          : `p_${Math.random().toString(36).slice(2, 12)}`;
      sessionStorage.setItem(TAB_ID_KEY, id);
    }
    return id;
  } catch {
    return `p_${Math.random().toString(36).slice(2, 12)}`;
  }
}

export function getProfile(): PlayerProfile {
  if (cachedProfile) return cachedProfile;
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) {
      cachedProfile = defaultProfile();
      return cachedProfile;
    }
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    const merged: PlayerProfile = {
      ...defaultProfile(),
      ...parsed,
      avatar: { ...DEFAULT_AVATAR, ...(parsed.avatar ?? {}) },
      bests: parsed.bests ?? {},
      recentMatches: parsed.recentMatches ?? [],
    };
    merged.unlocked = computeUnlocks({
      gamesPlayed: merged.gamesPlayed,
      wins: merged.wins,
      dailiesCompleted: merged.dailiesCompleted,
    });
    cachedProfile = merged;
    return merged;
  } catch {
    cachedProfile = defaultProfile();
    return cachedProfile;
  }
}

function saveProfile(next: PlayerProfile) {
  cachedProfile = next;
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  listeners.forEach((fn) => fn());
}

export function subscribeProfile(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function updateProfile(patch: Partial<PlayerProfile>): PlayerProfile {
  const cur = getProfile();
  const next: PlayerProfile = {
    ...cur,
    ...patch,
    avatar: patch.avatar ? { ...cur.avatar, ...patch.avatar } : cur.avatar,
  };
  next.unlocked = computeUnlocks({
    gamesPlayed: next.gamesPlayed,
    wins: next.wins,
    dailiesCompleted: next.dailiesCompleted,
  });
  saveProfile(next);
  return next;
}

export function recordMatchOutcome(opts: {
  gameId: string;
  gameTitle: string;
  won: boolean;
  players: number;
  summary: string;
  soloScore?: { primary: number; label: string; lowerIsBetter?: boolean };
}): { newUnlocks: string[]; isNewBest: boolean } {
  const cur = getProfile();
  const prevUnlocked = new Set(cur.unlocked);
  const gamesPlayed = cur.gamesPlayed + 1;
  const wins = cur.wins + (opts.won ? 1 : 0);
  const xpGain = opts.won ? 40 : 20;

  let isNewBest = false;
  const bests = { ...cur.bests };
  if (opts.soloScore) {
    const prev = bests[opts.gameId];
    const lower = Boolean(opts.soloScore.lowerIsBetter);
    const better =
      !prev || (lower ? opts.soloScore.primary < prev.primary : opts.soloScore.primary > prev.primary);
    if (better) {
      isNewBest = true;
      bests[opts.gameId] = {
        primary: opts.soloScore.primary,
        label: opts.soloScore.label,
        lowerIsBetter: lower,
        at: Date.now(),
      };
    }
  }

  const nextUnlocked = computeUnlocks({
    gamesPlayed,
    wins,
    dailiesCompleted: cur.dailiesCompleted,
  });
  const newUnlocks = nextUnlocked.filter((u) => !prevUnlocked.has(u));

  const recentMatches: RecentMatch[] = [
    {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      gameId: opts.gameId,
      gameTitle: opts.gameTitle,
      at: Date.now(),
      won: opts.won,
      players: opts.players,
      summary: opts.summary,
    },
    ...cur.recentMatches,
  ].slice(0, 12);

  saveProfile({
    ...cur,
    xp: cur.xp + xpGain,
    gamesPlayed,
    wins,
    unlocked: nextUnlocked,
    bests,
    recentMatches,
  });

  return { newUnlocks, isNewBest };
}

/* ---- Daily Challenge ---- */
type DailyStore = {
  days: Record<string, { gameId: string; primary: number; label: string; lowerIsBetter?: boolean }>;
  lastDay: string | null;
  streak: number;
  bestStreak: number;
};

const DAILY_ROTATION = ['duo-drop', 'word-snatch', 'signal-showdown', 'turf-war'] as const;

export function todayKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function yesterdayOf(key: string): string {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function dailyGameId(dateKey = todayKey()): string {
  return DAILY_ROTATION[hashString(`pp2-daily-${dateKey}`) % DAILY_ROTATION.length];
}

export function dailySeed(dateKey = todayKey(), gameId = dailyGameId(dateKey)): number {
  return (hashString(`pp2-${dateKey}:${gameId}`) || 1) >>> 0;
}

function loadDaily(): DailyStore {
  try {
    const raw = localStorage.getItem(DAILY_KEY);
    if (!raw) return { days: {}, lastDay: null, streak: 0, bestStreak: 0 };
    return { days: {}, lastDay: null, streak: 0, bestStreak: 0, ...(JSON.parse(raw) as Partial<DailyStore>) };
  } catch {
    return { days: {}, lastDay: null, streak: 0, bestStreak: 0 };
  }
}

function saveDaily(store: DailyStore) {
  const keys = Object.keys(store.days).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - 14))) delete store.days[k];
  try {
    localStorage.setItem(DAILY_KEY, JSON.stringify(store));
  } catch {
    /* ignore */
  }
}

export function getDailyStatus(dateKey = todayKey()) {
  const store = loadDaily();
  const gameId = dailyGameId(dateKey);
  const alive =
    store.lastDay === dateKey || store.lastDay === yesterdayOf(dateKey) ? store.streak : 0;
  return {
    dateKey,
    gameId,
    today: store.days[dateKey] ?? null,
    streak: alive,
    bestStreak: store.bestStreak,
  };
}

export function recordDailyOutcome(
  dateKey: string,
  gameId: string,
  score: { primary: number; label: string; lowerIsBetter?: boolean },
): { streak: number; firstToday: boolean; isBest: boolean; newUnlocks: string[] } {
  const store = loadDaily();
  const prev = store.days[dateKey];
  const lower = Boolean(score.lowerIsBetter);
  const isBest =
    !prev || (lower ? score.primary < prev.primary : score.primary > prev.primary);
  const firstToday = store.lastDay !== dateKey;

  if (isBest) {
    store.days[dateKey] = { gameId, primary: score.primary, label: score.label, lowerIsBetter: lower };
  }
  if (firstToday) {
    store.streak = store.lastDay === yesterdayOf(dateKey) ? store.streak + 1 : 1;
    store.lastDay = dateKey;
    store.bestStreak = Math.max(store.bestStreak, store.streak);
  }
  saveDaily(store);

  let newUnlocks: string[] = [];
  if (firstToday) {
    const cur = getProfile();
    const prevU = new Set(cur.unlocked);
    const dailiesCompleted = cur.dailiesCompleted + 1;
    const nextU = computeUnlocks({
      gamesPlayed: cur.gamesPlayed,
      wins: cur.wins,
      dailiesCompleted,
    });
    newUnlocks = nextU.filter((u) => !prevU.has(u));
    saveProfile({
      ...cur,
      xp: cur.xp + 35,
      dailiesCompleted,
      unlocked: nextU,
    });
  }

  return { streak: store.streak, firstToday, isBest, newUnlocks };
}

export function xpLevel(xp: number): { level: number; into: number; next: number } {
  const level = Math.floor(xp / 100) + 1;
  return { level, into: xp % 100, next: 100 };
}
