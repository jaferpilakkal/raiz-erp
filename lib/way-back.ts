// Where a student's record leads back to when it was opened from another page (`?from=`). Only the pages named here,
// rebuilt from what each keeps: the address is never followed as it came.
const DIVISIONS_KEEPS = ["institution", "grade", "year", "division"];

export function wayBack(from: unknown): { href: string; label: string } | null {
  // one slash, then a letter: "//host" and "/\host" are other sites to a browser
  if (typeof from !== "string" || !/^\/[a-z]/.test(from)) return null;
  const { pathname, searchParams } = new URL(from, "http://raiz.invalid");
  if (/^\/families\/[0-9a-f-]{36}$/.test(pathname)) return { href: pathname, label: "Family" };
  if (pathname !== "/divisions") return null;
  const kept = new URLSearchParams([...searchParams].filter(([k]) => DIVISIONS_KEEPS.includes(k)));
  return { href: `/divisions?${kept}`, label: "Divisions" };
}
