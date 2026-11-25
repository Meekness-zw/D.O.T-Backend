-- Order groups: a customer orders from a store and one of its partner stores
-- (same complex) in one checkout. Each store still gets its own normal order;
-- both orders share a group_id, the customer pays once for the group, and one
-- courier collects from both stores and delivers once.
--
-- The payment is recorded on the group's first order (the full amount the
-- customer paid). The partner order gets a 0.00 payment row pointing at it
-- (metadata.group_payment_id), so its store's earnings and any refund stay
-- per order without counting the money twice.

ALTER TABLE orders ADD COLUMN IF NOT EXISTS group_id UUID;

CREATE INDEX IF NOT EXISTS idx_orders_group_id ON orders(group_id) WHERE group_id IS NOT NULL;
