-- Credit notes carry GST on top of the amount (same type and rate as the docket, else as the client's bookings)
ALTER TABLE "credit_notes" ADD COLUMN "gst_type" "GstType";
ALTER TABLE "credit_notes" ADD COLUMN "gst_rate" DECIMAL(5,2) NOT NULL DEFAULT 0;
ALTER TABLE "credit_notes" ADD COLUMN "cgst_amount" DECIMAL(12,2) NOT NULL DEFAULT 0;
ALTER TABLE "credit_notes" ADD COLUMN "sgst_amount" DECIMAL(12,2) NOT NULL DEFAULT 0;
ALTER TABLE "credit_notes" ADD COLUMN "igst_amount" DECIMAL(12,2) NOT NULL DEFAULT 0;
ALTER TABLE "credit_notes" ADD COLUMN "gst_amount" DECIMAL(12,2) NOT NULL DEFAULT 0;
ALTER TABLE "credit_notes" ADD COLUMN "total_amount" DECIMAL(12,2) NOT NULL DEFAULT 0;
UPDATE "credit_notes" SET "total_amount" = "amount";
