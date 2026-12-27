-- Leaves free space on each page so frequent stock updates stay in place instead of bloating indexes.
ALTER TABLE "products" SET (fillfactor = 80);
--> statement-breakpoint
INSERT INTO "categories" ("slug", "name", "position") VALUES
  ('birthday', 'Birthday', 1),
  ('valentines-day', 'Valentine''s Day', 2),
  ('anniversary', 'Anniversary', 3),
  ('baby-and-kids', 'Baby and Kids', 4),
  ('weddings', 'Weddings', 5),
  ('holidays-and-festivals', 'Holidays and Festivals', 6),
  ('achievements', 'Achievements', 7),
  ('get-well-soon', 'Get Well Soon', 8),
  ('romantic', 'Romantic', 9),
  ('adventure-surprises', 'Adventure Surprises', 10),
  ('thank-you', 'Thank You', 11),
  ('corporate-surprises', 'Corporate Surprises', 12),
  ('breakup-healing', 'Breakup Healing', 13),
  ('retirement', 'Retirement', 14),
  ('pets', 'Pets', 15),
  ('housewarming', 'Housewarming', 16)
ON CONFLICT ("slug") DO NOTHING;
