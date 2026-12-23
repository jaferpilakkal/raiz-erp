ALTER TABLE "document_print" ALTER COLUMN "printed_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "document_print" ADD COLUMN "family_id" uuid;--> statement-breakpoint
ALTER TABLE "document_print" ADD CONSTRAINT "document_print_family_id_family_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."family"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_print" ADD CONSTRAINT "document_print_by_one" CHECK ("document_print"."printed_by" is null or "document_print"."family_id" is null);