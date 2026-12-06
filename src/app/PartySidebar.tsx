import { useState } from 'react';
import { orderedPlayers, sendChat, type RoomData } from '../multiplayer/rooms';
import { Character } from '../ui/Character';
import { EmoteBar } from '../ui/EmoteOverlay';

export function PartySidebar({
  room,
  myId,
  onEmote,
}: {
  room: RoomData;
  myId: string;
  onEmote: (kind: string, emoji: string, label?: string) => void;
}) {
  const [msg, setMsg] = useState('');
  const players = orderedPlayers(room);
  const chatItems = Object.values(room.chat ?? {}).sort((a, b) => a.at - b.at).slice(-12);

  const submitChat = () => {
    const clean = msg.trim();
    if (!clean) return;
    const me = room.players[myId]?.name ?? 'Friend';
    void sendChat(room.code, myId, me, clean);
    setMsg('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3>Party ({room.code})</h3>
          <span className="pp-mini-badge">
            {room.cup.mode === 'free'
              ? 'Free Play'
              : `Cup ${room.cup.roundIndex}/${room.cup.totalRounds}`}
          </span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {players.map((p) => (
            <div key={p.id} className={`pp-player-tile ${p.id === myId ? 'is-me' : ''}`}>
              <Character config={p.avatar} size={34} crown={p.id === room.hostId} mood="idle" />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 900, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {p.name} {p.isBot ? '🤖' : p.isLocal ? '🛋️' : ''}
                </div>
                <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--muted)' }}>
                  {room.cup.totals?.[p.id] ?? 0} cup pts
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <h4>Quick Reactions</h4>
        <EmoteBar onEmote={onEmote} />
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <h4>Party Chat</h4>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 5,
            maxHeight: 150,
            overflowY: 'auto',
            padding: 6,
            borderRadius: 12,
            background: 'var(--surface-alt)',
            border: '2px solid var(--border)',
          }}
        >
          {chatItems.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 700 }}>
              Say hi to the party!
            </div>
          ) : (
            chatItems.map((c) => (
              <div key={c.id} style={{ fontSize: 12, fontWeight: 700 }}>
                <strong>{c.fromName}:</strong> {c.text}
              </div>
            ))
          )}
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <input
            className="pp-input"
            style={{ minHeight: 40, fontSize: 14 }}
            placeholder="Message party..."
            value={msg}
            maxLength={140}
            onChange={(e) => setMsg(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submitChat()}
          />
          <button type="button" className="btn-3d sm sky" onClick={submitChat}>
            Send
          </button>
        </div>
      </div>
    </div>
  );
}
