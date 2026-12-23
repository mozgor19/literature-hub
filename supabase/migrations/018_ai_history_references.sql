-- ============================================================
-- 018  History of all AI questions and answers; stored reference lists
-- ============================================================
-- ai_queries: one row per question with its answer; follow-ups share a chat_id. Private to
-- the user who asked. Existing tables are untouched.
-- RLS is enabled without policies: only the server (service role) has access.

CREATE TABLE IF NOT EXISTS ai_queries (
  id         UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  chat_id    UUID NOT NULL DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('article', 'project', 'roadmap', 'tags', 'prompt')),
  -- The answer was paid for, so it outlives the article, project or company it was about.
  article_id UUID REFERENCES articles(id)         ON DELETE SET NULL,
  project_id UUID REFERENCES projects(id)         ON DELETE SET NULL,
  company_id UUID REFERENCES patent_companies(id) ON DELETE SET NULL,
  subject    TEXT NOT NULL DEFAULT '',            -- its title or name at that time
  question   TEXT NOT NULL,
  answer     TEXT NOT NULL DEFAULT '',
  status     TEXT NOT NULL DEFAULT 'answering' CHECK (status IN ('answering', 'done', 'interrupted')),
  provider   TEXT NOT NULL,
  access     TEXT,                                -- how much of the paper the AI could read
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ai_queries_user    ON ai_queries(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_queries_chat    ON ai_queries(chat_id, created_at);
CREATE INDEX IF NOT EXISTS idx_ai_queries_article ON ai_queries(article_id) WHERE article_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ai_queries_project ON ai_queries(project_id) WHERE project_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ai_queries_company ON ai_queries(company_id) WHERE company_id IS NOT NULL;

-- A paper's reference list never changes, so it is looked up once and then the
-- same for everyone. It belongs to a source link: editing the link renews it.
CREATE TABLE IF NOT EXISTS article_references (
  article_id UUID PRIMARY KEY REFERENCES articles(id) ON DELETE CASCADE,
  source_url TEXT,
  items      JSONB NOT NULL,
  complete   BOOLEAN NOT NULL,                    -- the paper's own list, not one compiled by an index
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE ai_queries         ENABLE ROW LEVEL SECURITY;
ALTER TABLE article_references ENABLE ROW LEVEL SECURITY;

-- Make the new tables visible to the API right away.
NOTIFY pgrst, 'reload schema';
