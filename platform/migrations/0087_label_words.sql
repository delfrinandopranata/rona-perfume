-- Personal labels that still hold words, by the day they were last changed. The daily tidy finds the old ones here, and each leaves the list once its words are gone.
CREATE INDEX doc_label_words ON doc(entity,updated) WHERE kind='personal' AND json_extract(data,'$.label')<>'-';
