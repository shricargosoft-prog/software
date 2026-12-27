-- Credit notes: money we give back to a client (parcel damaged, lost...). Taken off the client's bill and shown in the ledger.
CREATE TABLE "credit_notes" (
    "id" SERIAL NOT NULL,
    "party_id" INTEGER NOT NULL,
    "note_date" DATE NOT NULL,
    "booking_id" INTEGER,
    "reason" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "note" TEXT,
    "created_by_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "edited_by_id" INTEGER,
    "edited_at" TIMESTAMP(3),

    CONSTRAINT "credit_notes_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "credit_notes_party_id_note_date_idx" ON "credit_notes"("party_id", "note_date");
CREATE INDEX "credit_notes_booking_id_idx" ON "credit_notes"("booking_id");
ALTER TABLE "credit_notes" ADD CONSTRAINT "credit_notes_party_id_fkey" FOREIGN KEY ("party_id") REFERENCES "parties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "credit_notes" ADD CONSTRAINT "credit_notes_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "credit_notes" ADD CONSTRAINT "credit_notes_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "credit_notes" ADD CONSTRAINT "credit_notes_edited_by_id_fkey" FOREIGN KEY ("edited_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
