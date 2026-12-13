-- CreateEnum
CREATE TYPE "TrackingStatus" AS ENUM ('BOOKED', 'OUTWARD', 'INWARD', 'OUT_FOR_DELIVERY', 'DELIVERY_FAILED', 'DELIVERED', 'CANCELLED');

-- AlterTable
ALTER TABLE "bookings" ADD COLUMN     "current_status" "TrackingStatus" NOT NULL DEFAULT 'BOOKED';

-- CreateTable
CREATE TABLE "tracking_events" (
    "id" SERIAL NOT NULL,
    "booking_id" INTEGER NOT NULL,
    "status" "TrackingStatus" NOT NULL,
    "location" TEXT NOT NULL,
    "note" TEXT,
    "created_by_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tracking_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "tracking_events_booking_id_created_at_idx" ON "tracking_events"("booking_id", "created_at");

-- AddForeignKey
ALTER TABLE "tracking_events" ADD CONSTRAINT "tracking_events_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: every existing booking gets a "BOOKED" event at its booking time
INSERT INTO "tracking_events" ("booking_id", "status", "location", "created_by_id", "created_at")
SELECT "id", 'BOOKED', 'Ahmedabad, ' || "origin_state", "created_by_id", "created_at" FROM "bookings";
