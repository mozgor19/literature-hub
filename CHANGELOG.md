# Changelog

Bu proje [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) formatını
ve [Semantic Versioning](https://semver.org/spec/v2.0.0.html) şemasını kullanır.

---

## [Unreleased]

### Added
- **Makale paylaşımı**: her makale "Herkes" veya "Yalnızca seçtiklerim" (kişiler, gruplar) olabilir; eklerken
  sorulur, sonradan değiştirilebilir. Listeler, arama, PDF, yorumlar ve yapay zekâ aynı kurala uyar.
- **Gruplar**: kendi çalışma alanınız; davet bağlantısı, roller, grup makaleleri ve projeleri, birlikte yazılan not.
- **Ortak notlar**: makalede herkesle veya yalnızca grupla birlikte yazılır; iki kişi aynı anda yazarsa hiçbiri kaybolmaz.
- **Kendi Drive'ım**: gizli PDF'ler isteyen kişinin veya grubun kendi Google Drive'ında durur.
- Makale sayfasında o makaleyi kullanan projeler, proje sayfasında benzer projeler.
- **Dışa aktarma**: grup veya proje tek ZIP (PDF'ler, kaynakça, notlar); isteğe bağlı NotebookLM aktarımı.
- **Kendi kopyanı kur**: `kur.sh` / `kur.bat`, Docker, tek parça `supabase/setup.sql` ve [rehber](docs/kurulum.md).
- **Kurulum durumu** sayfası (yönetici): eksikleri söyler, ortak Drive'ı tek düğmeyle bağlar.
- Siteye ulaşılamayınca kendiliğinden yeniden deneyen açıklama sayfası.
- **Patentler** (#8, #10): alan → şirket → alt alan → patent ağacı, yol haritası makalesi,
  PDF yükleme, projelere patent ekleme.
- **Ağaç görünümlü alan filtresi** (#9); alanlar sayfasında makaleler (#2).
- **Alan taşıma, etiket düzenleme, PDF sürükle-bırak, tıklanabilir referanslar** (#2).
- **LaTeX notlar** (#5): canlı önizleme, paylaşım, `.tex` ve Overleaf; yorumlarda Markdown + LaTeX.
- **Bildirim abonelikleri** (#7), **Claude sohbeti** (#6), **proje çalışma alanı** (#3).
- **Makale tavsiyesi**: seçilen araştırmacılara bildirim gider (#2).
- **Claude ile etiket önerisi**: makale ekleme ve düzenleme formlarında (#2).
- **Proje hedefleri** ve proje düzenleme (#3).
- **CI ve QA iş akışları**, issue / PR şablonları, birim testleri (#4).
- `ALLOWED_EMAILS` ile giriş izni listesi.

- **Aranabilir etiket filtresi**: kullanım sayılarıyla; tablodaki ve makale sayfasındaki etiketler tıklanabilir.
- Etkin filtreler listenin üstünde tek tek kaldırılabiliyor; makaleden dönünce filtreler korunuyor.
- Alanlar sayfasında makale sayıları; alan işlemleri tek menüde.
- **Makale sohbeti tam metni okuyor**: Drive'daki PDF'in metni, taranmış dosyalarda PDF'in kendisi gönderilir; kapatılabilir.
- **Yapay zekâ geçmişi**: makale ve proje soruları, taslaklar, etiket ve istem önerileri yanıtlarıyla saklanır
  (`018_ai_history_references.sql` gerekir). Sayfadan çıkılsa da yanıt tamamlanıp kaydedilir.
- Referans listeleri bir kez alınıp herkes için saklanır; yeni makalelerde kendiliğinden alınır.
- Patent şirketlerinin logosu Wikipedia'dan otomatik bulunur.
- Makale sayfasında her bölümün kendi kutusu ve başlığı var.
- Referanslarda havuzda bulunan makalelerin sağında "Havuzda" bağlantısı; başlık her zaman asıl kaynağı açar.
- Birden fazla yapay zekâ anahtarı olanlar, kullanılacak olanı sohbet, etiket ve taslak düğmelerinin yanından seçebilir.
- **Uygulama olarak yükleme**: üst çubukta ve kullanıcı menüsünde.
- **Yapay zekâ seçimi**: Gemini, Claude, GPT, DeepSeek ve OpenRouter; model seçimi ve anahtar alma rehberi.
- Patent alanını düzenleme ve silme, şirketi alandan kaldırma.
- Yol haritası için patentlerden Claude taslağı (kaydetmeden önce düzenlenir).
- Makale sayfasındaki alan yolu tıklanabilir; yanında Drive klasörü bağlantısı.
- Etiket önerisi makalenin OpenAlex anahtar kelimelerini de kullanıyor; Claude anahtarı olmadan da çalışır.

- Supabase'in ücretsiz projeyi durdurmaması için günde iki kez çalışan görev (`/api/keep-alive`).

### Fixed
- Başkasının gönderdiği bağlantı, giriş yaptıktan sonra ana sayfa yerine doğrudan açılıyor.
- Klasörü olmayan alt alanlarda Drive klasörü ana alanın altına açılıyor.
- Telefonda üst çubuk ekrandan taşmıyor.
- Referans listesi yayıncının listesinden (Crossref), ön baskılarda arXiv sayfasından geliyor: eksiksiz ve makaledeki sırayla.
- İpucu kutuları kart, tablo veya ekran kenarında kesilmiyor.
- **Referans listesi** OpenAlex'in ortak kotası dolduğunda da geliyor (kayıtlar tek tek, ücretsiz sorgulanıyor).
- PDF'teki anahtar kelimeler satır sonunda kesilmiyor ("neural net-").
- Sağlam bir PDF'in ara sıra "okunamadı" sayılması (makale yüklerken bilgiler boş kalıyordu).
- **Atıf sayısı** makalenin konferans ve dergi sürümlerini birlikte sayıyor; aynı atıf iki kez sayılmıyor.
- Tam metinde tablo hücreleri birbirine yapışmıyor, üsler doğru yazılıyor ("39.2 1.0 · 10^20").
- Yapay zekâ servisi yoğunken istek hemen başarısız olmuyor: yeniden denenir, Gemini'de gerekirse yedek modele geçilir.
- Uygulama simgelerinin adresi yanlıştı; tarayıcılar yüklemeyi önermiyordu.
- Atıf kaynağı yanıt vermediğinde hata yerine kayıtlı sayı gösteriliyor.
- **Atıf sayısı** tam kayıttan (DOI / arXiv → OpenAlex) alınıyor ve o kayda sabitleniyor;
  30 gün boyunca değişmiyor, sonra yalnızca artabiliyor. Eski değerler kendiliğinden düzeltiliyor.
- Otomatik etiketlerde "context (archaeology)" gibi ilgisiz kavramlar.
- Makale silinince boş sanılan üst alanla birlikte iç içe klasörlerdeki PDF'lerin silinebilmesi.
- Yenilemede değişen atıf sayısı: kaynak sabitlendi, hata durumunda eski değer korunuyor.
- Yazar güncellemesi yarıda kalırsa makale artık yazarsız kalmıyor.
- Alan işlemlerinde yarım kalan Drive / veritabanı değişiklikleri geri alınıyor.

### Changed
- Sunucu, veritabanıyla aynı bölgede çalışıyor (`vercel.json`: Tokyo).
- Makale listesi veritabanına tek gidişle geliyor; alan, etiket ve yazar seçimi anında uygulanıyor.
- Drive istemcisi yalnızca gereken modülü yüklüyor; sorgular paralelleştirildi, arama gecikmeli.
- Google erişim token'ı artık tarayıcıya gönderilmiyor.
- Güvenlik güncellemeleri: `next` 16.5.3, `next-auth` 5.0.0-beta.32 ve bağımlılıkları.

### Migration
- `015_stability_indexes_rls.sql`, `016_patents.sql`, `017_notes_subscriptions_ai_workspace.sql`

## v1.1.0

### Added
- **Yazar bilimsel kimlik linkleme**: Makale eklerken DOI üzerinden Crossref'ten
  ORCID kimlikleri otomatik çekiliyor; `authors` tablosuna `external_id`,
  `external_source`, `profile_url` alanları eklendi (migration 014).
- **Profil linki**: Makale detay sayfasında ORCID profili olan yazarların adı
  tıklanabilir link olarak gösteriliyor.
- **Doğrulanmamış yazar uyarısı**: Ekleme sırasında profili bulunamayan yazarlar
  için ekleme sonrası toast uyarısı gösteriliyor; ekleme durdurlmaz.
- **Yeni makale bildirimi**: Makale eklendiğinde ekleyen hariç tüm üyelere
  `new_article` tipi bildirim gönderiliyor (`notifications.type` CHECK güncellendi).
- **Bildirim metinleri genişletildi**: `new_article`, `field_renamed`,
  `article_moved` tipleri `NotificationBell`'de işleniyor.
- **Aktivite log — geri al düzeltildi**: `isUndoable` kontrolü artık yalnızca
  `rename` ve `move` tiplerinde undo butonu gösteriyor; race condition fix
  (`undone_at` işlemden önce set ediliyor).
- **Move undo — hedef alan kontrolü**: Undo denemesinde kaynak alan silinmişse
  kullanıcıya açıklayıcı hata gösteriliyor.
- **`router.refresh()` activity log'da**: Undo sonrası makale detay sayfası
  server component olarak güncelleniyor.
- **PROJECT_STATE.md**: Proje durumunu özetleyen tek kaynak dosyası oluşturuldu.

### Changed
- **Drive merkezi kimlik tam uygulandı**: Tüm Drive write fonksiyonları
  (`createDriveFolder`, `uploadFileToDrive`, `deleteFileFromDrive`,
  `moveDriveFile`, `renameDriveFile`, `copyDriveFile`) user-OAuth fallback
  kaldırıldı; yalnızca `CENTRAL_DRIVE_REFRESH_TOKEN` (veya service account).
- **Yetki modeli güncellendi**: Alan yeniden adlandırma ve makale taşıma
  artık herkese açık (guard kaldırıldı); creator/owner'a bilgilendirme
  bildirimi gönderiliyor.
- **Alt alan silme**: `canDelete` guard kaldırıldı — boş alanı herkes silebilir.
- **Move-up-delete**: `canAct` guard kaldırıldı — herkese açık; admin → direkt,
  sadece kendi makaleleri → direkt, başkasının makalesi → pending onay.
- **FieldTree UI**: Rename/delete/move-up-delete butonları herkes için görünür
  (`canEdit` condition kaldırıldı).
- **Revalidation**: Rename ve move-up-delete sonrası `["articles"]` query'si
  de invalidate ediliyor; `MoveArticleDialog`'da `router.refresh()` eklendi.
- **`PendingFieldActionsPanel`**: Approve/reject sonrası articles invalidate.
- **`revalidateTag("fields", "max")`**: Next.js 16'da zorunlu ikinci arg
  düzeltildi (önceki çağrılar TypeScript hatasına yol açıyordu).
- **README**: Tam yeniden yazım — merkezi kimlik kurulumu, yeni özellikler,
  mimari ve yetki modeli açıklaması, güncel env değişkenleri.
- **`.env.example`**: `CENTRAL_DRIVE_REFRESH_TOKEN` ve `CROSSREF_CONTACT_EMAIL`
  eklendi.

### Fixed
- **FK constraint hatası** (`pending_field_actions_field_id_fkey`): Alan
  silinmeden önce `pending_field_actions` kayıtları temizleniyor;
  migration 013 `ON DELETE CASCADE` ekliyor.
- **"Silindi ama kaldı" bug**: `executeMoveUpDelete`'te `fields.delete()` hata
  kontrolü eklendi; MoveUpDeleteDialog + FieldTree artık fields + articles +
  activity-log hepsini invalidate ediyor.
- **Drive 404 graceful**: `deleteFileFromDrive` 404 döndüğünde throw etmiyor;
  merkezi hesabın göremediği eski kullanıcı klasörleri artık 500'e yol açmıyor.
- **Double undo race condition**: Undo rotasında `undone_at` işlemden önce
  `.is("undone_at", null)` koşuluyla set ediliyor.

### Migration
- `013_central_drive_and_permissions.sql`: `pending_field_actions` FK CASCADE,
  `field_renamed` ve `article_moved` bildirim tipleri.
- `014_author_enrichment_and_new_article.sql`: `authors` tablosuna
  `external_id`, `external_source`, `profile_url`; `new_article` bildirim tipi.

---

## [1.0.0] — 2026-05-31 (ilk production sürümü, tüm geçmiş commit'ler)

### Added
- **Makale havuzu**: PDF yükleme, Google Drive entegrasyonu, alan hiyerarşisi.
- **Otomatik metadata**: PDF heuristik parse + Crossref/arXiv API lookup.
- **BibTeX dışa aktarım**: Tek makale ve filtreli liste kapsamları.
- **Yazar normalize**: `authors` + `article_authors` tabloları; autocomplete.
- **Kuruluş bilgisi**: Makalelere kurum/üniversite eklenebilir; filtre.
- **Atıf sayısı**: Semantic Scholar entegrasyonu; manuel güncelleme butonu.
- **Kişisel okuma durumu**: `Okunmadı / Okunuyor / Okundu`; filtre ve sayaçlar.
- **Projeler**: Makale referansları; dosya kopyası oluşturulmaz.
- **Yorumlar**: İç içe yorum (thread); yorum sayısı rozeti.
- **Bildirimler**: Yorum bildirimleri; alan işlemi onay/red akışı.
- **Alan yönetimi**: Alt alan oluşturma, yeniden adlandırma, taşı-ve-sil;
  pending onay akışı (başkasının makalesi içeriyorsa).
- **Aktivite log**: rename/move geri alınabilir.
- **Tekrar tespiti**: DOI tam eşleşme + başlık benzerliği uyarısı.
- **Duplicate raporu**: Admin için olası tekrar grupları raporu.
- **PWA**: Tarayıcıdan masaüstüne/ana ekrana yüklenebilir.
- **Responsive UI**: Mobil kart + masaüstü tablo; tooltip; iki aşamalı silme.
- **Git Repo URL**: Makaleye kaynak kodu deposu bağlanabilir.
- **Admin yönetimi**: `ADMIN_EMAILS` env ile belirlenir; sunucu guard'ları.
