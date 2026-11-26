/** F1 find box: q matches the start of any name word, or the admission number's start or its trailing digit group's start. */
export function matchesStudent(q: string, s: { name: string; admissionNo: string | null }): boolean {
  const t = q.trim().toLowerCase();
  if (!t) return true;
  if (
    s.name
      .toLowerCase()
      .split(/\s+/)
      .some((w) => w.startsWith(t))
  )
    return true;
  const no = s.admissionNo?.toLowerCase();
  if (!no) return false;
  const tail = /(\d+)$/.exec(no)?.[1] ?? "";
  return no.startsWith(t) || tail.startsWith(t);
}
