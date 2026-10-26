-- Product-lane mirror (spec 102/103): registry items, agreement records and lane events. Written by the desk Worker.
-- Only ids, hashes, block numbers and transaction hashes: nothing personal. Apply with `wrangler d1 migrations apply unykorn-ledger` at deploy.
CREATE TABLE lane_items (item TEXT PRIMARY KEY, lane TEXT NOT NULL, kind INTEGER NOT NULL, owner TEXT NOT NULL, content_hash TEXT NOT NULL, metadata_hash TEXT NOT NULL, parent TEXT, block INTEGER NOT NULL, tx TEXT NOT NULL, active INTEGER NOT NULL, at TEXT NOT NULL);
CREATE TABLE agreements (item TEXT PRIMARY KEY, template TEXT NOT NULL, status TEXT NOT NULL, parties INTEGER NOT NULL, consents INTEGER NOT NULL, jurisdiction TEXT NOT NULL, block INTEGER NOT NULL, tx TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE lane_events (id INTEGER PRIMARY KEY AUTOINCREMENT, item TEXT NOT NULL, kind TEXT NOT NULL, detail TEXT NOT NULL, block INTEGER NOT NULL, tx TEXT NOT NULL, at TEXT NOT NULL);
CREATE INDEX lane_items_lane ON lane_items(lane, block);
