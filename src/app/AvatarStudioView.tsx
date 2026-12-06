import { useState } from 'react';
import {
  BODIES,
  COLORS,
  EYES,
  HATS,
  PATTERNS,
  randomAvatar,
  type AvatarConfig,
  type Mood,
} from '../lib/avatar';
import { updateProfile, xpLevel, type PlayerProfile } from '../lib/profile';
import { sfxBad, sfxGood, sfxPop } from '../lib/sfx';
import { Character } from '../ui/Character';

type Tab = 'body' | 'color' | 'eyes' | 'hat' | 'pattern';

const MOODS: { id: Mood; label: string }[] = [
  { id: 'happy', label: '😄 Happy' },
  { id: 'excited', label: '🤩 Hype' },
  { id: 'sweat', label: '😅 Sweat' },
  { id: 'dizzy', label: '😵 Dizzy' },
  { id: 'smug', label: '😏 Smug' },
];

export function AvatarStudioView({
  profile,
  onSyncParty,
}: {
  profile: PlayerProfile;
  onSyncParty?: (name: string, avatar: AvatarConfig) => void;
}) {
  const [tab, setTab] = useState<Tab>('body');
  const [mood, setMood] = useState<Mood>('happy');
  const [name, setName] = useState(profile.name);
  const [hint, setHint] = useState<string | null>(null);

  const unlocked = new Set(profile.unlocked);
  const lvl = xpLevel(profile.xp);

  const applyAvatar = (patch: Partial<AvatarConfig>) => {
    sfxPop();
    const nextAvatar = { ...profile.avatar, ...patch };
    updateProfile({ avatar: nextAvatar });
    onSyncParty?.(profile.name, nextAvatar);
  };

  const randomize = () => {
    sfxGood();
    const nextAvatar = randomAvatar(unlocked);
    updateProfile({ avatar: nextAvatar });
    onSyncParty?.(profile.name, nextAvatar);
  };

  const commitName = () => {
    const clean = name.trim() || 'Player';
    updateProfile({ name: clean });
    onSyncParty?.(clean, profile.avatar);
  };

  const renderGrid = () => {
    if (tab === 'body') {
      return BODIES.map((b) => {
        const open = b.starter || unlocked.has(`body:${b.id}`);
        const sel = profile.avatar.body === b.id;
        return (
          <button
            key={b.id}
            type="button"
            className={`pp-part-btn ${sel ? 'selected' : ''} ${!open ? 'locked' : ''}`}
            onClick={() => {
              if (!open) {
                sfxBad();
                setHint(`Unlock "${b.label}": ${b.unlockHint}`);
                return;
              }
              setHint(null);
              applyAvatar({ body: b.id });
            }}
          >
            <Character config={{ ...profile.avatar, body: b.id }} size={40} mood="idle" />
            <span>{open ? b.label : `🔒 ${b.label}`}</span>
          </button>
        );
      });
    }
    if (tab === 'color') {
      return COLORS.map((c) => {
        const open = c.starter || unlocked.has(`color:${c.id}`);
        const sel = profile.avatar.color === c.id;
        return (
          <button
            key={c.id}
            type="button"
            className={`pp-part-btn ${sel ? 'selected' : ''} ${!open ? 'locked' : ''}`}
            onClick={() => {
              if (!open) {
                sfxBad();
                setHint(`Unlock "${c.label}": ${c.unlockHint}`);
                return;
              }
              setHint(null);
              applyAvatar({ color: c.id });
            }}
          >
            <span
              style={{
                width: 28,
                height: 28,
                borderRadius: 99,
                border: '2.5px solid var(--border)',
                background: c.id === 'rainbow' ? 'linear-gradient(135deg,#ff6b6b,#fbbf24,#34d399,#38bdf8)' : c.fill,
              }}
            />
            <span>{open ? c.label : `🔒 ${c.label}`}</span>
          </button>
        );
      });
    }
    if (tab === 'eyes') {
      return EYES.map((e) => {
        const open = e.starter || unlocked.has(`eyes:${e.id}`);
        const sel = profile.avatar.eyes === e.id;
        return (
          <button
            key={e.id}
            type="button"
            className={`pp-part-btn ${sel ? 'selected' : ''} ${!open ? 'locked' : ''}`}
            onClick={() => {
              if (!open) {
                sfxBad();
                setHint(`Unlock "${e.label}": ${e.unlockHint}`);
                return;
              }
              setHint(null);
              applyAvatar({ eyes: e.id });
            }}
          >
            <Character config={{ ...profile.avatar, eyes: e.id }} size={38} mood="idle" />
            <span>{open ? e.label : `🔒 ${e.label}`}</span>
          </button>
        );
      });
    }
    if (tab === 'hat') {
      return HATS.map((h) => {
        const open = h.starter || unlocked.has(`hat:${h.id}`);
        const sel = profile.avatar.hat === h.id;
        return (
          <button
            key={h.id}
            type="button"
            className={`pp-part-btn ${sel ? 'selected' : ''} ${!open ? 'locked' : ''}`}
            onClick={() => {
              if (!open) {
                sfxBad();
                setHint(`Unlock "${h.label}": ${h.unlockHint}`);
                return;
              }
              setHint(null);
              applyAvatar({ hat: h.id });
            }}
          >
            <Character config={{ ...profile.avatar, hat: h.id }} size={38} mood="idle" />
            <span>{open ? h.label : `🔒 ${h.label}`}</span>
          </button>
        );
      });
    }
    return PATTERNS.map((p) => {
      const open = p.starter || unlocked.has(`pattern:${p.id}`);
      const sel = profile.avatar.pattern === p.id;
      return (
        <button
          key={p.id}
          type="button"
          className={`pp-part-btn ${sel ? 'selected' : ''} ${!open ? 'locked' : ''}`}
          onClick={() => {
            if (!open) {
              sfxBad();
              setHint(`Unlock "${p.label}": ${p.unlockHint}`);
              return;
            }
            setHint(null);
            applyAvatar({ pattern: p.id });
          }}
        >
          <Character config={{ ...profile.avatar, pattern: p.id }} size={38} mood="idle" />
          <span>{open ? p.label : `🔒 ${p.label}`}</span>
        </button>
      );
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center' }}>
        <div style={{ display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="pp-stat-pill">Lv. {lvl.level} · {profile.xp} XP</span>
          <span className="pp-stat-pill">{profile.wins}W / {profile.gamesPlayed}G</span>
        </div>

        <div
          style={{
            background: 'var(--surface-tint)',
            border: '3px solid var(--border)',
            borderRadius: 24,
            padding: '12px 28px',
          }}
        >
          <Character config={profile.avatar} size={114} mood={mood} />
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
          {MOODS.map((m) => (
            <button
              key={m.id}
              type="button"
              className={`pp-taunt-chip ${mood === m.id ? 'selected' : ''}`}
              style={mood === m.id ? { background: 'var(--gold)', color: '#1b2434' } : undefined}
              onClick={() => setMood(m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 8, width: '100%' }}>
          <input
            className="pp-input"
            maxLength={16}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => e.key === 'Enter' && commitName()}
            aria-label="Edit nickname"
          />
          <button type="button" className="btn-3d sm mint" onClick={commitName}>
            Save
          </button>
          <button type="button" className="btn-3d sm gold" onClick={randomize} aria-label="Randomize">
            🎲
          </button>
        </div>
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="pp-part-tabs">
          {(
            [
              ['body', 'Buddy'],
              ['color', 'Color'],
              ['eyes', 'Eyes'],
              ['hat', 'Hat'],
              ['pattern', 'Cheeks'],
            ] as [Tab, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`btn-3d sm ${tab === id ? 'sky' : ''}`}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        {hint ? (
          <div className="pp-stat-pill" style={{ background: '#fef08a', color: '#1b2434', textAlign: 'center' }}>
            🔒 {hint}
          </div>
        ) : null}

        <div className="pp-part-grid">{renderGrid()}</div>
      </div>

      {profile.recentMatches.length > 0 ? (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <h3>Recent Matches</h3>
          {profile.recentMatches.slice(0, 5).map((m) => (
            <div
              key={m.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '6px 10px',
                borderRadius: 12,
                background: 'var(--surface-alt)',
                border: '2px solid var(--border)',
                fontSize: 13,
                fontWeight: 800,
              }}
            >
              <span>
                {m.won ? '🏆' : '🎮'} {m.gameTitle}
              </span>
              <span style={{ color: 'var(--muted)' }}>{m.summary}</span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
