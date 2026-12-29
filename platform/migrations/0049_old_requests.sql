-- Closed requests that still hold words, by the day they were closed. The daily tidy finds the old ones here, and each leaves the list once its words are gone.
CREATE INDEX doc_care_words ON doc(entity,updated) WHERE kind='care' AND state='closed' AND json_extract(data,'$.note')<>'-';
