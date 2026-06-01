# Changelog

Bu proje [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) formatını
ve [Semantic Versioning](https://semver.org/spec/v2.0.0.html) şemasını kullanır.

---

## [Unreleased] — v1.1.0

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
