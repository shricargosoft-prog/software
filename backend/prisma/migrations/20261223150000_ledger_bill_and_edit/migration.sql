-- Ledger lines: which bill a payment is for, and who changed the line last
ALTER TABLE "ledger_entries" ADD COLUMN "bill_number" TEXT;
ALTER TABLE "ledger_entries" ADD COLUMN "edited_by_id" INTEGER;
ALTER TABLE "ledger_entries" ADD COLUMN "edited_at" TIMESTAMP(3);
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_edited_by_id_fkey" FOREIGN KEY ("edited_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
