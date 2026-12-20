-- CreateEnum
CREATE TYPE "ManifestType" AS ENUM ('OUTWARD', 'DRS');

-- AlterTable
ALTER TABLE "bookings" ADD COLUMN     "current_branch_id" INTEGER;

-- CreateTable
CREATE TABLE "manifests" (
    "id" SERIAL NOT NULL,
    "type" "ManifestType" NOT NULL,
    "branch_id" INTEGER NOT NULL,
    "to_branch_id" INTEGER,
    "person_name" TEXT,
    "phone" TEXT,
    "vehicle_number" TEXT,
    "created_by_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "manifests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "manifest_items" (
    "id" SERIAL NOT NULL,
    "manifest_id" INTEGER NOT NULL,
    "booking_id" INTEGER NOT NULL,
    "received_at" TIMESTAMP(3),
    "received_branch_id" INTEGER,

    CONSTRAINT "manifest_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pods" (
    "booking_id" INTEGER NOT NULL,
    "image" BYTEA NOT NULL,
    "received_by" TEXT,
    "created_by_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pods_pkey" PRIMARY KEY ("booking_id")
);

-- CreateIndex
CREATE INDEX "manifests_branch_id_type_idx" ON "manifests"("branch_id", "type");

-- CreateIndex
CREATE INDEX "manifests_to_branch_id_idx" ON "manifests"("to_branch_id");

-- CreateIndex
CREATE INDEX "manifest_items_booking_id_idx" ON "manifest_items"("booking_id");

-- CreateIndex
CREATE INDEX "manifest_items_received_branch_id_idx" ON "manifest_items"("received_branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "manifest_items_manifest_id_booking_id_key" ON "manifest_items"("manifest_id", "booking_id");

-- CreateIndex
CREATE INDEX "bookings_current_branch_id_current_status_idx" ON "bookings"("current_branch_id", "current_status");

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_current_branch_id_fkey" FOREIGN KEY ("current_branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manifests" ADD CONSTRAINT "manifests_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manifests" ADD CONSTRAINT "manifests_to_branch_id_fkey" FOREIGN KEY ("to_branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manifest_items" ADD CONSTRAINT "manifest_items_manifest_id_fkey" FOREIGN KEY ("manifest_id") REFERENCES "manifests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manifest_items" ADD CONSTRAINT "manifest_items_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pods" ADD CONSTRAINT "pods_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

