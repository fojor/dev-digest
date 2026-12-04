/** «X ago» parts for an ISO timestamp, as a message key under `ago.*` + its number. */
export function agoParts(iso: string, now: number): { key: "now" | "minutes" | "hours" | "days"; n: number } {
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000));
  if (minutes < 1) return { key: "now", n: 0 };
  if (minutes < 60) return { key: "minutes", n: minutes };
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return { key: "hours", n: hours };
  return { key: "days", n: Math.floor(hours / 24) };
}
