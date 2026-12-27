-- AlterTable
ALTER TABLE "expenses" ADD COLUMN     "edited_at" TIMESTAMP(3),
ADD COLUMN     "edited_by_id" INTEGER;

-- CreateTable
CREATE TABLE "booking_edits" (
    "id" SERIAL NOT NULL,
    "booking_id" INTEGER NOT NULL,
    "user_id" INTEGER,
    "field" TEXT NOT NULL,
    "old_value" TEXT,
    "new_value" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "booking_edits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "booking_edits_booking_id_idx" ON "booking_edits"("booking_id");

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_edited_by_id_fkey" FOREIGN KEY ("edited_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_edits" ADD CONSTRAINT "booking_edits_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_edits" ADD CONSTRAINT "booking_edits_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

