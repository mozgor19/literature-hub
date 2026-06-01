-- [A1] Fix notifications.type CHECK to include field_action_* types
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_type_check
  CHECK (type IN (
    'comment_on_article', 'reply_to_comment',
    'field_action_approval_request', 'field_action_approved', 'field_action_rejected',
    'field_action_expired'
  ));

-- [B3] Add expires_at to pending_field_actions (default 7 days from creation)
ALTER TABLE pending_field_actions
  ADD COLUMN IF NOT EXISTS expires_at timestamptz;
UPDATE pending_field_actions
  SET expires_at = created_at + INTERVAL '7 days'
  WHERE expires_at IS NULL AND status = 'pending';

-- [B2 + D] Update activity_log action_type constraint for new log types
ALTER TABLE activity_log DROP CONSTRAINT IF EXISTS activity_log_action_type_check;
ALTER TABLE activity_log ADD CONSTRAINT activity_log_action_type_check
  CHECK (action_type IN (
    'rename', 'move', 'undo_rename', 'undo_move',
    'field_move_up_delete',
    'article_add', 'article_delete',
    'project_create', 'project_delete'
  ));

-- [C3] Activity log admin RLS: admins see all entries
CREATE POLICY "Admins see all log entries"
  ON activity_log FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid() AND users.is_admin = true
    )
  );
