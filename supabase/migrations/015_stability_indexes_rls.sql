-- ============================================================
-- 015  Stability, search indexes and RLS hardening
-- ============================================================
-- Additive: no data is changed or removed. The app uses the service role,
-- which bypasses RLS, so the hardening below does not affect it.

-- [1] The app marks overdue approvals as 'expired', but the CHECK rejected it.
ALTER TABLE pending_field_actions DROP CONSTRAINT IF EXISTS pending_field_actions_status_check;
ALTER TABLE pending_field_actions ADD CONSTRAINT pending_field_actions_status_check
  CHECK (status IN ('pending', 'approved', 'rejected', 'completed', 'cancelled', 'expired'));

-- [2] New activity and notification types (every allowed value must be listed).
ALTER TABLE activity_log DROP CONSTRAINT IF EXISTS activity_log_action_type_check;
ALTER TABLE activity_log ADD CONSTRAINT activity_log_action_type_check
  CHECK (action_type IN (
    'rename', 'move', 'undo_rename', 'undo_move',
    'field_move_up_delete', 'field_move',
    'article_add', 'article_delete',
    'project_create', 'project_delete',
    'patent_add', 'patent_move', 'patent_delete'
  ));

ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_type_check
  CHECK (type IN (
    'comment_on_article', 'reply_to_comment',
    'field_action_approval_request', 'field_action_approved',
    'field_action_rejected', 'field_action_expired',
    'field_renamed', 'article_moved', 'new_article', 'patent_moved',
    'article_recommended'
  ));

-- [3] Indexes for queries the app already runs.
CREATE INDEX IF NOT EXISTS idx_articles_abstract_trgm ON articles USING gin(abstract gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_articles_added_by      ON articles(added_by);
CREATE INDEX IF NOT EXISTS idx_articles_citation      ON articles(citation_count DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_pending_actions_field  ON pending_field_actions(field_id, status);
CREATE INDEX IF NOT EXISTS idx_pending_approvals_user ON pending_field_action_approvals(approver_id, status);

-- [4] These tables had no RLS at all: anyone holding the public anon key could
--     read and write them (users.is_admin included).
ALTER TABLE users            ENABLE ROW LEVEL SECURITY;
ALTER TABLE fields           ENABLE ROW LEVEL SECURITY;
ALTER TABLE tags             ENABLE ROW LEVEL SECURITY;
ALTER TABLE article_tags     ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects         ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_articles ENABLE ROW LEVEL SECURITY;

-- The admin check inside "articles_delete_owner_or_admin" reads the caller's own row.
DROP POLICY IF EXISTS "users_select_own" ON users;
CREATE POLICY "users_select_own" ON users FOR SELECT TO authenticated USING (id = auth.uid());

-- [5] USING (true) policies also applied to the anon role; limit them to signed-in users.
ALTER POLICY "articles_select_all"        ON articles              TO authenticated;
ALTER POLICY "comments_select_all"        ON comments              TO authenticated;
ALTER POLICY "authors_select_all"         ON authors               TO authenticated;
ALTER POLICY "article_authors_select_all" ON article_authors       TO authenticated;
ALTER POLICY "orgs_select_all"            ON organizations         TO authenticated;
ALTER POLICY "article_orgs_select_all"    ON article_organizations TO authenticated;
ALTER POLICY "notifications_insert_service" ON notifications       TO service_role;
