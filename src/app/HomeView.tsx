import { useState } from 'react';
import { GAMES, getGame } from '../games/registry';
import type { GameDefinition } from '../games/types';
import { getDailyStatus, type PlayerProfile } from '../lib/profile';
import { Modal } from '../ui/Modal';

export function HomeView({
  profile,
  inRoomCode,
  onHostParty,
  onJoinCode,
  onStartSolo,
  onOpenDaily,
  onOpenParty,
}: {
  profile: PlayerProfile;
  inRoomCode: string | null;
  onHostParty: (gameId?: string, withBot?: boolean) => void;
  onJoinCode: (code: string) => void;
  onStartSolo: (gameId: string) => void;
  onOpenDaily: () => void;
  onOpenParty: () => void;
}) {
  const [codeInput, setCodeInput] = useState('');
  const [pickedGame, setPickedGame] = useState<GameDefinition | null>(null);

  const daily = getDailyStatus();
  const dailyGame = getGame(daily.gameId);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="card pp-hero-party">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div>
            <h2 style={{ fontSize: 24 }}>Play with Friends</h2>
            <p style={{ fontSize: 13, fontWeight: 700, opacity: 0.92 }}>
              2 to 6 players · instant link or QR · bots ready anytime
            </p>
          </div>
          <span style={{ fontSize: 32 }}>🎉</span>
        </div>

        {inRoomCode ? (
          <button type="button" className="btn-3d gold" onClick={onOpenParty}>
            Return to Active Party ({inRoomCode}) →
          </button>
        ) : (
          <>
            <button type="button" className="btn-3d gold" onClick={() => onHostParty('duo-drop', false)}>
              🎉 Host a Party
            </button>
            <div className="pp-join-row">
              <input
                className="pp-input pp-code-input"
                placeholder="PARTY CODE"
                maxLength={6}
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                onKeyDown={(e) => e.key === 'Enter' && codeInput.trim() && onJoinCode(codeInput)}
              />
              <button
                type="button"
                className="btn-3d mint"
                disabled={!codeInput.trim()}
                onClick={() => onJoinCode(codeInput)}
              >
                Join
              </button>
            </div>
          </>
        )}
      </div>

      <div className="card pp-daily-banner">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 30 }}>{dailyGame.emoji}</span>
          <div>
            <div style={{ fontSize: 11, fontWeight: 900, textTransform: 'uppercase' }}>
              📅 Daily Challenge {daily.streak > 0 ? `· 🔥 ${daily.streak}d streak` : ''}
            </div>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 800 }}>
              {dailyGame.title}
            </div>
            <div style={{ fontSize: 12, fontWeight: 800, opacity: 0.85 }}>
              {daily.today ? `Today: ${daily.today.label}` : 'Same seed for everyone today'}
            </div>
          </div>
        </div>
        <button type="button" className="btn-3d sm coral" onClick={onOpenDaily}>
          {daily.today ? 'Retry' : 'Play'}
        </button>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 style={{ fontSize: 22 }}>All 8 Games</h2>
        <button
          type="button"
          className="btn-3d sm sky"
          onClick={() => {
            const pick = GAMES[Math.floor(Math.random() * GAMES.length)];
            onStartSolo(pick.id);
          }}
        >
          ⚡ Surprise Solo
        </button>
      </div>

      <div className="pp-games-grid">
        {GAMES.map((g) => {
          const best = profile.bests[g.id];
          return (
            <button
              key={g.id}
              type="button"
              className="pp-game-card"
              onClick={() => setPickedGame(g)}
            >
              <div style={{ display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="pp-game-ico" style={{ background: g.accent }}>
                  {g.emoji}
                </span>
                <span className="pp-game-tag">{g.badge}</span>
              </div>
              <h3 style={{ fontSize: 18, marginTop: 2 }}>{g.title}</h3>
              <p style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', lineHeight: 1.3 }}>
                {g.rule}
              </p>
              {best ? (
                <div style={{ fontSize: 11, fontWeight: 900, color: 'var(--sky-dark)', marginTop: 'auto' }}>
                  ⭐ Best: {best.label}
                </div>
              ) : null}
            </button>
          );
        })}
      </div>

      <Modal
        open={Boolean(pickedGame)}
        title={pickedGame ? `${pickedGame.emoji} ${pickedGame.title}` : ''}
        onClose={() => setPickedGame(null)}
      >
        {pickedGame ? (
          <>
            <p style={{ fontWeight: 700, color: 'var(--muted)' }}>{pickedGame.rule}</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                type="button"
                className="btn-3d coral"
                onClick={() => {
                  const id = pickedGame.id;
                  setPickedGame(null);
                  onStartSolo(id);
                }}
              >
                🎮 Play Solo Now
              </button>
              <button
                type="button"
                className="btn-3d sky"
                onClick={() => {
                  const id = pickedGame.id;
                  setPickedGame(null);
                  onHostParty(id, false);
                }}
              >
                👥 Host Party With This Game
              </button>
              <button
                type="button"
                className="btn-3d sm"
                onClick={() => {
                  const id = pickedGame.id;
                  setPickedGame(null);
                  onHostParty(id, true);
                }}
              >
                🤖 Quick 1v1 vs Bot (Party Mode)
              </button>
            </div>
          </>
        ) : null}
      </Modal>
    </div>
  );
}
