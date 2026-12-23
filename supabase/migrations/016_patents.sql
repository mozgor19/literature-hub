-- ============================================================
-- 016  Patents module (issues #8 and #10)
-- ============================================================
-- Domain -> Company -> Sub-domain -> Patent. Existing tables are untouched.
-- RLS is enabled without policies: only the server (service role) has access.

CREATE TABLE patent_domains (
  id              UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  name            TEXT NOT NULL UNIQUE,
  slug            TEXT NOT NULL UNIQUE,
  description     TEXT,
  drive_folder_id TEXT,
  created_by      UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE patent_companies (
  id              UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  name            TEXT NOT NULL UNIQUE,
  slug            TEXT NOT NULL UNIQUE,
  logo_url        TEXT,
  summary         TEXT,
  roadmap_content TEXT,                     -- Markdown + LaTeX
  created_by      UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- A company can be active in several domains. Each pair has its own Drive
-- folder: Patentler / <domain> / <company>.
CREATE TABLE company_domains (
  company_id      UUID NOT NULL REFERENCES patent_companies(id) ON DELETE CASCADE,
  domain_id       UUID NOT NULL REFERENCES patent_domains(id)   ON DELETE RESTRICT,
  drive_folder_id TEXT,
  PRIMARY KEY (company_id, domain_id)
);
CREATE INDEX idx_company_domains_domain ON company_domains(domain_id);

CREATE TABLE patent_subdomains (
  id          UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  company_id  UUID NOT NULL,
  domain_id   UUID NOT NULL,
  name        TEXT NOT NULL,
  description TEXT,
  created_by  UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (company_id, domain_id) REFERENCES company_domains(company_id, domain_id) ON DELETE RESTRICT,
  UNIQUE (company_id, domain_id, name)
);

CREATE TABLE patents (
  id               UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  company_id       UUID NOT NULL,           -- assignee company
  domain_id        UUID NOT NULL,
  subdomain_id     UUID REFERENCES patent_subdomains(id) ON DELETE RESTRICT,
  title            TEXT NOT NULL,
  patent_number    TEXT UNIQUE,
  abstract         TEXT,
  inventors        TEXT,
  filing_date      DATE,
  publication_date DATE,
  external_url     TEXT,
  drive_file_id    TEXT,
  drive_web_link   TEXT,
  added_by         UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (company_id, domain_id) REFERENCES company_domains(company_id, domain_id) ON DELETE RESTRICT
);
CREATE INDEX idx_patents_company_domain ON patents(company_id, domain_id);
CREATE INDEX idx_patents_subdomain      ON patents(subdomain_id);
CREATE INDEX idx_patents_title_trgm     ON patents USING gin(title gin_trgm_ops);

-- Projects reference patents the same way they reference articles.
CREATE TABLE project_patents (
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  patent_id  UUID NOT NULL REFERENCES patents(id)  ON DELETE CASCADE,
  added_by   UUID REFERENCES users(id) ON DELETE SET NULL,
  added_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (project_id, patent_id)
);
CREATE INDEX idx_project_patents_patent ON project_patents(patent_id);

ALTER TABLE patent_domains    ENABLE ROW LEVEL SECURITY;
ALTER TABLE patent_companies  ENABLE ROW LEVEL SECURITY;
ALTER TABLE company_domains   ENABLE ROW LEVEL SECURITY;
ALTER TABLE patent_subdomains ENABLE ROW LEVEL SECURITY;
ALTER TABLE patents           ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_patents   ENABLE ROW LEVEL SECURITY;
