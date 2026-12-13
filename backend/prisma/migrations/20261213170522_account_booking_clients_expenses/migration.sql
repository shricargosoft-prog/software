-- AlterEnum
ALTER TYPE "BookingType" ADD VALUE 'ACCOUNT';

-- AlterTable
ALTER TABLE "bookings" ADD COLUMN     "handling_charge" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "oda_charge" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "party_id" INTEGER;

-- AlterTable
ALTER TABLE "parties" ADD COLUMN     "address" TEXT,
ADD COLUMN     "city" TEXT,
ADD COLUMN     "contact_person" TEXT,
ADD COLUMN     "credit_limit" DECIMAL(12,2),
ADD COLUMN     "email" TEXT,
ADD COLUMN     "gst_number" TEXT,
ADD COLUMN     "phone" TEXT,
ADD COLUMN     "state" TEXT;

-- CreateTable
CREATE TABLE "expenses" (
    "id" SERIAL NOT NULL,
    "expense_date" DATE NOT NULL,
    "branch_id" INTEGER,
    "category" TEXT NOT NULL,
    "description" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "created_by_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "expenses_expense_date_idx" ON "expenses"("expense_date");

-- CreateIndex
CREATE INDEX "expenses_branch_id_expense_date_idx" ON "expenses"("branch_id", "expense_date");

-- CreateIndex
CREATE INDEX "bookings_branch_id_booking_date_idx" ON "bookings"("branch_id", "booking_date");

-- CreateIndex
CREATE INDEX "bookings_party_id_booking_date_idx" ON "bookings"("party_id", "booking_date");

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_party_id_fkey" FOREIGN KEY ("party_id") REFERENCES "parties"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

