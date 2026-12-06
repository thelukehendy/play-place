import { useEffect, useMemo, useRef, useState } from 'react';
import { GAMES, getGame } from '../games/registry';
import type { GameFinishResult, GameParticipant } from '../games/types';
import { randomAvatar } from '../lib/avatar';
import type { PlayerProfile } from '../lib/profile';
import { sfxCountdown, sfxGo, sfxLose, sfxPop, sfxWin } from '../lib/sfx';
import {
  activePlayers,
  addBot,
  addLocalPlayer,
  advanceCupToNextVote,
  backToLobby,
  castVote,
  finishRound,
  isPlayerOnline,
  orderedPlayers,
  promoteCountdownToPlaying,
  removePlayer,
  sendChat,
  sendReaction,
  setRoomGame,
  setRoomMode,
  startCupVote,
  startMatch,
  transferHost,
  updatePlayerProfile,
  type RoomData,
  type RoomMode,
  type RoomPlayer,
} from '../multiplayer/rooms';
import { Character } from '../ui/Character';
import { Confetti } from '../ui/Confetti';
import { EmoteBar } from '../ui/EmoteOverlay';
import { Modal } from '../ui/Modal';
import { QrCode } from '../ui/QrCode';
import { PartySidebar } from './PartySidebar';

function pickVoteChoices(excludeGameId?: string): string[] {
  const pool = GAMES.filter((g) => g.id !== excludeGameId);
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  const picks = shuffled.slice(0, 3).map((g) => g.id);
  if (!picks.includes('duo-drop') && Math.random() < 0.45) {
    picks[0] = 'duo-drop';
  }
  return picks;
}

export function PartyView({
  room,
  myId,
  profile,
  onHostParty,
  onJoinCode,
  onLeaveRoom,
  onRecordResult,
}: {
  room: RoomData | null;
  myId: string;
  profile: PlayerProfile;
  onHostParty: (gameId?: string, withBot?: boolean) => void;
  onJoinCode: (code: string) => void;
  onLeaveRoom: () => void;
  onRecordResult: (gameId: string, result: GameFinishResult, playerCount: number) => void;
}) {
  const [joinInput, setJoinInput] = useState('');
  const [showQr, setShowQr] = useState(false);
  const [showLocalModal, setShowLocalModal] = useState(false);
  const [localName, setLocalName] = useState('Couch Buddy');
  const [localAvatar, setLocalAvatar] = useState(() => randomAvatar());
  const [manageTarget, setManageTarget] = useState<RoomPlayer | null>(null);
  const [showMobileChat, setShowMobileChat] = useState(false);
  const [chatText, setChatText] = useState('');
  const [copied, setCopied] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  const lastCountRef = useRef<number>(0);
  const recordedSeedRef = useRef<number>(0);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, []);

  const isHost = Boolean(room && room.hostId === myId);
  const players = useMemo(() => (room ? orderedPlayers(room) : []), [room]);
  const active = useMemo(() => (room ? activePlayers(room) : []), [room]);

  // Countdown tick + host promotion to playing
  const countdownLeft =
    room?.status === 'countdown' && room.countdownEndsAt
      ? Math.max(0, Math.ceil((room.countdownEndsAt - now) / 1000))
      : 0;

  useEffect(() => {
    if (!room || room.status !== 'countdown') {
      lastCountRef.current = 0;
      return;
    }
    if (countdownLeft > 0 && lastCountRef.current !== countdownLeft) {
      lastCountRef.current = countdownLeft;
      sfxCountdown(countdownLeft);
    }
    if (isHost && room.countdownEndsAt && now >= room.countdownEndsAt) {
      sfxGo();
      void promoteCountdownToPlaying(room.code);
    }
  }, [room, isHost, countdownLeft, now]);

  // Voting phase host automation (bots vote + timer auto-start)
  useEffect(() => {
    if (!room || !isHost || room.cup.phase !== 'voting') return;
    const choices = room.cup.choices ?? [];
    if (!choices.length) return;

    const votes = room.cup.votes ?? {};
    // Bots cast votes automatically
    for (const p of active) {
      if (p.isBot && !votes[p.id]) {
        const pick = choices[Math.floor(Math.random() * choices.length)];
        void castVote(room.code, p.id, pick);
        return;
      }
    }

    const humans = active.filter((p) => !p.isBot && !p.isLocal);
    const allHumansVoted = humans.length > 0 && humans.every((p) => Boolean(votes[p.id]));
    const expired = room.cup.voteEndsAt ? now >= room.cup.voteEndsAt : false;

    if (allHumansVoted || expired) {
      const tally: Record<string, number> = {};
      for (const c of choices) tally[c] = 0;
      for (const gId of Object.values(votes)) {
        if (tally[gId] !== undefined) tally[gId]++;
      }
      const maxVotes = Math.max(...Object.values(tally));
      const top = choices.filter((c) => tally[c] === maxVotes);
      const chosen = top[Math.floor(Math.random() * top.length)] ?? choices[0];
      void startMatch(room.code, chosen);
    }
  }, [room, isHost, active, now]);

  // Play win/lose sfx & record stats once on results
  useEffect(() => {
    if (!room || room.status !== 'results' || recordedSeedRef.current === room.seed) return;
    recordedSeedRef.current = room.seed;
    const iWon = room.winnerId === myId;
    if (iWon) sfxWin();
    else sfxLose();

    const last = room.cup.lastStandings;
    if (last && last.length > 0) {
      const myRow = last.find((r) => r.playerId === myId);
      onRecordResult(
        room.gameId,
        {
          winnerId: room.winnerId ?? last[0].playerId,
          standings: last,
          summary: myRow ? `#${myRow.rank} · ${myRow.scoreLabel}` : 'Party round',
        },
        last.length,
      );
    }
  }, [room, myId, onRecordResult]);

  if (!room) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 520, margin: '0 auto', width: '100%' }}>
        <div className="card pp-hero-party">
          <h2 style={{ fontSize: 26 }}>🎉 Party Room</h2>
          <p style={{ fontSize: 14, fontWeight: 700, opacity: 0.92 }}>
            Play 3-round Party Cups with voting, live emotes, and podiums — awesome with 2 friends or up to 6!
          </p>
          <button type="button" className="btn-3d gold" onClick={() => onHostParty('duo-drop', false)}>
            Host a New Party
          </button>
          <button type="button" className="btn-3d mint" onClick={() => onHostParty('duo-drop', true)}>
            🤖 Host + 1 Bot (Instant Start)
          </button>
        </div>

        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h3>Join a Friend&apos;s Party</h3>
          <div className="pp-join-row">
            <input
              className="pp-input pp-code-input"
              placeholder="5-LETTER CODE"
              maxLength={6}
              value={joinInput}
              onChange={(e) => setJoinInput(e.target.value.toUpperCase())}
              onKeyDown={(e) => e.key === 'Enter' && joinInput.trim() && onJoinCode(joinInput)}
            />
            <button
              type="button"
              className="btn-3d sky"
              disabled={!joinInput.trim()}
              onClick={() => onJoinCode(joinInput)}
            >
              Join
            </button>
          </div>
        </div>
      </div>
    );
  }

  const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${room.code}`;
  const game = getGame(room.gameId);
  const me = room.players[myId];
  const isSpectating = me?.presence === 'spectating' && (room.status === 'playing' || room.status === 'countdown');

  const handleEmote = (kind: string, emoji: string, label?: string) => {
    void sendReaction(room.code, myId, me?.name ?? profile.name, kind, emoji, label);
  };

  const copyText = async (txt: string, label: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      setCopied(label);
      window.setTimeout(() => setCopied(null), 1600);
    } catch {
      /* ignore */
    }
  };

  const shareInvite = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Join my Play Place party (${room.code})`,
          text: `Come play! Party code: ${room.code}`,
          url: inviteUrl,
        });
        return;
      } catch {
        /* fallback */
      }
    }
    void copyText(inviteUrl, 'Link copied!');
  };

  const participants: GameParticipant[] = active
    .filter((p) => p.presence === 'playing' || room.status === 'lobby')
    .map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      isBot: p.isBot,
      isLocal: p.isLocal,
    }));

  const handleGameComplete = (result: GameFinishResult) => {
    if (!isHost) return;
    void finishRound(room.code, result.standings, result.winnerId);
  };

  const chatItems = Object.values(room.chat ?? {}).sort((a, b) => a.at - b.at).slice(-14);

  const renderMainStage = () => {
    // 1. COUNTDOWN
    if (room.status === 'countdown') {
      return (
        <div className="card pp-countdown-box pop-in">
          <div style={{ fontSize: 42 }}>{game.emoji}</div>
          <h2>{game.title}</h2>
          <p className="pp-rule-line">{game.rule}</p>
          <div className="pp-countdown-num">{countdownLeft > 0 ? countdownLeft : 'GO!'}</div>
          <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--muted)' }}>
            {participants.length} players ready!
          </div>
        </div>
      );
    }

    // 2. ACTIVE GAMEPLAY
    if (room.status === 'playing') {
      return (
        <div className="card pp-stage-card">
          <div className="pp-stage-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 24 }}>{game.emoji}</span>
              <div>
                <h3 style={{ fontSize: 18 }}>{game.title}</h3>
                <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--muted)' }}>
                  {room.cup.mode === 'free'
                    ? 'Free Play'
                    : `Cup Round ${room.cup.roundIndex}/${room.cup.totalRounds}`}
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn-3d sm pp-mobile-chat-btn"
                onClick={() => setShowMobileChat(true)}
                aria-label="Open party chat"
              >
                💬
              </button>
              {isHost ? (
                <button
                  type="button"
                  className="btn-3d sm coral"
                  onClick={() => void backToLobby(room.code, false)}
                >
                  End
                </button>
              ) : null}
            </div>
          </div>

          {isSpectating ? (
            <div className="card" style={{ background: 'var(--surface-tint)', textAlign: 'center' }}>
              <h3>👀 Spectating Round</h3>
              <p style={{ fontSize: 13, fontWeight: 700, marginTop: 4 }}>
                You joined mid-match — toss emotes below and you&apos;ll automatically join the next round!
              </p>
              <div className="pp-rival-strip" style={{ marginTop: 10 }}>
                {participants.map((p) => (
                  <div key={p.id} className="pp-rival-pill">
                    <Character config={p.avatar} size={32} mood="happy" />
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 900 }}>{p.name}</div>
                      <div style={{ fontSize: 11, fontWeight: 800 }}>{room.scores?.[p.id]?.label ?? 'Playing'}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <game.Component
              key={room.seed}
              mode="party"
              seed={room.seed}
              myId={myId}
              isHost={isHost}
              participants={participants}
              room={room}
              onComplete={handleGameComplete}
            />
          )}

          <div className="pp-mobile-emotes">
            <EmoteBar onEmote={handleEmote} compact />
          </div>
        </div>
      );
    }

    // 3. RESULTS / PODIUM
    if (room.status === 'results') {
      const standings = room.cup.lastStandings ?? [];
      const isChamp = room.cup.phase === 'champion';
      const overall = [...players].sort(
        (a, b) => (room.cup.totals?.[b.id] ?? 0) - (room.cup.totals?.[a.id] ?? 0),
      );
      const podiumSource = isChamp
        ? overall.map((p, i) => ({
            playerId: p.id,
            name: p.name,
            avatar: p.avatar,
            rank: i + 1,
            scoreLabel: `${room.cup.totals?.[p.id] ?? 0} cup pts`,
            award: i === 0 ? '🏆 Cup Champion!' : undefined,
          }))
        : standings;

      const top3 = [podiumSource[1], podiumSource[0], podiumSource[2]].filter(Boolean);

      return (
        <div className="card pop-in" style={{ display: 'flex', flexDirection: 'column', gap: 12, textAlign: 'center' }}>
          <Confetti active={room.winnerId === myId || isChamp} />
          <div style={{ fontSize: 13, fontWeight: 900, textTransform: 'uppercase', color: 'var(--grape)' }}>
            {isChamp
              ? '🏆 PARTY CUP CHAMPION!'
              : `${game.emoji} ${game.title} — Round ${room.cup.roundIndex}/${room.cup.totalRounds}`}
          </div>
          <h2 style={{ fontSize: 28 }}>{podiumSource[0]?.name} Wins!</h2>

          <div className="pp-podium-row">
            {top3.map((row) => (
              <div key={row.playerId} className="pp-podium-slot">
                <Character
                  config={row.avatar}
                  size={row.rank === 1 ? 74 : 56}
                  crown={row.rank === 1}
                  mood={row.rank === 1 ? 'excited' : 'happy'}
                />
                <div style={{ fontWeight: 900, fontSize: 13 }}>{row.name}</div>
                <div className={`pp-podium-pedestal r${row.rank}`}>
                  <div style={{ fontSize: 18 }}>#{row.rank}</div>
                  <div style={{ fontSize: 11 }}>{row.scoreLabel}</div>
                </div>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {podiumSource.map((row) => (
              <div
                key={row.playerId}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '7px 10px',
                  borderRadius: 12,
                  background: row.playerId === myId ? 'var(--surface-tint)' : 'var(--surface-alt)',
                  border: '2px solid var(--border)',
                  fontSize: 13,
                  fontWeight: 800,
                }}
              >
                <span>
                  #{row.rank} {row.name} {row.award ? `· ${row.award}` : ''}
                </span>
                <span>{row.scoreLabel}</span>
              </div>
            ))}
          </div>

          {isHost ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {room.cup.mode !== 'free' && !isChamp ? (
                <button
                  type="button"
                  className="btn-3d gold"
                  onClick={() => void advanceCupToNextVote(room.code, pickVoteChoices(room.gameId))}
                >
                  🗳️ Vote Next Round ({room.cup.roundIndex + 1}/{room.cup.totalRounds}) →
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-3d mint"
                  onClick={() =>
                    room.cup.mode === 'free'
                      ? void startMatch(room.code, room.gameId)
                      : void startCupVote(room.code, pickVoteChoices(), true)
                  }
                >
                  🔁 {room.cup.mode === 'free' ? 'Rematch!' : 'Start New Party Cup!'}
                </button>
              )}
              <button type="button" className="btn-3d sm" onClick={() => void backToLobby(room.code, false)}>
                Back to Party Lobby
              </button>
            </div>
          ) : (
            <div className="pp-stat-pill">Waiting for host to start the next round...</div>
          )}

          <EmoteBar onEmote={handleEmote} />
        </div>
      );
    }

    // 4. VOTING PHASE
    if (room.cup.phase === 'voting') {
      const choices = room.cup.choices ?? [];
      const votes = room.cup.votes ?? {};
      const secs = room.cup.voteEndsAt ? Math.max(0, Math.ceil((room.cup.voteEndsAt - now) / 1000)) : 10;
      const myVote = votes[myId];

      return (
        <div className="card pop-in" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 900, color: 'var(--grape)' }}>
                🏆 PARTY CUP — ROUND {room.cup.roundIndex}/{room.cup.totalRounds}
              </div>
              <h2>Vote for Next Game!</h2>
            </div>
            <span className="pp-stat-pill">⏱ {secs}s</span>
          </div>

          <div className="pp-vote-grid">
            {choices.map((gId) => {
              const g = getGame(gId);
              const voters = players.filter((p) => votes[p.id] === gId);
              return (
                <button
                  key={gId}
                  type="button"
                  className={`pp-vote-card ${myVote === gId ? 'picked' : ''}`}
                  onClick={() => {
                    sfxPop();
                    void castVote(room.code, myId, gId);
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="pp-game-ico" style={{ background: g.accent }}>
                      {g.emoji}
                    </span>
                    <div>
                      <div style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 800 }}>
                        {g.title}
                      </div>
                      <div style={{ fontSize: 11, fontWeight: 800 }}>{g.badge}</div>
                    </div>
                  </div>
                  <p style={{ fontSize: 12, fontWeight: 700 }}>{g.rule}</p>
                  {voters.length > 0 ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 'auto' }}>
                      {voters.map((v) => (
                        <span key={v.id} title={v.name}>
                          <Character config={v.avatar} size={28} mood="happy" />
                        </span>
                      ))}
                    </div>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      );
    }

    // 5. PARTY LOBBY
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <div>
              <div style={{ fontSize: 11, fontWeight: 900, color: 'var(--muted)' }}>PARTY CODE</div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 32, fontWeight: 800, letterSpacing: '0.1em' }}>
                {room.code}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn-3d sm"
                onClick={() => void copyText(room.code, 'Code copied!')}
              >
                {copied === 'Code copied!' ? '✓ Copied' : '📋 Code'}
              </button>
              <button type="button" className="btn-3d sm sky" onClick={() => void shareInvite()}>
                {copied === 'Link copied!' ? '✓ Link' : '🔗 Invite'}
              </button>
              <button type="button" className="btn-3d sm gold" onClick={() => setShowQr(true)}>
                📱 QR
              </button>
            </div>
          </div>
        </div>

        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <h3>Players ({players.length}/6)</h3>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn-3d sm"
                disabled={players.length >= 6}
                onClick={() => void addBot(room.code)}
              >
                + 🤖 Bot
              </button>
              <button
                type="button"
                className="btn-3d sm"
                disabled={players.length >= 6}
                onClick={() => {
                  setLocalAvatar(randomAvatar());
                  setLocalName(`Friend ${players.length + 1}`);
                  setShowLocalModal(true);
                }}
              >
                + 🛋️ Couch
              </button>
            </div>
          </div>

          <div className="pp-roster-grid">
            {players.map((p) => {
              const online = isPlayerOnline(p, now);
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`pp-player-tile ${p.id === myId ? 'is-me' : ''} ${!online ? 'is-away' : ''}`}
                  onClick={() => setManageTarget(p)}
                >
                  <Character config={p.avatar} size={42} crown={p.id === room.hostId} mood={online ? 'happy' : 'dizzy'} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 900, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {p.name}
                    </div>
                    <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--muted)' }}>
                      {p.id === room.hostId ? '👑 Host' : p.isBot ? '🤖 Bot' : p.isLocal ? '🛋️ Couch' : online ? 'Ready' : 'Away'}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h3>Party Mode</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
            {(
              [
                ['cup3', '🏆 3-Round Cup'],
                ['cup5', '👑 5-Round Cup'],
                ['free', '🎮 Free Play'],
              ] as [RoomMode, string][]
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                disabled={!isHost}
                className={`btn-3d sm ${room.cup.mode === m ? 'gold' : ''}`}
                onClick={() => isHost && void setRoomMode(room.code, m)}
              >
                {label}
              </button>
            ))}
          </div>

          {room.cup.mode === 'free' ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
              {GAMES.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  disabled={!isHost}
                  className={`btn-3d sm ${room.gameId === g.id ? 'sky' : ''}`}
                  style={{ justifyContent: 'flex-start' }}
                  onClick={() => isHost && void setRoomGame(room.code, g.id)}
                >
                  <span>{g.emoji}</span>
                  <span style={{ fontSize: 13 }}>{g.title}</span>
                </button>
              ))}
            </div>
          ) : (
            <p style={{ fontSize: 13, fontWeight: 700, color: 'var(--muted)' }}>
              Everyone votes from 3 surprise games each round — highest Party Cup total wins!
            </p>
          )}

          {isHost ? (
            active.length < 2 ? (
              <button
                type="button"
                className="btn-3d mint"
                onClick={async () => {
                  await addBot(room.code);
                  if (room.cup.mode === 'free') {
                    await startMatch(room.code, room.gameId, { resetCup: true });
                  } else {
                    await startCupVote(room.code, pickVoteChoices(), true);
                  }
                }}
              >
                🤖 Add a Bot &amp; Start Now!
              </button>
            ) : (
              <button
                type="button"
                className="btn-3d coral"
                onClick={() => {
                  if (room.cup.mode === 'free') {
                    void startMatch(room.code, room.gameId, { resetCup: true });
                  } else {
                    void startCupVote(room.code, pickVoteChoices(), true);
                  }
                }}
              >
                {room.cup.mode === 'free'
                  ? `🚀 Start ${game.emoji} ${game.title}!`
                  : `🏆 Start ${room.cup.totalRounds}-Round Party Cup!`}
              </button>
            )
          ) : (
            <div className="pp-stat-pill" style={{ textAlign: 'center' }}>
              Waiting for host ({room.players[room.hostId]?.name}) to start!
            </div>
          )}

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn-3d sm"
              style={{ flex: 1 }}
              onClick={() => setShowMobileChat(true)}
            >
              💬 Chat ({chatItems.length})
            </button>
            <button type="button" className="btn-3d sm" style={{ flex: 1 }} onClick={onLeaveRoom}>
              Leave Party
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
      <div className="pp-party-layout with-sidebar">
        <div>{renderMainStage()}</div>
        <aside className="pp-sidebar">
          <PartySidebar room={room} myId={myId} onEmote={handleEmote} />
        </aside>
      </div>

      {/* QR Invite Modal */}
      <Modal open={showQr} title={`Scan to Join ${room.code}`} onClose={() => setShowQr(false)}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
          <QrCode value={inviteUrl} size={200} />
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 800, letterSpacing: '0.12em' }}>
            {room.code}
          </div>
          <p style={{ fontSize: 13, fontWeight: 700, color: 'var(--muted)', textAlign: 'center' }}>
            Friends can point their phone camera here to jump straight into this party!
          </p>
        </div>
      </Modal>

      {/* Add Local Couch Friend Modal */}
      <Modal open={showLocalModal} title="🛋️ Add Couch Friend" onClose={() => setShowLocalModal(false)}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
          <Character config={localAvatar} size={86} mood="happy" />
          <button type="button" className="btn-3d sm" onClick={() => setLocalAvatar(randomAvatar())}>
            🎲 Randomize Look
          </button>
          <input
            className="pp-input"
            maxLength={16}
            value={localName}
            onChange={(e) => setLocalName(e.target.value)}
            placeholder="Friend's name..."
          />
          <button
            type="button"
            className="btn-3d mint"
            style={{ width: '100%' }}
            onClick={() => {
              void addLocalPlayer(room.code, localName, localAvatar);
              setShowLocalModal(false);
            }}
          >
            Add to Party
          </button>
        </div>
      </Modal>

      {/* Manage Player Modal */}
      <Modal
        open={Boolean(manageTarget)}
        title={manageTarget ? manageTarget.name : ''}
        onClose={() => setManageTarget(null)}
      >
        {manageTarget ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
            <Character config={manageTarget.avatar} size={84} crown={manageTarget.id === room.hostId} mood="happy" />
            {manageTarget.id === myId ? (
              <button
                type="button"
                className="btn-3d sm"
                style={{ width: '100%' }}
                onClick={() => {
                  void updatePlayerProfile(room.code, myId, { ready: !manageTarget.ready });
                  setManageTarget(null);
                }}
              >
                {manageTarget.ready ? '🛋️ Sit Out Next Round' : '✅ Ready to Play'}
              </button>
            ) : null}
            {isHost && manageTarget.id !== myId && !manageTarget.isBot && !manageTarget.isLocal ? (
              <button
                type="button"
                className="btn-3d sm gold"
                style={{ width: '100%' }}
                onClick={() => {
                  void transferHost(room.code, manageTarget.id);
                  setManageTarget(null);
                }}
              >
                👑 Make Host
              </button>
            ) : null}
            {(isHost && manageTarget.id !== myId) || manageTarget.id === myId ? (
              <button
                type="button"
                className="btn-3d sm coral"
                style={{ width: '100%' }}
                onClick={() => {
                  if (manageTarget.id === myId) onLeaveRoom();
                  else void removePlayer(room.code, manageTarget.id);
                  setManageTarget(null);
                }}
              >
                {manageTarget.id === myId ? 'Leave Party' : 'Remove from Party'}
              </button>
            ) : null}
          </div>
        ) : null}
      </Modal>

      {/* Mobile Chat & Reactions Drawer */}
      <Modal open={showMobileChat} title="💬 Party Chat & Emotes" onClose={() => setShowMobileChat(false)}>
        <EmoteBar onEmote={handleEmote} />
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            maxHeight: 190,
            overflowY: 'auto',
            padding: 8,
            borderRadius: 14,
            background: 'var(--surface-alt)',
            border: '2px solid var(--border)',
          }}
        >
          {chatItems.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--muted)', fontWeight: 700 }}>
              No messages yet — say hi!
            </div>
          ) : (
            chatItems.map((c) => (
              <div key={c.id} style={{ fontSize: 13, fontWeight: 700 }}>
                <strong>{c.fromName}:</strong> {c.text}
              </div>
            ))
          )}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            className="pp-input"
            value={chatText}
            onChange={(e) => setChatText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && chatText.trim()) {
                void sendChat(room.code, myId, me?.name ?? profile.name, chatText);
                setChatText('');
              }
            }}
            placeholder="Message party..."
          />
          <button
            type="button"
            className="btn-3d sm sky"
            onClick={() => {
              if (!chatText.trim()) return;
              void sendChat(room.code, myId, me?.name ?? profile.name, chatText);
              setChatText('');
            }}
          >
            Send
          </button>
        </div>
      </Modal>
    </>
  );
}
