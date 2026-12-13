"use client";

import { useVaults } from "@/components/app/useVaults";
import { ActivityList } from "@/components/app/VaultView";

export default function Activity() {
  const vaults = useVaults();
  const events = (vaults ?? []).flatMap((v) => v.events.map((e) => ({ ...e, vault: v.name })));
  return (
    <div className="page narrow">
      <header className="page-head">
        <p className="eyebrow">Activity</p>
        <h1 className="display">A record <em>of time.</em></h1>
      </header>
      {!vaults ? <p className="loading mono">Loading…</p> : <ActivityList events={events} />}
    </div>
  );
}
