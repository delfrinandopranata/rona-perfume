-- Every word of a customer's name, so a search looks names up instead of reading every customer. Triggers keep it, so a name that is changed or erased leaves here in the same step.
-- Old words are blanked rather than removed, which leaves one empty line for that customer. No search asks for an empty word.
CREATE TABLE name_word(entity TEXT NOT NULL, word TEXT NOT NULL, customer TEXT NOT NULL, PRIMARY KEY(entity,word,customer)) WITHOUT ROWID;
CREATE TRIGGER name_word_new AFTER INSERT ON customer WHEN NEW.name<>'' BEGIN
 INSERT INTO name_word(entity,word,customer) SELECT DISTINCT NEW.entity,value,NEW.id FROM json_each('['||replace(json_quote(lower(NEW.name)),' ','","')||']') WHERE value<>'';
END;
CREATE TRIGGER name_word_change AFTER UPDATE OF name ON customer WHEN NEW.name<>OLD.name BEGIN
 UPDATE OR REPLACE name_word SET word='' WHERE entity=OLD.entity AND customer=OLD.id AND word IN (SELECT value FROM json_each('['||replace(json_quote(lower(OLD.name)),' ','","')||']'));
 INSERT INTO name_word(entity,word,customer) SELECT DISTINCT NEW.entity,value,NEW.id FROM json_each('['||replace(json_quote(lower(NEW.name)),' ','","')||']') WHERE value<>'';
END;
INSERT INTO name_word(entity,word,customer) SELECT DISTINCT c.entity,w.value,c.id FROM customer c,json_each('['||replace(json_quote(lower(c.name)),' ','","')||']') w WHERE w.value<>'';
