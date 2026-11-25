-- Partner stores: stores in the same complex (or very close together) that a
-- customer can order from together, paying once, with one courier collecting
-- from both. Set by an admin on the store page.
--
-- One row per pair, stored with the smaller id first, so a link always works
-- both ways (ticking B on A's page also shows A on B's page). The server only
-- links stores within PARTNER_STORE_MAX_METERS of each other (default 500 m).

CREATE TABLE IF NOT EXISTS store_partner_links (
  store_a_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  store_b_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (store_a_id, store_b_id),
  CHECK (store_a_id < store_b_id)
);

CREATE INDEX IF NOT EXISTS idx_store_partner_links_b ON store_partner_links(store_b_id);

-- Only the server (service role) reads and writes this table.
ALTER TABLE store_partner_links ENABLE ROW LEVEL SECURITY;
