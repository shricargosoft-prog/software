-- Parcels stuck in "Out for delivery" although their DRS was deleted (its POD was deleted afterwards):
-- back to the godown with their earlier status, so they can go on a new DRS.
WITH last_out AS (
  SELECT DISTINCT ON ("booking_id") "id", "booking_id", "created_at" FROM "tracking_events"
  WHERE "status" = 'OUT_FOR_DELIVERY' ORDER BY "booking_id", "created_at" DESC, "id" DESC
), stuck AS (
  SELECT b."id", o."id" AS "event_id" FROM "bookings" b LEFT JOIN last_out o ON o."booking_id" = b."id"
  WHERE b."current_status" = 'OUT_FOR_DELIVERY' AND NOT EXISTS (
    SELECT 1 FROM "manifest_items" i JOIN "manifests" m ON m."id" = i."manifest_id"
    WHERE i."booking_id" = b."id" AND m."type" = 'DRS' AND (o."id" IS NULL OR m."created_at" >= o."created_at" - INTERVAL '5 seconds')
  )
), moved AS (
  UPDATE "bookings" b SET "updated_at" = CURRENT_TIMESTAMP, "current_status" = COALESCE(
    (SELECT e."status" FROM "tracking_events" e WHERE e."booking_id" = b."id" AND e."status" IN ('BOOKED', 'INWARD', 'DELIVERY_FAILED') ORDER BY e."created_at" DESC, e."id" DESC LIMIT 1),
    CASE WHEN b."current_branch_id" IS DISTINCT FROM b."branch_id" AND b."current_branch_id" IS NOT NULL THEN 'INWARD'::"TrackingStatus" ELSE 'BOOKED'::"TrackingStatus" END)
  FROM stuck WHERE b."id" = stuck."id" RETURNING b."id"
)
DELETE FROM "tracking_events" WHERE "id" IN (SELECT "event_id" FROM stuck);
