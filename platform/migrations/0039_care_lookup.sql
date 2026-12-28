-- The requests of one order and of one customer are shown on their pages, so they are found without reading every request.
CREATE INDEX doc_care_order ON doc(entity,json_extract(data,'$.order')) WHERE kind='care';
CREATE INDEX doc_care_customer ON doc(entity,json_extract(data,'$.customer')) WHERE kind='care';
