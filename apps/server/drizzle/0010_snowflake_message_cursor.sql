ALTER TABLE messages ADD COLUMN IF NOT EXISTS snowflake bigint;
CREATE UNIQUE INDEX IF NOT EXISTS messages_snowflake_uq ON messages(snowflake) WHERE snowflake IS NOT NULL;
CREATE INDEX IF NOT EXISTS messages_conversation_snowflake_idx ON messages(conversation_id, snowflake) WHERE snowflake IS NOT NULL;
