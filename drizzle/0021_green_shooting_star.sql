-- Idempotent on purpose: the app also self-provisions these tables at runtime
-- (see src/server/admin/sizeLibrary.ts ensureSizeLibrarySchema), because the
-- store owner cannot run migrations. IF NOT EXISTS + guarded seeds make this
-- safe to apply whether or not the app created the tables first.
CREATE TABLE IF NOT EXISTS "size_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(120) NOT NULL,
	"slug" varchar(140) NOT NULL,
	"description" varchar(300),
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "size_presets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"category_id" uuid NOT NULL REFERENCES "size_categories"("id") ON DELETE cascade,
	"label" varchar(80) NOT NULL,
	"width" integer,
	"height" integer,
	"diameter" integer,
	"unit" varchar(12) DEFAULT 'in' NOT NULL,
	"default_price_p" integer,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "size_categories_slug_unique" ON "size_categories" USING btree ("slug");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "size_presets_category_idx" ON "size_presets" USING btree ("category_id","sort_order");--> statement-breakpoint
-- Seed the starter size library (editable from Admin -> Size Library).
-- Prices are left blank (NULL) for the owner to fill in.
INSERT INTO "size_categories" ("name","slug","sort_order") VALUES
  ('Photo Frame','photo-frame',0),
  ('Name Plate','name-plate',1),
  ('LED Board','led-board',2),
  ('Wall Clock','wall-clock',3),
  ('Cake Topper','cake-topper',4),
  ('Wall Art','wall-art',5)
ON CONFLICT ("slug") DO NOTHING;--> statement-breakpoint
INSERT INTO "size_presets" ("category_id","label","width","height","unit","sort_order")
SELECT c.id, v.label, v.w, v.h, 'in', v.ord
FROM "size_categories" c
CROSS JOIN (VALUES
  ('4 x 6 in',4,6,0),('5 x 7 in',5,7,1),('6 x 8 in',6,8,2),('8 x 10 in',8,10,3),
  ('8 x 12 in',8,12,4),('10 x 12 in',10,12,5),('12 x 18 in',12,18,6),('16 x 20 in',16,20,7),
  ('18 x 24 in',18,24,8),('20 x 30 in',20,30,9),('24 x 36 in',24,36,10)
) AS v(label,w,h,ord)
WHERE c.slug = 'photo-frame'
  AND NOT EXISTS (SELECT 1 FROM "size_presets" sp WHERE sp.category_id = c.id);--> statement-breakpoint
INSERT INTO "size_presets" ("category_id","label","width","height","unit","sort_order")
SELECT c.id, v.label, v.w, v.h, 'in', v.ord
FROM "size_categories" c
CROSS JOIN (VALUES
  ('12 x 6 in',12,6,0),('15 x 8 in',15,8,1),('18 x 9 in',18,9,2),('18 x 12 in',18,12,3),
  ('20 x 10 in',20,10,4),('24 x 12 in',24,12,5),('24 x 18 in',24,18,6),('30 x 15 in',30,15,7),
  ('36 x 18 in',36,18,8)
) AS v(label,w,h,ord)
WHERE c.slug = 'name-plate'
  AND NOT EXISTS (SELECT 1 FROM "size_presets" sp WHERE sp.category_id = c.id);--> statement-breakpoint
INSERT INTO "size_presets" ("category_id","label","width","height","unit","sort_order")
SELECT c.id, v.label, v.w, v.h, 'in', v.ord
FROM "size_categories" c
CROSS JOIN (VALUES
  ('12 x 6 in',12,6,0),('18 x 12 in',18,12,1),('24 x 12 in',24,12,2),('24 x 18 in',24,18,3),
  ('36 x 18 in',36,18,4),('48 x 24 in',48,24,5),('60 x 24 in',60,24,6),('72 x 36 in',72,36,7)
) AS v(label,w,h,ord)
WHERE c.slug = 'led-board'
  AND NOT EXISTS (SELECT 1 FROM "size_presets" sp WHERE sp.category_id = c.id);--> statement-breakpoint
INSERT INTO "size_presets" ("category_id","label","diameter","unit","sort_order")
SELECT c.id, v.label, v.d, 'in', v.ord
FROM "size_categories" c
CROSS JOIN (VALUES
  ('8 in',8,0),('10 in',10,1),('12 in',12,2),('15 in',15,3),('18 in',18,4),('20 in',20,5),('24 in',24,6)
) AS v(label,d,ord)
WHERE c.slug = 'wall-clock'
  AND NOT EXISTS (SELECT 1 FROM "size_presets" sp WHERE sp.category_id = c.id);--> statement-breakpoint
INSERT INTO "size_presets" ("category_id","label","diameter","unit","sort_order")
SELECT c.id, v.label, v.d, 'in', v.ord
FROM "size_categories" c
CROSS JOIN (VALUES
  ('4 in',4,0),('5 in',5,1),('6 in',6,2),('7 in',7,3),('8 in',8,4),('9 in',9,5),('10 in',10,6)
) AS v(label,d,ord)
WHERE c.slug = 'cake-topper'
  AND NOT EXISTS (SELECT 1 FROM "size_presets" sp WHERE sp.category_id = c.id);--> statement-breakpoint
INSERT INTO "size_presets" ("category_id","label","width","height","unit","sort_order")
SELECT c.id, v.label, v.w, v.h, 'in', v.ord
FROM "size_categories" c
CROSS JOIN (VALUES
  ('12 x 18 in',12,18,0),('16 x 20 in',16,20,1),('18 x 24 in',18,24,2),('20 x 30 in',20,30,3),('24 x 36 in',24,36,4)
) AS v(label,w,h,ord)
WHERE c.slug = 'wall-art'
  AND NOT EXISTS (SELECT 1 FROM "size_presets" sp WHERE sp.category_id = c.id);
