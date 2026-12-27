CREATE TYPE "public"."attention_reason" AS ENUM('late', 'wrong_amount');--> statement-breakpoint
CREATE TYPE "public"."problem_reason" AS ENUM('cancel', 'not_arrived', 'damaged', 'wrong_or_missing', 'other', 'cannot_ship', 'refund_failed');--> statement-breakpoint
CREATE TYPE "public"."refund_status" AS ENUM('sending', 'manual', 'pending', 'succeeded', 'failed');--> statement-breakpoint
ALTER TYPE "public"."fulfilment_status" ADD VALUE 'cancelled';--> statement-breakpoint
ALTER TYPE "public"."order_status" ADD VALUE 'refunded';--> statement-breakpoint
CREATE TABLE "marketplace_settings" (
	"id" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"commission_bps" integer DEFAULT 1000 NOT NULL,
	"payout_after_days" integer DEFAULT 14 NOT NULL,
	"withholding_bps" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "marketplace_settings_one_row" CHECK ("marketplace_settings"."id"),
	CONSTRAINT "marketplace_settings_commission" CHECK ("marketplace_settings"."commission_bps" between 0 and 5000),
	CONSTRAINT "marketplace_settings_days" CHECK ("marketplace_settings"."payout_after_days" between 1 and 60),
	CONSTRAINT "marketplace_settings_withholding" CHECK ("marketplace_settings"."withholding_bps" between 0 and 2000)
);
--> statement-breakpoint
CREATE TABLE "order_problems" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"seller_id" integer NOT NULL,
	"reason" "problem_reason" NOT NULL,
	"message" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	"resolved_by" text,
	"resolution" text
);
--> statement-breakpoint
CREATE TABLE "payout_accounts" (
	"seller_id" integer PRIMARY KEY NOT NULL,
	"provider" text NOT NULL,
	"account_name" text NOT NULL,
	"account_number" text NOT NULL,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payout_items" (
	"payout_id" integer NOT NULL,
	"order_id" uuid NOT NULL,
	"seller_id" integer NOT NULL,
	"amount_centavos" integer NOT NULL,
	CONSTRAINT "payout_items_payout_id_order_id_pk" PRIMARY KEY("payout_id","order_id")
);
--> statement-breakpoint
CREATE TABLE "payouts" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "payouts_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"seller_id" integer NOT NULL,
	"earned_centavos" integer NOT NULL,
	"withheld_centavos" integer NOT NULL,
	"amount_centavos" integer NOT NULL,
	"provider" text NOT NULL,
	"account_name" text NOT NULL,
	"account_number" text NOT NULL,
	"prepared_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	"sent_by" text,
	"reference" text,
	CONSTRAINT "payouts_amount" CHECK ("payouts"."amount_centavos" > 0 and "payouts"."amount_centavos" = "payouts"."earned_centavos" - "payouts"."withheld_centavos")
);
--> statement-breakpoint
CREATE TABLE "refunds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"seller_id" integer,
	"problem_id" uuid,
	"products_centavos" integer NOT NULL,
	"delivery_centavos" integer NOT NULL,
	"message" text NOT NULL,
	"status" "refund_status" DEFAULT 'sending' NOT NULL,
	"provider_id" text,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "refunds_provider_id_unique" UNIQUE("provider_id"),
	CONSTRAINT "refunds_amounts" CHECK ("refunds"."products_centavos" >= 0 and "refunds"."delivery_centavos" >= 0 and "refunds"."products_centavos" + "refunds"."delivery_centavos" > 0)
);
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "payment_method" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "attention_reason" "attention_reason";--> statement-breakpoint
-- Edited by hand: orders that already exist get the standard commission of 10%.
ALTER TABLE "seller_orders" ADD COLUMN "commission_bps" integer DEFAULT 1000 NOT NULL;--> statement-breakpoint
ALTER TABLE "seller_orders" ALTER COLUMN "commission_bps" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "seller_orders" ADD COLUMN "refunded_products_centavos" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "seller_orders" ADD COLUMN "refunded_delivery_centavos" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "seller_orders" ADD COLUMN "earned_centavos" integer GENERATED ALWAYS AS ((products_centavos - refunded_products_centavos) - round((products_centavos - refunded_products_centavos)::numeric * commission_bps / 10000)::integer + (delivery_fee_centavos - refunded_delivery_centavos)) STORED NOT NULL;--> statement-breakpoint
ALTER TABLE "seller_orders" ADD COLUMN "paid_out_centavos" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sellers" ADD COLUMN "commission_bps" integer;--> statement-breakpoint
ALTER TABLE "order_problems" ADD CONSTRAINT "order_problems_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_problems" ADD CONSTRAINT "order_problems_part_fk" FOREIGN KEY ("order_id","seller_id") REFERENCES "public"."seller_orders"("order_id","seller_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payout_accounts" ADD CONSTRAINT "payout_accounts_seller_id_sellers_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."sellers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payout_items" ADD CONSTRAINT "payout_items_payout_id_payouts_id_fk" FOREIGN KEY ("payout_id") REFERENCES "public"."payouts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payout_items" ADD CONSTRAINT "payout_items_part_fk" FOREIGN KEY ("order_id","seller_id") REFERENCES "public"."seller_orders"("order_id","seller_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_seller_id_sellers_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."sellers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_sent_by_users_id_fk" FOREIGN KEY ("sent_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_seller_id_sellers_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."sellers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_problem_id_order_problems_id_fk" FOREIGN KEY ("problem_id") REFERENCES "public"."order_problems"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_problems_part_idx" ON "order_problems" USING btree ("order_id","seller_id");--> statement-breakpoint
CREATE UNIQUE INDEX "order_problems_one_open_idx" ON "order_problems" USING btree ("order_id","seller_id") WHERE "order_problems"."resolved_at" is null;--> statement-breakpoint
CREATE INDEX "payout_items_part_idx" ON "payout_items" USING btree ("order_id","seller_id");--> statement-breakpoint
CREATE INDEX "payouts_seller_idx" ON "payouts" USING btree ("seller_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "payouts_one_prepared_idx" ON "payouts" USING btree ("seller_id") WHERE "payouts"."sent_at" is null;--> statement-breakpoint
CREATE INDEX "refunds_order_idx" ON "refunds" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "refunds_unfinished_idx" ON "refunds" USING btree ("created_at") WHERE "refunds"."status" in ('sending', 'manual', 'pending');--> statement-breakpoint
CREATE INDEX "seller_orders_owed_idx" ON "seller_orders" USING btree ("seller_id") WHERE "seller_orders"."status" <> 'unpaid' and "seller_orders"."earned_centavos" <> "seller_orders"."paid_out_centavos";--> statement-breakpoint
ALTER TABLE "seller_orders" ADD CONSTRAINT "seller_orders_refunded_products" CHECK ("seller_orders"."refunded_products_centavos" between 0 and "seller_orders"."products_centavos");--> statement-breakpoint
ALTER TABLE "seller_orders" ADD CONSTRAINT "seller_orders_refunded_delivery" CHECK ("seller_orders"."refunded_delivery_centavos" between 0 and "seller_orders"."delivery_fee_centavos");--> statement-breakpoint
ALTER TABLE "sellers" ADD CONSTRAINT "sellers_commission" CHECK ("sellers"."commission_bps" between 0 and 5000);--> statement-breakpoint
INSERT INTO "marketplace_settings" DEFAULT VALUES;
