-- Public ledger mirror: only what proof.unykorn.org and chain.unykorn.ai may show. No users, sessions or messages.
CREATE TABLE anchors (stream TEXT NOT NULL, seq INTEGER NOT NULL, root TEXT NOT NULL, prev_root TEXT NOT NULL, count INTEGER NOT NULL, first_ref INTEGER NOT NULL, last_ref INTEGER NOT NULL, tx TEXT NOT NULL, block INTEGER NOT NULL, chain_id INTEGER NOT NULL, contract TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (stream, seq));
CREATE TABLE anchor_leaves (leaf TEXT PRIMARY KEY, stream TEXT NOT NULL, seq INTEGER NOT NULL, ref_type TEXT NOT NULL, ref_id TEXT NOT NULL, idx INTEGER NOT NULL);
CREATE INDEX anchor_leaves_ref ON anchor_leaves(ref_type, ref_id);
CREATE TABLE checkpoints (id INTEGER PRIMARY KEY AUTOINCREMENT, block INTEGER NOT NULL, block_hash TEXT NOT NULL, digest TEXT NOT NULL UNIQUE, summary TEXT NOT NULL, base_tx TEXT NOT NULL UNIQUE, base_block INTEGER NOT NULL, at TEXT NOT NULL);
CREATE TABLE kv (k TEXT PRIMARY KEY, v TEXT NOT NULL, at TEXT NOT NULL);
