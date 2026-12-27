-- More email IDs of a client (MIS report goes to all of them)
ALTER TABLE "parties" ADD COLUMN "extra_emails" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
