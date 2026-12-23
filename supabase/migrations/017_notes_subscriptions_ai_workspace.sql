-- ============================================================
-- 017  Personal notes (#5), subscriptions (#7), AI keys (#6),
--      project workspace (#3)
-- ============================================================
-- RLS is enabled without policies: only the server (service role) has access.

-- One note per user and article; private unless the author shares it.
CREATE TABLE article_notes (
  user_id    UUID NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
  article_id UUID NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  body       TEXT NOT NULL CHECK (char_length(body) <= 50000),
  is_public  BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, article_id)
);
CREATE INDEX idx_article_notes_public ON article_notes(article_id) WHERE is_public;

-- Exactly one target per row. Real foreign keys, so a deleted tag or field
-- does not leave a subscription behind that can never match.
CREATE TABLE subscriptions (
  id         UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  field_id   UUID REFERENCES fields(id)  ON DELETE CASCADE,
  tag_id     UUID REFERENCES tags(id)    ON DELETE CASCADE,
  author_id  UUID REFERENCES authors(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (num_nonnulls(field_id, tag_id, author_id) = 1),
  UNIQUE (user_id, field_id),
  UNIQUE (user_id, tag_id),
  UNIQUE (user_id, author_id)
);

-- AES-256-GCM ciphertext; the encryption key lives only in the server env.
CREATE TABLE user_ai_keys (
  user_id       UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  encrypted_key TEXT NOT NULL,
  key_hint      TEXT NOT NULL,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE project_messages (
  id         UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id    UUID REFERENCES users(id) ON DELETE SET NULL,  -- for AI answers: who asked
  is_ai      BOOLEAN NOT NULL DEFAULT false,
  body       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_project_messages ON project_messages(project_id, created_at DESC);

CREATE TABLE project_reading_items (
  project_id UUID NOT NULL,
  article_id UUID NOT NULL,
  is_done    BOOLEAN NOT NULL DEFAULT false,
  added_by   UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (project_id, article_id),
  -- Removing an article from the project also removes it from the reading list.
  FOREIGN KEY (project_id, article_id) REFERENCES project_articles(project_id, article_id) ON DELETE CASCADE
);

ALTER TABLE projects ADD COLUMN IF NOT EXISTS goals TEXT;

ALTER TABLE article_notes         ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions         ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_ai_keys          ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_messages      ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_reading_items ENABLE ROW LEVEL SECURITY;
