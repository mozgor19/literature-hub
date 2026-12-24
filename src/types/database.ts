export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

type NewTable<Row, Required extends keyof Row> = {
  Row: Row
  Insert: Pick<Row, Required> & Partial<Row>
  Update: Partial<Row>
  Relationships: []
}

export type PatentDomainRow = { id: string; name: string; slug: string; description: string | null; drive_folder_id: string | null; created_by: string | null; created_at: string }
export type PatentCompanyRow = { id: string; name: string; slug: string; logo_url: string | null; summary: string | null; roadmap_content: string | null; created_by: string | null; created_at: string; updated_at: string }
export type PatentSubdomainRow = { id: string; company_id: string; domain_id: string; name: string; description: string | null; created_by: string | null; created_at: string }
export type PatentRow = { id: string; company_id: string; domain_id: string; subdomain_id: string | null; title: string; patent_number: string | null; abstract: string | null; inventors: string | null; filing_date: string | null; publication_date: string | null; external_url: string | null; drive_file_id: string | null; drive_web_link: string | null; added_by: string | null; created_at: string; updated_at: string }

export const AI_KINDS = ["article", "project", "roadmap", "tags", "prompt"] as const
export type AiKind = typeof AI_KINDS[number]
export type AiStatus = "answering" | "done" | "interrupted"
export type AiQueryRow = { id: string; chat_id: string; user_id: string; kind: AiKind; article_id: string | null; project_id: string | null; company_id: string | null; subject: string; question: string; answer: string; status: AiStatus; provider: string; access: string | null; created_at: string }

export type Visibility = "public" | "restricted"
export type ArticleStorage = "field" | "private" | "user"
/** Added by migration 019; absent on rows read before it is applied. */
type SharingColumns = { visibility?: Visibility; storage?: ArticleStorage; drive_user_id?: string | null }
export type SpaceVisibility = "members" | "public"
export type SpaceRole = "manager" | "member"
export type SpaceRow = { id: string; name: string; description: string | null; visibility: SpaceVisibility; drive_user_id: string | null; invite_token: string | null; invite_expires_at: string | null; created_by: string | null; created_at: string }
type ProjectSharing = { visibility?: "public" | "space"; space_id?: string | null }
type NameCounts = { Args: { viewer: string }; Returns: Array<{ id: string; name: string; article_count: number }> }

export type Database = {
  public: {
    Tables: {
      users: {
        Row: { id: string; email: string; name: string | null; image: string | null; is_admin: boolean; created_at: string }
        Insert: { id?: string; email: string; name?: string | null; image?: string | null; is_admin?: boolean; created_at?: string }
        Update: { id?: string; email?: string; name?: string | null; image?: string | null; is_admin?: boolean; created_at?: string }
        Relationships: []
      }
      fields: {
        Row: { id: string; name: string; parent_id: string | null; drive_folder_id: string | null; created_by: string | null; created_at: string }
        Insert: { id?: string; name: string; parent_id?: string | null; drive_folder_id?: string | null; created_by?: string | null; created_at?: string }
        Update: { id?: string; name?: string; parent_id?: string | null; drive_folder_id?: string | null; created_by?: string | null; created_at?: string }
        Relationships: [
          { foreignKeyName: "fields_parent_id_fkey"; columns: ["parent_id"]; isOneToOne: false; referencedRelation: "fields"; referencedColumns: ["id"] },
          { foreignKeyName: "fields_created_by_fkey"; columns: ["created_by"]; isOneToOne: false; referencedRelation: "users"; referencedColumns: ["id"] }
        ]
      }
      tags: {
        Row: { id: string; name: string; created_at: string }
        Insert: { id?: string; name: string; created_at?: string }
        Update: { id?: string; name?: string; created_at?: string }
        Relationships: []
      }
      organizations: {
        Row: { id: string; name: string; created_at: string }
        Insert: { id?: string; name: string; created_at?: string }
        Update: { id?: string; name?: string; created_at?: string }
        Relationships: []
      }
      article_organizations: {
        Row: { article_id: string; org_id: string }
        Insert: { article_id: string; org_id: string }
        Update: { article_id?: string; org_id?: string }
        Relationships: [
          { foreignKeyName: "article_organizations_article_id_fkey"; columns: ["article_id"]; isOneToOne: false; referencedRelation: "articles"; referencedColumns: ["id"] },
          { foreignKeyName: "article_organizations_org_id_fkey"; columns: ["org_id"]; isOneToOne: false; referencedRelation: "organizations"; referencedColumns: ["id"] }
        ]
      }
      articles: {
        Row: { id: string; title: string; authors: string; year: number | null; abstract: string | null; source_url: string | null; notes: string | null; git_repo_url: string | null; field_id: string; drive_file_id: string; drive_web_link: string; drive_folder_path: string; added_by: string | null; added_at: string; authors_needs_review: boolean; citation_count: number | null; citation_count_source: string | null; citation_count_updated_at: string | null } & SharingColumns
        Insert: { id?: string; title: string; authors: string; year?: number | null; abstract?: string | null; source_url?: string | null; notes?: string | null; git_repo_url?: string | null; field_id: string; drive_file_id: string; drive_web_link: string; drive_folder_path: string; added_by?: string | null; added_at?: string; authors_needs_review?: boolean; citation_count?: number | null; citation_count_source?: string | null; citation_count_updated_at?: string | null } & SharingColumns
        Update: { id?: string; title?: string; authors?: string; year?: number | null; abstract?: string | null; source_url?: string | null; notes?: string | null; git_repo_url?: string | null; field_id?: string; drive_file_id?: string; drive_web_link?: string; drive_folder_path?: string; added_by?: string | null; added_at?: string; authors_needs_review?: boolean; citation_count?: number | null; citation_count_source?: string | null; citation_count_updated_at?: string | null } & SharingColumns
        Relationships: [
          { foreignKeyName: "articles_field_id_fkey"; columns: ["field_id"]; isOneToOne: false; referencedRelation: "fields"; referencedColumns: ["id"] },
          { foreignKeyName: "articles_added_by_fkey"; columns: ["added_by"]; isOneToOne: false; referencedRelation: "users"; referencedColumns: ["id"] }
        ]
      }
      article_tags: {
        Row: { article_id: string; tag_id: string }
        Insert: { article_id: string; tag_id: string }
        Update: { article_id?: string; tag_id?: string }
        Relationships: [
          { foreignKeyName: "article_tags_article_id_fkey"; columns: ["article_id"]; isOneToOne: false; referencedRelation: "articles"; referencedColumns: ["id"] },
          { foreignKeyName: "article_tags_tag_id_fkey"; columns: ["tag_id"]; isOneToOne: false; referencedRelation: "tags"; referencedColumns: ["id"] }
        ]
      }
      projects: {
        Row: { id: string; name: string; description: string | null; goals?: string | null; created_by: string | null; created_at: string } & ProjectSharing
        Insert: { id?: string; name: string; description?: string | null; goals?: string | null; created_by?: string | null; created_at?: string } & ProjectSharing
        Update: { id?: string; name?: string; description?: string | null; goals?: string | null; created_by?: string | null; created_at?: string } & ProjectSharing
        Relationships: [
          { foreignKeyName: "projects_created_by_fkey"; columns: ["created_by"]; isOneToOne: false; referencedRelation: "users"; referencedColumns: ["id"] }
        ]
      }
      project_articles: {
        Row: { project_id: string; article_id: string; added_at: string; added_by: string }
        Insert: { project_id: string; article_id: string; added_at?: string; added_by: string }
        Update: { project_id?: string; article_id?: string; added_at?: string; added_by?: string }
        Relationships: [
          { foreignKeyName: "project_articles_project_id_fkey"; columns: ["project_id"]; isOneToOne: false; referencedRelation: "projects"; referencedColumns: ["id"] },
          { foreignKeyName: "project_articles_article_id_fkey"; columns: ["article_id"]; isOneToOne: false; referencedRelation: "articles"; referencedColumns: ["id"] },
          { foreignKeyName: "project_articles_added_by_fkey"; columns: ["added_by"]; isOneToOne: false; referencedRelation: "users"; referencedColumns: ["id"] }
        ]
      }
      authors: {
        Row: { id: string; name: string; created_at: string; external_id: string | null; external_source: "orcid" | "openalex" | "semantic_scholar" | null; profile_url: string | null }
        Insert: { id?: string; name: string; created_at?: string; external_id?: string | null; external_source?: "orcid" | "openalex" | "semantic_scholar" | null; profile_url?: string | null }
        Update: { id?: string; name?: string; created_at?: string; external_id?: string | null; external_source?: "orcid" | "openalex" | "semantic_scholar" | null; profile_url?: string | null }
        Relationships: []
      }
      article_authors: {
        Row: { article_id: string; author_id: string; position: number }
        Insert: { article_id: string; author_id: string; position?: number }
        Update: { article_id?: string; author_id?: string; position?: number }
        Relationships: [
          { foreignKeyName: "article_authors_article_id_fkey"; columns: ["article_id"]; isOneToOne: false; referencedRelation: "articles"; referencedColumns: ["id"] },
          { foreignKeyName: "article_authors_author_id_fkey"; columns: ["author_id"]; isOneToOne: false; referencedRelation: "authors"; referencedColumns: ["id"] }
        ]
      }
      comments: {
        Row: { id: string; article_id: string; user_id: string; parent_id: string | null; body: string; created_at: string; updated_at: string; is_edited: boolean; is_deleted: boolean }
        Insert: { id?: string; article_id: string; user_id: string; parent_id?: string | null; body: string; created_at?: string; updated_at?: string; is_edited?: boolean; is_deleted?: boolean }
        Update: { id?: string; article_id?: string; user_id?: string; parent_id?: string | null; body?: string; created_at?: string; updated_at?: string; is_edited?: boolean; is_deleted?: boolean }
        Relationships: [
          { foreignKeyName: "comments_article_id_fkey"; columns: ["article_id"]; isOneToOne: false; referencedRelation: "articles"; referencedColumns: ["id"] },
          { foreignKeyName: "comments_user_id_fkey"; columns: ["user_id"]; isOneToOne: false; referencedRelation: "users"; referencedColumns: ["id"] },
          { foreignKeyName: "comments_parent_id_fkey"; columns: ["parent_id"]; isOneToOne: false; referencedRelation: "comments"; referencedColumns: ["id"] }
        ]
      }
      activity_log: {
        Row: { id: string; action_type: string; actor_id: string; field_id: string | null; article_id: string | null; old_value: Json; new_value: Json; created_at: string; undone_at: string | null; undone_by: string | null; undo_log_id: string | null }
        Insert: { id?: string; action_type: string; actor_id: string; field_id?: string | null; article_id?: string | null; old_value: Json; new_value: Json; created_at?: string; undone_at?: string | null; undone_by?: string | null; undo_log_id?: string | null }
        Update: { id?: string; action_type?: string; actor_id?: string; field_id?: string | null; article_id?: string | null; old_value?: Json; new_value?: Json; created_at?: string; undone_at?: string | null; undone_by?: string | null; undo_log_id?: string | null }
        Relationships: []
      }
      pending_field_actions: {
        Row: { id: string; action_type: string; field_id: string; initiated_by: string; new_name: string | null; status: string; created_at: string; completed_at: string | null; expires_at: string | null }
        Insert: { id?: string; action_type: string; field_id: string; initiated_by: string; new_name?: string | null; status?: string; created_at?: string; completed_at?: string | null; expires_at?: string | null }
        Update: { id?: string; action_type?: string; field_id?: string; initiated_by?: string; new_name?: string | null; status?: string; created_at?: string; completed_at?: string | null; expires_at?: string | null }
        Relationships: [
          { foreignKeyName: "pending_field_actions_field_id_fkey"; columns: ["field_id"]; isOneToOne: false; referencedRelation: "fields"; referencedColumns: ["id"] },
          { foreignKeyName: "pending_field_actions_initiated_by_fkey"; columns: ["initiated_by"]; isOneToOne: false; referencedRelation: "users"; referencedColumns: ["id"] }
        ]
      }
      pending_field_action_approvals: {
        Row: { id: string; action_id: string; approver_id: string; status: string; updated_at: string }
        Insert: { id?: string; action_id: string; approver_id: string; status?: string; updated_at?: string }
        Update: { id?: string; action_id?: string; approver_id?: string; status?: string; updated_at?: string }
        Relationships: [
          { foreignKeyName: "pending_field_action_approvals_action_id_fkey"; columns: ["action_id"]; isOneToOne: false; referencedRelation: "pending_field_actions"; referencedColumns: ["id"] },
          { foreignKeyName: "pending_field_action_approvals_approver_id_fkey"; columns: ["approver_id"]; isOneToOne: false; referencedRelation: "users"; referencedColumns: ["id"] }
        ]
      }
      notifications: {
        Row: { id: string; user_id: string; type: string; article_id: string | null; comment_id: string | null; actor_id: string | null; is_read: boolean; created_at: string; pending_action_id: string | null; space_id?: string | null }
        Insert: { id?: string; user_id: string; type: string; article_id?: string | null; comment_id?: string | null; actor_id?: string | null; is_read?: boolean; created_at?: string; pending_action_id?: string | null; space_id?: string | null }
        Update: { id?: string; user_id?: string; type?: string; article_id?: string | null; comment_id?: string | null; actor_id?: string | null; is_read?: boolean; created_at?: string; pending_action_id?: string | null; space_id?: string | null }
        Relationships: [
          { foreignKeyName: "notifications_user_id_fkey"; columns: ["user_id"]; isOneToOne: false; referencedRelation: "users"; referencedColumns: ["id"] },
          { foreignKeyName: "notifications_article_id_fkey"; columns: ["article_id"]; isOneToOne: false; referencedRelation: "articles"; referencedColumns: ["id"] },
          { foreignKeyName: "notifications_comment_id_fkey"; columns: ["comment_id"]; isOneToOne: false; referencedRelation: "comments"; referencedColumns: ["id"] },
          { foreignKeyName: "notifications_actor_id_fkey"; columns: ["actor_id"]; isOneToOne: false; referencedRelation: "users"; referencedColumns: ["id"] }
        ]
      }
      article_read_status: {
        Row: { user_id: string; article_id: string; status: string; updated_at: string }
        Insert: { user_id: string; article_id: string; status: string; updated_at?: string }
        Update: { user_id?: string; article_id?: string; status?: string; updated_at?: string }
        Relationships: [
          { foreignKeyName: "article_read_status_user_id_fkey"; columns: ["user_id"]; isOneToOne: false; referencedRelation: "users"; referencedColumns: ["id"] },
          { foreignKeyName: "article_read_status_article_id_fkey"; columns: ["article_id"]; isOneToOne: false; referencedRelation: "articles"; referencedColumns: ["id"] }
        ]
      }
      patent_domains: NewTable<PatentDomainRow, "name" | "slug">
      patent_companies: NewTable<PatentCompanyRow, "name" | "slug">
      company_domains: NewTable<{ company_id: string; domain_id: string; drive_folder_id: string | null }, "company_id" | "domain_id">
      patent_subdomains: NewTable<PatentSubdomainRow, "company_id" | "domain_id" | "name">
      patents: NewTable<PatentRow, "company_id" | "domain_id" | "title">
      project_patents: NewTable<{ project_id: string; patent_id: string; added_by: string | null; added_at: string }, "project_id" | "patent_id">
      article_notes: NewTable<{ user_id: string; article_id: string; body: string; is_public: boolean; updated_at: string }, "user_id" | "article_id" | "body">
      subscriptions: NewTable<{ id: string; user_id: string; field_id: string | null; tag_id: string | null; author_id: string | null; created_at: string }, "user_id">
      user_ai_keys: NewTable<{ user_id: string; encrypted_key: string; key_hint: string; updated_at: string }, "user_id" | "encrypted_key" | "key_hint">
      project_messages: NewTable<{ id: string; project_id: string; user_id: string | null; is_ai: boolean; body: string; created_at: string }, "project_id" | "body">
      ai_queries: NewTable<AiQueryRow, "user_id" | "kind" | "question" | "provider">
      article_references: NewTable<{ article_id: string; source_url: string | null; items: Json; complete: boolean; fetched_at: string }, "article_id" | "items" | "complete">
      project_reading_items: NewTable<{ project_id: string; article_id: string; is_done: boolean; added_by: string | null; created_at: string }, "project_id" | "article_id">
      spaces: NewTable<SpaceRow, "name">
      space_members: NewTable<{ space_id: string; user_id: string; role: SpaceRole; added_at: string }, "space_id" | "user_id">
      space_articles: NewTable<{ space_id: string; article_id: string; added_by: string | null; added_at: string }, "space_id" | "article_id">
      article_shares: NewTable<{ article_id: string; user_id: string; added_at: string }, "article_id" | "user_id">
      shared_notes: NewTable<{ id: string; article_id: string | null; space_id: string | null; body: string; version: number; updated_by: string | null; updated_at: string }, "body">
      drive_connections: NewTable<{ user_id: string; encrypted_token: string; folder_id: string; connected_at: string }, "user_id" | "encrypted_token" | "folder_id">
      app_settings: NewTable<{ key: string; value: string }, "key" | "value">
    }
    Views: Record<string, never>
    Functions: {
      visible_articles: { Args: { viewer: string }; Returns: Database["public"]["Tables"]["articles"]["Row"][] }
      visible_projects: { Args: { viewer: string }; Returns: Database["public"]["Tables"]["projects"]["Row"][] }
      visible_spaces: { Args: { viewer: string }; Returns: SpaceRow[] }
      article_audience: { Args: { target: string }; Returns: Array<{ user_id: string }> }
      visible_read_status: { Args: { viewer: string }; Returns: Array<{ article_id: string; status: "reading" | "read" }> }
      visible_tags: NameCounts
      visible_authors: NameCounts
      visible_organizations: NameCounts
    }
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}

// Convenience aliases
export type DBUser = Database["public"]["Tables"]["users"]["Row"]
export type DBField = Database["public"]["Tables"]["fields"]["Row"]
export type DBTag = Database["public"]["Tables"]["tags"]["Row"]
export type DBArticle = Database["public"]["Tables"]["articles"]["Row"]
export type DBProject = Database["public"]["Tables"]["projects"]["Row"]
export type DBProjectArticle = Database["public"]["Tables"]["project_articles"]["Row"]

export type DBComment = Database["public"]["Tables"]["comments"]["Row"]
export type DBAuthor = Database["public"]["Tables"]["authors"]["Row"]
export type DBOrganization = Database["public"]["Tables"]["organizations"]["Row"]
export type DBNotification = Database["public"]["Tables"]["notifications"]["Row"]

export interface AuthorWithCount extends DBAuthor {
  article_count: number
}

export interface OrgWithCount extends DBOrganization {
  article_count: number
}

export interface PendingFieldAction {
  id: string
  action_type: "move_up_delete" | "rename"
  field_id: string
  initiated_by: string
  new_name: string | null
  status: "pending" | "approved" | "rejected" | "completed" | "cancelled"
  created_at: string
  completed_at: string | null
}

export interface PendingFieldActionApproval {
  id: string
  action_id: string
  approver_id: string
  status: "pending" | "approved" | "rejected"
  updated_at: string
}

export interface PendingActionWithDetails extends PendingFieldAction {
  field: Pick<DBField, "id" | "name" | "parent_id"> | null
  initiator: Pick<DBUser, "id" | "name" | "email"> | null
  approvals: Array<PendingFieldActionApproval & {
    approver: Pick<DBUser, "id" | "name" | "email">
  }>
}

export interface NotificationWithDetails extends DBNotification {
  actor: Pick<DBUser, "id" | "name" | "email" | "image"> | null
  article: Pick<DBArticle, "id" | "title"> | null
  space?: Pick<SpaceRow, "id" | "name"> | null
  pending_action?: {
    id: string
    action_type: string
    new_name: string | null
    field: { name: string } | null
  } | null
}

export type ReadStatus = "unread" | "reading" | "read"

export type TagWithCount = Pick<DBTag, "id" | "name"> & { article_count: number }

/** An article as listed under its field on the fields page. */
export type FieldArticle = Pick<DBArticle, "id" | "title" | "year" | "field_id">

export interface ArticleWithRelations extends DBArticle {
  tags: DBTag[]
  field: (DBField & { parent?: DBField | null }) | null
  added_by_user: Pick<DBUser, "id" | "name" | "email"> | null
  project_count: number
  comment_count: number
  normalized_authors: Pick<DBAuthor, "id" | "name" | "profile_url">[]
  organizations: Pick<DBOrganization, "id" | "name">[]
  my_read_status: ReadStatus
}

export interface CommentWithUser extends DBComment {
  user: Pick<DBUser, "id" | "name" | "email" | "image">
  replies?: CommentWithUser[]
}

export interface FieldWithChildren extends DBField {
  children: FieldWithChildren[]
}
