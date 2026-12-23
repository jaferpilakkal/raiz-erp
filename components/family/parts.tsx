/** A child's photo, or their initials (P2, P3). The address is checked against the family's scope. */
export function ChildPhoto({ enrolmentId, name, hasPhoto }: { enrolmentId: string; name: string; hasPhoto: boolean }) {
  const box = "size-16 shrink-0 rounded-full";
  if (hasPhoto)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- a private image through a short signed URL
      <img src={`/api/family/files/photo/${enrolmentId}`} alt="" className={`${box} object-cover`} />
    );
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("");
  return (
    <span aria-hidden="true" className={`${box} grid place-items-center bg-accent font-semibold text-brand-deep`}>
      {initials}
    </span>
  );
}

/** A link on a parent's page: 44 px to press. */
export const PARENT_LINK =
  "inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4 hover:no-underline";
