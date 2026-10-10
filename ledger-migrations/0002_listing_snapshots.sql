-- Ecosystem monitor history (written by the desk's 3-hourly cron; read by chain.unykorn.ai for growth figures).
CREATE TABLE IF NOT EXISTS listing_snapshots (at TEXT PRIMARY KEY, data TEXT NOT NULL);
