ALTER TABLE "book_party" ADD COLUMN "staff_id" uuid;--> statement-breakpoint
-- A person in the books is somebody on the staff list from now on (plan M18, decision 9). A login the books name already
-- gets a row with just its name, which HR joins to the full record with the other logins (H13).
INSERT INTO "staff_member" ("institution_id", "full_name", "user_id")
SELECT DISTINCT ON (p."user_id") p."institution_id", u."full_name", p."user_id"
FROM "book_party" p JOIN "user_profile" u ON u."user_id" = p."user_id"
WHERE NOT EXISTS (SELECT 1 FROM "staff_member" s WHERE s."user_id" = p."user_id")
ORDER BY p."user_id", p."created_at";--> statement-breakpoint
UPDATE "book_party" p SET "staff_id" = s."id" FROM "staff_member" s WHERE s."user_id" = p."user_id";
