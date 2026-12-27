-- Every invoice of a docket (the booking form's "+ Add"); old bookings get their one invoice
ALTER TABLE "bookings" ADD COLUMN "invoices" JSONB NOT NULL DEFAULT '[]';
UPDATE "bookings"
SET "invoices" = jsonb_build_array(jsonb_build_object('number', COALESCE("invoice_number", ''), 'amount', "invoice_amount"))
WHERE "invoice_number" IS NOT NULL OR "invoice_amount" IS NOT NULL;
