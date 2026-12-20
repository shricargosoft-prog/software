-- GST type chosen for a client (CGST + SGST or IGST); empty = automatic from the destination state
ALTER TABLE "parties" ADD COLUMN "gst_type" "GstType";
