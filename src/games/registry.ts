import { BombPassGame } from './bomb-pass';
import { ConnectFourGame } from './connect-four';
import { DuoDropGame } from './duo-drop';
import { MindMeldGame } from './mind-meld';
import { SignalShowdownGame } from './signal-showdown';
import { TreasureChickenGame } from './treasure-chicken';
import { TurfWarGame } from './turf-war';
import type { GameDefinition } from './types';
import { WordSnatchGame } from './word-snatch';

export const GAMES: GameDefinition[] = [
  {
    id: 'duo-drop',
    title: 'Duo Drop',
    emoji: '🟦',
    accent: '#38bdf8',
    category: 'action',
    rule: 'Stack & clear 15 lines — doubles send garbage to rivals!',
    badge: 'Fan Favorite',
    daily: true,
    Component: DuoDropGame,
  },
  {
    id: 'bomb-pass',
    title: 'Bomb Pass',
    emoji: '💣',
    accent: '#ff5b5b',
    category: 'party',
    rule: 'Pass the ticking bomb! Hit the green zone to speed-throw.',
    badge: 'High Chaos',
    Component: BombPassGame,
  },
  {
    id: 'treasure-chicken',
    title: 'Treasure Chicken',
    emoji: '💎',
    accent: '#fbbf24',
    category: 'party',
    rule: 'Push deeper for gems or cash out before two hazards snap!',
    badge: 'Push Luck',
    Component: TreasureChickenGame,
  },
  {
    id: 'turf-war',
    title: 'Turf War',
    emoji: '👑',
    accent: '#22c55e',
    category: 'action',
    rule: 'Hop tiles to paint turf, bonk rivals, and grab 3×3 bombs!',
    badge: 'Live Brawl',
    daily: true,
    Component: TurfWarGame,
  },
  {
    id: 'mind-meld',
    title: 'Mind Meld',
    emoji: '🧠',
    accent: '#a78bfa',
    category: 'party',
    rule: 'Pick the funniest answer and try to match your friends!',
    badge: 'Crowd Laughs',
    Component: MindMeldGame,
  },
  {
    id: 'connect-four',
    title: 'Connect Four Blitz',
    emoji: '🔴',
    accent: '#fb923c',
    category: 'strategy',
    rule: 'Drop discs on a 15s shot clock — 4 in a row wins!',
    badge: '2-6P Classic',
    Component: ConnectFourGame,
  },
  {
    id: 'word-snatch',
    title: 'Word Snatch',
    emoji: '🔤',
    accent: '#2dd4bf',
    category: 'words',
    rule: 'Snatch 3+ letter words off the shared board before friends do!',
    badge: 'Fast Words',
    daily: true,
    Component: WordSnatchGame,
  },
  {
    id: 'signal-showdown',
    title: 'Signal Showdown',
    emoji: '⚡',
    accent: '#f472b6',
    category: 'action',
    rule: 'Wait for GREEN (ignore fake-outs!) and tap fastest.',
    badge: 'Pure Reflex',
    daily: true,
    Component: SignalShowdownGame,
  },
];

export function getGame(id: string): GameDefinition {
  return GAMES.find((g) => g.id === id) ?? GAMES[0];
}
