-- The store that gave a sample away. Samples from before are filled in from the stock move that took the vial out, where that move is still here. The column stays empty where it is not.
ALTER TABLE sample_event ADD COLUMN location TEXT;
UPDATE sample_event SET location=(SELECT m.from_loc FROM movement m INDEXED BY movement_ref WHERE m.entity=sample_event.entity AND m.ref=sample_event.ref AND m.lot=sample_event.lot AND m.reason='giveaway' LIMIT 1);
