/** F1 find box: q matches the name from the start of any word on, or the admission number's start or its trailing digit group's start. */
export function matchesStudent(q: string, s: { name: string; admissionNo: string | null }): boolean {
  const words = (x: string) => ` ${x.trim().toLowerCase().replace(/\s+/g, " ")}`;
  const t = words(q).slice(1);
  if (!t) return true;
  if (words(s.name).includes(` ${t}`)) return true;
  const no = s.admissionNo?.toLowerCase();
  if (!no) return false;
  const tail = /(\d+)$/.exec(no)?.[1] ?? "";
  return no.startsWith(t) || tail.startsWith(t);
}
