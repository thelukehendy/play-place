import { useCallback, useEffect, useRef, useState } from 'react';
import { getGame } from '../games/registry';
import type { GameFinishResult } from '../games/types';
import { describeUnlock } from '../lib/avatar';
import {
  dailyGameId,
  dailySeed,
  getDailyStatus,
  getPlayerId,
  getProfile,
  recordDailyOutcome,
  recordMatchOutcome,
  subscribeProfile,
  todayKey,
  type PlayerProfile,
} from '../lib/profile';
import { randomSeed } from '../lib/random';
import { sfxEmote, sfxLose, sfxUnlock, sfxWin } from '../lib/sfx';
import {
  createRoom,
  HEARTBEAT_MS,
  heartbeat,
  joinRoom,
  removePlayer,
  subscribeRoom,
  updatePlayerProfile,
  type ReactionItem,
  type RoomData,
} from '../multiplayer/rooms';
import { useWakeLock } from '../multiplayer/useWakeLock';
import { Character } from '../ui/Character';
import { Confetti } from '../ui/Confetti';
import { EmoteOverlay } from '../ui/EmoteOverlay';
import { AvatarStudioView } from './AvatarStudioView';
import { HomeView } from './HomeView';
import { PartyView } from './PartyView';
import { SettingsModal } from './SettingsModal';
import { WelcomeView } from './WelcomeView';

type Tab = 'play' | 'party' | 'avatar' | 'daily';

type SoloSession = {
  gameId: string;
  seed: number;
  isDaily: boolean;
  result: GameFinishResult | null;
};

export function App() {
  const [myId] = useState(() => getPlayerId());
  const [profile, setProfile] = useState<PlayerProfile>(() => getProfile());
  const [tab, setTab] = useState<Tab>('play');
  const [showSettings, setShowSettings] = useState(false);
  const [solo, setSolo] = useState<SoloSession | null>(null);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomData | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [reactions, setReactions] = useState<ReactionItem[]>([]);

  const seenReactions = useRef(new Set<string>());

  const [inviteCode, setInviteCode] = useState<string | null>(() => {
    const code = new URLSearchParams(window.location.search).get('room');
    return code ? code.trim().toUpperCase() : null;
  });

  useEffect(() => subscribeProfile(() => setProfile(getProfile())), []);

  useWakeLock(Boolean(solo || (room && (room.status === 'playing' || room.status === 'countdown'))));

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  // Room subscription + heartbeat
  useEffect(() => {
    if (!roomCode) {
      setRoom(null);
      return;
    }
    const unsub = subscribeRoom(roomCode, (data) => {
      setRoom(data);
      if (!data) {
        setRoomCode(null);
        window.history.replaceState({}, '', window.location.pathname);
      }
    });
    const hb = window.setInterval(() => void heartbeat(roomCode, myId), HEARTBEAT_MS);
    return () => {
      unsub();
      clearInterval(hb);
    };
  }, [roomCode, myId]);

  // Live floating reactions observer
  useEffect(() => {
    if (!room?.reactions) return;
    const now = Date.now();
    const fresh: ReactionItem[] = [];
    for (const r of Object.values(room.reactions)) {
      if (seenReactions.current.has(r.id)) continue;
      seenReactions.current.add(r.id);
      if (now - r.at < 8000) {
        fresh.push(r);
        sfxEmote(r.kind);
      }
    }
    if (fresh.length) {
      setReactions((prev) => [...prev, ...fresh]);
      window.setTimeout(() => {
        const ids = new Set(fresh.map((f) => f.id));
        setReactions((prev) => prev.filter((p) => !ids.has(p.id)));
      }, 2600);
    }
  }, [room?.reactions]);

  const handleJoinCode = useCallback(
    async (rawCode: string) => {
      try {
        setErrorBanner(null);
        const cur = getProfile();
        const joined = await joinRoom(rawCode, {
          id: myId,
          name: cur.name,
          avatar: cur.avatar,
        });
        setRoomCode(joined.code);
        setSolo(null);
        setInviteCode(null);
        setTab('party');
        window.history.replaceState({}, '', `${window.location.pathname}?room=${joined.code}`);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Could not join party.');
      }
    },
    [myId],
  );

  // Auto-join invite link once onboarded
  useEffect(() => {
    if (profile.onboarded && inviteCode && !roomCode) {
      void handleJoinCode(inviteCode);
    }
  }, [profile.onboarded, inviteCode, roomCode, handleJoinCode]);

  const handleHostParty = async (gameId = 'duo-drop', withBot = false) => {
    try {
      setErrorBanner(null);
      const cur = getProfile();
      const created = await createRoom(
        { id: myId, name: cur.name, avatar: cur.avatar },
        { gameId, mode: withBot ? 'free' : 'cup3', withBot },
      );
      setRoomCode(created.code);
      setSolo(null);
      setTab('party');
      window.history.replaceState({}, '', `${window.location.pathname}?room=${created.code}`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not create party.');
    }
  };

  const handleLeaveRoom = async () => {
    if (!roomCode) return;
    const c = roomCode;
    setRoomCode(null);
    setRoom(null);
    window.history.replaceState({}, '', window.location.pathname);
    await removePlayer(c, myId);
  };

  const handleStartSolo = (gameId: string) => {
    setSolo({ gameId, seed: randomSeed(), isDaily: false, result: null });
  };

  const handleStartDaily = () => {
    const key = todayKey();
    const gId = dailyGameId(key);
    setSolo({ gameId: gId, seed: dailySeed(key, gId), isDaily: true, result: null });
  };

  const handleRecordResult = useCallback(
    (gameId: string, result: GameFinishResult, playerCount: number) => {
      const g = getGame(gameId);
      const won = result.winnerId === myId;
      const { newUnlocks } = recordMatchOutcome({
        gameId,
        gameTitle: g.title,
        won,
        players: playerCount,
        summary: result.summary,
        soloScore: result.soloScore,
      });
      if (newUnlocks.length) {
        sfxUnlock();
        showToast(`🎁 Unlocked ${describeUnlock(newUnlocks[0])}!`);
      }
    },
    [myId, showToast],
  );

  const inActiveGame = Boolean(
    solo || (room && (room.status === 'playing' || room.status === 'countdown')),
  );

  if (!profile.onboarded) {
    return (
      <main className="pp-shell">
        <WelcomeView
          profile={profile}
          inviteCode={inviteCode}
          onDone={() => {
            if (inviteCode) void handleJoinCode(inviteCode);
          }}
          onOpenStudio={() => setTab('avatar')}
        />
      </main>
    );
  }

  const daily = getDailyStatus();
  const dailyGame = getGame(daily.gameId);

  return (
    <div className={`pp-shell ${inActiveGame ? 'in-game' : ''}`}>
      {toast ? <div className="pp-toast-banner">{toast}</div> : null}
      <EmoteOverlay items={reactions} />

      <header className="pp-topbar">
        <button
          type="button"
          className="pp-brand"
          onClick={() => {
            setSolo(null);
            setTab('play');
          }}
        >
          <span className="pp-brand-badge">🎮</span>
          <span className="pp-brand-title">Play Place</span>
        </button>

        <nav className="pp-top-nav" aria-label="Primary navigation">
          {(
            [
              ['play', '🎮 Play'],
              ['party', room ? `🎉 Party (${room.code})` : '👥 Party'],
              ['avatar', '🎨 Avatar'],
              ['daily', '📅 Daily'],
            ] as [Tab, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`btn-3d sm ${tab === id && !solo ? 'gold' : ''}`}
              onClick={() => {
                setSolo(null);
                setTab(id);
              }}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="pp-top-actions">
          <button
            type="button"
            className="pp-profile-pill"
            onClick={() => {
              setSolo(null);
              setTab('avatar');
            }}
          >
            <Character config={profile.avatar} size={28} mood="happy" />
            <span>{profile.name}</span>
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Settings"
            onClick={() => setShowSettings(true)}
          >
            ⚙
          </button>
        </div>
      </header>

      {errorBanner ? (
        <div
          className="card"
          style={{
            background: '#fee2e2',
            color: '#1b2434',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <strong>⚠️ {errorBanner}</strong>
          <button type="button" className="btn-3d sm" onClick={() => setErrorBanner(null)}>
            Dismiss
          </button>
        </div>
      ) : null}

      <main style={{ flex: 1 }}>
        {solo ? (
          (() => {
            const g = getGame(solo.gameId);
            if (solo.result) {
              const won = solo.result.winnerId === myId;
              return (
                <div className="card pop-in" style={{ maxWidth: 520, margin: '0 auto', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <Confetti active={won} />
                  <div style={{ fontSize: 40 }}>{g.emoji}</div>
                  <h2>{won ? '🎉 Victory!' : 'Good Run!'}</h2>
                  <p style={{ fontWeight: 800, color: 'var(--muted)' }}>{solo.result.summary}</p>
                  <div style={{ margin: '4px auto' }}>
                    <Character config={profile.avatar} size={92} crown={won} mood={won ? 'excited' : 'happy'} />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {solo.result.standings.map((s) => (
                      <div
                        key={s.playerId}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          padding: '7px 10px',
                          borderRadius: 12,
                          background: s.playerId === myId ? 'var(--surface-tint)' : 'var(--surface-alt)',
                          border: '2px solid var(--border)',
                          fontWeight: 800,
                          fontSize: 13,
                        }}
                      >
                        <span>
                          #{s.rank} {s.name}
                        </span>
                        <span>{s.scoreLabel}</span>
                      </div>
                    ))}
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="btn-3d mint"
                      style={{ flex: 1 }}
                      onClick={() =>
                        setSolo({
                          ...solo,
                          seed: solo.isDaily ? solo.seed : randomSeed(),
                          result: null,
                        })
                      }
                    >
                      🔁 Play Again
                    </button>
                    <button
                      type="button"
                      className="btn-3d"
                      style={{ flex: 1 }}
                      onClick={() => setSolo(null)}
                    >
                      Back to Games
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <div className="card pp-stage-card" style={{ maxWidth: 620, margin: '0 auto' }}>
                <div className="pp-stage-head">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 24 }}>{g.emoji}</span>
                    <div>
                      <h3 style={{ fontSize: 18 }}>{g.title}</h3>
                      <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--muted)' }}>
                        {solo.isDaily ? '📅 Daily Challenge' : 'Solo Run'}
                      </div>
                    </div>
                  </div>
                  <button type="button" className="btn-3d sm" onClick={() => setSolo(null)}>
                    Exit
                  </button>
                </div>

                <g.Component
                  key={solo.seed}
                  mode="solo"
                  seed={solo.seed}
                  myId={myId}
                  isHost
                  participants={[{ id: myId, name: profile.name, avatar: profile.avatar }]}
                  onComplete={(res) => {
                    if (res.winnerId === myId) sfxWin();
                    else sfxLose();
                    handleRecordResult(solo.gameId, res, res.standings.length);
                    if (solo.isDaily && res.soloScore) {
                      const dRes = recordDailyOutcome(todayKey(), solo.gameId, res.soloScore);
                      if (dRes.newUnlocks.length) {
                        sfxUnlock();
                        showToast(`🎁 Daily Unlock: ${describeUnlock(dRes.newUnlocks[0])}!`);
                      }
                    }
                    setSolo((cur) => (cur ? { ...cur, result: res } : null));
                  }}
                />
              </div>
            );
          })()
        ) : tab === 'party' ? (
          <PartyView
            room={room}
            myId={myId}
            profile={profile}
            onHostParty={(gId, bot) => void handleHostParty(gId, bot)}
            onJoinCode={(c) => void handleJoinCode(c)}
            onLeaveRoom={() => void handleLeaveRoom()}
            onRecordResult={handleRecordResult}
          />
        ) : tab === 'avatar' ? (
          <AvatarStudioView
            profile={profile}
            onSyncParty={(name, avatar) => {
              if (room) void updatePlayerProfile(room.code, myId, { name, avatar });
            }}
          />
        ) : tab === 'daily' ? (
          <div className="card" style={{ maxWidth: 520, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 12, textAlign: 'center' }}>
            <div style={{ fontSize: 44 }}>{dailyGame.emoji}</div>
            <h2>📅 Daily Challenge</h2>
            <p style={{ fontWeight: 800, color: 'var(--muted)' }}>
              Today&apos;s Spotlight: <strong>{dailyGame.title}</strong> — {dailyGame.rule}
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
              <span className="pp-stat-pill">🔥 Streak: {daily.streak}</span>
              <span className="pp-stat-pill">🏅 Best Streak: {daily.bestStreak}</span>
            </div>
            {daily.today ? (
              <div className="pp-stat-pill" style={{ background: '#fef08a', color: '#1b2434' }}>
                Today&apos;s Score: {daily.today.label}
              </div>
            ) : null}
            <button type="button" className="btn-3d coral" onClick={handleStartDaily}>
              {daily.today ? 'Play Daily Again' : 'Play Daily Challenge!'}
            </button>
          </div>
        ) : (
          <HomeView
            profile={profile}
            inRoomCode={roomCode}
            onHostParty={(gId, bot) => void handleHostParty(gId, bot)}
            onJoinCode={(c) => void handleJoinCode(c)}
            onStartSolo={handleStartSolo}
            onOpenDaily={handleStartDaily}
            onOpenParty={() => setTab('party')}
          />
        )}
      </main>

      {!inActiveGame ? (
        <nav className="pp-bottom-nav" aria-label="Bottom navigation">
          {(
            [
              ['play', '🎮', 'Play'],
              ['party', '👥', 'Party'],
              ['avatar', '🎨', 'Avatar'],
              ['daily', '📅', 'Daily'],
            ] as [Tab, string, string][]
          ).map(([id, ico, label]) => (
            <button
              key={id}
              type="button"
              className={`nav-tab ${tab === id ? 'active' : ''}`}
              onClick={() => setTab(id)}
            >
              <span className="ico">{ico}</span>
              <span>{label}</span>
              {id === 'party' && room ? (
                <span className="nav-badge">{Object.keys(room.players).length}</span>
              ) : null}
            </button>
          ))}
        </nav>
      ) : null}

      <SettingsModal open={showSettings} profile={profile} onClose={() => setShowSettings(false)} />
    </div>
  );
}
