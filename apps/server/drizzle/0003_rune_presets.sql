CREATE TABLE IF NOT EXISTS rune_presets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  champion_id text NOT NULL,
  role text NOT NULL,
  name text NOT NULL,
  primary_tree text NOT NULL,
  secondary_tree text NOT NULL,
  primary_selections jsonb NOT NULL DEFAULT '[]'::jsonb,
  secondary_selections jsonb NOT NULL DEFAULT '[]'::jsonb,
  shards jsonb NOT NULL DEFAULT '[]'::jsonb,
  summoner_spells jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rune_presets_user_idx ON rune_presets(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS rune_presets_user_name_uq ON rune_presets(user_id, name);
