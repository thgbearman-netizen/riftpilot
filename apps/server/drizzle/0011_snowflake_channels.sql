ALTER TABLE channels ADD COLUMN IF NOT EXISTS snowflake bigint;
CREATE UNIQUE INDEX IF NOT EXISTS channels_snowflake_uq ON channels(snowflake) WHERE snowflake IS NOT NULL;
