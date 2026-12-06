import { useMemo } from 'react';
import qrcode from 'qrcode-generator';

export function QrCode({ value, size = 190 }: { value: string; size?: number }) {
  const cells = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(value);
    qr.make();
    const count = qr.getModuleCount();
    const rects: { r: number; c: number }[] = [];
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (qr.isDark(r, c)) rects.push({ r, c });
      }
    }
    return { count, rects };
  }, [value]);

  const pad = 2;
  const total = cells.count + pad * 2;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${total} ${total}`}
      className="pp-qr"
      role="img"
      aria-label={`QR code for ${value}`}
    >
      <rect width={total} height={total} rx="1.5" fill="#ffffff" />
      {cells.rects.map((cell) => (
        <rect
          key={`${cell.r}-${cell.c}`}
          x={cell.c + pad}
          y={cell.r + pad}
          width="1.03"
          height="1.03"
          fill="#1b2434"
        />
      ))}
    </svg>
  );
}
