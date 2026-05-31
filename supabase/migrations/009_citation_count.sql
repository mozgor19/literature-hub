ALTER TABLE articles
  ADD COLUMN IF NOT EXISTS citation_count int,
  ADD COLUMN IF NOT EXISTS citation_count_source text,
  ADD COLUMN IF NOT EXISTS citation_count_updated_at timestamptz;
