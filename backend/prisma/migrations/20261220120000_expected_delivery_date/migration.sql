-- Expected delivery date (EDD), set when a booking is saved. Older bookings stay empty: the MIS report works it out.
ALTER TABLE "bookings" ADD COLUMN "expected_delivery_date" DATE;
