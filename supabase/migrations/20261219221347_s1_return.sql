-- Stage 1, PR 9 (DR-30): a withdrawn child comes back in the same year. The months the withdrawal took off are kept, so
-- the return ticks them again from its day on; the letter says why it was written again.
ALTER TYPE "public"."document_reason" ADD VALUE 'return';--> statement-breakpoint
ALTER TABLE "fee_plan_line" ADD COLUMN "unticked_mask" integer;