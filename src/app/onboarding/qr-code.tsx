/**
 * A QR code for an address, drawn as SVG from the `qrcode` package's matrix:
 * Ready's "Follow from anywhere" shows this r5d's own address. Dark
 * modules on a light square in both themes, with the quiet zone scanners need.
 */
import { useMemo } from "react";
import QRCode from "qrcode";
import { cn } from "@/lib/utils";

/** The modules of `text`'s QR code as one SVG path, one unit per module. */
function qrPath(text: string): { size: number; path: string } {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: "M" });
  let path = "";
  for (let row = 0; row < modules.size; row++) {
    for (let column = 0; column < modules.size; column++) {
      if (modules.get(row, column)) path += `M${column} ${row}h1v1h-1z`;
    }
  }
  return { size: modules.size, path };
}

export function QrCode({ value, label, className }: { value: string; label: string; className?: string }) {
  const { size, path } = useMemo(() => qrPath(value), [value]);
  const quiet = 2;
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`${-quiet} ${-quiet} ${size + quiet * 2} ${size + quiet * 2}`}
      shapeRendering="crispEdges"
      className={cn("rounded-md bg-white text-black", className)}
    >
      <rect x={-quiet} y={-quiet} width={size + quiet * 2} height={size + quiet * 2} fill="#fff" />
      <path d={path} fill="currentColor" />
    </svg>
  );
}
