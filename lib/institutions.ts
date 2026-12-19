/** The colour that stands for an institution, as its brochures and uniforms have it (ADR-044): Masters keeps it. */
export type InstitutionTone = "green" | "purple";

/** Each institution's colour by its name, which every list already reads (`institutionTones`, lib/db/institutions.ts). */
export type ToneOf = Readonly<Record<string, InstitutionTone>>;

export const institutionTone = (tones: ToneOf, name: string): InstitutionTone =>
  Object.hasOwn(tones, name) ? tones[name]! : "purple";
