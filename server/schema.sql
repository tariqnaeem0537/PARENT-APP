-- schema.sql — Beso local backend, MySQL / MariaDB schema.
--
-- Shaun asked (2026-12-20) for the local backend to save and retrieve
-- information via a real database that he can come back to at any time,
-- with records that are "not changeable", on open-source MySQL.
-- This schema is the MySQL version of the old SQLite schema (db.js):
-- same table names, same column names, same privacy rule.
--
-- PRIVACY RULE (unchanged, non-negotiable): the alerts table has ONLY
-- word, child, time, broad place, tier and group. There is deliberately
-- NO message-text / sender / recipient column, ever. Watch words are
-- confidential (parent sign-in only; there is no child endpoint for
-- them). Safe places are street addresses only on screen; coordinates
-- are background-only and never returned by any places endpoint.
--
-- PERMANENT RECORDS: alerts and arrivals are append-only history.
-- BEFORE UPDATE / BEFORE DELETE triggers below reject any change to a
-- written alert or arrival. The single exception is a backup restore,
-- which sets the session variable @beso_allow_restore = 1 on its own
-- connection, inside a transaction, while it replaces the family's
-- contents with the backup file. Acknowledging an alert does NOT edit
-- the alert — it writes a new row in alert_acknowledgements.
--
-- The server creates all of this itself on startup (CREATE TABLE IF
-- NOT EXISTS, triggers re-created), so this file is for reading,
-- checking, or setting the database up by hand:
--   mysql -u root -p -e "CREATE DATABASE beso CHARACTER SET utf8mb4
--     COLLATE utf8mb4_unicode_ci;"
--   mysql -u root -p beso < schema.sql
-- Requires MySQL 8.0.16+ or MariaDB 10.2+ (CHECK constraints are
-- enforced from those versions). All timestamps are UTC.

CREATE TABLE IF NOT EXISTS parents (
  id CHAR(36) NOT NULL,
  email VARCHAR(254) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  password_salt VARCHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
  PRIMARY KEY (id),
  UNIQUE KEY uq_parents_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash CHAR(64) NOT NULL,
  parent_id CHAR(36) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
  PRIMARY KEY (token_hash),
  KEY idx_sessions_parent (parent_id),
  CONSTRAINT fk_sessions_parent FOREIGN KEY (parent_id)
    REFERENCES parents (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS families (
  id CHAR(36) NOT NULL,
  owner_id CHAR(36) NOT NULL,
  name VARCHAR(200) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
  PRIMARY KEY (id),
  KEY idx_families_owner (owner_id),
  CONSTRAINT fk_families_owner FOREIGN KEY (owner_id)
    REFERENCES parents (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS children (
  id CHAR(36) NOT NULL,
  family_id CHAR(36) NOT NULL,
  name VARCHAR(100) NOT NULL,
  age TINYINT UNSIGNED NOT NULL,
  device VARCHAR(50) NOT NULL,
  daily_limit_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 180,
  internet_on TINYINT(1) NOT NULL DEFAULT 1,
  downtime_start VARCHAR(5) NOT NULL DEFAULT '21:00',
  downtime_end VARCHAR(5) NOT NULL DEFAULT '07:00',
  paired TINYINT(1) NOT NULL DEFAULT 0,
  paired_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
  PRIMARY KEY (id),
  KEY idx_children_family (family_id),
  CONSTRAINT fk_children_family FOREIGN KEY (family_id)
    REFERENCES families (id) ON DELETE CASCADE,
  CONSTRAINT chk_children_age CHECK (age >= 4 AND age <= 17)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS pairing_codes (
  id CHAR(36) NOT NULL,
  family_id CHAR(36) NOT NULL,
  child_id CHAR(36) NOT NULL,
  code_hash CHAR(64) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  created_at DATETIME(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
  PRIMARY KEY (id),
  KEY idx_pairing_child_status (child_id, status, created_at),
  CONSTRAINT fk_pairing_family FOREIGN KEY (family_id)
    REFERENCES families (id) ON DELETE CASCADE,
  CONSTRAINT fk_pairing_child FOREIGN KEY (child_id)
    REFERENCES children (id) ON DELETE CASCADE,
  CONSTRAINT chk_pairing_status CHECK (status IN ('pending','accepted','expired','used'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS device_tokens (
  token_hash CHAR(64) NOT NULL,
  child_id CHAR(36) NOT NULL,
  family_id CHAR(36) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
  PRIMARY KEY (token_hash),
  KEY idx_device_tokens_child (child_id),
  CONSTRAINT fk_device_tokens_child FOREIGN KEY (child_id)
    REFERENCES children (id) ON DELETE CASCADE,
  CONSTRAINT fk_device_tokens_family FOREIGN KEY (family_id)
    REFERENCES families (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS rules (
  id CHAR(36) NOT NULL,
  child_id CHAR(36) NOT NULL,
  app_token VARCHAR(500) NULL,
  android_package VARCHAR(255) NULL,
  app_name VARCHAR(200) NULL,
  limit_minutes SMALLINT UNSIGNED NULL,
  blocked TINYINT(1) NOT NULL DEFAULT 0,
  updated_at DATETIME(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
  PRIMARY KEY (id),
  KEY idx_rules_child (child_id),
  CONSTRAINT fk_rules_child FOREIGN KEY (child_id)
    REFERENCES children (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ALERTS: notification-only by design (see src/lib/privacy.ts).
-- Columns are ONLY: word, child, time, broad place, tier, group.
-- There is deliberately NO message-text / sender / recipient column.
-- Acknowledgement lives in alert_acknowledgements, so an alert row
-- itself never changes after it is written (see triggers below).
CREATE TABLE IF NOT EXISTS alerts (
  id CHAR(36) NOT NULL,
  child_id CHAR(36) NOT NULL,
  word VARCHAR(100) NOT NULL,
  broad_place VARCHAR(100) NOT NULL,
  tier VARCHAR(10) NOT NULL,
  group_id VARCHAR(50) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
  PRIMARY KEY (id),
  KEY idx_alerts_child (child_id, created_at),
  CONSTRAINT fk_alerts_child FOREIGN KEY (child_id)
    REFERENCES children (id) ON DELETE CASCADE,
  CONSTRAINT chk_alerts_tier CHECK (tier IN ('red','amber'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Who acknowledged which alert, and when. Writing a row here is how
-- an alert becomes "acknowledged" — the alert record is not edited.
CREATE TABLE IF NOT EXISTS alert_acknowledgements (
  id CHAR(36) NOT NULL,
  alert_id CHAR(36) NOT NULL,
  parent_id CHAR(36) NOT NULL,
  acknowledged_at DATETIME(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
  PRIMARY KEY (id),
  UNIQUE KEY uq_ack_alert_parent (alert_id, parent_id),
  KEY idx_ack_parent (parent_id),
  CONSTRAINT fk_ack_alert FOREIGN KEY (alert_id)
    REFERENCES alerts (id) ON DELETE CASCADE,
  CONSTRAINT fk_ack_parent FOREIGN KEY (parent_id)
    REFERENCES parents (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Safe places are street addresses only on screen (Shaun, 2026-12-06).
-- latitude/longitude are looked up in the background when a place is
-- saved, purely so arrival alerts can work; they are never entered,
-- shown or returned for a place, and never in a backup file.
CREATE TABLE IF NOT EXISTS places (
  id CHAR(36) NOT NULL,
  child_id CHAR(36) NOT NULL,
  name VARCHAR(200) NOT NULL,
  address VARCHAR(500) NOT NULL DEFAULT '',
  latitude DOUBLE NULL,
  longitude DOUBLE NULL,
  radius_metres INT UNSIGNED NOT NULL DEFAULT 100,
  PRIMARY KEY (id),
  KEY idx_places_child (child_id),
  CONSTRAINT fk_places_child FOREIGN KEY (child_id)
    REFERENCES children (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS locations (
  id CHAR(36) NOT NULL,
  child_id CHAR(36) NOT NULL,
  latitude DOUBLE NOT NULL,
  longitude DOUBLE NOT NULL,
  recorded_at DATETIME(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
  PRIMARY KEY (id),
  KEY idx_locations_child (child_id, recorded_at),
  CONSTRAINT fk_locations_child FOREIGN KEY (child_id)
    REFERENCES children (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Watch words are confidential: parent sign-in only, no child endpoint.
-- utf8mb4 so parents can type watch words in any language.
CREATE TABLE IF NOT EXISTS watch_words (
  id CHAR(36) NOT NULL,
  family_id CHAR(36) NOT NULL,
  word VARCHAR(100) NOT NULL,
  group_id VARCHAR(50) NOT NULL,
  tier VARCHAR(10) NOT NULL,
  is_default TINYINT(1) NOT NULL DEFAULT 0,
  is_custom TINYINT(1) NOT NULL DEFAULT 0,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  KEY idx_watch_words_family (family_id),
  CONSTRAINT fk_watch_words_family FOREIGN KEY (family_id)
    REFERENCES families (id) ON DELETE CASCADE,
  CONSTRAINT chk_watch_words_tier CHECK (tier IN ('red','amber'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS usage_daily (
  id CHAR(36) NOT NULL,
  child_id CHAR(36) NOT NULL,
  date DATE NOT NULL,
  app_name VARCHAR(200) NOT NULL,
  category VARCHAR(100) NOT NULL DEFAULT '',
  minutes_today SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  limit_minutes SMALLINT UNSIGNED NULL,
  last_used DATETIME(3) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_usage_child_date_app (child_id, date, app_name),
  CONSTRAINT fk_usage_child FOREIGN KEY (child_id)
    REFERENCES children (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- MESSAGES: parent-to-child messages (Shaun, 2026-12-06). Written BY
-- THE PARENT, so they store the parent's text — that is not reading a
-- child's messages. Status sent -> delivered -> read is workflow
-- state, so it is allowed to change; the text itself is the parent's.
CREATE TABLE IF NOT EXISTS messages (
  id CHAR(36) NOT NULL,
  child_id CHAR(36) NOT NULL,
  family_id CHAR(36) NOT NULL,
  text VARCHAR(2000) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'sent',
  created_at DATETIME(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
  delivered_at DATETIME(3) NULL,
  read_at DATETIME(3) NULL,
  PRIMARY KEY (id),
  KEY idx_messages_child (child_id, created_at),
  CONSTRAINT fk_messages_child FOREIGN KEY (child_id)
    REFERENCES children (id) ON DELETE CASCADE,
  CONSTRAINT fk_messages_family FOREIGN KEY (family_id)
    REFERENCES families (id) ON DELETE CASCADE,
  CONSTRAINT chk_messages_status CHECK (status IN ('sent','delivered','read'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ARRIVALS: a child arriving at a safe place (Shaun, 2026-12-06).
-- One arrival per child per place per hour. Permanent records —
-- see the triggers below.
CREATE TABLE IF NOT EXISTS arrivals (
  id CHAR(36) NOT NULL,
  child_id CHAR(36) NOT NULL,
  place_id CHAR(36) NOT NULL,
  arrived_at DATETIME(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
  PRIMARY KEY (id),
  KEY idx_arrivals_child (child_id, arrived_at),
  KEY idx_arrivals_child_place (child_id, place_id, arrived_at),
  CONSTRAINT fk_arrivals_child FOREIGN KEY (child_id)
    REFERENCES children (id) ON DELETE CASCADE,
  CONSTRAINT fk_arrivals_place FOREIGN KEY (place_id)
    REFERENCES places (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- APP ORDER: the parent's own ordering of the child's app list.
CREATE TABLE IF NOT EXISTS app_order (
  child_id CHAR(36) NOT NULL,
  app_name VARCHAR(200) NOT NULL,
  sort_order INT NOT NULL,
  PRIMARY KEY (child_id, app_name),
  CONSTRAINT fk_app_order_child FOREIGN KEY (child_id)
    REFERENCES children (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- PERMANENT RECORDS (Shaun, 2026-12-20: records "not changeable").
-- Alerts and arrivals can never be edited or deleted once written.
-- The only way through is @beso_allow_restore = 1 on the connection,
-- which ONLY the backup-restore code sets, inside its transaction,
-- while it replaces the family with the backup file's contents.
-- (Note: MySQL foreign-key ON DELETE CASCADE does not fire triggers,
-- so deleting a whole child still removes that child's history with
-- the profile — that is the parent removing the child entirely, not
-- editing a record. There is no endpoint that edits an alert/arrival.)
-- ---------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_alerts_no_update;
DROP TRIGGER IF EXISTS trg_alerts_no_delete;
DROP TRIGGER IF EXISTS trg_arrivals_no_update;
DROP TRIGGER IF EXISTS trg_arrivals_no_delete;

DELIMITER //
CREATE TRIGGER trg_alerts_no_update
BEFORE UPDATE ON alerts FOR EACH ROW
BEGIN
  IF COALESCE(@beso_allow_restore, 0) <> 1 THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Beso: alert records are permanent and cannot be changed.';
  END IF;
END//
CREATE TRIGGER trg_alerts_no_delete
BEFORE DELETE ON alerts FOR EACH ROW
BEGIN
  IF COALESCE(@beso_allow_restore, 0) <> 1 THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Beso: alert records are permanent and cannot be deleted.';
  END IF;
END//
CREATE TRIGGER trg_arrivals_no_update
BEFORE UPDATE ON arrivals FOR EACH ROW
BEGIN
  IF COALESCE(@beso_allow_restore, 0) <> 1 THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Beso: arrival records are permanent and cannot be changed.';
  END IF;
END//
CREATE TRIGGER trg_arrivals_no_delete
BEFORE DELETE ON arrivals FOR EACH ROW
BEGIN
  IF COALESCE(@beso_allow_restore, 0) <> 1 THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Beso: arrival records are permanent and cannot be deleted.';
  END IF;
END//
DELIMITER ;
