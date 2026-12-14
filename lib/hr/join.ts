// Which staff record a login or a class teacher's name of today most likely is (H13, the list checked once).

export type Candidate = { id: string; name: string; email: string | null };

/** "Ms Noor " → "noor". */
const bare = (name: string) =>
  name
    .toLowerCase()
    .replace(/^(mr|mrs|ms|miss|dr)\.?\s+/, "")
    .trim()
    .replace(/\s+/g, " ");

/** By email, else by name: the same one, or the beginning of exactly one ("Ms Noor" is Noor Example). */
export function proposed(who: { name: string; email?: string | null }, records: Candidate[]): string | null {
  const email = who.email?.toLowerCase();
  const byEmail = email && records.find((r) => r.email?.toLowerCase() === email);
  if (byEmail) return byEmail.id;
  const name = bare(who.name);
  const same = records.filter((r) => bare(r.name) === name);
  const begins = records.filter((r) => name && bare(r.name).startsWith(`${name} `));
  const found = same.length ? same : begins;
  return found.length === 1 ? found[0].id : null;
}
