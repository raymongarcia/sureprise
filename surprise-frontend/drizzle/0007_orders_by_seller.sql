CREATE TYPE "public"."fulfilment_status" AS ENUM('unpaid', 'to_ship', 'shipped', 'received');--> statement-breakpoint
CREATE TABLE "seller_delivery_fees" (
	"seller_id" integer NOT NULL,
	"zone_slug" text NOT NULL,
	"fee_centavos" integer,
	"free_over_centavos" integer,
	CONSTRAINT "seller_delivery_fees_seller_id_zone_slug_pk" PRIMARY KEY("seller_id","zone_slug"),
	CONSTRAINT "seller_delivery_fee_not_negative" CHECK ("seller_delivery_fees"."fee_centavos" >= 0),
	CONSTRAINT "seller_delivery_free_over_positive" CHECK ("seller_delivery_fees"."free_over_centavos" > 0)
);
--> statement-breakpoint
CREATE TABLE "seller_orders" (
	"order_id" uuid NOT NULL,
	"seller_id" integer NOT NULL,
	"status" "fulfilment_status" DEFAULT 'unpaid' NOT NULL,
	"products_centavos" integer NOT NULL,
	"delivery_fee_centavos" integer NOT NULL,
	"tracking_note" text,
	"paid_at" timestamp with time zone,
	"shipped_at" timestamp with time zone,
	"received_at" timestamp with time zone,
	"notified_at" timestamp with time zone,
	CONSTRAINT "seller_orders_order_id_seller_id_pk" PRIMARY KEY("order_id","seller_id")
);
--> statement-breakpoint
-- Edited by hand: splits the orders that already exist. The single delivery fee they had goes to the first seller.
ALTER TABLE "order_items" ADD COLUMN "seller_id" integer;--> statement-breakpoint
UPDATE "order_items" SET "seller_id" = "products"."seller_id" FROM "products" WHERE "products"."id" = "order_items"."product_id";--> statement-breakpoint
ALTER TABLE "order_items" ALTER COLUMN "seller_id" SET NOT NULL;--> statement-breakpoint
INSERT INTO "seller_orders" ("order_id", "seller_id", "status", "products_centavos", "delivery_fee_centavos", "paid_at", "notified_at")
SELECT "o"."id", "i"."seller_id",
  CASE WHEN "o"."status" = 'paid' THEN 'to_ship' ELSE 'unpaid' END::"fulfilment_status",
  sum("i"."unit_price_centavos" * "i"."quantity"),
  CASE WHEN row_number() OVER (PARTITION BY "o"."id" ORDER BY "i"."seller_id") = 1 THEN "o"."delivery_fee_centavos" ELSE 0 END,
  CASE WHEN "o"."status" = 'paid' THEN "o"."paid_at" END,
  now()
FROM "orders" "o" JOIN "order_items" "i" ON "i"."order_id" = "o"."id"
GROUP BY "o"."id", "i"."seller_id";--> statement-breakpoint
ALTER TABLE "seller_delivery_fees" ADD CONSTRAINT "seller_delivery_fees_seller_id_sellers_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."sellers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seller_delivery_fees" ADD CONSTRAINT "seller_delivery_fees_zone_slug_delivery_zones_slug_fk" FOREIGN KEY ("zone_slug") REFERENCES "public"."delivery_zones"("slug") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seller_orders" ADD CONSTRAINT "seller_orders_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seller_orders" ADD CONSTRAINT "seller_orders_seller_id_sellers_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."sellers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "seller_orders_seller_idx" ON "seller_orders" USING btree ("seller_id","status","paid_at");--> statement-breakpoint
CREATE INDEX "seller_orders_not_notified_idx" ON "seller_orders" USING btree ("paid_at") WHERE "seller_orders"."status" = 'to_ship' and "seller_orders"."notified_at" is null;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_seller_order_fk" FOREIGN KEY ("order_id","seller_id") REFERENCES "public"."seller_orders"("order_id","seller_id") ON DELETE cascade ON UPDATE no action;