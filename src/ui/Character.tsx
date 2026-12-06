import { useId } from 'react';
import { getColorMeta, type AvatarConfig, type Mood } from '../lib/avatar';

type Props = {
  config: AvatarConfig;
  mood?: Mood;
  size?: number;
  crown?: boolean;
  speaking?: boolean;
  className?: string;
};

const INK = '#1b2434';

export function Character({
  config,
  mood = 'idle',
  size = 64,
  crown = false,
  speaking = false,
  className = '',
}: Props) {
  const uid = useId().replace(/:/g, '');
  const col = getColorMeta(config.color);
  const fill = config.color === 'rainbow' ? `url(#${uid}-prism)` : col.fill;

  const renderBody = () => {
    switch (config.body) {
      case 'cat':
        return (
          <>
            <path d="M22 42 L24 14 L42 30 Z" fill={fill} stroke={INK} strokeWidth="4.5" strokeLinejoin="round" />
            <path d="M78 42 L76 14 L58 30 Z" fill={fill} stroke={INK} strokeWidth="4.5" strokeLinejoin="round" />
            <path d="M27 36 L27 22 L38 31 Z" fill={col.accent} />
            <path d="M73 36 L73 22 L62 31 Z" fill={col.accent} />
            <rect x="18" y="26" width="64" height="60" rx="28" fill={fill} stroke={INK} strokeWidth="4.5" />
          </>
        );
      case 'frog':
        return (
          <>
            <circle cx="32" cy="28" r="14" fill={fill} stroke={INK} strokeWidth="4.5" />
            <circle cx="68" cy="28" r="14" fill={fill} stroke={INK} strokeWidth="4.5" />
            <ellipse cx="50" cy="58" rx="35" ry="28" fill={fill} stroke={INK} strokeWidth="4.5" />
          </>
        );
      case 'ghost':
        return (
          <path
            d="M20 55 C20 30 33 20 50 20 C67 20 80 30 80 55 L80 83 Q72 75 65 83 Q57 90 50 83 Q43 75 35 83 Q28 90 20 83 Z"
            fill={fill}
            stroke={INK}
            strokeWidth="4.5"
            strokeLinejoin="round"
          />
        );
      case 'robot':
        return (
          <>
            <line x1="50" y1="24" x2="50" y2="11" stroke={INK} strokeWidth="4.5" strokeLinecap="round" />
            <circle cx="50" cy="10" r="5" fill="#fbbf24" stroke={INK} strokeWidth="3.5" />
            <rect x="14" y="45" width="8" height="18" rx="4" fill={col.shade} stroke={INK} strokeWidth="3.5" />
            <rect x="78" y="45" width="8" height="18" rx="4" fill={col.shade} stroke={INK} strokeWidth="3.5" />
            <rect x="20" y="24" width="60" height="62" rx="16" fill={fill} stroke={INK} strokeWidth="4.5" />
          </>
        );
      case 'toast':
        return (
          <path
            d="M19 36 C17 24 27 19 50 19 C73 19 83 24 81 36 L77 44 L77 80 C77 84 74 87 70 87 L30 87 C26 87 23 84 23 80 L23 44 Z"
            fill={fill}
            stroke={INK}
            strokeWidth="4.5"
            strokeLinejoin="round"
          />
        );
      case 'dino':
        return (
          <>
            <path d="M40 22 L46 11 L52 21 L59 12 L64 23 Z" fill="#fbbf24" stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
            <rect x="19" y="23" width="62" height="63" rx="26" fill={fill} stroke={INK} strokeWidth="4.5" />
          </>
        );
      case 'star':
        return (
          <path
            d="M50 13 L60 33 L82 36 L66 51 L70 74 L50 63 L30 74 L34 51 L18 36 L40 33 Z"
            fill={fill}
            stroke={INK}
            strokeWidth="4.5"
            strokeLinejoin="round"
          />
        );
      case 'blob':
      default:
        return (
          <path
            d="M20 62 C18 35 30 22 50 22 C70 22 82 35 80 62 C79 79 68 87 50 87 C32 87 21 79 20 62 Z"
            fill={fill}
            stroke={INK}
            strokeWidth="4.5"
          />
        );
    }
  };

  const renderPattern = () => {
    switch (config.pattern) {
      case 'cheeks':
        return (
          <>
            <ellipse cx="30" cy="61" rx="6" ry="3.5" fill="#ff4d6d" opacity="0.45" />
            <ellipse cx="70" cy="61" rx="6" ry="3.5" fill="#ff4d6d" opacity="0.45" />
          </>
        );
      case 'dots':
        return (
          <>
            <circle cx="29" cy="59" r="2.2" fill={INK} opacity="0.45" />
            <circle cx="34" cy="63" r="1.8" fill={INK} opacity="0.45" />
            <circle cx="71" cy="59" r="2.2" fill={INK} opacity="0.45" />
            <circle cx="66" cy="63" r="1.8" fill={INK} opacity="0.45" />
          </>
        );
      case 'stripes':
        return (
          <g opacity="0.28" stroke="#ffffff" strokeWidth="3.5" strokeLinecap="round">
            <line x1="36" y1="27" x2="36" y2="35" />
            <line x1="50" y1="25" x2="50" y2="35" />
            <line x1="64" y1="27" x2="64" y2="35" />
          </g>
        );
      case 'stars':
        return (
          <g fill="#fef08a" stroke={INK} strokeWidth="1.5">
            <circle cx="29" cy="62" r="3.2" />
            <circle cx="71" cy="62" r="3.2" />
          </g>
        );
      case 'lightning':
        return (
          <path d="M51 70 L46 77 L50 77 L48 84 L55 75 L51 75 Z" fill="#fef08a" stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />
        );
      default:
        return null;
    }
  };

  const eyeY = config.body === 'frog' ? 30 : 49;
  const mouthY = config.body === 'frog' ? 56 : 63;

  const renderEyes = () => {
    if (mood === 'dizzy') {
      return (
        <g stroke={INK} strokeWidth="3.2" strokeLinecap="round" fill="none">
          <path d={`M32 ${eyeY - 4} L40 ${eyeY + 4} M40 ${eyeY - 4} L32 ${eyeY + 4}`} />
          <path d={`M60 ${eyeY - 4} L68 ${eyeY + 4} M68 ${eyeY - 4} L60 ${eyeY + 4}`} />
        </g>
      );
    }
    if (mood === 'excited') {
      return (
        <g fill={INK}>
          <path d={`M31 ${eyeY + 2} Q36 ${eyeY - 8} 41 ${eyeY + 2}`} fill="none" stroke={INK} strokeWidth="3.8" strokeLinecap="round" />
          <path d={`M59 ${eyeY + 2} Q64 ${eyeY - 8} 69 ${eyeY + 2}`} fill="none" stroke={INK} strokeWidth="3.8" strokeLinecap="round" />
        </g>
      );
    }
    if (mood === 'shock') {
      return (
        <>
          <circle cx="36" cy={eyeY} r="7" fill="#fff" stroke={INK} strokeWidth="3" />
          <circle cx="64" cy={eyeY} r="7" fill="#fff" stroke={INK} strokeWidth="3" />
          <circle cx="36" cy={eyeY} r="2.6" fill={INK} />
          <circle cx="64" cy={eyeY} r="2.6" fill={INK} />
        </>
      );
    }

    switch (config.eyes) {
      case 'sparkle':
        return (
          <>
            <circle cx="36" cy={eyeY} r="6.2" fill={INK} />
            <circle cx="64" cy={eyeY} r="6.2" fill={INK} />
            <circle cx="34" cy={eyeY - 2.2} r="2.4" fill="#fff" />
            <circle cx="62" cy={eyeY - 2.2} r="2.4" fill="#fff" />
            <circle cx="38.5" cy={eyeY + 2} r="1.2" fill="#fff" />
            <circle cx="66.5" cy={eyeY + 2} r="1.2" fill="#fff" />
          </>
        );
      case 'chill':
        return (
          <g stroke={INK} strokeWidth="3.4" strokeLinecap="round" fill="none">
            <line x1="30" y1={eyeY - 1} x2="42" y2={eyeY - 1} />
            <line x1="58" y1={eyeY - 1} x2="70" y2={eyeY - 1} />
            <circle cx="36" cy={eyeY + 2} r="3" fill={INK} stroke="none" />
            <circle cx="64" cy={eyeY + 2} r="3" fill={INK} stroke="none" />
          </g>
        );
      case 'cheeky':
        return (
          <>
            <circle cx="36" cy={eyeY} r="5.2" fill={INK} />
            <circle cx="34" cy={eyeY - 2} r="1.8" fill="#fff" />
            <path d={`M58 ${eyeY + 1} Q64 ${eyeY - 6} 70 ${eyeY + 1}`} fill="none" stroke={INK} strokeWidth="3.6" strokeLinecap="round" />
          </>
        );
      case 'cool':
        return (
          <g>
            <rect x="25" y={eyeY - 6} width="21" height="13" rx="4" fill="#1b2434" stroke="#fff" strokeWidth="1.5" />
            <rect x="54" y={eyeY - 6} width="21" height="13" rx="4" fill="#1b2434" stroke="#fff" strokeWidth="1.5" />
            <line x1="46" y1={eyeY - 1} x2="54" y2={eyeY - 1} stroke={INK} strokeWidth="3.5" />
          </g>
        );
      case 'sleepy':
        return (
          <g stroke={INK} strokeWidth="3.4" strokeLinecap="round" fill="none">
            <path d={`M30 ${eyeY} Q36 ${eyeY + 5} 42 ${eyeY}`} />
            <path d={`M58 ${eyeY} Q64 ${eyeY + 5} 70 ${eyeY}`} />
          </g>
        );
      case 'goofy':
        return (
          <>
            <circle cx="36" cy={eyeY} r="6.8" fill="#fff" stroke={INK} strokeWidth="3" />
            <circle cx="64" cy={eyeY} r="5.5" fill="#fff" stroke={INK} strokeWidth="3" />
            <circle cx="38" cy={eyeY + 1} r="2.6" fill={INK} />
            <circle cx="62" cy={eyeY - 1} r="2.2" fill={INK} />
          </>
        );
      case 'fierce':
        return (
          <>
            <circle cx="36" cy={eyeY + 1} r="4.8" fill={INK} />
            <circle cx="64" cy={eyeY + 1} r="4.8" fill={INK} />
            <line x1="29" y1={eyeY - 6} x2="43" y2={eyeY - 2} stroke={INK} strokeWidth="3.5" strokeLinecap="round" />
            <line x1="71" y1={eyeY - 6} x2="57" y2={eyeY - 2} stroke={INK} strokeWidth="3.5" strokeLinecap="round" />
          </>
        );
      case 'happy':
      default:
        return (
          <>
            <circle cx="36" cy={eyeY} r="5.4" fill={INK} />
            <circle cx="64" cy={eyeY} r="5.4" fill={INK} />
            <circle cx="34.2" cy={eyeY - 2} r="2" fill="#fff" />
            <circle cx="62.2" cy={eyeY - 2} r="2" fill="#fff" />
          </>
        );
    }
  };

  const renderMouth = () => {
    if (mood === 'shock') {
      return <ellipse cx="50" cy={mouthY + 1} rx="6.5" ry="8" fill={INK} />;
    }
    if (mood === 'dizzy') {
      return (
        <path
          d={`M41 ${mouthY + 1} Q45 ${mouthY - 4} 50 ${mouthY + 1} Q55 ${mouthY + 6} 59 ${mouthY + 1}`}
          fill="none"
          stroke={INK}
          strokeWidth="3.2"
          strokeLinecap="round"
        />
      );
    }
    if (mood === 'sweat') {
      return (
        <>
          <path
            d={`M41 ${mouthY + 2} Q50 ${mouthY - 4} 59 ${mouthY + 2}`}
            fill="none"
            stroke={INK}
            strokeWidth="3.4"
            strokeLinecap="round"
          />
          <path d="M80 34 C84 40 85 45 80 47 C75 45 76 40 80 34 Z" fill="#38bdf8" stroke={INK} strokeWidth="2.5" />
        </>
      );
    }
    if (mood === 'excited' || mood === 'happy' || speaking) {
      return (
        <path
          d={`M40 ${mouthY - 2} Q50 ${mouthY + 10} 60 ${mouthY - 2} Z`}
          fill="#ff4d6d"
          stroke={INK}
          strokeWidth="3"
          strokeLinejoin="round"
        />
      );
    }
    if (mood === 'smug') {
      return (
        <path
          d={`M42 ${mouthY} Q52 ${mouthY + 5} 61 ${mouthY - 3}`}
          fill="none"
          stroke={INK}
          strokeWidth="3.4"
          strokeLinecap="round"
        />
      );
    }
    return (
      <path
        d={`M42 ${mouthY - 1} Q50 ${mouthY + 6} 58 ${mouthY - 1}`}
        fill="none"
        stroke={INK}
        strokeWidth="3.4"
        strokeLinecap="round"
      />
    );
  };

  const renderHat = () => {
    const hatId = crown && config.hat === 'none' ? 'crown' : config.hat;
    switch (hatId) {
      case 'crown':
        return (
          <path
            d="M32 24 L30 8 L42 16 L50 5 L58 16 L70 8 L68 24 Z"
            fill="#fbbf24"
            stroke={INK}
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
        );
      case 'sprout':
        return (
          <g>
            <path d="M50 23 Q50 11 56 8" fill="none" stroke={INK} strokeWidth="3.5" strokeLinecap="round" />
            <ellipse cx="43" cy="12" rx="7" ry="4.5" transform="rotate(-25 43 12)" fill="#4ade80" stroke={INK} strokeWidth="3" />
            <ellipse cx="59" cy="11" rx="7" ry="4.5" transform="rotate(20 59 11)" fill="#22c55e" stroke={INK} strokeWidth="3" />
          </g>
        );
      case 'beanie':
        return (
          <g>
            <path d="M27 28 C27 11 73 11 73 28 Z" fill="#ff5b5b" stroke={INK} strokeWidth="3.5" />
            <rect x="25" y="23" width="50" height="8" rx="4" fill="#fff" stroke={INK} strokeWidth="3.2" />
            <circle cx="50" cy="10" r="5" fill="#fff" stroke={INK} strokeWidth="3" />
          </g>
        );
      case 'shades':
        return (
          <g>
            <rect x="25" y="16" width="21" height="10" rx="3" fill="#0f172a" stroke="#fbbf24" strokeWidth="2.5" />
            <rect x="54" y="16" width="21" height="10" rx="3" fill="#0f172a" stroke="#fbbf24" strokeWidth="2.5" />
            <line x1="46" y1="20" x2="54" y2="20" stroke="#fbbf24" strokeWidth="3" />
          </g>
        );
      case 'party':
        return (
          <g>
            <path d="M36 24 L50 3 L64 24 Z" fill="#a78bfa" stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
            <circle cx="50" cy="4" r="4.5" fill="#fbbf24" stroke={INK} strokeWidth="2.5" />
          </g>
        );
      case 'headphones':
        return (
          <g>
            <path d="M18 50 C18 16 82 16 82 50" fill="none" stroke="#1e293b" strokeWidth="5.5" strokeLinecap="round" />
            <rect x="11" y="42" width="11" height="20" rx="5.5" fill="#38bdf8" stroke={INK} strokeWidth="3.2" />
            <rect x="78" y="42" width="11" height="20" rx="5.5" fill="#38bdf8" stroke={INK} strokeWidth="3.2" />
          </g>
        );
      case 'halo':
        return (
          <ellipse cx="50" cy="10" rx="19" ry="5.5" fill="none" stroke="#fde047" strokeWidth="4.5" />
        );
      case 'wizard':
        return (
          <g>
            <ellipse cx="50" cy="24" rx="28" ry="6" fill="#6366f1" stroke={INK} strokeWidth="3.5" />
            <path d="M33 23 L52 3 L67 23 Z" fill="#6366f1" stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
            <circle cx="50" cy="15" r="3" fill="#fde047" />
          </g>
        );
      case 'bow':
        return (
          <g transform="translate(65,16)">
            <path d="M0 6 L-10 0 L-10 12 Z" fill="#f472b6" stroke={INK} strokeWidth="2.8" strokeLinejoin="round" />
            <path d="M0 6 L10 0 L10 12 Z" fill="#f472b6" stroke={INK} strokeWidth="2.8" strokeLinejoin="round" />
            <circle cx="0" cy="6" r="3.5" fill="#fbcfe8" stroke={INK} strokeWidth="2.5" />
          </g>
        );
      default:
        return null;
    }
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      className={`pp-char pp-mood-${mood} ${speaking ? 'is-speaking' : ''} ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${uid}-prism`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ff6b6b" />
          <stop offset="35%" stopColor="#fbbf24" />
          <stop offset="70%" stopColor="#34d399" />
          <stop offset="100%" stopColor="#38bdf8" />
        </linearGradient>
      </defs>
      <ellipse cx="50" cy="91" rx="24" ry="5" fill="#000000" opacity="0.14" />
      {renderBody()}
      {renderPattern()}
      {renderEyes()}
      {renderMouth()}
      {renderHat()}
      {crown && config.hat !== 'none' && config.hat !== 'crown' ? (
        <path
          d="M39 11 L38 2 L45 7 L50 1 L55 7 L62 2 L61 11 Z"
          fill="#fbbf24"
          stroke={INK}
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
      ) : null}
    </svg>
  );
}
