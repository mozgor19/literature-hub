# Project State

Bu dosya projenin mevcut durumunu tek kaynakta tutar. Yeni bir oturum açarken
hızlıca kavrama için; kod değişikliklerinde güncelle.

---

## Stack

| Katman | Teknoloji |
|---|---|
| Framework | Next.js 16 (App Router, Turbopack) |
| UI | React, Tailwind CSS, shadcn/ui, Lucide icons |
| Veritabanı | Supabase (PostgreSQL, RLS) |
| Depolama | Google Drive API v3 |
| Auth | NextAuth.js v5 (Google OAuth) |
| State | TanStack Query (React Query) v5 |
| Deploy | Vercel |

---

## Veri Modeli

### Tablolar (migration sırası)

| Tablo | Açıklama | Önemli Kolonlar |
|---|---|---|
| `users` | NextAuth ile oluşturulan kullanıcılar | `is_admin` |
| `fields` | Alan hiyerarşisi | `parent_id` (self-ref), `drive_folder_id`, `created_by` |
| `tags` | Etiketler | `name` (unique) |
| `organizations` | Kuruluşlar | `name` (unique) |
| `authors` | Normalize yazar DB | `name` (unique), `external_id`, `external_source`, `profile_url` |
| `articles` | Makale kayıtları | `field_id`, `added_by`, `drive_file_id`, `authors_needs_review`, `citation_count` |
| `article_tags` | Makale↔etiket | composite PK |
| `article_authors` | Makale↔yazar | `position` (okuma sırası) |
| `article_organizations` | Makale↔kuruluş | composite PK |
| `article_read_status` | Kişisel okuma durumu | `user_id`, `article_id`, `status` |
| `projects` | Proje koleksiyonları | `created_by` |
| `project_articles` | Proje↔makale ref | dosya kopyalanmaz |
| `comments` | İç içe yorumlar | `parent_id`, `is_deleted` |
| `notifications` | Bildirimler | `type` CHECK |
| `activity_log` | rename/move log + undo | `undone_at`, `undo_log_id` |
| `pending_field_actions` | Alt alan silme onayı | `field_id` FK ON DELETE CASCADE |
| `pending_field_action_approvals` | Onay satırları | ON DELETE CASCADE |
| `patent_domains`, `patent_companies`, `company_domains` | Patent alanı, şirket ve ilişkisi | `slug`, `roadmap_content`, `drive_folder_id` |
| `patent_subdomains`, `patents` | Alt alan ve patent | `patent_number` (unique), `added_by` |
| `project_patents` | Proje↔patent ref | composite PK |
| `article_notes` | Kişisel not | `is_public`, PK (user, article) |
| `subscriptions` | Bildirim aboneliği | `field_id` / `tag_id` / `author_id` (tam biri) |
| `user_ai_keys` | Şifreli yapay zekâ anahtarları | `encrypted_key` (AES-256-GCM): `{active, keys}` JSON'u; eski kayıtlar düz Claude anahtarı |
| `ai_queries`, `article_references` | Yapay zekâ geçmişi, saklanan referans listeleri | `chat_id`, `status` |
| `spaces`, `space_members`, `space_articles` | Çalışma grupları | `role`, `invite_token`, `drive_user_id` |
| `article_shares` | Gizli makaleyi gören kişiler | `articles.visibility` = `public` / `restricted` |
| `shared_notes` | Birlikte yazılan notlar | `version` (çakışma denetimi), `space_id`, `article_id` |
| `drive_connections` | Üyelerin kendi Drive'ı | `encrypted_token`, `folder_id` |
| `app_settings` | Sunucu ayarları | gizli makale klasörü, ortak Drive hesabı (şifreli) |
| `project_messages`, `project_reading_items` | Proje sohbeti, okuma listesi | `is_ai`, `is_done` |

### Migration Listesi

| # | Dosya | İçerik |
|---|---|---|
| 001 | `001_initial.sql` | Tüm temel tablolar |
| 002 | `002_rls_and_admin.sql` | RLS policies, admin flag |
| 003 | `003_comments.sql` | Yorum sistemi |
| 004 | `004_notifications.sql` | Bildirimler |
| 005 | `005_comment_images.sql` | Yorum görselleri |
| 006 | `006_authors.sql` | Yazar normalize, backfill |
| 007 | `007_organizations_git.sql` | Kuruluşlar, git_repo_url |
| 008 | `008_read_status.sql` | Okuma durumu |
| 009 | `009_citation_count.sql` | Atıf sayısı |
| 010 | `010_pending_field_actions.sql` | Alt alan silme onay akışı |
| 011 | `011_activity_log.sql` | Aktivite log |
| 012 | `012_audit_fixes.sql` | activity_log action_type genişletme, expires_at |
| 013 | `013_central_drive_and_permissions.sql` | FK CASCADE, field_renamed/article_moved bildirim tipleri |
| 014 | `014_author_enrichment_and_new_article.sql` | authors external fields, new_article bildirim tipi |
| 015 | `015_stability_indexes_rls.sql` | İndeksler, RLS sıkılaştırma, field_move / patent_* log tipleri |
| 016 | `016_patents.sql` | Patent modülü |
| 017 | `017_notes_subscriptions_ai_workspace.sql` | Notlar, abonelik, AI anahtarı, proje çalışma alanı |
| 018 | `018_ai_history_references.sql` | Yapay zekâ geçmişi, referans listeleri |
| 019 | `019_sharing_spaces.sql` | Makale görünürlüğü, gruplar, ortak notlar, kendi Drive'ı, `visible_*` fonksiyonları |

Yeni kurulumlar için hepsinin birleşimi: `supabase/setup.sql` (`npm run setup-sql` üretir).

---

## Özellikler

### Makale Yönetimi
- PDF yükleme → Drive'a yüklenir, DB'ye metadata kaydedilir
- Otomatik metadata: heuristik PDF parse + Crossref/arXiv API lookup
- Duplicate tespiti: DOI tam + başlık benzerliği uyarısı (engellemez)
- BibTeX dışa aktarım: tek makale veya filtreli liste
- Atıf sayısı: OpenAlex tam kaydına sabit (`lib/citations.ts`), 30 günde bir güncellenir
- Makale düzenleme, silme (Drive dosyası + DB + orphan tag temizliği)
- Git repo URL alanı

### Yazar Sistemi
- Normalize DB: `authors` + `article_authors` (position order)
- Autocomplete: `/api/authors?q=` ilike search
- ORCID enrichment: DOI'den Crossref'e bakılır, profil linki DB'ye yazılır
- Article detail: ORCID'i olan yazarlar tıklanabilir link
- Uyarı: profil bulunamayan yazarlar için toast (eklemeyi durdurmaz)

### Alan Yönetimi
- Hiyerarşi: `parent_id` self-ref; sınırsız derinlik
- Her alan → Drive klasörü (merkezi hesaba ait)
- Yeniden adlandırma: herkes yapabilir, creator'a bildirim
- Basit silme (boş alan): herkes yapabilir
- Taşı-ve-sil: kendi makaleleri → direkt; başkasının makalesi → pending onay; admin → bypass
- Onay akışı: 7 gün expires_at; tüm sahipler onaylayana kadar bekler

### Bildirimler (notifications.type değerleri)
- `comment_on_article` — makale sahibine yorum bildirimi
- `reply_to_comment` — yorum sahibine yanıt bildirimi
- `field_action_approval_request` — onay isteği
- `field_action_approved` — onay tamamlandı
- `field_action_rejected` — reddedildi
- `field_action_expired` — süresi doldu
- `field_renamed` — alan yeniden adlandırıldı (bilgilendirme)
- `article_moved` — makale taşındı (bilgilendirme)
- `new_article` — yeni makale eklendi (aboneliği eşleşenlere; aboneliği olmayanlara hepsi)
- `patent_moved` — patent başka alt alana taşındı
- `article_recommended` — bir üye makaleyi önerdi

### Aktivite Log & Undo
- `rename` ve `move` geri alınabilir
- Stale check: işlemden sonra değişmişse undo reddedilir
- Race condition koruması: `undone_at` işlemden önce set edilir
- Move undo: hedef alan silinmişse 410 döner
- `undo_rename` ve `undo_move` kendileri geri alınamaz

### Paylaşım ve Gruplar
- Kimin neyi göreceğine veritabanındaki `visible_*` fonksiyonları karar verir; route'lar makale, proje ve
  grupları **yalnızca** `lib/access.ts` üzerinden okur. Service role ile doğrudan okumak gizli satırları da getirir.
- Bu fonksiyonlarda gömülü tabloya filtre, `select` içinde `*` yoksa hata verir (PostgREST).
- Gizli makalenin PDF'i ortak klasöre konmaz, `/api/articles/<id>/pdf` üzerinden açılır (`lib/storage.ts`).
- Yönetici gizli makaleleri göremez. Aktivite kaydında adları gizlenir (`lib/activity.ts`).
- Migration 019 uygulanmadan önce her şey eskisi gibi herkese açıktır, paylaşım arayüzü görünmez.

### Kurulum ve Dışa Aktarma
- `kur.sh` / `kur.bat` → `scripts/setup.mjs` (.env) → `compose.yaml` (Postgres, PostgREST, Caddy, uygulama, günlük yedek)
- `/admin/setup`: eksik ayarları söyler, ortak Drive'ı bağlar (`lib/central-account.ts`)
- Grup ve proje ZIP'i: `lib/collection.ts`, `lib/zip.ts`; NotebookLM: `lib/notebooklm.ts` (`NOTEBOOKLM_API=1`)

### Yetki Modeli
- Tüm yetki kontrolleri **sunucu tarafında** (route handler'larda)
- Admin: `ADMIN_EMAILS` env var (virgülle ayrılmış)
- Rename/taşıma: herkes; creator/owner'a bildirim
- Alt alan silme: sahiplik bazlı + admin override
- Makale silme: ekleyen veya admin
- Drive işlemleri: `CENTRAL_DRIVE_REFRESH_TOKEN` veya service account

---

## Ortam Değişkenleri

| Değişken | Zorunlu | Açıklama |
|---|---|---|
| `GOOGLE_CLIENT_ID` | ✓ | OAuth client |
| `GOOGLE_CLIENT_SECRET` | ✓ | OAuth client secret |
| `NEXTAUTH_SECRET` | ✓ | JWT imzalama |
| `NEXTAUTH_URL` | ✓ | Uygulama URL'si |
| `DRIVE_ROOT_FOLDER_ID` | ✓ / uygulamadan | Paylaşılan kök klasör |
| `CENTRAL_DRIVE_REFRESH_TOKEN` | ✓ / uygulamadan | Merkezi Drive kimliği; ikisi boşsa yönetici Kurulum durumu sayfasından bağlar |
| `NEXT_PUBLIC_SUPABASE_URL` | ✓ | Supabase URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ✓ | Supabase anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | ✓ | Sunucu taraflı Supabase |
| `SUPABASE_JWT_SECRET` | ✓ | RLS second-line defense |
| `ADMIN_EMAILS` | ✓ | Virgülle ayrılmış adminler |
| `ALLOWED_EMAILS` | önerilir | Giriş izni listesi; boşsa herkes girebilir |
| `AI_KEY_ENCRYPTION_SECRET` | önerilir | Kullanıcıların yapay zekâ anahtarlarını şifreler |
| `CROSSREF_CONTACT_EMAIL` | önerilir | Polite pool UA header |
| `OPENALEX_API_KEY` | önerilir | Ücretsiz; yoksa liste sorguları IP başına ortak günlük kotayı kullanır, kod tekil kayıtlara düşer |
| `NOTEBOOKLM_API` | opsiyonel | `1`: NotebookLM'e doğrudan aktarma |
| `CRON_SECRET` | opsiyonel | `/api/keep-alive` adresini yalnızca Vercel çağırabilir |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | opsiyonel | Service account (öncelikli Drive) |

---

## Önemli Kararlar / Kısıtlar

- **Google Scholar API yok**: Resmi API mevcut değil, scraping yasal/güvenilir
  değil. ORCID için Crossref'in `author.ORCID` alanı kullanılıyor.
- **OOB (Out-of-Band) flow deprecated**: Refresh token için OAuth Playground
  kullanılıyor; redirect URI olarak Playground URL'si ekleniyor.
- **Drive sahiplik**: Başka kullanıcının oluşturduğu klasörü merkezi hesap
  göremez/silemez. Çözüm: yeni merkezi klasör oluştur, dosyaları taşı, DB güncelle.
  `/api/admin/drive-migration/test-field` endpoint'i bu göçü yürütür.
- **Claude Code commit/push yapmaz**: Kullanıcı Git işlemlerini kendisi yönetir.
- **Vercel body limit**: Hobby tier'da 4.5 MB. Büyük PDF'ler için Pro gerekebilir.
- **RLS second-line**: Service role bypass eder; app guard'ları her zaman çalışır.

---

## Bilinen Açık İşler / TODO

- [ ] Migration 019 production Supabase'e apply edilmeli
- [ ] `/api/admin/drive-migration/test-field` POST ile non-admin field klasörü göçü
- [ ] Makale listesinde `normalized_authors[*].profile_url` gösterimi (kart view)
- [ ] OpenAlex fallback: ORCID bulunamayan yazarlar için OpenAlex lookup
- [ ] Semantic Scholar author profile linklemesi (SS `authorId` → profil URL)
- [ ] Bildirim filtresi: bildirim merkezinde tipe göre filtre
- [ ] Tarayıcı eklentisi: web'den hızlı makale/PDF ekleme
- [ ] Uygulama içi PDF anotasyonu
