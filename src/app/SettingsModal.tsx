import { useState } from 'react';
import { updateProfile, type PlayerProfile } from '../lib/profile';
import { getSettings, subscribeSettings, updateSettings, type ThemeMode } from '../lib/settings';
import { Modal } from '../ui/Modal';

export function SettingsModal({
  open,
  profile,
  onClose,
}: {
  open: boolean;
  profile: PlayerProfile;
  onClose: () => void;
}) {
  const [, setTick] = useState(0);
  const [nameDraft, setNameDraft] = useState(profile.name);
  const settings = getSettings();

  const toggle = (key: 'sound' | 'haptics' | 'colorblind') => {
    updateSettings({ [key]: !settings[key] });
    setTick((x) => x + 1);
  };

  const setTheme = (theme: ThemeMode) => {
    updateSettings({ theme });
    setTick((x) => x + 1);
  };

  // Subscribe cleanly on open
  useState(() => subscribeSettings(() => setTick((x) => x + 1)));

  const saveName = () => {
    const clean = nameDraft.trim();
    if (clean) updateProfile({ name: clean });
  };

  return (
    <Modal open={open} title="⚙ Settings" onClose={onClose}>
      <div>
        <label htmlFor="settings-nick" style={{ fontSize: 12, fontWeight: 900, color: 'var(--muted)' }}>
          NICKNAME
        </label>
        <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
          <input
            id="settings-nick"
            className="pp-input"
            maxLength={16}
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            onBlur={saveName}
          />
          <button type="button" className="btn-3d sm mint" onClick={saveName}>
            Save
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gap: 8 }}>
        <button type="button" className="btn-3d sm" onClick={() => toggle('sound')}>
          {settings.sound ? '🔊 Sound Effects: ON' : '🔇 Sound Effects: OFF'}
        </button>
        <button type="button" className="btn-3d sm" onClick={() => toggle('haptics')}>
          {settings.haptics ? '📳 Haptics: ON' : '📴 Haptics: OFF'}
        </button>
        <button type="button" className="btn-3d sm" onClick={() => toggle('colorblind')}>
          {settings.colorblind ? '👁️ Color-Blind Labels: ON' : '👁️ Color-Blind Labels: OFF'}
        </button>
      </div>

      <div>
        <div style={{ fontSize: 12, fontWeight: 900, color: 'var(--muted)', marginBottom: 6 }}>
          LOOK &amp; THEME
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          {(['auto', 'light', 'night'] as ThemeMode[]).map((t) => (
            <button
              key={t}
              type="button"
              className={`btn-3d sm ${settings.theme === t ? 'gold' : ''}`}
              onClick={() => setTheme(t)}
            >
              {t === 'auto' ? 'Auto' : t === 'light' ? '☀️ Day' : '🌙 Night'}
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}
