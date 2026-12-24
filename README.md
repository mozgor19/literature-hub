# Literature Hub

Araştırma grubunun ortak makale havuzu. PDF'leri Google Drive'da depolar, Supabase/Postgres'te metadata tutar.

**Canlı:** [literature-hub-amber.vercel.app](https://literature-hub-amber.vercel.app)

**Kendi kopyanızı kurmak için:** [adım adım kurulum rehberi](docs/kurulum.md). Teknik bilgi gerekmez; internette (Vercel + Supabase) ya da tek dosyayla kendi bilgisayarınızda (Docker) çalışır.

## Özellikler

| Kategori | Özellik |
|---|---|
| **Havuz** | Alan hiyerarşisi (Ana Alan → Alt Alan), Drive klasörlerine 1:1 |
| **Makaleler** | PDF yükleme, Crossref/arXiv ile otomatik metadata doldurma, BibTeX dışa aktarım |
| **Yazarlar** | Normalize yazar DB, ORCID/OpenAlex kimliği otomatik eşleştirme, profil linki |
| **Patentler** | Alan → Şirket → Alt alan → Patent ağacı, şirket yol haritası makalesi, PDF yükleme |
| **Paylaşım** | Her makale için "Herkes" veya "Yalnızca seçtiklerim" (kişiler, gruplar); eklerken sorulur |
| **Gruplar** | Kendi çalışma alanı: davet bağlantısı, grup makaleleri, projeleri ve birlikte yazılan not |
| **Kendi Drive'ım** | Gizli PDF'ler isteyen kişinin veya grubun kendi Google Drive'ında durur |
| **Dışa aktarma** | Grup veya proje: PDF'ler, kaynakça ve notlar tek ZIP; NotebookLM'e aktarma |
| **Projeler** | Makale ve patent referansları, okuma listesi, ekip sohbeti; kopya oluşturulmaz |
| **Notlar** | Kişisel Markdown + LaTeX notu, isteğe bağlı paylaşım, `.tex` / Overleaf aktarımı |
| **Yapay zeka** | Kullanıcının kendi anahtarıyla (Gemini, Claude, GPT, DeepSeek, OpenRouter) makale ve proje sohbeti, istem iyileştirme |
| **Referanslar** | Makalenin kaynakçası (OpenAlex / Crossref), havuzdaki makalelere bağlantı |
| **Etiket & Kuruluş** | Çok boyutlu sınıflandırma, filtreler |
| **Atıf sayısı** | OpenAlex'teki tam kayıttan (DOI / arXiv); 30 günde bir kendiliğinden güncellenir |
| **Okuma durumu** | Kişisel `Okunmadı / Okunuyor / Okundu`; filtre ve sayaçlar |
| **Yorumlar** | Makale detayında iç içe yorum; yorum sayısı rozeti |
| **Bildirimler** | Alan/etiket/yazar aboneliği, yeni makale, yorum, alan işlemi onay/red, yeniden adlandırma, taşıma |
| **Alan yönetimi** | Alt alan yeniden adlandırma, taşı-ve-sil, onay akışı (başkasının makalesi varsa), admin override |
| **Aktivite log** | rename/move işlemleri geri alınabilir (undo); çift onay koruması |
| **UI** | Responsive (mobil kart + masaüstü tablo), PWA, tooltip, iki aşamalı silme |
| **Güvenlik** | Sunucu taraflı yetki guard'ları; Drive işlemleri merkezi kimlikle |

### Mimari ve Yetki Modeli

```
Kullanıcı isteği → Next.js API Route (sunucu guard)
                        ↓
                  İzin kontrolü:
                  • Yeniden adlandırma: herkes yapabilir, oluşturana bildirim
                  • Makale taşıma:     herkes yapabilir, yükleyene bildirim
                  • Alt alan silme:    sadece kendi makaleleri → direkt
                                       başkasının makalesi → onay beklenir
                                       admin → her zaman direkt
                        ↓
                  Drive işlemi (CENTRAL_DRIVE_REFRESH_TOKEN)
                  — merkezi kimlik dosya sahibidir
                  — kim tetikledi ≠ kim yürüttü
```

"Merkezi kimlik" dosya sahipliği sorununu çözer: başka kullanıcının oluşturduğu
klasörü bile admin silebilir, çünkü asıl sahibi merkezi hesaptır.

---

## Geliştirme ortamı

### 1. Bağımlılıkları yükle

```bash
npm install
```

### 2. Ortam değişkenlerini ayarla

```bash
cp .env.example .env.local
# .env.local dosyasını aşağıdaki rehbere göre doldurun
```

### 3. Supabase şemasını uygula

Supabase SQL Editor'e `supabase/migrations/` altındaki dosyaları **sırayla** çalıştırın
(`001_initial.sql` → `002_...` → ... → son migration). Yeni ve boş bir veritabanında hepsinin
birleşimi olan `supabase/setup.sql` tek seferde çalıştırılabilir; yeni migration ekleyince
`npm run setup-sql` ile yenileyin (bir test denetler).

### 4. Geliştirme sunucusunu başlat

```bash
npm run dev        # http://localhost:3000
```

Kontroller: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`
(GitHub'da her PR'da `CI` iş akışı çalıştırır).

Patent sayfalarını örnek veriyle denemek için (yalnızca geliştirme ortamında):
`supabase/seed/patents_example.sql`.

---

## Google Cloud Kurulumu

### OAuth 2.0 + Drive API

1. [Google Cloud Console](https://console.cloud.google.com) → **APIs & Services → Library** → **Google Drive API** → Enable.
2. **OAuth consent screen** → External → uygulama adı + support e-posta → **Scopes:**
   - `https://www.googleapis.com/auth/userinfo.email`
   - `https://www.googleapis.com/auth/userinfo.profile`
   - `https://www.googleapis.com/auth/drive.file`
3. **Credentials → Create → OAuth client ID** → Web application
   - Authorized redirect URIs: `http://localhost:3000/api/auth/callback/google`
   - (Production'da da kendi URL'nizi ekleyin)
4. `GOOGLE_CLIENT_ID` ve `GOOGLE_CLIENT_SECRET` kopyalayın.

### Drive Kök Klasörü

1. Drive'da paylaşılan bir kök klasör oluşturun; tüm üyelerle paylaşın.
2. URL'deki ID'yi kopyalayın: `drive.google.com/drive/folders/**<ID>**`
3. `DRIVE_ROOT_FOLDER_ID` değişkenine atayın.

---

## Supabase Kurulumu

1. [supabase.com](https://supabase.com) → yeni proje.
2. **Project Settings → API** sayfasından:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (gizli tutun)
   - `SUPABASE_JWT_SECRET` (JWT Settings)

---

## Ortam Değişkenleri

```env
# Google OAuth
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=

# NextAuth
NEXTAUTH_SECRET=          # openssl rand -base64 32
NEXTAUTH_URL=             # http://localhost:3000 (production'da tam URL)

# Google Drive
DRIVE_ROOT_FOLDER_ID=     # Paylaşılan kök klasör ID'si

# Merkezi Drive kimliği — tüm Drive yazma işlemleri bu hesap üzerinden
CENTRAL_DRIVE_REFRESH_TOKEN=  # Aşağıdaki adımlara bakın

# Supabase
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
SUPABASE_JWT_SECRET=

# Admin
ADMIN_EMAILS=             # Virgülle ayrılmış e-posta adresleri
ALLOWED_EMAILS=           # Giriş yapabilenler (e-posta veya @alanadi); boşsa her Google hesabı girebilir

# Opsiyonel
CROSSREF_CONTACT_EMAIL=   # Crossref "polite pool" için e-posta (önerilir)
CRON_SECRET=              # İsteğe bağlı: /api/keep-alive adresini yalnızca Vercel çağırabilsin
NOTEBOOKLM_API=           # 1: NotebookLM'e tek tıkla aktarma (docs/kurulum.md)
OPENALEX_API_KEY=         # Ücretsiz OpenAlex anahtarı: referans ve atıf sorguları için (önerilir)
AI_KEY_ENCRYPTION_SECRET= # Kullanıcıların yapay zekâ anahtarlarını şifreler; boşsa NEXTAUTH_SECRET'tan türetilir
```

### Ortak Drive hesabı

En kolay yol: `CENTRAL_DRIVE_REFRESH_TOKEN` ve `DRIVE_ROOT_FOLDER_ID` boş bırakılır, yönetici
siteye girip **Kurulum durumu** sayfasında **Benim Drive'ımı ortak kütüphane yap** düğmesine basar.
Aşağıdaki ortam değişkenleri tanımlıysa onlar geçerlidir.

### `CENTRAL_DRIVE_REFRESH_TOKEN` nasıl alınır (elle)

Tüm Drive işlemleri (yükleme, taşıma, silme) sunucu tarafında tek bir merkezi
admin hesabıyla yürütülür. Bu sayede dosya sahipliği sorunları oluşmaz.

**Adımlar (OAuth Playground, OOB flow değil):**

1. Google Cloud Console → OAuth Client → **Authorized redirect URIs** listesine
   `https://developers.google.com/oauthplayground` ekleyin.
2. Uygulama "Testing" modundaysa **OAuth consent screen → Test users** →
   admin e-postasını ekleyin.
3. [OAuth 2.0 Playground](https://developers.google.com/oauthplayground) →
   ⚙ (sağ üst) → **Use your own OAuth credentials** kutusunu işaretleyin →
   Client ID ve Client Secret girin.
4. Sol listeden `Drive API v3 → https://www.googleapis.com/auth/drive` seçin →
   **Authorize APIs** → admin hesabıyla giriş yapın.
5. **Exchange authorization code for tokens** → **Refresh token** değerini kopyalayın.
6. `.env.local`'e ekleyin:
   ```
   CENTRAL_DRIVE_REFRESH_TOKEN=1//0eXXX...
   ```
7. Production'da (Vercel vb.) şifreli Environment Variable olarak saklayın.
   **Asla commit etmeyin.**

**Göç (mevcut non-admin klasörler için):**

Migration uygulandıktan sonra admin hesabıyla giriş yapıp çalıştırın:

```
POST /api/admin/drive-migration/test-field
Body: { "dry_run": false }
```

---

## Vercel'e Deploy

1. Repoyu GitHub'a push edin.
2. [vercel.com](https://vercel.com) → **Add New Project** → repoyu seçin.
3. **Environment Variables** bölümünde `.env.local` değerlerini girin.
4. Google Cloud Console → OAuth Client → production URL'yi redirect URI olarak ekleyin.
5. `NEXTAUTH_URL` = `https://<your-domain>`.
6. `vercel.json` içindeki `regions`, Supabase projesinin bölgesiyle aynı olmalı
   (şu an Tokyo, `hnd1`). Uzak bölge her sorguyu yavaşlatır.

> **Dosya boyutu sınırı:** Vercel Hobby'de istek gövdesi 4.5 MB ile sınırlıdır.
> Büyük PDF'ler için Pro tier veya ayrı bir yükleme proxy gerekebilir.

---

## Kullanım Notları

- **BibTeX**: Makale detayındaki buton yalnızca o makaleyi aktarır. Liste sayfasındaki
  buton aktif filtreyle eşleşen tüm makaleleri (en fazla 1 000) aktarır.
- **Tekrar uyarısı**: Kayıt öncesi DOI (tam eşleşme) ve başlık (benzerlik) kontrol
  edilir; eşleşme bulunursa uyarı çıkar ama ekleme engellenmez.
- **Yazar profili**: DOI üzerinden Crossref'ten ORCID alınabiliyorsa profil linki
  makale detayında yazar adının yanında gösterilir; profil bulunamayan yazarlar için
  ekleme sırasında uyarı verilir ama işlem durdurlmaz.
- **Okuma durumu kişiseldir**: `article_read_status` tablosunda kullanıcı-makale
  bazında saklanır; başka kullanıcının durumunu değiştiremezsiniz.
- **Bildirimler**: Aboneliği olmayan üyeler her yeni makalede bildirim alır. Profil
  sayfasından alan, etiket veya yazara abone olanlar yalnızca eşleşenleri alır.
- **Patent dosyaları**: Drive'da `Patentler / <Alan> / <Şirket>` altına yüklenir.
  Mevcut makale klasörleri taşınmaz.
- **Veritabanı uyanık kalır**: `vercel.json` içindeki zamanlanmış görev günde iki kez
  `/api/keep-alive` adresini çağırır; Supabase'in ücretsiz projeyi durdurmasını önler.
- **QA**: PR açıldığında `ready-for-qa` etiketi eklenir; `QA_ASSIGNEE` repo değişkeni
  tanımlıysa o kişi etiketlenir. QA kutusu boş kapatılan issue yeniden açılır.
  Alan işlemi onayı veya reddi ilgili kullanıcılara iletilir.
- **Admin yetkisi**: `ADMIN_EMAILS` ile belirlenir; sunucu tarafında kontrol edilir.
  Admin tüm onay akışlarını bypass eder ve her makaleyi/alanı silebilir.
