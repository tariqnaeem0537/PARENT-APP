-- schema.sql — Beso local backend, PostgreSQL schema.
--
-- Shaun asked (2026-12-20) for the local backend to save and retrieve
-- information via a real database that he can come back to at any time,
-- with records that are "not changeable". It ran on MySQL for a day;
-- on 2026-12-21 Shaun chose PostgreSQL (via DBngin on his iMac,
-- database "parent-app-db"), so this is the PostgreSQL version of the
-- same schema: same table names, same column names, same privacy rule.
-- PostgreSQL also matches the production plan (Supabase is PostgreSQL).
--
-- PRIVACY RULE (unchanged, non-negotiable): the alerts table has ONLY
-- word, child, time, broad place, tier and group. There is deliberately
-- NO message-text / sender / recipient column, ever. Watch words are
-- confidential (parent sign-in only; there is no child endpoint for
-- them). Safe places are street addresses only on screen; coordinates
-- are background-only and never returned by any places endpoint.
--
-- PERMANENT RECORDS: alerts, arrivals and help requests are
-- append-only history. BEFORE UPDATE / BEFORE DELETE triggers below
-- reject any change to a written alert, arrival or help request.
-- The exceptions are the paths that replace
-- or remove a whole family/child/place (backup restore, the one-time
-- SQLite migration clean-out, deleting a child profile or a safe
-- place): those set the session setting beso.allow_restore = 'on'
-- inside their transaction. Acknowledging an alert does NOT edit the
-- alert — it writes a new row in alert_acknowledgements.
--
-- The server creates all of this itself on startup (CREATE TABLE IF
-- NOT EXISTS, triggers re-created), so this file is for reading,
-- checking, or setting the database up by hand:
--   createdb "parent-app-db"
--   psql -d "parent-app-db" -f schema.sql
-- All timestamps are TIMESTAMPTZ in UTC. Text is UTF-8, so watch
-- words can be typed in any language.

CREATE TABLE IF NOT EXISTS parents (
  id CHAR(36) PRIMARY KEY,
  email VARCHAR(254) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  password_salt VARCHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash CHAR(64) PRIMARY KEY,
  parent_id CHAR(36) NOT NULL REFERENCES parents (id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sessions_parent ON sessions (parent_id);

CREATE TABLE IF NOT EXISTS families (
  id CHAR(36) PRIMARY KEY,
  owner_id CHAR(36) NOT NULL REFERENCES parents (id) ON DELETE CASCADE,
  name VARCHAR(200) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_families_owner ON families (owner_id);

CREATE TABLE IF NOT EXISTS children (
  id CHAR(36) PRIMARY KEY,
  family_id CHAR(36) NOT NULL REFERENCES families (id) ON DELETE CASCADE,
  name VARCHAR(100) NOT NULL,
  age SMALLINT NOT NULL CHECK (age >= 4 AND age <= 17),
  device VARCHAR(50) NOT NULL,
  daily_limit_minutes SMALLINT NOT NULL DEFAULT 180,
  internet_on BOOLEAN NOT NULL DEFAULT TRUE,
  downtime_start VARCHAR(5) NOT NULL DEFAULT '21:00',
  downtime_end VARCHAR(5) NOT NULL DEFAULT '07:00',
  paired BOOLEAN NOT NULL DEFAULT FALSE,
  paired_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_children_family ON children (family_id);

CREATE TABLE IF NOT EXISTS pairing_codes (
  id CHAR(36) PRIMARY KEY,
  family_id CHAR(36) NOT NULL REFERENCES families (id) ON DELETE CASCADE,
  child_id CHAR(36) NOT NULL REFERENCES children (id) ON DELETE CASCADE,
  code_hash CHAR(64) NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  attempts SMALLINT NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','accepted','expired','used')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pairing_child_status
  ON pairing_codes (child_id, status, created_at);
-- Code-only pairing (2026-12-22): the child types just the 6-digit
-- code, so verify looks pending codes up by hash alone.
CREATE INDEX IF NOT EXISTS idx_pairing_code_hash
  ON pairing_codes (code_hash, status);

CREATE TABLE IF NOT EXISTS device_tokens (
  token_hash CHAR(64) PRIMARY KEY,
  child_id CHAR(36) NOT NULL REFERENCES children (id) ON DELETE CASCADE,
  family_id CHAR(36) NOT NULL REFERENCES families (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_device_tokens_child ON device_tokens (child_id);

CREATE TABLE IF NOT EXISTS rules (
  id CHAR(36) PRIMARY KEY,
  child_id CHAR(36) NOT NULL REFERENCES children (id) ON DELETE CASCADE,
  app_token VARCHAR(500) NULL,
  android_package VARCHAR(255) NULL,
  app_name VARCHAR(200) NULL,
  limit_minutes SMALLINT NULL,
  blocked BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_rules_child ON rules (child_id);

-- ALERTS: notification-only by design (see src/lib/privacy.ts).
-- Columns are ONLY: word, child, time, broad place, tier, group.
-- There is deliberately NO message-text / sender / recipient column.
-- Acknowledgement lives in alert_acknowledgements, so an alert row
-- itself never changes after it is written (see triggers below).
CREATE TABLE IF NOT EXISTS alerts (
  id CHAR(36) PRIMARY KEY,
  child_id CHAR(36) NOT NULL REFERENCES children (id) ON DELETE CASCADE,
  word VARCHAR(100) NOT NULL,
  broad_place VARCHAR(100) NOT NULL,
  tier VARCHAR(10) NOT NULL CHECK (tier IN ('red','amber')),
  group_id VARCHAR(50) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_alerts_child ON alerts (child_id, created_at);

-- Who acknowledged which alert, and when. Writing a row here is how
-- an alert becomes "acknowledged" — the alert record is not edited.
CREATE TABLE IF NOT EXISTS alert_acknowledgements (
  id CHAR(36) PRIMARY KEY,
  alert_id CHAR(36) NOT NULL REFERENCES alerts (id) ON DELETE CASCADE,
  parent_id CHAR(36) NOT NULL REFERENCES parents (id) ON DELETE CASCADE,
  acknowledged_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (alert_id, parent_id)
);
CREATE INDEX IF NOT EXISTS idx_ack_parent ON alert_acknowledgements (parent_id);

-- Safe places are street addresses only on screen (Shaun, 2026-12-06).
-- latitude/longitude are looked up in the background when a place is
-- saved, purely so arrival alerts can work; they are never entered,
-- shown or returned for a place, and never in a backup file.
CREATE TABLE IF NOT EXISTS places (
  id CHAR(36) PRIMARY KEY,
  child_id CHAR(36) NOT NULL REFERENCES children (id) ON DELETE CASCADE,
  name VARCHAR(200) NOT NULL,
  address VARCHAR(500) NOT NULL DEFAULT '',
  latitude DOUBLE PRECISION NULL,
  longitude DOUBLE PRECISION NULL,
  radius_metres INTEGER NOT NULL DEFAULT 100
);
CREATE INDEX IF NOT EXISTS idx_places_child ON places (child_id);

CREATE TABLE IF NOT EXISTS locations (
  id CHAR(36) PRIMARY KEY,
  child_id CHAR(36) NOT NULL REFERENCES children (id) ON DELETE CASCADE,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_locations_child ON locations (child_id, recorded_at);

-- Watch words are confidential: parent sign-in only, no child endpoint.
CREATE TABLE IF NOT EXISTS watch_words (
  id CHAR(36) PRIMARY KEY,
  family_id CHAR(36) NOT NULL REFERENCES families (id) ON DELETE CASCADE,
  word VARCHAR(100) NOT NULL,
  group_id VARCHAR(50) NOT NULL,
  tier VARCHAR(10) NOT NULL CHECK (tier IN ('red','amber')),
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_custom BOOLEAN NOT NULL DEFAULT FALSE,
  enabled BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE INDEX IF NOT EXISTS idx_watch_words_family ON watch_words (family_id);

CREATE TABLE IF NOT EXISTS usage_daily (
  id CHAR(36) PRIMARY KEY,
  child_id CHAR(36) NOT NULL REFERENCES children (id) ON DELETE CASCADE,
  date DATE NOT NULL,
  app_name VARCHAR(200) NOT NULL,
  category VARCHAR(100) NOT NULL DEFAULT '',
  minutes_today SMALLINT NOT NULL DEFAULT 0,
  limit_minutes SMALLINT NULL,
  last_used TIMESTAMPTZ NULL,
  UNIQUE (child_id, date, app_name)
);

-- MESSAGES: parent-to-child messages (Shaun, 2026-12-06). Written BY
-- THE PARENT, so they store the parent's text — that is not reading a
-- child's messages. Status sent -> delivered -> read is workflow
-- state, so it is allowed to change; the text itself is the parent's.
CREATE TABLE IF NOT EXISTS messages (
  id CHAR(36) PRIMARY KEY,
  child_id CHAR(36) NOT NULL REFERENCES children (id) ON DELETE CASCADE,
  family_id CHAR(36) NOT NULL REFERENCES families (id) ON DELETE CASCADE,
  text VARCHAR(2000) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'sent'
    CHECK (status IN ('sent','delivered','read')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  delivered_at TIMESTAMPTZ NULL,
  read_at TIMESTAMPTZ NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_child ON messages (child_id, created_at);

-- ARRIVALS: a child arriving at a safe place (Shaun, 2026-12-06).
-- One arrival per child per place per hour. Permanent records —
-- see the triggers below.
CREATE TABLE IF NOT EXISTS arrivals (
  id CHAR(36) PRIMARY KEY,
  child_id CHAR(36) NOT NULL REFERENCES children (id) ON DELETE CASCADE,
  place_id CHAR(36) NOT NULL REFERENCES places (id) ON DELETE CASCADE,
  arrived_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_arrivals_child ON arrivals (child_id, arrived_at);
CREATE INDEX IF NOT EXISTS idx_arrivals_child_place
  ON arrivals (child_id, place_id, arrived_at);

-- HELP REQUESTS: the child tapped "I need help" (Shaun, 2026-12-22).
-- The record is ONLY which child and when — deliberately no message
-- content column, same privacy rule as alerts. Permanent records —
-- see the triggers below. The parent sees these at the top of the
-- Alerts tab; there is no edit/delete endpoint.
CREATE TABLE IF NOT EXISTS help_requests (
  id CHAR(36) PRIMARY KEY,
  child_id CHAR(36) NOT NULL REFERENCES children (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_help_requests_child
  ON help_requests (child_id, created_at);

-- LIMIT ALERTS: a child passed a per-app time limit (Shaun,
-- 2026-12-22). Written today by the child-side TEST tool that
-- simulates app use; later by real usage reporting from the child's
-- phone. One per child/app/day. Permanent records — see triggers.
CREATE TABLE IF NOT EXISTS limit_alerts (
  id CHAR(36) PRIMARY KEY,
  child_id CHAR(36) NOT NULL REFERENCES children (id) ON DELETE CASCADE,
  app_name VARCHAR(200) NOT NULL,
  limit_minutes SMALLINT NOT NULL,
  used_minutes SMALLINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_limit_alerts_child
  ON limit_alerts (child_id, created_at);

-- APP ORDER: the parent's own ordering of the child's app list.
CREATE TABLE IF NOT EXISTS app_order (
  child_id CHAR(36) NOT NULL REFERENCES children (id) ON DELETE CASCADE,
  app_name VARCHAR(200) NOT NULL,
  sort_order INTEGER NOT NULL,
  PRIMARY KEY (child_id, app_name)
);

-- ---------------------------------------------------------------------
-- PERMANENT RECORDS (Shaun, 2026-12-20: records "not changeable").
-- Alerts, arrivals, help requests and limit alerts can never be edited or deleted
-- once written —
-- not by the API, and not by direct SQL either. The only way through
-- is the session setting beso.allow_restore = 'on', which ONLY the
-- code paths that replace/remove a whole family, child or place set,
-- inside their transaction (backup restore, the one-time SQLite
-- migration clean-out, deleting a child profile or a safe place).
-- Note: unlike MySQL, PostgreSQL ON DELETE CASCADE *does* fire these
-- triggers, which is exactly why those removal paths set the bypass
-- explicitly — deleting a whole child profile is the parent removing
-- the child entirely, not editing a record. There is no endpoint
-- that edits or deletes an individual alert/arrival.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION beso_permanent_record() RETURNS trigger AS $$
BEGIN
  IF COALESCE(current_setting('beso.allow_restore', true), 'off') <> 'on' THEN
    RAISE EXCEPTION 'Beso: % records are permanent and cannot be %.',
      CASE TG_TABLE_NAME
        WHEN 'alerts' THEN 'alert'
        WHEN 'help_requests' THEN 'help request'
        WHEN 'limit_alerts' THEN 'limit alert'
        ELSE 'arrival'
      END,
      CASE TG_OP WHEN 'UPDATE' THEN 'changed' ELSE 'deleted' END;
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_alerts_no_update ON alerts;
CREATE TRIGGER trg_alerts_no_update
  BEFORE UPDATE ON alerts
  FOR EACH ROW EXECUTE FUNCTION beso_permanent_record();

DROP TRIGGER IF EXISTS trg_alerts_no_delete ON alerts;
CREATE TRIGGER trg_alerts_no_delete
  BEFORE DELETE ON alerts
  FOR EACH ROW EXECUTE FUNCTION beso_permanent_record();

DROP TRIGGER IF EXISTS trg_arrivals_no_update ON arrivals;
CREATE TRIGGER trg_arrivals_no_update
  BEFORE UPDATE ON arrivals
  FOR EACH ROW EXECUTE FUNCTION beso_permanent_record();

DROP TRIGGER IF EXISTS trg_arrivals_no_delete ON arrivals;
CREATE TRIGGER trg_arrivals_no_delete
  BEFORE DELETE ON arrivals
  FOR EACH ROW EXECUTE FUNCTION beso_permanent_record();

DROP TRIGGER IF EXISTS trg_help_requests_no_update ON help_requests;
CREATE TRIGGER trg_help_requests_no_update
  BEFORE UPDATE ON help_requests
  FOR EACH ROW EXECUTE FUNCTION beso_permanent_record();

DROP TRIGGER IF EXISTS trg_help_requests_no_delete ON help_requests;
CREATE TRIGGER trg_help_requests_no_delete
  BEFORE DELETE ON help_requests
  FOR EACH ROW EXECUTE FUNCTION beso_permanent_record();

DROP TRIGGER IF EXISTS trg_limit_alerts_no_update ON limit_alerts;
CREATE TRIGGER trg_limit_alerts_no_update
  BEFORE UPDATE ON limit_alerts
  FOR EACH ROW EXECUTE FUNCTION beso_permanent_record();

DROP TRIGGER IF EXISTS trg_limit_alerts_no_delete ON limit_alerts;
CREATE TRIGGER trg_limit_alerts_no_delete
  BEFORE DELETE ON limit_alerts
  FOR EACH ROW EXECUTE FUNCTION beso_permanent_record();
