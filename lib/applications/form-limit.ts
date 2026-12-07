/** Accepted public forms per connection (IP) per window (ADR-011; 50 per 10 minutes, owner's decision 19 Nov 2026). */
export const PUBLIC_FORM_LIMIT = { max: 50, windowSeconds: 600 } as const;

/** Document files staged per connection (IP) per window (ADR-038): four for each of the 50 forms above. */
export const UPLOAD_LIMIT = { max: 200, windowSeconds: 600 } as const;
