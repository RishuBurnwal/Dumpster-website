import { useId } from "react";

const PIECES = [
  { x: 70, y: 78, w: 28, h: 16, fill: "#6d6258", delay: "0s" },
  { x: 102, y: 68, w: 22, h: 20, fill: "#8a5a32", delay: "0.12s" },
  { x: 128, y: 82, w: 34, h: 14, fill: "#3f6b4e", delay: "0.24s" },
  { x: 166, y: 66, w: 20, h: 22, fill: "#c4a574", delay: "0.36s" },
  { x: 190, y: 80, w: 26, h: 15, fill: "#4b5563", delay: "0.48s" },
];

function PickupMark() {
  return (
    <svg viewBox="0 0 72 42" className="load-scene__car" focusable="false">
      <path d="M2 31V16h18V6h16l10 10h24v15z" fill="currentColor" />
      <path d="M23 9h11l6 7H23z" fill="#e7eef2" />
      <circle cx="16" cy="34.5" r="5.8" fill="#1b303f" />
      <circle cx="54" cy="34.5" r="5.8" fill="#1b303f" />
      <circle cx="16" cy="34.5" r="2.1" fill="#f4f1ea" />
      <circle cx="54" cy="34.5" r="2.1" fill="#f4f1ea" />
    </svg>
  );
}

export function LoadScene({ loads }: { loads: number }) {
  const clip = `load-bin-${useId().replace(/:/g, "")}`;
  const count = Math.max(0, Math.min(16, loads));

  return (
    <div className="load-scene" aria-hidden="true">
      <svg viewBox="0 0 280 150" className="load-scene__art" focusable="false">
        <defs>
          <clipPath id={clip}>
            <rect x="58" y="0" width="164" height="112" />
          </clipPath>
        </defs>
        <path d="M62 46h156l-10 62H72z" fill="#243b49" />
        <g clipPath={`url(#${clip})`}>
          {PIECES.map((piece) => (
            <rect
              key={`${piece.x}-${piece.y}`}
              className="load-scene__piece"
              x={piece.x}
              y={piece.y}
              width={piece.w}
              height={piece.h}
              rx="1.5"
              fill={piece.fill}
              style={{ ["--fall-delay" as string]: piece.delay }}
            />
          ))}
        </g>
        <path d="M48 104h184l-8 22H56z" fill="#e65a00" />
        <path d="M48 104h184l-3 7H51z" fill="#ff8c40" />
        <path d="M218 46l16 10-12 70-16-8z" fill="#b94700" />
        <path d="M62 46 46 56l12 70 16-8z" fill="#c34b05" />
        <path d="M36 42h208l-10 10H46z" fill="#1b303f" />
      </svg>
      <div className="load-scene__cars">
        {Array.from({ length: count }, (_, index) => (
          <PickupMark key={index} />
        ))}
      </div>
    </div>
  );
}
