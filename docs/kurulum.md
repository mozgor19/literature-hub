# Kendi Literature Hub'ınızı kurun

Bu rehber teknik bilgi gerektirmez. Kurulum bittiğinde makaleleriniz kendi Google Drive'ınızda, geri kalan her şey kendi veritabanınızda durur.

Kurmadan denemek ya da yalnızca küçük bir ekiple çalışmak istiyorsanız buna gerek olmayabilir: mevcut sitede **Gruplar → Yeni Grup** ile kendi kapalı alanınızı açıp arkadaşlarınızı bağlantıyla çağırabilirsiniz.

## Hangi yol size uygun?

| | A. İnternette | B. Kendi bilgisayarınızda veya sunucunuzda |
|---|---|---|
| Kimler için | Farklı yerlerden bağlanan ekipler | Tek kişi, laboratuvar veya kendi sunucusu olanlar |
| Gerekenler | Google, Supabase, GitHub ve Vercel hesabı | Google hesabı ve Docker Desktop |
| Süre | Yaklaşık 30 dakika | Yaklaşık 20 dakika |
| En büyük PDF | 4,5 MB (Vercel sınırı) | Sınır yok sayılır (64 MB) |
| Yorumlara resim ekleme | Var | Yok |

İki yolda da önce Google girişini hazırlayın.

## 1. Google girişini hazırlayın

Uygulama kimin girdiğini Google hesabından anlar ve PDF'leri Google Drive'a koyar.

1. [Google Cloud Console](https://console.cloud.google.com/projectcreate)'da yeni bir proje oluşturun. Adı önemli değil.
2. [Google Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com) sayfasında **Enable** düğmesine basın.
3. [Google Auth Platform](https://console.cloud.google.com/auth/overview) sayfasında **Get started** deyin. Uygulama adını ve e-postanızı yazın, **Audience** için **External** seçin.
4. **Data Access → Add or remove scopes** bölümünde `.../auth/drive.file` kutusunu işaretleyip kaydedin. Bu izin yalnızca uygulamanın kendi oluşturduğu dosyaları kapsar, Drive'ınızdaki diğer dosyaları göremez.
5. **Audience** sayfasında **Publish app** düğmesine basın. Uygulama "Testing" durumunda kalırsa Google izinleri 7 günde bir düşer.
6. [Clients](https://console.cloud.google.com/auth/clients) sayfasında **Create client → Web application** seçin.
   - B yolunda, kendi bilgisayarınızda kullanacaksanız:
     - Authorized JavaScript origins: `http://localhost:3000`
     - Authorized redirect URIs: `http://localhost:3000/api/auth/callback/google`
   - A yolunda ya da alan adınız varsa adres henüz belli olmayabilir. Boş bırakın, sitenin adresi belli olunca aynı biçimde ekleyin: `https://ADRESİNİZ/api/auth/callback/google`
7. Açılan penceredeki **Client ID** ve **Client secret** değerlerini bir kenara not edin.

## 2A. İnternette kurulum

### Veritabanı (Supabase)

1. [supabase.com](https://supabase.com)'da yeni bir proje açın. Bölge olarak **Northeast Asia (Tokyo)** seçin; uygulama da orada çalışır, ikisi yakın olunca site hızlı olur.
2. Soldaki **SQL Editor**'ü açın. [setup.sql](../supabase/setup.sql) dosyasının tamamını yapıştırıp **Run** deyin. "Success" yazmalı. Bu dosya yalnızca yeni ve boş bir veritabanı içindir.
3. **Project Settings → API** sayfasından şu üç değeri not edin: Project URL, `anon` anahtarı, `service_role` anahtarı. `service_role` gizlidir, kimseyle paylaşmayın.

### Site (Vercel)

1. [GitHub'daki proje sayfasında](https://github.com/mozgor19/literature-hub/fork) **Create fork** deyin. Bu size ait bir kopya oluşturur; güncellemeleri sonra tek düğmeyle alırsınız.
2. [vercel.com/new](https://vercel.com/new) adresine GitHub hesabınızla girin, `literature-hub` kopyanızın yanındaki **Import** düğmesine basın.
3. **Environment Variables** bölümünü açın. Aşağıdaki metni bir not defterine alıp eşittir işaretlerinden sonrasını doldurun, sonra tamamını kopyalayıp ilk kutuya yapıştırın; Vercel satırları kendisi ayırır.

   ```
   GOOGLE_CLIENT_ID=
   GOOGLE_CLIENT_SECRET=
   NEXTAUTH_SECRET=
   NEXT_PUBLIC_SUPABASE_URL=
   NEXT_PUBLIC_SUPABASE_ANON_KEY=
   SUPABASE_SERVICE_ROLE_KEY=
   ADMIN_EMAILS=
   ALLOWED_EMAILS=
   ```

   | Ad | Ne yazılacak |
   |---|---|
   | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | 1. adımda not ettikleriniz |
   | `NEXTAUTH_SECRET` | En az 32 karakterlik rastgele bir metin; [buradan](https://generate-secret.vercel.app/32) alabilirsiniz |
   | `NEXT_PUBLIC_SUPABASE_URL` | Supabase'deki Project URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `anon` anahtarı |
   | `SUPABASE_SERVICE_ROLE_KEY` | `service_role` anahtarı |
   | `ADMIN_EMAILS` | Yöneticinin Google e-postası |
   | `ALLOWED_EMAILS` | Girebilecek kişilerin e-postaları, virgülle; ya da `@kurum.edu.tr`. Boş kalırsa her Google hesabı girebilir |

4. **Deploy** deyin. Bitince sitenizin adresi görünür, örneğin `https://kutuphanem.vercel.app`.
5. Google'daki [Clients](https://console.cloud.google.com/auth/clients) sayfasına dönün, istemcinizi açın ve **Authorized redirect URIs** bölümüne `https://kutuphanem.vercel.app/api/auth/callback/google` adresini kendi adresinizle ekleyin.

[3. adıma](#3-ilk-giriş) geçin.

## 2B. Kendi bilgisayarınızda veya sunucunuzda

1. [Docker Desktop](https://docs.docker.com/get-started/get-docker/)'ı kurup açın.
2. [Uygulamayı indirin](https://github.com/mozgor19/literature-hub/archive/refs/heads/main.zip) ve ZIP dosyasını açın.
3. Klasördeki kurulum dosyasını çalıştırın:
   - **Windows:** `kur.bat` dosyasına çift tıklayın.
   - **macOS / Linux:** klasörde bir terminal açıp `sh kur.sh` yazın.
4. Sorulan beş soruyu yanıtlayın. Şifreler kendiliğinden üretilir ve `.env` dosyasına yazılır. Bu dosyayı saklayın ve kimseyle paylaşmayın.
5. "Hazır" yazınca <http://localhost:3000> adresini açın.

Bilgisayar yeniden açıldığında uygulama Docker ile birlikte kendiliğinden başlar.

**Ekibiniz de bağlansın istiyorsanız** bir alan adı ve sürekli açık bir sunucu gerekir, çünkü Google girişi `localhost` dışında yalnızca `https` adreslerle çalışır. Alan adını sunucunuza yönlendirin, 80 ve 443 numaralı portları açın ve ilk soruya alan adınızı yazın. HTTPS sertifikası kendiliğinden alınır.

## 3. İlk giriş

1. Siteye yönetici e-postanızla girin. Google izin ekranında **Drive** kutusunu işaretli bırakın.
2. Sağ üstte adınıza basıp **Kurulum durumu** sayfasını açın.
3. **Benim Drive'ımı ortak kütüphane yap** düğmesine basın. Drive'ınızda "Literature Hub - Ortak kütüphane" adında bir klasör oluşur.
4. **Klasörü aç** deyip klasörü ekibinizle paylaşın. Gizli makaleler bu klasöre konmaz.

Listede kırmızı satır kalmadıysa kurulum tamamdır. Boş daireler isteğe bağlıdır.

## Güncelleme ve yedek

**A yolu:** GitHub'daki kopyanızda **Sync fork** deyin; Vercel yeni sürümü yayımlar. `supabase/migrations` klasörüne yeni dosya geldiyse Supabase SQL Editor'da çalıştırın. Eksik olanları **Kurulum durumu** sayfası da söyler.

**B yolu:** Yeni sürümün ZIP dosyasını aynı klasörün üzerine açın (`.env` ve `yedekler` yerinde kalmalı) ve kurulum dosyasını yeniden çalıştırın. Veritabanı kendiliğinden güncellenir.

B yolunda veritabanı her gün `yedekler` klasörüne kopyalanır, son 14 kopya tutulur. Geri yüklemek için:

```bash
docker compose exec -T db pg_restore -U postgres -d postgres --clean --if-exists --single-transaction < yedekler/literature-hub-2026-12-25.dump
```

Bilgisayar bozulursa diye `yedekler` klasörünü ve `.env` dosyasını başka bir yerde de saklayın.

## NotebookLM

Grup ve proje sayfalarındaki **Dışa aktar** düğmesi PDF'leri, kaynakçayı ve notları tek ZIP yapar. Bunları NotebookLM'e sürükleyebilirsiniz; ayar gerekmez.

Tek tıkla aktarmayı açmak için:

1. Google Cloud'da [NotebookLM API](https://console.cloud.google.com/apis/library/notebook.googleapis.com)'sini (Google'daki adı Gemini Notebook API) etkinleştirin.
2. **Google Auth Platform → Data Access** bölümüne `https://www.googleapis.com/auth/notebook` iznini ekleyin.
3. `NOTEBOOKLM_API=1` ayarını ekleyip siteyi yeniden başlatın.

Google bu servisi önizleme olarak sunuyor. Yalnızca kişisel Google hesaplarında çalışır; kurum hesapları ZIP yolunu kullanmalıdır. İzin yalnızca düğmeye basan kişiden istenir, normal giriş değişmez.

## Site bazı ağlarda açılmıyorsa

Türkiye'de bazı operatörler zaman zaman `vercel.app` adreslerine bağlantıyı kesebiliyor. Belirtisi `ERR_SSL_PROTOCOL_ERROR` hatası ve VPN ile sorunun kalkmasıdır. İstek siteye hiç ulaşmadığı için kodla düzeltilemez; siteyi başka bir adresten de sunmak gerekir.

**Google Cloud Run (ikinci adres).** [Cloud Run](https://console.cloud.google.com/run/create)'da **Continuously deploy from a repository** seçin, GitHub kopyanızı bağlayın ve derleme türü olarak **Dockerfile** seçin.

- Bölge: `asia-northeast1`
- Kimlik doğrulama: herkese açık (giriş kontrolünü uygulama yapar)
- **CPU always allocated / instance-based billing** seçin; aksi halde yanıttan sonra süren işler yarım kalır
- Vercel'deki ayarların aynısını girin, ek olarak `NEXTAUTH_URL` değerine yeni `https://….run.app` adresini yazın
- Yeni adresi Google'daki redirect URI listesine ekleyin

İki adres aynı veritabanını kullanır, yani veriler ortaktır. Yüklemede sınır burada 32 MB'tır. Cloud Run faturalandırma hesabı ister; kullanım ücretsiz sınırı aşarsa ücret çıkar.

**Kendi alan adınız + Cloudflare.** Alan adını Vercel'e ekleyin, Cloudflare'de kaydı **Proxied** yapın ve SSL ayarını **Full (strict)** seçin. Vercel bu düzeni destekliyor ama [önermiyor](https://vercel.com/docs/security/reverse-proxy). Alan adını Cloudflare olmadan bağlamak yetmeyebilir, çünkü bağlantı yine aynı sunuculara gider.

## Sorun mu var?

| Belirti | Çözüm |
|---|---|
| Google "redirect_uri_mismatch" diyor | Sitenin adresi, sonuna `/api/auth/callback/google` eklenerek Google'daki listeye birebir girilmeli |
| "Bu özellik için veritabanı migration'ı henüz uygulanmamış" | Kurulum durumu sayfasında yazan SQL dosyasını çalıştırın |
| Giriş sonrası hemen geri atıyor | E-postanız `ALLOWED_EMAILS` listesinde mi, bakın |
| Bir hafta sonra Drive hata vermeye başladı | Google'da uygulama "Testing" durumunda kalmış: **Publish app** deyin, sonra çıkış yapıp yeniden girin |
| B yolunda site açılmıyor | Docker Desktop açık mı, bakın; sonra kurulum dosyasını yeniden çalıştırın |
