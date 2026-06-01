-- [1] Authors: add external identity fields (ORCID, OpenAlex, Semantic Scholar).
--     All columns are nullable — existing rows are unaffected.
ALTER TABLE authors ADD COLUMN IF NOT EXISTS external_id TEXT;
ALTER TABLE authors ADD COLUMN IF NOT EXISTS external_source TEXT
  CHECK (external_source IN ('orcid', 'openalex', 'semantic_scholar'));
ALTER TABLE authors ADD COLUMN IF NOT EXISTS profile_url TEXT;

CREATE INDEX IF NOT EXISTS idx_authors_external
  ON authors(external_source, external_id)
  WHERE external_id IS NOT NULL;

-- [2] Notifications: add 'new_article' informational type.
--     Must be updated here — the CHECK constraint lives on the column
--     and must list every allowed value each time it is replaced.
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
    'article_moved',
    'new_article'
  ));
