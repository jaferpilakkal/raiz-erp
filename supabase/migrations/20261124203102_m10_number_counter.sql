CREATE TYPE "public"."number_kind" AS ENUM('receipt', 'credit_note');--> statement-breakpoint
CREATE TABLE "number_counter" (
	"institution_id" uuid NOT NULL,
	"kind" "number_kind" NOT NULL,
	"academic_year_id" uuid NOT NULL,
	"last" integer NOT NULL,
	CONSTRAINT "number_counter_institution_id_kind_academic_year_id_pk" PRIMARY KEY("institution_id","kind","academic_year_id"),
	CONSTRAINT "number_counter_last_positive" CHECK ("number_counter"."last" >= 1)
);
--> statement-breakpoint
ALTER TABLE "number_counter" ADD CONSTRAINT "number_counter_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "number_counter" ADD CONSTRAINT "number_counter_academic_year_id_academic_year_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_year"("id") ON DELETE no action ON UPDATE no action;