-- AlterTable
ALTER TABLE "account_bills" ADD COLUMN     "delete_reason" TEXT,
ADD COLUMN     "delete_rejected_at" TIMESTAMP(3),
ADD COLUMN     "delete_requested_at" TIMESTAMP(3),
ADD COLUMN     "delete_requested_by_id" INTEGER;

-- CreateIndex
CREATE INDEX "account_bills_delete_requested_at_idx" ON "account_bills"("delete_requested_at");

-- AddForeignKey
ALTER TABLE "account_bills" ADD CONSTRAINT "account_bills_delete_requested_by_id_fkey" FOREIGN KEY ("delete_requested_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

