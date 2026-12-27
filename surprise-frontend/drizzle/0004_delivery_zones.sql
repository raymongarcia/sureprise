-- Example fees, not real prices. The seller replaces them with: npm run delivery
INSERT INTO "delivery_zones" ("slug", "name", "fee_centavos") VALUES
  ('metro-manila', 'Metro Manila', 10000),
  ('provinces', 'Provinces', 20000)
ON CONFLICT ("slug") DO NOTHING;
