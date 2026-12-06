import type { ComponentType } from 'react';
import type { AvatarConfig } from '../lib/avatar';
import type { PlayerScore, RoomData, RoundStanding } from '../multiplayer/rooms';

export type GameCategory = 'action' | 'party' | 'strategy' | 'words';

export type GameParticipant = {
  id: string;
  name: string;
  avatar: AvatarConfig;
  isBot?: boolean;
  isLocal?: boolean;
};

export type GameFinishResult = {
  winnerId: string;
  standings: RoundStanding[];
  summary: string;
  soloScore?: { primary: number; label: string; lowerIsBetter?: boolean };
};

export type GameStageProps = {
  mode: 'solo' | 'party';
  seed: number;
  myId: string;
  isHost: boolean;
  participants: GameParticipant[];
  room?: RoomData | null;
  onLiveScore?: (score: PlayerScore) => void;
  onComplete: (result: GameFinishResult) => void;
};

export type GameDefinition = {
  id: string;
  title: string;
  emoji: string;
  accent: string;
  category: GameCategory;
  rule: string;
  badge: string;
  daily?: boolean;
  Component: ComponentType<GameStageProps>;
};

export function buildStandings(
  rows: {
    participant: GameParticipant;
    metric: number;
    scoreLabel: string;
    lowerIsBetter?: boolean;
    award?: string;
  }[],
): RoundStanding[] {
  const sorted = [...rows].sort((a, b) =>
    a.lowerIsBetter ? a.metric - b.metric : b.metric - a.metric,
  );
  const ptsTable = [100, 75, 55, 40, 30, 20];
  return sorted.map((row, i) => ({
    playerId: row.participant.id,
    name: row.participant.name,
    avatar: row.participant.avatar,
    rank: i + 1,
    roundPts: ptsTable[i] ?? 15,
    totalPts: 0,
    scoreLabel: row.scoreLabel,
    ...(row.award ? { award: row.award } : {}),
  }));
}
