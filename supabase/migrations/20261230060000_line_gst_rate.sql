-- An order line may have its own GST rate, such as 5% for books next to 18% for castings.
-- Empty means the rate of the order, so nothing changes for the orders we have.
alter table po_lines add column gst_rate_bps integer check (gst_rate_bps between 0 and 10000);
