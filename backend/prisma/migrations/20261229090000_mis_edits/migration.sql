-- CreateTable
CREATE TABLE "mis_edits" (
    "booking_id" INTEGER NOT NULL,
    "values" JSONB NOT NULL DEFAULT '{}',
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "updated_by_id" INTEGER,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mis_edits_pkey" PRIMARY KEY ("booking_id")
);

-- AddForeignKey
ALTER TABLE "mis_edits" ADD CONSTRAINT "mis_edits_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mis_edits" ADD CONSTRAINT "mis_edits_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

