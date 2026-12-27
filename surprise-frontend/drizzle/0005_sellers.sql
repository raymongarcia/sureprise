CREATE TYPE "public"."seller_status" AS ENUM('pending', 'approved', 'rejected', 'suspended');--> statement-breakpoint
CREATE TABLE "seller_details" (
	"seller_id" integer PRIMARY KEY NOT NULL,
	"legal_name" text NOT NULL,
	"tin" text NOT NULL,
	"phone" text NOT NULL,
	"address_line" text NOT NULL,
	"city" text NOT NULL,
	"province" text NOT NULL,
	"document_type" text NOT NULL,
	"document" "bytea" NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sellers" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "sellers_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"owner_id" text,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"status" "seller_status" DEFAULT 'pending' NOT NULL,
	"approved" boolean DEFAULT false NOT NULL,
	"status_reason" text,
	"revision" integer DEFAULT 1 NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sellers_owner_id_unique" UNIQUE("owner_id"),
	CONSTRAINT "sellers_slug_unique" UNIQUE("slug"),
	CONSTRAINT "sellers_id_approved_key" UNIQUE("id","approved"),
	CONSTRAINT "sellers_approved_matches_status" CHECK ("sellers"."approved" = ("sellers"."status" = 'approved'))
);
--> statement-breakpoint
DROP INDEX "products_popular_idx";--> statement-breakpoint
DROP INDEX "products_price_idx";--> statement-breakpoint
DROP INDEX "products_category_newest_idx";--> statement-breakpoint
DROP INDEX "products_category_popular_idx";--> statement-breakpoint
DROP INDEX "products_category_price_idx";--> statement-breakpoint
-- Edited by hand: products that already exist need a seller before the column can be required.
INSERT INTO "sellers" ("slug", "name", "description", "status", "approved")
  VALUES ('sureprise', 'Sureprise', 'Surprise boxes and gifts by Sureprise.', 'approved', true);--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "seller_id" integer;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "seller_approved" boolean;--> statement-breakpoint
UPDATE "products" SET ("seller_id", "seller_approved") = (SELECT "id", "approved" FROM "sellers" WHERE "slug" = 'sureprise');--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "seller_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "seller_approved" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "is_admin" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "seller_details" ADD CONSTRAINT "seller_details_seller_id_sellers_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."sellers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sellers" ADD CONSTRAINT "sellers_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sellers" ADD CONSTRAINT "sellers_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "sellers_name_idx" ON "sellers" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "sellers_status_idx" ON "sellers" USING btree ("status","submitted_at");--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_seller_fk" FOREIGN KEY ("seller_id","seller_approved") REFERENCES "public"."sellers"("id","approved") ON DELETE no action ON UPDATE cascade;--> statement-breakpoint
CREATE INDEX "products_seller_newest_idx" ON "products" USING btree ("seller_id","id") WHERE "products"."active" and "products"."seller_approved";--> statement-breakpoint
CREATE INDEX "products_seller_popular_idx" ON "products" USING btree ("seller_id","sales_count","id") WHERE "products"."active" and "products"."seller_approved";--> statement-breakpoint
CREATE INDEX "products_seller_price_idx" ON "products" USING btree ("seller_id","price_centavos","id") WHERE "products"."active" and "products"."seller_approved";--> statement-breakpoint
CREATE INDEX "products_popular_idx" ON "products" USING btree ("sales_count","id") WHERE "products"."active" and "products"."seller_approved";--> statement-breakpoint
CREATE INDEX "products_price_idx" ON "products" USING btree ("price_centavos","id") WHERE "products"."active" and "products"."seller_approved";--> statement-breakpoint
CREATE INDEX "products_category_newest_idx" ON "products" USING btree ("category_id","id") WHERE "products"."active" and "products"."seller_approved";--> statement-breakpoint
CREATE INDEX "products_category_popular_idx" ON "products" USING btree ("category_id","sales_count","id") WHERE "products"."active" and "products"."seller_approved";--> statement-breakpoint
CREATE INDEX "products_category_price_idx" ON "products" USING btree ("category_id","price_centavos","id") WHERE "products"."active" and "products"."seller_approved";