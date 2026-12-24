-- Stock counts whole units and money counts whole rupiah or sen. SQLite keeps a fraction in an INTEGER column, so the tables refuse it here.
CREATE TRIGGER stock_whole_new BEFORE INSERT ON stock WHEN typeof(new.qty)<>'integer' BEGIN SELECT RAISE(ABORT,'WHOLE_UNITS'); END;
CREATE TRIGGER stock_whole_set BEFORE UPDATE OF qty ON stock WHEN typeof(new.qty)<>'integer' BEGIN SELECT RAISE(ABORT,'WHOLE_UNITS'); END;
CREATE TRIGGER movement_whole_new BEFORE INSERT ON movement WHEN typeof(new.qty)<>'integer' BEGIN SELECT RAISE(ABORT,'WHOLE_UNITS'); END;
CREATE TRIGGER movement_whole_set BEFORE UPDATE OF qty ON movement WHEN typeof(new.qty)<>'integer' BEGIN SELECT RAISE(ABORT,'WHOLE_UNITS'); END;
CREATE TRIGGER order_line_whole_new BEFORE INSERT ON order_line WHEN typeof(new.qty)<>'integer' BEGIN SELECT RAISE(ABORT,'WHOLE_UNITS'); END;
CREATE TRIGGER order_line_whole_set BEFORE UPDATE OF qty ON order_line WHEN typeof(new.qty)<>'integer' BEGIN SELECT RAISE(ABORT,'WHOLE_UNITS'); END;
CREATE TRIGGER journal_line_whole_new BEFORE INSERT ON journal_line WHEN typeof(new.amount)<>'integer' BEGIN SELECT RAISE(ABORT,'WHOLE_UNITS'); END;
CREATE TRIGGER journal_line_whole_set BEFORE UPDATE OF amount ON journal_line WHEN typeof(new.amount)<>'integer' BEGIN SELECT RAISE(ABORT,'WHOLE_UNITS'); END;
CREATE TRIGGER tender_whole_new BEFORE INSERT ON tender WHEN typeof(new.amount)<>'integer' BEGIN SELECT RAISE(ABORT,'WHOLE_UNITS'); END;
CREATE TRIGGER tender_whole_set BEFORE UPDATE OF amount ON tender WHEN typeof(new.amount)<>'integer' BEGIN SELECT RAISE(ABORT,'WHOLE_UNITS'); END;
CREATE TRIGGER refund_whole_new BEFORE INSERT ON refund WHEN typeof(new.amount)<>'integer' BEGIN SELECT RAISE(ABORT,'WHOLE_UNITS'); END;
CREATE TRIGGER refund_whole_set BEFORE UPDATE OF amount ON refund WHEN typeof(new.amount)<>'integer' BEGIN SELECT RAISE(ABORT,'WHOLE_UNITS'); END;
CREATE TRIGGER price_whole_new BEFORE INSERT ON price WHEN typeof(new.amount)<>'integer' BEGIN SELECT RAISE(ABORT,'WHOLE_UNITS'); END;
CREATE TRIGGER price_whole_set BEFORE UPDATE OF amount ON price WHEN typeof(new.amount)<>'integer' BEGIN SELECT RAISE(ABORT,'WHOLE_UNITS'); END;
CREATE TRIGGER points_whole_new BEFORE INSERT ON points WHEN typeof(new.delta)<>'integer' BEGIN SELECT RAISE(ABORT,'WHOLE_UNITS'); END;
CREATE TRIGGER points_whole_set BEFORE UPDATE OF delta ON points WHEN typeof(new.delta)<>'integer' BEGIN SELECT RAISE(ABORT,'WHOLE_UNITS'); END;
