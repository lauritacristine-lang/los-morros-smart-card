CREATE TABLE "table_guests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"table_id" uuid NOT NULL,
	"device_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "dining_tables" ADD COLUMN "occupied_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "dining_tables" ADD COLUMN "guest_count" integer;--> statement-breakpoint
ALTER TABLE "table_guests" ADD CONSTRAINT "table_guests_table_id_dining_tables_id_fk" FOREIGN KEY ("table_id") REFERENCES "public"."dining_tables"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "table_guests_device" ON "table_guests" USING btree ("table_id","device_id");--> statement-breakpoint
UPDATE "dining_tables" SET "occupied_at" = coalesce("last_activity_at", now()) WHERE "status" <> 'free';
