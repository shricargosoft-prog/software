-- Rows of an imported Excel file that could not be booked yet (details missing or wrong)
CREATE TABLE "booking_imports" (
    "id" SERIAL NOT NULL,
    "branch_id" INTEGER NOT NULL,
    "created_by_id" INTEGER,
    "file_name" TEXT,
    "row_number" INTEGER NOT NULL,
    "docket_number" TEXT,
    "values" JSONB NOT NULL,
    "missing" JSONB NOT NULL,
    "problems" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "booking_imports_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "booking_imports_branch_id_idx" ON "booking_imports"("branch_id");
CREATE INDEX "booking_imports_docket_number_idx" ON "booking_imports"("docket_number");
ALTER TABLE "booking_imports" ADD CONSTRAINT "booking_imports_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
