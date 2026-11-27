ALTER TYPE "public"."document_kind" ADD VALUE 'receipt';--> statement-breakpoint
ALTER TYPE "public"."document_kind" ADD VALUE 'credit_note';--> statement-breakpoint
ALTER TYPE "public"."document_kind" ADD VALUE 'refund_letter';--> statement-breakpoint
ALTER TYPE "public"."document_reason" ADD VALUE 'payment';--> statement-breakpoint
ALTER TYPE "public"."document_reason" ADD VALUE 'refund';--> statement-breakpoint
ALTER TYPE "public"."document_reason" ADD VALUE 'cancellation';