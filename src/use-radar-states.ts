import { useEffect, useState } from "react";
import type { RadarStates } from "./radar-states";

/** The latest Radar reading for every company; "unavailable" if the server cannot provide it. */
export function useRadarStates(): RadarStates | "loading" | "unavailable" {
  const [radar, setRadar] = useState<RadarStates | "loading" | "unavailable">("loading");
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/bms/momentum-radar/states", { cache: "no-store", signal: controller.signal })
      .then(async (response) => { if (!response.ok) throw new Error(`HTTP ${response.status}`); return response.json(); })
      .then((payload: RadarStates) => {
        if (!payload?.as_of_date || !payload.states || !Object.keys(payload.states).length) throw new Error("No radar states");
        setRadar(payload);
      })
      .catch(() => { if (!controller.signal.aborted) setRadar("unavailable"); });
    return () => controller.abort();
  }, []);
  return radar;
}
