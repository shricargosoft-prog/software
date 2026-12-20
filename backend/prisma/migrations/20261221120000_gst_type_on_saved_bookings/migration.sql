-- Clients with a GST type already ticked: their saved account bookings get the same GST type, so their bills show it.
-- Only the GST split changes; freight and other charges stay. (Same rule as applyClientGst in parties.routes.js.)
UPDATE "bookings" b SET
  "gst_type" = p."gst_type",
  "cgst_amount" = CASE WHEN p."gst_type" = 'CGST_SGST' THEN ROUND(b."total_charge" * b."gst_rate" / 200, 2) ELSE 0 END,
  "sgst_amount" = CASE WHEN p."gst_type" = 'CGST_SGST' THEN ROUND(b."total_charge" * b."gst_rate" / 200, 2) ELSE 0 END,
  "igst_amount" = CASE WHEN p."gst_type" = 'IGST' THEN ROUND(b."total_charge" * b."gst_rate" / 100, 2) ELSE 0 END,
  "gst_amount" = CASE WHEN p."gst_type" = 'IGST' THEN ROUND(b."total_charge" * b."gst_rate" / 100, 2) ELSE 2 * ROUND(b."total_charge" * b."gst_rate" / 200, 2) END,
  "grand_total" = b."total_charge" + CASE WHEN p."gst_type" = 'IGST' THEN ROUND(b."total_charge" * b."gst_rate" / 100, 2) ELSE 2 * ROUND(b."total_charge" * b."gst_rate" / 200, 2) END,
  "updated_at" = CURRENT_TIMESTAMP
FROM "parties" p
WHERE p."id" = b."party_id" AND b."booking_type" = 'ACCOUNT' AND p."gst_type" IS NOT NULL AND b."gst_type" <> p."gst_type";
