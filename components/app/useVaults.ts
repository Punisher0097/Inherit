"use client";

import { useEffect, useState } from "react";
import { loadVaults, type Vault } from "@/lib/vault";

/** Local simulation store + a 1s tick so states and countdowns stay live. */
export function useVaults() {
  const [vaults, setVaults] = useState<Vault[] | null>(null);
  const [, setTick] = useState(0);
  useEffect(() => {
    const load = () => setVaults(loadVaults());
    load();
    window.addEventListener("inherit:vaults", load);
    window.addEventListener("storage", load);
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => {
      window.removeEventListener("inherit:vaults", load);
      window.removeEventListener("storage", load);
      clearInterval(id);
    };
  }, []);
  return vaults;
}
