-- What a till paid back is asked for by its shift, on the closing slip and in the day report.
CREATE INDEX refund_shift ON refund(shift) WHERE shift IS NOT NULL;
