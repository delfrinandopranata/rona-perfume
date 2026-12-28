-- Reads that grew with every record ever kept. Each index is written seldom: on a return, a payout, a bank line, an import, a gift parcel or a message that got stuck.
CREATE INDEX rma_order ON rma(order_id);
CREATE INDEX trade_parcel_address ON trade_parcel(purge_at) WHERE recipient_enc IS NOT NULL;
CREATE INDEX outbox_look ON outbox(entity,at) WHERE state IN ('unknown','blocked','dead','manual') AND receipt<>'superseded';
CREATE INDEX bank_day ON bank_entry(entity,day);
CREATE INDEX statement_day ON statement(entity,day);
CREATE INDEX import_recent ON import_batch(entity,at);
