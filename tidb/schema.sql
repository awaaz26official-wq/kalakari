-- KALAKARI TiDB / MySQL-compatible schema
-- Run once in TiDB Cloud SQL Editor, or automatically via `node --env-file=.env.local scripts/setup-tidb.mjs`

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(36) PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  full_name VARCHAR(255) NOT NULL DEFAULT '',
  role ENUM('admin', 'focal', 'scanner') NOT NULL DEFAULT 'scanner',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS events (
  id VARCHAR(36) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  event_date DATE NOT NULL,
  venue VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS event_staff (
  id VARCHAR(36) PRIMARY KEY,
  event_id VARCHAR(36) NOT NULL,
  staff_email VARCHAR(255) NOT NULL,
  role ENUM('admin', 'focal', 'scanner') NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_event_staff_event
    FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tickets (
  id VARCHAR(36) PRIMARY KEY,
  code VARCHAR(64) NOT NULL UNIQUE,
  event_id VARCHAR(36) NOT NULL,
  guest_name VARCHAR(255) NOT NULL,
  contact VARCHAR(255) NOT NULL DEFAULT '',
  cnic VARCHAR(20) NOT NULL DEFAULT '',
  persons INT NOT NULL DEFAULT 1,
  status ENUM('pending', 'approved', 'used', 'rejected') NOT NULL DEFAULT 'pending',
  used_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_tickets_event
    FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE
);
