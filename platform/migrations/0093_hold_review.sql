-- Sales holds by the day somebody looks at them again, so the work list finds those that are due without reading every switch.
CREATE INDEX switch_review ON launch_switch(entity,review_at) WHERE state='held' AND review_at IS NOT NULL;
