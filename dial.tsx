import { toneOf } from "./usage";

const SEGMENTS = 31;
const SWEEP_DEGREES = 270;
const SEGMENT_ANGLES = Array.from(
  { length: SEGMENTS },
  (_, index) => (index * SWEEP_DEGREES) / (SEGMENTS - 1) - SWEEP_DEGREES / 2,
);

type DialProps = { label: string; percent?: number; says: string };

function litSegmentsOf(percent: number): number {
  if (percent <= 0) return 0;
  return Math.max(1, Math.floor((percent * SEGMENTS) / 100));
}

export function Dial({ label, percent, says }: DialProps) {
  const lit = litSegmentsOf(percent ?? 0);
  const tone = percent === undefined ? undefined : toneOf(percent);
  return (
    <div className="dial" data-tone={tone} role="img" aria-label={says} title={says}>
      <div className="face">
        <svg viewBox="0 0 52 52" aria-hidden>
          {SEGMENT_ANGLES.map((angle, index) => (
            <line
              key={angle}
              className="segment"
              data-lit={index < lit || undefined}
              x1="26"
              x2="26"
              y1="0"
              y2="5.5"
              transform={`rotate(${angle} 26 26)`}
            />
          ))}
        </svg>
        <span className="figure">{percent ?? "–"}</span>
      </div>
      <span className="label">{label}</span>
    </div>
  );
}
