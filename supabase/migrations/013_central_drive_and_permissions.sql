-- [1] Fix pending_field_actions FK: add ON DELETE CASCADE so that deleting a
--     field automatically removes its pending actions (no more FK violation).
ALTER TABLE pending_field_actions
  DROP CONSTRAINT pending_field_actions_field_id_fkey;

ALTER TABLE pending_field_actions
  ADD CONSTRAINT pending_field_actions_field_id_fkey
    FOREIGN KEY (field_id) REFERENCES fields(id) ON DELETE CASCADE;

-- [2] Add informational notification types for rename and article-move events.
--     These are one-way notices (no approval needed).
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_type_check
  CHECK (type IN (
    'comment_on_article',
    'reply_to_comment',
    'field_action_approval_request',
    'field_action_approved',
    'field_action_rejected',
    'field_action_expired',
    'field_renamed',
    'article_moved'
  ));
