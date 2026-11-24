# Aktif yetiştirme günlüğü

0.34.0.dev16 ile bütün yetiştirme tek alandadır. Sol menüden **Günlük,
Bitkiler, Döngü ve Alan ayarları** doğrudan açılır. Alan seçimi veya alanlar
arasında geçiş yoktur. Tek çadırın tek yetiştirme ortamı vardır. RDWC, coco veya toprak yöntemi,
medya ve çalışma hacmi Alan ayarlarında bir kez düzenlenir. Ortam listesi,
seçimi veya ikinci ortam ekleme yoktur.

## Başlama

1. **Alan ayarları → Düzenle:** Alanın adını, ölçülerini, ışıklarını, yöntemini,
   medyasını, hacmini ve saat dilimini tek formda belirle.
2. **Bitkiler → Bitki ekle:** Etiketini yaz; bitki çadırına eklenir. Açık döngü
   varsa katılım seçeneği görünür; bitkiyi döngü dışında da saklayabilirsin.
3. **Döngü → Döngü oluştur:** Kayıtlı bitkilerini seç veya yeni bitkilerin türünü
   ve sayısını gir. Çadırın yetiştirme ayarları otomatik kullanılır. Profil zorunlu değildir.
   Günlük takibinde hedef değerler ve aşama süreleri uydurulmaz. İstersen
   “Hedef profili ve besin programı kullan” bölümünden ayrıntılı akışa geç.
4. **Döngü:** Açık döngünün aşamasını değiştir, yeni bitki ekle veya her
   bitkinin sonucunu belirleyerek döngüyü tamamla. Eski döngüler burada kalır.

Bitki listesi günlük filtresinden bağımsızdır. Bütün bitkiler aynı alanda
listelenir; konum gerekiyorsa yalnızca kova/saksı etiketi girilir.

**İzleme, Dozaj, Yerel donanım, IoT cihazları,
Bitki kütüphanesi, Besinler, Profiller ve Fotoğraf arşivi** sol menüde ayrı ayrı
bulunur. Telefonda aynı liste menü düğmesiyle açılır.

## Günlük kullanım

1. Günlüğü aç, gün şeridinden tarihi seç ve doğrudan notunu yaz. Döngü
   başlamadan da hazırlıkları kaydedebilirsin. “Tüm günler” geçmişi açar;
   bu görünümde yazılan yeni kayıt bugüne eklenir.
2. Aynı nota **Fotoğraf**, **Ölçüm** ve **İşlem** ekleyebilirsin. Tek Kaydet
   hepsini birlikte saklar. Ölçmediğin değerleri boş bırak; birimler formda yazılıdır.
   Elle girilen değer sensörün canlı ya da sağlıklı olduğunu göstermez.
3. **İşlem:** Su ekleme/değişimi, besin veya pH uygulaması, ölçülen su hacmi,
   bakım ve kalibrasyon kaydı. Depo kapasitesi ile ölçülen su hacmi ayrıdır.
   Bu kayıtlar pompa veya başka fiziksel cihaz çalıştırmaz.
4. Notun hedefi varsayılan olarak alan genelidir; istersen bir bitki seç.
   “Kayıtları filtrele” içinden döngü, bitki veya işlem türünü daralt.
   **Tüm günler** bütün yetiştirme geçmişini açar.
5. Sağdaki **Yaklaşan işler → İş planla** ile tarihli/tekrarlı bakım oluştur.
   Kutucuğuyla tamamla, İptal ile kapat. Tamamlama günlüğe eklenir; tekrarlı
   işin sonraki tarihi açılır. Kaçırılan her gün için ayrı iş çoğaltılmaz.
6. **Günün sensör ve su özeti** ölçümleri ve su/besin toplamlarını gösterir.
   Sensörün bağlantısı ve veri kalitesi “İzleme” içinde kalır.
7. Hatalı kaydın **Ayrıntı** düğmesinden neden yazarak iptal et. Birlikte
   kaydedilen not, ölçüm, işlem ve fotoğraf tek grup olarak iptal edilir.
   İlk kayıt ve iptal nedeni “Tüm hareketler ve iptaller” filtresinde korunur.
   Hasat miktarı için “Miktarı düzelt” kullanılır.

Taslaklar bu tarayıcıda gün ve filtreye göre saklanır. Fotoğraf dahil taslak
sayfa yenilense de geri gelir. Eski alana ait taslaklar da **Kaydedilmemiş
taslaklar** bölümünden ayrı ayrı açılır; birbirinin üzerine yazılmaz.
Bağlantı kesilirse **Yeniden dene** aynı işlem kimliğini kullanır; aynı kayıt
iki kere oluşturulmaz. Kayıt sonucu belirsizken içerik değiştirilmez.
Tarayıcı verileri temizlenirse kaydedilmemiş taslaklar silinir; Pi'ye
kaydedilmiş günlük bu işlemden etkilenmez.

## Bitkinin yaşamı

Bitki kimliği, döngü kimliği ve fiziksel ortam farklıdır. Bitkiyi önce
Bitkiler ekranında kaydedip daha sonra bir döngüye dahil edebilirsin.

- **Gözlem:** Sağlık değerlendirmesi, açıklama, fotoğraf ve ölçüm bitkinin
  tarihli geçmişinde saklanır. Bu kayıt bir otomatik hastalık teşhisi değildir.
- **Konum / döngü:** Kova veya saksı konumunu ve döngüye katılımı düzenle. Bir bitkinin taşınması
  diğer bitkilerin döngüsünü bitirmez.
- **Kısmi hasat:** Miktar ve tartım biçimini kaydet; bitki yaşamaya devam eder.
- **Son hasat / kayıp / çıkarma:** Sonucu kaydedilen bitki arşivlenir; eski
  ölçümleri, yerleşimleri ve fotoğrafları tutulur.
- **Döngüyü tamamla:** Her bitki için sonuç seç. “Yaşamaya devam ediyor” seçilen
  bitki aynı ortamda kalır, döngü bağlantısı kapanır ve sonraki döngüde seçilebilir.
  Bitki veya döngüye bağlı açık bakım işleri kapanır; bağımsız alan işleri sürer.

Fotoğraf ve ölçümlerin kapsamı gerçekleşme zamanına göre belirlenir. Geçmişe
kayıt girerken doğru gün/saat seçilmelidir. Saat girilen formlar cihazın yerel
saatini kullanır; günlük günü çadırın saat diliminde hesaplanır.
Eski gün filtresinden açılan günlük ve fotoğraf formları seçili günü kullanır;
saat bilinmiyorsa yalnızca gün bilgisiyle kayıt tutar. Günlükte tarih seçimi
öndedir; döngü, bitki ve kayıt türü filtreleri isteğe bağlı açılır. “Filtreleri
temizle” döngü, bitki ve kayıt türü seçimini kaldırır; gün seçimi korunur.

## Saklama ve sınırlar

### Cihazlar ve ölçümler

0.34.0.dev13 ile cihazların iş akışı üç bölümde toplanır:

- **İzleme:** Canlı değerler ve ölçüm geçmişi. Satırda 4, 5 veya 6 küçük kart
  gösterilebilir. EC kartında TDS/ppm büyük, diğer kanallar yanında küçük görünür.
  Bağlantı hataları, geçersiz veya eskimiş ölçümler açıkça belirtilir.
  Kartın **Grafik** düğmesi hemen altındaki grafiği açar. Ölçüm seçerek EC,
  TDS, pH, sıcaklık ve diğer sensör kanallarının 1/6/24 saat veya 7/30 günlük
  geçmişini görebilirsin. **Karşılaştır** aynı ölçüm ve birimdeki ikinci sensörü
  ekler. Uzun aralıklar bütün dönemi kapsar; çizgi ölçüm ortalamalarını, soluk
  aralık minimum–maksimum değerleri gösterir. Kesintiler birleştirilmez.
  Grafik üzerinde gezinerek veya zaman çubuğuyla değerleri incele.
  Açık İzleme ekranında grafik yaklaşık 30 saniyede bir yenilenir.
- **Yerel donanım:** Kablolu kartı tara/tanımla; satırındaki **Kalibrasyon** ile
  Atlas işlemlerini aç. **Ayarlar** içinde cihaz adını ve kart seçeneklerini düzenle.
  Motor kartının **Ayarlar** bölümünde kanal bazında pompa kalibrasyonu vardır.
  Kalibrasyon düğmesiyle pencereyi açmak karta komut göndermez; uygulama ayrı
  onay gerektirir. Kartın kalibrasyon kaydı doğruluk garantisi değildir.
- **IoT cihazları:** Cihazı ağda bul veya **Cihaz ekle** ile Shelly, Tapo/Kasa
  ya da kamera bağlantısını tanımla. Erişim bilgilerini kaydettikten sonra
  **Cihazları doğrula** ile kullanılacak cihazları seç. Bağlı cihazın ayarlarında
  erişim bilgilerini düzenle. Eski `#connections` adresi
  buraya yönlenir; ayrı bir Cihaz bağlantıları menüsü yoktur.

**Cihaz ekle → Gelişmiş bağlantılar** isteğe bağlıdır. Home Assistant köprüsü,
başka bir Home Assistant sunucusundaki cihazları aktarır; MQTT, bu protokolle
veri gönderen cihazları bir mesaj sunucusu üzerinden bağlar. Shelly/Tapo ve
kameraların doğrudan yerel bağlantıları için bunları kurmak gerekmez.

Probun kullanım yeri için ayrıca “deneme / ölçümde / takılı değil” seçimi yoktur.
Yeni okumaların kalitesi cihaz sürücüsünün yanıtından gelir. Eski kullanıcı
bildirimleri yeni sayıları gizlemez veya kayıtlı ortam bağlantısını kaldırmaz.
Tüm I²C ve IoT cihazlarının yeni ölçümleri otomatik olarak tek çadırın
yetiştirme ortamına bağlanır; kanal bazında ortam seçimi yapılmaz.

Eski ölçümler, bildirim olayları ve kalibrasyonlar korunur. Önceden `test`
olarak kaydedilen sayılar ortak ölçüm geçmişinde görülebilir; eski kayıtların
kalitesi ve ortam/döngü bağlantıları geriye dönük değiştirilmez. Önceden günlük
ortalamalarına dahil olmayan bu kayıtlar sonradan ortalamalara eklenmez.

### Yedekleme

Yeni günlük ve bakım olayları mevcut yerel veritabanına yazılır. Günlük dışa
aktarımı bakım/hasat/düzeltme geçmişini içerir. Fotoğraf dosyaları tam cihaz
yedek paketinde bulunur; günlük JSON dosyası fotoğraf dosyalarının yerine geçmez.

Bu ekranlardaki su, besin ve bakım kayıtları fiziksel pompa/anahtar komutu
çalıştırmaz. Otomatik dozaj, ışık programı veya telefon bildirimi kurulmuş gibi
bir durum gösterilmez. Gerçek donanım doğrulaması ayrıca yapılır.

## Geliştirici doğrulaması

İş akışları `tests/test_garden_workflows.py`, birleşik kaydın tamamının
saklanması/geri alınması ve güvenli tekrar `tests/test_notebook.py`, HTTP
kimlik doğrulaması `tests/test_feature_http.py` ile kontrol edilir.

`tests/test_single_area.py` eski alanların birleştirilmesini, tekrar çalıştırmayı,
başlangıç bilgilerinin korunmasını ve dışa/içe aktarımı kontrol eder.
İsteğe bağlı `python tests/ui/single_area.py` geçici veritabanında eski alanın
fotoğraflı günlüğünü ve taslağını açar; alan ayarlarını, bitkiyi, günlüğü, döngüyü ve 12 menüyü
masaüstü ve telefonda doğrular. Canlı Pi'ye bağlanmaz. Playwright ve Chromium
gerekir. `GROWASIST_BROWSER_PATH` tarayıcıyı, `GROWASIST_QA_OUTPUT` ekran
 görüntülerinin klasörünü seçer.

### Eski kurulumdan geçiş

Eski kurulumların çoklu alan/ortam verisi yalnızca `legacy_workspace.py`
geçiş katmanında birleştirilir. Günlük uygulama tek alan ve tek yetiştirme
ayarını kullanır. Eski kimlikler fotoğraf ve ölçüm geçmişi için okunabilir;
arayüzde eski alanlar, ortamlar veya bunlar arasında geçiş bulunmaz.

Alan ayarları tek `POST /api/v1/settings/growing-area` isteğiyle kaydedilir.
Eski alan/ortam oluşturma, seçme ve kanalın ortamını değiştirme API'leri kaldırılmıştır.
İkinci alan veya ortam içe aktarmayla da eklenemez. Aynı anda tek döngü açıktır;
biten döngülerin bitkileri sonraki döngüye seçilebilir.

Bir eski kurulumda eşzamanlı birden fazla açık döngü varsa geçiş kayıtları
kapatmaz veya silmez; açık bir hata ile durur. Böyle bir kurulum yayın öncesi
incelenmeli, döngüler kullanıcıyla birlikte tamamlanmalıdır. Bu geçişten önce
tam yedek alınır; canlı kayıtlarla deneme yapılmaz.

Canlı sisteme yayın öncesi veritabanı ve fotoğraflar yedeklenir. Örnek bitkiler
ve tasarım fotoğrafları yalnızca ayrı test veritabanında kullanılır.

Cihaz akışları için `tests/ui/device_workspaces.py`, geçici veritabanı ve sahte
IoT yanıtlarıyla menü birleşimini, kalibrasyon erişimini, otomatik ortam bağlamını ve
mobil görünümü kontrol eder. Canlı donanıma kalibrasyon/pompa komutu göndermez.

Tek ortam davranışı `tests/test_single_environment.py` ile kontrol edilir.
İkinci ortam API veya içe aktarma yoluyla da eklenemez. Bu kısıtlama cihaz
sayısını sınırlamaz; her sensör, pompa ve IoT cihazı kendi kimliğiyle çalışır.

### Bitki kütüphanesi

Üretici / tohum bankası filtresi çeşitleri daraltır; arama bunun içinde çalışır.
2026.11.25 katalog güncellemesi Anesia Seeds için 82 photoperiod ve 40 autoflower
çeşit adı ekler. Anesia Seeds ve Amnesia Seeds ayrı üreticilerdir. İsimler ve
kategori bilgisi üreticinin resmi kataloğundan gelir; karışık paketler çeşit
olarak eklenmez. Kullanıcının değiştirdiği kayıtlar katalog güncellemesinde korunur.
Bu katalog yalnızca kimlik bilgisidir; hedef değer veya otomasyon ayarı içermez.
