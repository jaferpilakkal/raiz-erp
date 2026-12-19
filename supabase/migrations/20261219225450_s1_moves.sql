ALTER TYPE "public"."leaving_reason" ADD VALUE 'moved';--> statement-breakpoint
ALTER TABLE "staff_employment" DROP CONSTRAINT "staff_employment_complete";--> statement-breakpoint
ALTER TABLE "staff_employment" ADD COLUMN "keeps_roles" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "staff_employment" ADD CONSTRAINT "staff_employment_complete" CHECK ("staff_employment"."joined_on" is null or ("staff_employment"."job_title_id" is null) = ("staff_employment"."department_id" is null));