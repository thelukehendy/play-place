import { useState } from 'react';
import { randomAvatar } from '../lib/avatar';
import { updateProfile, type PlayerProfile } from '../lib/profile';
import { sfxGood, sfxPop } from '../lib/sfx';
import { Character } from '../ui/Character';

export function WelcomeView({
  profile,
  inviteCode,
  onDone,
  onOpenStudio,
}: {
  profile: PlayerProfile;
  inviteCode: string | null;
  onDone: () => void;
  onOpenStudio: () => void;
}) {
  const [name, setName] = useState(profile.name);
  const [avatar, setAvatar] = useState(profile.avatar);

  const randomize = () => {
    sfxPop();
    const next = randomAvatar(new Set(profile.unlocked));
    setAvatar(next);
  };

  const enter = () => {
    sfxGood();
    updateProfile({
      onboarded: true,
      name: name.trim() || 'Player',
      avatar,
    });
    onDone();
  };

  return (
    <div className="pp-welcome pop-in">
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'center' }}>
        <div
          style={{
            background: 'linear-gradient(135deg, #ff5b5b, #fbbf24)',
            color: '#fff',
            border: '2.5px solid var(--border)',
            borderRadius: 999,
            padding: '4px 12px',
            fontWeight: 900,
            fontSize: 12,
          }}
        >
          {inviteCode ? `🎉 PARTY INVITE: ${inviteCode}` : '🎮 PLAY PLACE 2.0'}
        </div>

        <h1 style={{ fontSize: 30 }}>
          {inviteCode ? 'Join the Party!' : 'Build Your Buddy'}
        </h1>
        <p style={{ color: 'var(--muted)', fontSize: 14, fontWeight: 700 }}>
          {inviteCode
            ? 'Pick your look and jump straight into the room with friends.'
            : 'Quick, chaotic mini-games built for friends & solo runs.'}
        </p>

        <div
          style={{
            background: 'var(--surface-tint)',
            border: '3px solid var(--border)',
            borderRadius: 24,
            padding: '14px 26px',
          }}
        >
          <Character config={avatar} size={116} mood="excited" />
        </div>

        <div style={{ display: 'flex', gap: 8, width: '100%' }}>
          <button type="button" className="btn-3d sm" style={{ flex: 1 }} onClick={randomize}>
            🎲 Randomize
          </button>
          <button
            type="button"
            className="btn-3d sm sky"
            style={{ flex: 1 }}
            onClick={() => {
              updateProfile({ onboarded: true, name: name.trim() || 'Player', avatar });
              onOpenStudio();
            }}
          >
            🎨 Customize
          </button>
        </div>

        <div style={{ width: '100%', textAlign: 'left' }}>
          <label htmlFor="welcome-name" style={{ fontSize: 12, fontWeight: 900, color: 'var(--muted)' }}>
            YOUR NICKNAME
          </label>
          <input
            id="welcome-name"
            className="pp-input"
            maxLength={16}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && enter()}
            placeholder="Nickname..."
          />
        </div>

        <button type="button" className="btn-3d coral" style={{ width: '100%' }} onClick={enter}>
          {inviteCode ? `Join Party ${inviteCode} →` : "Let's Play! 🚀"}
        </button>
      </div>
    </div>
  );
}
