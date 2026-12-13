-- CreateEnum
CREATE TYPE "BookingType" AS ENUM ('CASH');

-- CreateEnum
CREATE TYPE "GstType" AS ENUM ('CGST_SGST', 'IGST');

-- CreateTable
CREATE TABLE "settings" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "settings_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "bookings" (
    "id" SERIAL NOT NULL,
    "booking_type" "BookingType" NOT NULL DEFAULT 'CASH',
    "docket_number" TEXT NOT NULL,
    "booking_date" DATE NOT NULL,
    "origin_state" TEXT NOT NULL,
    "dest_state" TEXT NOT NULL,
    "dest_city" TEXT NOT NULL,
    "sender_name" TEXT NOT NULL,
    "receiver_name" TEXT NOT NULL,
    "invoice_number" TEXT,
    "invoice_amount" DECIMAL(12,2),
    "total_boxes" INTEGER NOT NULL,
    "actual_weight" DECIMAL(10,2) NOT NULL,
    "volumetric_weight" DECIMAL(10,2) NOT NULL,
    "chargeable_weight" DECIMAL(10,2) NOT NULL,
    "freight_charge" DECIMAL(12,2) NOT NULL,
    "fuel_charge" DECIMAL(12,2) NOT NULL,
    "docket_charge" DECIMAL(12,2) NOT NULL,
    "total_charge" DECIMAL(12,2) NOT NULL,
    "to_pay" BOOLEAN NOT NULL DEFAULT false,
    "gst_type" "GstType" NOT NULL,
    "gst_rate" DECIMAL(5,2) NOT NULL,
    "cgst_amount" DECIMAL(12,2) NOT NULL,
    "sgst_amount" DECIMAL(12,2) NOT NULL,
    "igst_amount" DECIMAL(12,2) NOT NULL,
    "gst_amount" DECIMAL(12,2) NOT NULL,
    "grand_total" DECIMAL(12,2) NOT NULL,
    "vol_divisor" INTEGER NOT NULL,
    "vol_multiplier" DECIMAL(8,3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bookings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "booking_dimensions" (
    "id" SERIAL NOT NULL,
    "booking_id" INTEGER NOT NULL,
    "length_cm" DECIMAL(8,2) NOT NULL,
    "width_cm" DECIMAL(8,2) NOT NULL,
    "height_cm" DECIMAL(8,2) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "volumetric_weight" DECIMAL(10,2) NOT NULL,

    CONSTRAINT "booking_dimensions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "bookings_docket_number_key" ON "bookings"("docket_number");

-- CreateIndex
CREATE INDEX "bookings_booking_date_idx" ON "bookings"("booking_date");

-- CreateIndex
CREATE INDEX "booking_dimensions_booking_id_idx" ON "booking_dimensions"("booking_id");

-- AddForeignKey
ALTER TABLE "booking_dimensions" ADD CONSTRAINT "booking_dimensions_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
