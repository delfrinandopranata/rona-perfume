-- The payments of one trade quote, for the work list: without this every look reads the trade payments of all years.
CREATE INDEX tender_trade_note ON tender(entity,note) WHERE substr(note,1,6)='trade:';
