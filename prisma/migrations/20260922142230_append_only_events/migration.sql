-- Append-only audit journal: mirrors §3/§4 of the design doc ("request_events
-- ... A trigger raises on UPDATE and DELETE"). Once a journal row is written
-- it can never be edited or removed — the only way the audit trail can be
-- wrong is if it was wrong on arrival.

CREATE OR REPLACE FUNCTION prevent_request_events_mutation()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'request_events is append-only: % is not allowed', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER request_events_no_update
  BEFORE UPDATE ON request_events
  FOR EACH ROW EXECUTE FUNCTION prevent_request_events_mutation();

CREATE TRIGGER request_events_no_delete
  BEFORE DELETE ON request_events
  FOR EACH ROW EXECUTE FUNCTION prevent_request_events_mutation();
