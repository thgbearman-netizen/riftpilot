DROP INDEX IF EXISTS messages_conversation_created_idx;
CREATE INDEX IF NOT EXISTS messages_conversation_created_id_idx ON messages(conversation_id, created_at, id);
