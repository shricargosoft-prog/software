-- Column format of an import file (field -> Excel column letter), per client; party_id null = the general one
CREATE TABLE "import_formats" (
    "id" SERIAL NOT NULL,
    "party_id" INTEGER,
    "columns" JSONB NOT NULL,
    "start_row" INTEGER NOT NULL DEFAULT 2,
    "updated_by_id" INTEGER,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "import_formats_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "import_formats_party_id_idx" ON "import_formats"("party_id");
ALTER TABLE "import_formats" ADD CONSTRAINT "import_formats_party_id_fkey" FOREIGN KEY ("party_id") REFERENCES "parties"("id") ON DELETE CASCADE ON UPDATE CASCADE;
