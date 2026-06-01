-- Activity log for rename and move operations (with undo support)
CREATE TABLE activity_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  action_type text NOT NULL CHECK (action_type IN ('rename', 'move', 'undo_rename', 'undo_move')),
  actor_id uuid NOT NULL REFERENCES users(id),
  field_id uuid REFERENCES fields(id) ON DELETE SET NULL,
  article_id uuid REFERENCES articles(id) ON DELETE SET NULL,
  -- old_value / new_value store enough context to undo:
  --   rename: { name: string }
  --   move:   { field_id, drive_folder_path, drive_parent_folder_id }
  old_value jsonb NOT NULL DEFAULT '{}',
  new_value jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  undone_at timestamptz,
  undone_by uuid REFERENCES users(id),
  undo_log_id uuid REFERENCES activity_log(id) ON DELETE SET NULL
);

CREATE INDEX activity_log_actor_idx ON activity_log (actor_id);
CREATE INDEX activity_log_article_idx ON activity_log (article_id);
CREATE INDEX activity_log_field_idx ON activity_log (field_id);
CREATE INDEX activity_log_created_idx ON activity_log (created_at DESC);

-- RLS: actors see their own entries; admins see all (enforced server-side too)
ALTER TABLE activity_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Actors see own log entries"
  ON activity_log FOR SELECT
  USING (actor_id = auth.uid());
