// Presentation copy only. Persisted lifecycle classifications and scoring stay unchanged.
const lifecycleCopy: Record<string, { label: string; explanation: string }> = {
  WATCH: { label: "No clear trend", explanation: "Comparable BCS scores are mixed or broadly flat." },
  FADING: { label: "Recent weakening", explanation: "The latest comparable BCS fell materially." },
  EMERGING: { label: "Recent improvement", explanation: "The latest comparable BCS improved sharply." },
  BUILDING: { label: "Building improvement", explanation: "BCS improved across two successive comparisons." },
  ESTABLISHED: { label: "Consistently strong", explanation: "BCS remained strong across three comparable periods." },
  RECOVERING: { label: "Recovering", explanation: "BCS improved after a decline but remains below its earlier level." },
  REBOUNDING: { label: "Rebounding", explanation: "BCS improved after a decline and returned near its earlier level." },
};

export function lifecycleDisplay(value: string | null | undefined) {
  const key = value?.trim().toUpperCase() || "";
  return lifecycleCopy[key] || { label: value?.replaceAll("_", " ") || "Pending", explanation: "" };
}
