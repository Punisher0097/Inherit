export function Glyph({ size = 14 }: { size?: number }) {
  // two hairline triangles meeting at a point: the hourglass reduced to a mark
  return (
    <svg width={size * 0.72} height={size} viewBox="0 0 10 14" fill="none" aria-hidden className="glyph">
      <path d="M1 0.6h8M1 13.4h8M1.6 0.6 5 7l3.4-6.4M1.6 13.4 5 7l3.4 6.4" stroke="currentColor" strokeWidth="0.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="wordmark">
      <Glyph />
      <span className="wm-text">INHERIT</span>
    </span>
  );
}
