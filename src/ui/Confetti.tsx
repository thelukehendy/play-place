import { useMemo, type CSSProperties } from 'react';

const COLORS = ['#ff5b5b', '#fbbf24', '#34d399', '#38bdf8', '#a78bfa', '#f472b6'];

export function Confetti({ active, count = 42 }: { active: boolean; count?: number }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        id: i,
        left: `${(i * 97) % 100}%`,
        delay: `${((i * 7) % 18) * 0.05}s`,
        duration: `${1.8 + ((i * 11) % 12) * 0.12}s`,
        color: COLORS[i % COLORS.length],
        size: 7 + (i % 6),
        rot: `${(i * 53) % 360}deg`,
        round: i % 3 === 0,
      })),
    [count],
  );

  if (!active) return null;

  return (
    <div className="pp-confetti" aria-hidden="true">
      {pieces.map((p) => (
        <span
          key={p.id}
          className={`pp-confetti-piece ${p.round ? 'round' : ''}`}
          style={
            {
              left: p.left,
              width: p.size,
              height: p.round ? p.size : p.size * 0.6,
              background: p.color,
              animationDelay: p.delay,
              animationDuration: p.duration,
              ['--rot' as string]: p.rot,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
