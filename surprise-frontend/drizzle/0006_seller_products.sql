DROP INDEX "products_seller_newest_idx";--> statement-breakpoint
CREATE INDEX "products_seller_newest_idx" ON "products" USING btree ("seller_id","id");