"use client";
import { useEffect, useState } from "react";

export function UtcClock() {
  const [t, setT] = useState<Date | null>(null);
  useEffect(() => {
    setT(new Date());
    const id = setInterval(() => setT(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  const p = (n: number) => String(n).padStart(2, "0");
  return (
    <div className="utc mono" aria-label="Current UTC time">
      <span className="utc-label">UTC</span>
      <span className="utc-time">{t ? `${p(t.getUTCHours())}:${p(t.getUTCMinutes())}:${p(t.getUTCSeconds())}` : "--:--:--"}</span>
      <span className="utc-date">{t ? t.toISOString().slice(0, 10).replaceAll("-", ".") : "----.--.--"}</span>
    </div>
  );
}
