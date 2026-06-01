# Release Notes — v1.1.0

## Yeni Özellikler

### 📎 Yazar Bilimsel Kimlik Linkleme
Makale DOI'si üzerinden Crossref'e bakılıyor ve mümkünse yazarların ORCID profilleri
otomatik eşleştiriliyor. Eşleşme yapılabilen yazarlarda makale detay sayfasında isim
tıklanabilir hâle geliyor ve doğrudan ORCID profiline bağlanıyor.

DOI'si olan makalelerde çalışır; ORCID bulunamayan yazarlar için ekleme sırasında
kısa bir uyarı gösterilir, ekleme durdurlmaz.

### 🔔 Yeni Makale Bildirimi
Bir üye makale eklediğinde, ekleyen hariç tüm diğer üyeler bildirim alıyor. Bildirim
merkezinde makale başlığı + ekleyen kişi görünüyor; tıklamak makaleye götürüyor.

## Düzeltmeler

### Drive sahiplik sorunu ve 404 hatası giderildi
Başkasının oluşturduğu alan klasörünü admin silmeye çalışırken "Drive folder
deletion failed: File not found (404)" alınan hata giderildi. Artık tüm Drive
yazma işlemleri merkezi hesap üzerinden yürütülüyor; 404 durumunda işlem
durdurlmıyor, log yazılıyor ve DB tutarlı kalıyor.

### FK constraint hatası giderildi
`pending_field_actions_field_id_fkey` nedeniyle alan silerken gelen "update or
delete on table fields violates foreign key constraint" hatası giderildi.

### Aktivite log geri al (undo) düzeltildi
- Yalnızca geri alınabilen işlemlerde (rename, move) undo butonu görünüyor.
- Çift tıklama koruması eklendi — aynı işlem iki kez geri alınamıyor.
- Geri alınacak hedef alan silinmişse açıklayıcı hata gösteriliyor.
- Geri alma sonrası sayfa otomatik güncelleniyor.

### Sayfa güncelleme sorunu giderildi
Alan yeniden adlandırma ve alt alan silme sonrası makale listesi artık elle
yenilemeye gerek kalmadan güncelleniyor. Makale taşıma sonrası detay sayfasında
alan bilgisi anında güncelleniyor.

### Yetki modeli sadeleştirildi
- Alan yeniden adlandırma: artık herkes yapabilir (sadece oluşturana bildirim).
- Makale taşıma: artık herkes yapabilir (sadece yükleyene bildirim).
- Alt alan silme: kendi makaleleri → direkt; başkasının makalesi → onay akışı.
- Admin tüm bu kısıtları bypass eder.

## Yapılandırma Değişiklikleri

`.env.example` güncellendi — `CENTRAL_DRIVE_REFRESH_TOKEN` ve opsiyonel
`CROSSREF_CONTACT_EMAIL` eklendi. Mevcut `.env.local` dosyalarının güncellenmesi
gerekiyor.

---

## Yayınlama Adımları

```bash
git tag -a v1.1.0 -m "v1.1.0: author ORCID enrichment, new-article notification, drive & undo fixes"
git push origin v1.1.0
```

GitHub Releases sayfasında:
1. **Draft new release** → **Choose a tag** → `v1.1.0`
2. Release title: `v1.1.0 — Yazar ORCID, Yeni Makale Bildirimi, Drive & Undo Düzeltmeleri`
3. Bu dosyanın içeriğini yapıştır → **Publish release**
