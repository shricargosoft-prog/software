-- AlterTable
ALTER TABLE "bookings" ADD COLUMN     "fuel_percent" DECIMAL(5,2) NOT NULL DEFAULT 0,
ADD COLUMN     "rate_per_kg" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "booking_eway_bills" (
    "id" SERIAL NOT NULL,
    "booking_id" INTEGER NOT NULL,
    "eway_bill_number" TEXT NOT NULL,

    CONSTRAINT "booking_eway_bills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "state_rates" (
    "state" TEXT NOT NULL,
    "rate_per_kg" DECIMAL(10,2) NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "state_rates_pkey" PRIMARY KEY ("state")
);

-- CreateIndex
CREATE INDEX "booking_eway_bills_eway_bill_number_idx" ON "booking_eway_bills"("eway_bill_number");

-- CreateIndex
CREATE UNIQUE INDEX "booking_eway_bills_booking_id_eway_bill_number_key" ON "booking_eway_bills"("booking_id", "eway_bill_number");

-- AddForeignKey
ALTER TABLE "booking_eway_bills" ADD CONSTRAINT "booking_eway_bills_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
