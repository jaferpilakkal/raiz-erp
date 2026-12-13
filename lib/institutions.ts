/** The colour that stands for an institution, as its brochures and uniforms have it (ADR-044). */
export type InstitutionTone = "green" | "purple";

/**
 * Raiz Global (Raiz Buds) is green, Raiz Learning Centre (Raiz Junior Scholar) purple: from the name, which every list
 * already reads, never from a place in a list.
 * shortcut: a third institution is purple too; give it a tone here when one is added.
 */
export const institutionTone = (name: string): InstitutionTone => (name.startsWith("Raiz Global") ? "green" : "purple");
