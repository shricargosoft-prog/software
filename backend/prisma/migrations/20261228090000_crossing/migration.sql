-- Crossing: parcels handed to a third-party transport for delivery beyond our network
ALTER TYPE "ManifestType" ADD VALUE 'CROSSING';
ALTER TYPE "TrackingStatus" ADD VALUE 'CROSSING';
ALTER TABLE "manifests" ADD COLUMN "partner_name" TEXT, ADD COLUMN "partner_lr" TEXT, ADD COLUMN "partner_city" TEXT, ADD COLUMN "charge" DECIMAL(12,2);
