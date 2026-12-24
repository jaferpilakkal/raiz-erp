// Why a child has no place on next year's buses (stage 5, Y8), pure: a place goes on by itself only when nothing changed.
type Year = { institutionId: string; areaId: string | null };

/**
 * Null when nothing about the child changed: then it is the route's matter. `was` is the year before at Raiz; `rode`: with a
 * place on a bus to that year's last day.
 */
export function whyNotPlaced(
  n: Year & { institutionName: string },
  was: (Year & { uses: boolean; until: string | null; rode: boolean }) | undefined,
): string | null {
  if (!was) return "New student";
  if (was.institutionId !== n.institutionId) return `New at ${n.institutionName}`;
  if (!was.rode) return was.uses && was.until ? "Stopped this year" : "Had no bus this year";
  return was.areaId === n.areaId ? null : "New area";
}
