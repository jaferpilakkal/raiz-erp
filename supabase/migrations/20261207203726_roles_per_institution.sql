-- Roles per institution (docs/plans/roles.md, decision 1): a staff member holds a role at each institution.
-- Additive: the new column is backfilled from user_profile.role; nothing else is rewritten or deleted.
ALTER TYPE "public"."user_role" ADD VALUE 'institution_admin';--> statement-breakpoint
ALTER TABLE "staff_access" ADD COLUMN "role" "user_role";--> statement-breakpoint
UPDATE "staff_access" sa SET "role" = p."role" FROM "user_profile" p WHERE p."user_id" = sa."user_id";--> statement-breakpoint
ALTER TABLE "staff_access" ALTER COLUMN "role" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "staff_access" DROP CONSTRAINT "staff_access_user_id_institution_id_pk";--> statement-breakpoint
ALTER TABLE "staff_access" ADD CONSTRAINT "staff_access_user_id_institution_id_role_pk" PRIMARY KEY("user_id","institution_id","role");--> statement-breakpoint
ALTER TABLE "user_profile" ALTER COLUMN "role" DROP NOT NULL;
