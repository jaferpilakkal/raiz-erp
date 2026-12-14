ALTER TABLE "institution" ADD COLUMN "phone" text;--> statement-breakpoint
-- The number the parent pages showed until now (the owner, 14 Dec 2026), so they keep one; each institution's own is
-- then set in Masters. Dated before the Accounts portal's migrations, which are not in production yet.
UPDATE "institution" SET "phone" = '+971509028343' WHERE "short_code" IN ('RZG', 'RLC');
