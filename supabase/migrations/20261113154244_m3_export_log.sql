CREATE TABLE "export_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"what" text NOT NULL,
	"filters" jsonb NOT NULL,
	"row_count" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "export_log" ADD CONSTRAINT "export_log_actor_user_id_user_profile_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;