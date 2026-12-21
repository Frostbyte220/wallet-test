-- Fix money precision: migrate DOUBLE PRECISION to exact NUMERIC(18,2)
ALTER TABLE "transactions"
  ALTER COLUMN "amount" TYPE NUMERIC(18, 2)
  USING ROUND("amount"::numeric, 2);

-- Default created_at to NOW() for new mutations
ALTER TABLE "transactions"
  ALTER COLUMN "created_at" SET DEFAULT CURRENT_TIMESTAMP;

-- Add basic data-integrity checks
ALTER TABLE "transactions"
  ADD CONSTRAINT "transactions_amount_positive_chk" CHECK ("amount" > 0),
  ADD CONSTRAINT "transactions_has_endpoint_chk" CHECK ("account_from" IS NOT NULL OR "account_to" IS NOT NULL),
  ADD CONSTRAINT "transactions_no_self_transfer_chk" CHECK ("account_from" IS NULL OR "account_to" IS NULL OR "account_from" <> "account_to");

-- Add indexes for balance, hold resolution, and monthly stats queries
CREATE INDEX "accounts_user_id_idx" ON "accounts"("user_id");
CREATE INDEX "transactions_account_from_idx" ON "transactions"("account_from");
CREATE INDEX "transactions_account_to_idx" ON "transactions"("account_to");
CREATE INDEX "transactions_parent_id_idx" ON "transactions"("parent_id");
CREATE INDEX "transactions_created_at_idx" ON "transactions"("created_at");

-- Reset SERIAL sequences after explicit ID inserts in the seed migration
SELECT setval(pg_get_serial_sequence('users', 'id'), COALESCE((SELECT MAX(id) FROM "users"), 1), true);
SELECT setval(pg_get_serial_sequence('accounts', 'id'), COALESCE((SELECT MAX(id) FROM "accounts"), 1), true);
SELECT setval(pg_get_serial_sequence('transactions', 'id'), COALESCE((SELECT MAX(id) FROM "transactions"), 1), true);
