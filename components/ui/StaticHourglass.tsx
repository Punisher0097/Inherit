/** Fallback when WebGL is unavailable: an etched drawing of the object. */
export function StaticHourglass() {
  return (
    <div className="static-hg">
      <svg viewBox="0 0 240 420" fill="none" aria-hidden>
        <defs>
          <linearGradient id="sg" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#f1efe9" stopOpacity="0.05" />
            <stop offset="0.25" stopColor="#f1efe9" stopOpacity="0.5" />
            <stop offset="0.6" stopColor="#f1efe9" stopOpacity="0.08" />
            <stop offset="0.95" stopColor="#bfc3c5" stopOpacity="0.6" />
          </linearGradient>
        </defs>
        <rect x="14" y="8" width="212" height="18" rx="2" stroke="#c4b79d" strokeOpacity="0.7" />
        <rect x="14" y="394" width="212" height="18" rx="2" stroke="#c4b79d" strokeOpacity="0.7" />
        <path d="M40 26c0 60 8 110 70 172 4 4 6 8 10 12 4-4 6-8 10-12 62-62 70-112 70-172" stroke="url(#sg)" strokeWidth="1.2" />
        <path d="M40 394c0-60 8-110 70-172 4-4 6-8 10-12 4 4 6 8 10 12 62 62 70 112 70 172" stroke="url(#sg)" strokeWidth="1.2" />
        <path d="M120 212v150" stroke="#c4b79d" strokeOpacity="0.6" strokeWidth="0.8" />
        <path d="M58 392c20-40 42-58 62-60 20 2 42 20 62 60z" fill="#c4b79d" fillOpacity="0.35" />
        <path d="M78 120c18 30 30 50 42 70 12-20 24-40 42-70z" fill="#c4b79d" fillOpacity="0.25" />
      </svg>
    </div>
  );
}
