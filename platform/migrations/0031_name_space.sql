-- A tab, a line break or a fixed space inside a name separates words too. The same replacements stand in `cleanName` (server/office.ts), and a test compares them.
DROP TRIGGER name_word_new;
DROP TRIGGER name_word_change;
CREATE TRIGGER name_word_add AFTER INSERT ON customer WHEN NEW.name<>'' BEGIN
 INSERT INTO name_word(entity,word,customer) SELECT DISTINCT NEW.entity,value,NEW.id FROM json_each('['||replace(json_quote(replace(replace(replace(replace(replace(replace(lower(NEW.name),char(9),' '),char(10),' '),char(13),' '),char(160),' '),char(8239),' '),char(12288),' ')),' ','","')||']') WHERE value<>'';
END;
CREATE TRIGGER name_word_edit AFTER UPDATE OF name ON customer WHEN NEW.name<>OLD.name BEGIN
 UPDATE OR REPLACE name_word SET word='' WHERE entity=OLD.entity AND customer=OLD.id AND word IN (SELECT value FROM json_each('['||replace(json_quote(replace(replace(replace(replace(replace(replace(lower(OLD.name),char(9),' '),char(10),' '),char(13),' '),char(160),' '),char(8239),' '),char(12288),' ')),' ','","')||']'));
 INSERT INTO name_word(entity,word,customer) SELECT DISTINCT NEW.entity,value,NEW.id FROM json_each('['||replace(json_quote(replace(replace(replace(replace(replace(replace(lower(NEW.name),char(9),' '),char(10),' '),char(13),' '),char(160),' '),char(8239),' '),char(12288),' ')),' ','","')||']') WHERE value<>'';
END;
UPDATE OR REPLACE name_word SET word='' WHERE customer IN (SELECT id FROM customer c WHERE replace(replace(replace(replace(replace(replace(lower(c.name),char(9),' '),char(10),' '),char(13),' '),char(160),' '),char(8239),' '),char(12288),' ')<>lower(c.name));
INSERT INTO name_word(entity,word,customer) SELECT DISTINCT c.entity,w.value,c.id FROM customer c,json_each('['||replace(json_quote(replace(replace(replace(replace(replace(replace(lower(c.name),char(9),' '),char(10),' '),char(13),' '),char(160),' '),char(8239),' '),char(12288),' ')),' ','","')||']') w WHERE w.value<>'' AND replace(replace(replace(replace(replace(replace(lower(c.name),char(9),' '),char(10),' '),char(13),' '),char(160),' '),char(8239),' '),char(12288),' ')<>lower(c.name);
