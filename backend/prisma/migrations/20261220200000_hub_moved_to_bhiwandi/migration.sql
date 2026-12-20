-- The main hub moved from Ahmedabad (Gujarat) to Bhiwandi (Maharashtra).
-- Same branch row, so its bookings, clients and login stay with it. Saved amounts, GST and tracking history are not touched.

-- A Bhiwandi branch was already added by hand: it becomes the hub
UPDATE "branches" SET "is_hub" = true, "updated_at" = CURRENT_TIMESTAMP
WHERE "id" = (SELECT "id" FROM "branches" WHERE "city" ILIKE 'bhiwandi%' AND NOT "is_hub" ORDER BY "id" LIMIT 1)
  AND EXISTS (SELECT 1 FROM "branches" WHERE "is_hub" AND "city" ILIKE 'ahmedabad%');
UPDATE "branches" SET "is_hub" = false, "updated_at" = CURRENT_TIMESTAMP
WHERE "is_hub" AND "city" ILIKE 'ahmedabad%' AND EXISTS (SELECT 1 FROM "branches" WHERE "is_hub" AND "city" ILIKE 'bhiwandi%');

-- Otherwise the hub itself is renamed, with the name shown for its login (login ID and password stay the same)
UPDATE "users" SET "name" = 'Bhiwandi Hub', "updated_at" = CURRENT_TIMESTAMP
WHERE "name" ILIKE '%ahmedabad%' AND "branch_id" IN (SELECT "id" FROM "branches" WHERE "is_hub" AND "city" ILIKE 'ahmedabad%');
UPDATE "branches" SET "name" = 'Bhiwandi Hub', "city" = 'Bhiwandi', "state" = 'Maharashtra', "updated_at" = CURRENT_TIMESTAMP,
  "code" = CASE WHEN EXISTS (SELECT 1 FROM "branches" WHERE "code" = 'BWD') THEN "code" ELSE 'BWD' END
WHERE "is_hub" AND "city" ILIKE 'ahmedabad%';
