export type BodyId = 'blob' | 'cat' | 'frog' | 'ghost' | 'robot' | 'toast' | 'dino' | 'star';
export type ColorId =
  | 'coral'
  | 'sky'
  | 'mint'
  | 'lemon'
  | 'grape'
  | 'peach'
  | 'berry'
  | 'teal'
  | 'midnight'
  | 'rainbow';
export type PatternId = 'cheeks' | 'stripes' | 'dots' | 'stars' | 'lightning' | 'none';
export type EyesId =
  | 'happy'
  | 'sparkle'
  | 'chill'
  | 'cheeky'
  | 'cool'
  | 'sleepy'
  | 'goofy'
  | 'fierce';
export type HatId =
  | 'none'
  | 'crown'
  | 'sprout'
  | 'beanie'
  | 'shades'
  | 'party'
  | 'headphones'
  | 'halo'
  | 'wizard'
  | 'bow';

export type AvatarConfig = {
  body: BodyId;
  color: ColorId;
  pattern: PatternId;
  eyes: EyesId;
  hat: HatId;
};

export type Mood = 'idle' | 'happy' | 'excited' | 'sweat' | 'dizzy' | 'smug' | 'shock';

export type PartOption<T extends string> = {
  id: T;
  label: string;
  unlockHint?: string;
  starter?: boolean;
};

export const BODIES: PartOption<BodyId>[] = [
  { id: 'blob', label: 'Mochi', starter: true },
  { id: 'cat', label: 'Kitty', starter: true },
  { id: 'frog', label: 'Froggy', starter: true },
  { id: 'ghost', label: 'Boo', starter: true },
  { id: 'robot', label: 'Beep', starter: true },
  { id: 'toast', label: 'Toast', unlockHint: 'Play 3 games' },
  { id: 'dino', label: 'Dino', unlockHint: 'Win 2 games' },
  { id: 'star', label: 'Nova', unlockHint: 'Complete 1 Daily' },
];

export const COLORS: (PartOption<ColorId> & { fill: string; shade: string; accent: string })[] = [
  { id: 'coral', label: 'Coral', fill: '#ff6b6b', shade: '#e04848', accent: '#ffd3d3', starter: true },
  { id: 'sky', label: 'Sky', fill: '#38bdf8', shade: '#0284c7', accent: '#bae6fd', starter: true },
  { id: 'mint', label: 'Mint', fill: '#34d399', shade: '#059669', accent: '#bbf7d0', starter: true },
  { id: 'lemon', label: 'Lemon', fill: '#fbbf24', shade: '#d97706', accent: '#fef08a', starter: true },
  { id: 'grape', label: 'Grape', fill: '#a78bfa', shade: '#7c3aed', accent: '#ddd6fe', starter: true },
  { id: 'peach', label: 'Peach', fill: '#fb923c', shade: '#ea580c', accent: '#fed7aa', starter: true },
  { id: 'berry', label: 'Berry', fill: '#f472b6', shade: '#db2777', accent: '#fbcfe8', starter: true },
  { id: 'teal', label: 'Teal', fill: '#2dd4bf', shade: '#0d9488', accent: '#99f6e4', unlockHint: 'Play 2 games' },
  { id: 'midnight', label: 'Midnight', fill: '#475569', shade: '#1e293b', accent: '#94a3b8', unlockHint: 'Win 1 game' },
  { id: 'rainbow', label: 'Prism', fill: 'url(#pp-prism)', shade: '#7c3aed', accent: '#fef08a', unlockHint: 'Play 6 games' },
];

export const PATTERNS: PartOption<PatternId>[] = [
  { id: 'cheeks', label: 'Blush', starter: true },
  { id: 'none', label: 'Clean', starter: true },
  { id: 'dots', label: 'Freckles', starter: true },
  { id: 'stripes', label: 'Stripes', starter: true },
  { id: 'stars', label: 'Sparkles', unlockHint: 'Play 4 games' },
  { id: 'lightning', label: 'Zap', unlockHint: 'Win 3 games' },
];

export const EYES: PartOption<EyesId>[] = [
  { id: 'happy', label: 'Bouncy', starter: true },
  { id: 'sparkle', label: 'Starry', starter: true },
  { id: 'chill', label: 'Chill', starter: true },
  { id: 'cheeky', label: 'Wink', starter: true },
  { id: 'goofy', label: 'Goofy', starter: true },
  { id: 'cool', label: 'Cool', unlockHint: 'Play 2 games' },
  { id: 'sleepy', label: 'Cozy', unlockHint: 'Play 5 games' },
  { id: 'fierce', label: 'Fierce', unlockHint: 'Win 4 games' },
];

export const HATS: PartOption<HatId>[] = [
  { id: 'none', label: 'Bare', starter: true },
  { id: 'sprout', label: 'Sprout', starter: true },
  { id: 'beanie', label: 'Beanie', starter: true },
  { id: 'party', label: 'Party', starter: true },
  { id: 'bow', label: 'Bow', starter: true },
  { id: 'headphones', label: 'Beats', unlockHint: 'Play 1 game' },
  { id: 'shades', label: 'Shades', unlockHint: 'Win 1 game' },
  { id: 'wizard', label: 'Wizard', unlockHint: 'Play 5 games' },
  { id: 'halo', label: 'Halo', unlockHint: 'Complete 2 Dailies' },
  { id: 'crown', label: 'Royal', unlockHint: 'Win 5 games' },
];

export const DEFAULT_AVATAR: AvatarConfig = {
  body: 'blob',
  color: 'coral',
  pattern: 'cheeks',
  eyes: 'happy',
  hat: 'sprout',
};

export function randomAvatar(unlockedOnly?: Set<string>): AvatarConfig {
  const pick = <T extends string>(arr: PartOption<T>[], prefix: string): T => {
    const pool = unlockedOnly
      ? arr.filter((x) => x.starter || unlockedOnly.has(`${prefix}:${x.id}`))
      : arr;
    const list = pool.length ? pool : arr;
    return list[Math.floor(Math.random() * list.length)].id;
  };
  return {
    body: pick(BODIES, 'body'),
    color: pick(COLORS, 'color'),
    pattern: pick(PATTERNS, 'pattern'),
    eyes: pick(EYES, 'eyes'),
    hat: pick(HATS, 'hat'),
  };
}

export function getColorMeta(color: ColorId) {
  return COLORS.find((c) => c.id === color) ?? COLORS[0];
}

export function computeUnlocks(stats: {
  gamesPlayed: number;
  wins: number;
  dailiesCompleted: number;
}): string[] {
  const unlocked = new Set<string>();
  for (const b of BODIES) if (b.starter) unlocked.add(`body:${b.id}`);
  for (const c of COLORS) if (c.starter) unlocked.add(`color:${c.id}`);
  for (const p of PATTERNS) if (p.starter) unlocked.add(`pattern:${p.id}`);
  for (const e of EYES) if (e.starter) unlocked.add(`eyes:${e.id}`);
  for (const h of HATS) if (h.starter) unlocked.add(`hat:${h.id}`);

  if (stats.gamesPlayed >= 1) unlocked.add('hat:headphones');
  if (stats.gamesPlayed >= 2) {
    unlocked.add('color:teal');
    unlocked.add('eyes:cool');
  }
  if (stats.gamesPlayed >= 3) unlocked.add('body:toast');
  if (stats.gamesPlayed >= 4) unlocked.add('pattern:stars');
  if (stats.gamesPlayed >= 5) {
    unlocked.add('eyes:sleepy');
    unlocked.add('hat:wizard');
  }
  if (stats.gamesPlayed >= 6) unlocked.add('color:rainbow');

  if (stats.wins >= 1) {
    unlocked.add('color:midnight');
    unlocked.add('hat:shades');
  }
  if (stats.wins >= 2) unlocked.add('body:dino');
  if (stats.wins >= 3) unlocked.add('pattern:lightning');
  if (stats.wins >= 4) unlocked.add('eyes:fierce');
  if (stats.wins >= 5) unlocked.add('hat:crown');

  if (stats.dailiesCompleted >= 1) unlocked.add('body:star');
  if (stats.dailiesCompleted >= 2) unlocked.add('hat:halo');

  return [...unlocked];
}

export function describeUnlock(key: string): string {
  const [kind, id] = key.split(':');
  if (kind === 'body') return `Body: ${BODIES.find((x) => x.id === id)?.label ?? id}`;
  if (kind === 'color') return `Color: ${COLORS.find((x) => x.id === id)?.label ?? id}`;
  if (kind === 'pattern') return `Style: ${PATTERNS.find((x) => x.id === id)?.label ?? id}`;
  if (kind === 'eyes') return `Eyes: ${EYES.find((x) => x.id === id)?.label ?? id}`;
  if (kind === 'hat') return `Hat: ${HATS.find((x) => x.id === id)?.label ?? id}`;
  return key;
}

export function makeBotAvatar(seedIndex: number): AvatarConfig {
  const presets: AvatarConfig[] = [
    { body: 'robot', color: 'sky', pattern: 'lightning', eyes: 'cool', hat: 'headphones' },
    { body: 'cat', color: 'peach', pattern: 'stripes', eyes: 'cheeky', hat: 'bow' },
    { body: 'frog', color: 'mint', pattern: 'dots', eyes: 'goofy', hat: 'sprout' },
    { body: 'dino', color: 'grape', pattern: 'stars', eyes: 'fierce', hat: 'crown' },
    { body: 'toast', color: 'lemon', pattern: 'cheeks', eyes: 'sparkle', hat: 'party' },
    { body: 'ghost', color: 'berry', pattern: 'cheeks', eyes: 'happy', hat: 'wizard' },
  ];
  return presets[Math.abs(seedIndex) % presets.length];
}
