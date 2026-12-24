-- ============================================================
-- 019  Sharing: private articles, research groups (spaces), shared notes,
--      own Google Drive
-- ============================================================
-- Additive and repeatable: every existing article and project stays visible to
-- everyone, no row is changed or removed.
-- RLS is enabled without policies on the new tables: only the server (service
-- role) has access. Who may see what is decided by the functions in [6].

BEGIN;

-- [1] Research groups. 'members': only members see the group and its content.
--     'public': everyone in the app can look, only members can change things.
CREATE TABLE IF NOT EXISTS spaces (
  id                UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  name              TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
  description       TEXT,
  visibility        TEXT NOT NULL DEFAULT 'members' CHECK (visibility IN ('members', 'public')),
  drive_user_id     UUID REFERENCES users(id) ON DELETE SET NULL,  -- private files go to this member's Drive
  invite_token      TEXT UNIQUE,
  invite_expires_at TIMESTAMPTZ,
  created_by        UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS space_members (
  space_id UUID NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  user_id  UUID NOT NULL REFERENCES users(id)  ON DELETE CASCADE,
  role     TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('manager', 'member')),
  added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (space_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_space_members_user ON space_members(user_id);

CREATE TABLE IF NOT EXISTS space_articles (
  space_id   UUID NOT NULL REFERENCES spaces(id)   ON DELETE CASCADE,
  article_id UUID NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  added_by   UUID REFERENCES users(id) ON DELETE SET NULL,
  added_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (space_id, article_id)
);
CREATE INDEX IF NOT EXISTS idx_space_articles_article ON space_articles(article_id);

-- [2] Who may see an article. 'restricted': its owner, the people in
--     article_shares and the members of the groups it was added to.
ALTER TABLE articles ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'public'
  CONSTRAINT articles_visibility_check CHECK (visibility IN ('public', 'restricted'));
-- Where the PDF is: 'field' = the shared folder of its field, 'private' = the app's
-- own closed folder, 'user' = the Drive of drive_user_id.
ALTER TABLE articles ADD COLUMN IF NOT EXISTS storage TEXT NOT NULL DEFAULT 'field'
  CONSTRAINT articles_storage_check CHECK (storage IN ('field', 'private', 'user'));
ALTER TABLE articles ADD COLUMN IF NOT EXISTS drive_user_id UUID REFERENCES users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_articles_drive_user ON articles(drive_user_id) WHERE drive_user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS article_shares (
  article_id UUID NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
  added_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (article_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_article_shares_user ON article_shares(user_id);

-- [3] Projects. 'space': only the members of its group. When the group is
--     deleted, such a project stays visible to its creator only.
ALTER TABLE projects ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'public'
  CONSTRAINT projects_visibility_check CHECK (visibility IN ('public', 'space'));
ALTER TABLE projects ADD COLUMN IF NOT EXISTS space_id UUID REFERENCES spaces(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_projects_space ON projects(space_id) WHERE space_id IS NOT NULL;

-- [4] Notes written together: about an article (everyone who sees it), about an
--     article within one group, or of a group. `version` detects simultaneous edits.
CREATE TABLE IF NOT EXISTS shared_notes (
  id         UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  article_id UUID REFERENCES articles(id) ON DELETE CASCADE,
  space_id   UUID REFERENCES spaces(id)   ON DELETE CASCADE,
  body       TEXT NOT NULL CHECK (char_length(body) <= 100000),
  version    INTEGER NOT NULL DEFAULT 1,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (num_nonnulls(article_id, space_id) >= 1)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_shared_notes_target ON shared_notes (
  COALESCE(article_id, '00000000-0000-0000-0000-000000000000'),
  COALESCE(space_id,   '00000000-0000-0000-0000-000000000000')
);

-- [5] A member's own Google Drive (AES-256-GCM ciphertext; the key lives only in
--     the server env) and values the app sets up by itself.
CREATE TABLE IF NOT EXISTS drive_connections (
  user_id         UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  encrypted_token TEXT NOT NULL,
  folder_id       TEXT NOT NULL,
  connected_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS app_settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

ALTER TABLE spaces            ENABLE ROW LEVEL SECURITY;
ALTER TABLE space_members     ENABLE ROW LEVEL SECURITY;
ALTER TABLE space_articles    ENABLE ROW LEVEL SECURITY;
ALTER TABLE article_shares    ENABLE ROW LEVEL SECURITY;
ALTER TABLE shared_notes      ENABLE ROW LEVEL SECURITY;
ALTER TABLE drive_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_settings      ENABLE ROW LEVEL SECURITY;

ALTER TABLE notifications ADD COLUMN IF NOT EXISTS space_id UUID REFERENCES spaces(id) ON DELETE CASCADE;
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_type_check
  CHECK (type IN (
    'comment_on_article', 'reply_to_comment',
    'field_action_approval_request', 'field_action_approved',
    'field_action_rejected', 'field_action_expired',
    'field_renamed', 'article_moved', 'new_article', 'patent_moved',
    'article_recommended', 'article_shared', 'space_added'
  ));

-- [6] The one place that decides who sees what. The app reads articles and
--     projects through these functions instead of the tables.
--     An admin sees no private content; only an article without an owner
--     (account deleted) falls to the admins.
CREATE OR REPLACE FUNCTION visible_articles(viewer UUID) RETURNS SETOF articles
LANGUAGE sql STABLE AS $$
  SELECT a.* FROM articles a
  WHERE a.visibility = 'public'
     OR a.added_by = viewer
     OR EXISTS (SELECT 1 FROM article_shares s WHERE s.article_id = a.id AND s.user_id = viewer)
     OR EXISTS (SELECT 1 FROM space_articles sa JOIN space_members m ON m.space_id = sa.space_id
                WHERE sa.article_id = a.id AND m.user_id = viewer)
     OR (a.added_by IS NULL AND EXISTS (SELECT 1 FROM users u WHERE u.id = viewer AND u.is_admin))
$$;

CREATE OR REPLACE FUNCTION visible_projects(viewer UUID) RETURNS SETOF projects
LANGUAGE sql STABLE AS $$
  SELECT p.* FROM projects p
  WHERE p.visibility = 'public'
     OR p.created_by = viewer
     OR EXISTS (SELECT 1 FROM space_members m WHERE m.space_id = p.space_id AND m.user_id = viewer)
     OR (p.created_by IS NULL AND p.space_id IS NULL
         AND EXISTS (SELECT 1 FROM users u WHERE u.id = viewer AND u.is_admin))
$$;

CREATE OR REPLACE FUNCTION visible_spaces(viewer UUID) RETURNS SETOF spaces
LANGUAGE sql STABLE AS $$
  SELECT s.* FROM spaces s
  WHERE s.visibility = 'public'
     OR EXISTS (SELECT 1 FROM space_members m WHERE m.space_id = s.id AND m.user_id = viewer)
$$;

-- Everyone who can see an article: the people a notification may go to.
CREATE OR REPLACE FUNCTION article_audience(target UUID) RETURNS TABLE (user_id UUID)
LANGUAGE sql STABLE AS $$
  SELECT u.id FROM users u JOIN articles a ON a.id = target
  WHERE a.visibility = 'public'
     OR a.added_by = u.id
     OR EXISTS (SELECT 1 FROM article_shares s WHERE s.article_id = a.id AND s.user_id = u.id)
     OR EXISTS (SELECT 1 FROM space_articles sa JOIN space_members m ON m.space_id = sa.space_id
                WHERE sa.article_id = a.id AND m.user_id = u.id)
$$;

CREATE OR REPLACE FUNCTION visible_read_status(viewer UUID) RETURNS TABLE (article_id UUID, status TEXT)
LANGUAGE sql STABLE AS $$
  SELECT r.article_id, r.status FROM article_read_status r JOIN visible_articles(viewer) a ON a.id = r.article_id
  WHERE r.user_id = viewer
$$;

-- Names with the number of articles the viewer can see. Names of
-- hidden (or since deleted) articles are left out: they could give them away.
CREATE OR REPLACE FUNCTION visible_tags(viewer UUID) RETURNS TABLE (id UUID, name TEXT, article_count BIGINT)
LANGUAGE sql STABLE AS $$
  SELECT t.id, t.name, COUNT(a.id) FROM tags t
  LEFT JOIN article_tags l ON l.tag_id = t.id
  LEFT JOIN visible_articles(viewer) a ON a.id = l.article_id
  GROUP BY t.id, t.name HAVING COUNT(a.id) > 0
$$;

CREATE OR REPLACE FUNCTION visible_authors(viewer UUID) RETURNS TABLE (id UUID, name TEXT, article_count BIGINT)
LANGUAGE sql STABLE AS $$
  SELECT t.id, t.name, COUNT(a.id) FROM authors t
  LEFT JOIN article_authors l ON l.author_id = t.id
  LEFT JOIN visible_articles(viewer) a ON a.id = l.article_id
  GROUP BY t.id, t.name HAVING COUNT(a.id) > 0
$$;

CREATE OR REPLACE FUNCTION visible_organizations(viewer UUID) RETURNS TABLE (id UUID, name TEXT, article_count BIGINT)
LANGUAGE sql STABLE AS $$
  SELECT t.id, t.name, COUNT(a.id) FROM organizations t
  LEFT JOIN article_organizations l ON l.org_id = t.id
  LEFT JOIN visible_articles(viewer) a ON a.id = l.article_id
  GROUP BY t.id, t.name HAVING COUNT(a.id) > 0
$$;

-- `viewer` is a parameter, so only the server may call these.
DO $$
DECLARE f TEXT;
BEGIN
  FOREACH f IN ARRAY ARRAY['visible_articles', 'visible_projects', 'visible_spaces', 'article_audience',
                           'visible_read_status', 'visible_tags', 'visible_authors', 'visible_organizations'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %I(UUID) FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %I(UUID) TO service_role', f);
  END LOOP;
END $$;

-- [7] Second line of defence: a signed-in database user (the app uses one only
--     to delete an article) no longer reads every article, comment and link.
ALTER POLICY "articles_select_all" ON articles USING (
  added_by = auth.uid()
  OR ((visibility = 'public' OR added_by IS NULL)
      AND EXISTS (SELECT 1 FROM users WHERE users.id = auth.uid() AND users.is_admin))
);
ALTER POLICY "comments_select_all"        ON comments              USING (EXISTS (SELECT 1 FROM articles a WHERE a.id = article_id));
ALTER POLICY "article_authors_select_all" ON article_authors       USING (EXISTS (SELECT 1 FROM articles a WHERE a.id = article_id));
ALTER POLICY "article_orgs_select_all"    ON article_organizations USING (EXISTS (SELECT 1 FROM articles a WHERE a.id = article_id));

COMMIT;

-- Make the new tables and functions visible to the API right away.
NOTIFY pgrst, 'reload schema';
