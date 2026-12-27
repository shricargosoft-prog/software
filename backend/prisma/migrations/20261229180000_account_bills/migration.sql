-- CreateTable
CREATE TABLE "account_bills" (
    "id" SERIAL NOT NULL,
    "number" TEXT NOT NULL,
    "party_id" INTEGER NOT NULL,
    "branch_id" INTEGER,
    "from_date" DATE NOT NULL,
    "to_date" DATE NOT NULL,
    "bill_date" DATE NOT NULL,
    "dockets" INTEGER NOT NULL,
    "total" DECIMAL(14,2) NOT NULL,
    "net" DECIMAL(14,2) NOT NULL,
    "data" JSONB NOT NULL,
    "created_by_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "account_bills_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "account_bills_number_key" ON "account_bills"("number");

-- CreateIndex
CREATE INDEX "account_bills_party_id_from_date_to_date_idx" ON "account_bills"("party_id", "from_date", "to_date");

-- CreateIndex
CREATE INDEX "account_bills_created_at_idx" ON "account_bills"("created_at");

-- AddForeignKey
ALTER TABLE "account_bills" ADD CONSTRAINT "account_bills_party_id_fkey" FOREIGN KEY ("party_id") REFERENCES "parties"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_bills" ADD CONSTRAINT "account_bills_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

