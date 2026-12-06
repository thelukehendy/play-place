import type { ReactionItem } from '../multiplayer/rooms';

export const EMOTE_PACK = [
  { kind: 'laugh', emoji: '😂' },
  { kind: 'fire', emoji: '🔥' },
  { kind: 'shock', emoji: '😱' },
  { kind: 'skull', emoji: '💀' },
  { kind: 'clap', emoji: '👏' },
  { kind: 'devil', emoji: '😈' },
] as const;

export const QUICK_TAUNTS = ['Rematch!', 'No way!', 'Nice!', 'Hurry 👀'] as const;

export function EmoteOverlay({ items }: { items: ReactionItem[] }) {
  if (!items.length) return null;
  return (
    <div className="pp-emote-overlay" aria-live="polite">
      {items.map((item, idx) => (
        <div
          key={item.id}
          className="pp-emote-bubble"
          style={{ left: `${14 + ((idx * 23) % 68)}%` }}
        >
          <span className="pp-emote-emoji">{item.emoji}</span>
          <span className="pp-emote-tag">
            {item.fromName}
            {item.label ? `: ${item.label}` : ''}
          </span>
        </div>
      ))}
    </div>
  );
}

export function EmoteBar({
  onEmote,
  compact = false,
}: {
  onEmote: (kind: string, emoji: string, label?: string) => void;
  compact?: boolean;
}) {
  return (
    <div className={`pp-emote-bar ${compact ? 'compact' : ''}`} data-sfx="off">
      <div className="pp-emote-row">
        {EMOTE_PACK.map((e) => (
          <button
            key={e.kind}
            type="button"
            className="pp-emote-btn"
            aria-label={`Send ${e.emoji}`}
            onClick={() => onEmote(e.kind, e.emoji)}
          >
            {e.emoji}
          </button>
        ))}
      </div>
      {!compact ? (
        <div className="pp-taunt-row">
          {QUICK_TAUNTS.map((label) => (
            <button
              key={label}
              type="button"
              className="pp-taunt-chip"
              onClick={() => onEmote('taunt', '💬', label)}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
