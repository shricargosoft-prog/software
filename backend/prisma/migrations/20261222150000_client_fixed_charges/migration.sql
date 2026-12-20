-- Fixed fuel and docket charge of a client, the same for every destination (Account Booking); empty = not fixed
ALTER TABLE "parties" ADD COLUMN "fuel_percent" DECIMAL(5,2), ADD COLUMN "fuel_amount" DECIMAL(10,2), ADD COLUMN "docket_charge" DECIMAL(10,2);
