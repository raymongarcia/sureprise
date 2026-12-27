CREATE TABLE "delivery_zones" (
	"slug" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"fee_centavos" integer NOT NULL,
	"free_over_centavos" integer,
	"is_placeholder" boolean DEFAULT true NOT NULL,
	CONSTRAINT "delivery_zones_fee_not_negative" CHECK ("delivery_zones"."fee_centavos" >= 0),
	CONSTRAINT "delivery_zones_free_over_positive" CHECK ("delivery_zones"."free_over_centavos" > 0)
);
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "delivery_fee_centavos" integer DEFAULT 0 NOT NULL;