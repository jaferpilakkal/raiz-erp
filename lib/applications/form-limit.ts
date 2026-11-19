/** Accepted public forms per connection (IP) per window (ADR-011; 50 per 10 minutes, owner's decision 19 Nov 2026). */
export const PUBLIC_FORM_LIMIT = { max: 50, windowSeconds: 600 } as const;
