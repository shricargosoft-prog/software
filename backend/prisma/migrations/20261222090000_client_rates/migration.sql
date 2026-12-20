-- Freight rate (₹ per kg) of a client for a destination. Empty city = whole state; empty state + city = all other destinations.
CREATE TABLE "client_rates" (
    "id" SERIAL NOT NULL,
    "party_id" INTEGER NOT NULL,
    "state" TEXT NOT NULL DEFAULT '',
    "city" TEXT NOT NULL DEFAULT '',
    "rate_per_kg" DECIMAL(10,2) NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "client_rates_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "client_rates_party_id_state_city_key" ON "client_rates"("party_id", "state", "city");
ALTER TABLE "client_rates" ADD CONSTRAINT "client_rates_party_id_fkey" FOREIGN KEY ("party_id") REFERENCES "parties"("id") ON DELETE CASCADE ON UPDATE CASCADE;
