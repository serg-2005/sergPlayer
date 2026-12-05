import type { JSX } from 'preact';
import { useMemo } from 'preact/hooks';
import qrcode from 'qrcode-generator';

interface QrCodeProps {
  value: string;
  label?: string;
}

/**
 * A compact SVG QR renderer. Keeping it inline avoids a canvas and works in
 * the webOS webview; the quiet zone is part of the viewBox.
 */
export function QrCode({ value, label }: QrCodeProps): JSX.Element | null {
  const matrix = useMemo(() => {
    if (!value) return null;
    try {
      const code = qrcode(0, 'M');
      code.addData(value);
      code.make();
      const count = code.getModuleCount();
      let path = '';
      for (let row = 0; row < count; row++) {
        for (let col = 0; col < count; col++) {
          if (code.isDark(row, col)) path += `M${col} ${row}h1v1h-1z`;
        }
      }
      return { count, path };
    } catch {
      return null;
    }
  }, [value]);

  if (!matrix) return null;
  const quiet = 4;
  const side = matrix.count + quiet * 2;
  return (
    <div class="phone-qr" role="img" aria-label={label || 'QR'}>
      <svg viewBox={`-${quiet} -${quiet} ${side} ${side}`} shape-rendering="crispEdges">
        <rect x={-quiet} y={-quiet} width={side} height={side} fill="#ffffff" />
        <path d={matrix.path} fill="#09101f" />
      </svg>
    </div>
  );
}
