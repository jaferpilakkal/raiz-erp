ALTER TABLE "book_party" DROP CONSTRAINT "book_party_user";--> statement-breakpoint
ALTER TABLE "book_party" DROP CONSTRAINT "book_party_who";--> statement-breakpoint
ALTER TABLE "book_party" DROP CONSTRAINT "book_party_user_id_user_profile_user_id_fk";
--> statement-breakpoint
ALTER TABLE "book_party" ADD CONSTRAINT "book_party_staff_id_staff_member_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff_member"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_party" DROP COLUMN "user_id";--> statement-breakpoint
ALTER TABLE "book_party" ADD CONSTRAINT "book_party_staff" UNIQUE("institution_id","staff_id");--> statement-breakpoint
ALTER TABLE "book_party" ADD CONSTRAINT "book_party_who" CHECK (case "book_party"."kind"
        when 'staff' then "book_party"."staff_id" is not null and "book_party"."other_id" is null and "book_party"."name" is null
        when 'institution' then "book_party"."other_id" is not null and "book_party"."other_id" <> "book_party"."institution_id" and "book_party"."staff_id" is null and "book_party"."name" is null
        else nullif(trim("book_party"."name"), '') is not null and "book_party"."staff_id" is null and "book_party"."other_id" is null
      end);