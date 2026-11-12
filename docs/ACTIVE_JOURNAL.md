# Aktif yetiştirme günlüğü

0.34.0.dev7 ile her alanın **Günlük, Bitkiler, Döngü, Alan ayarları**
sekmeleri vardır. Soldaki alan adına basarak bu çalışma alanını aç. Alanları yönet ekranında
oda veya çadırını, onun altında yetiştirme ortamlarını tanımla. Seçili alan ve
varsayılan ortam saklanır; yeni döngü bunları kullanır.

## Başlama ve alan değiştirme

1. **Alanları yönet → Alan ekle:** Çadır veya odanı adlandır, yöntemi ve medyayı seç.
   Ölçüler ve ışıklar isteğe bağlıdır. Alanla ilk ortam tek işlemde oluşturulur.
2. **Bitkiler → Bitki ekle:** Etiketini yaz, bulunduğu ortamı seç. Açık döngü
   varsa katılım seçeneği görünür; bitkiyi döngü dışında da saklayabilirsin.
3. **Döngü → Döngü oluştur:** Kayıtlı bitkilerini seç veya yeni bitkilerin türünü
   ve sayısını gir. Varsayılan ortam otomatik kullanılır. Profil zorunlu değildir.
   Günlük takibinde hedef değerler ve aşama süreleri uydurulmaz. İstersen
   “Hedef profili ve besin programı kullan” bölümünden ayrıntılı akışa geç.
4. Soldaki alan listesi tüm günlük işleri o alana taşır; her alan kendi
   açık döngüsünü ve varsayılan ortamını hatırlar. Diğer alanın döngüsü sürer.
5. **Döngü:** Açık döngünün aşamasını değiştir, yeni bitki ekle veya her
   bitkinin sonucunu belirleyerek döngüyü tamamla. Eski döngüler burada kalır.

Bitki listesi günlük filtresinden bağımsızdır. Varsayılan olarak seçili alandaki
ve henüz yerleştirilmemiş bitkiler görünür. Başka alandaki bitki önce açıkça
“Taşı / döngüye kat” işlemiyle taşınır; döngü başlatma onu sessizce taşımaz.

**Sensörler ve cihazlar, Cihaz bağlantıları, Dozaj, Yerel donanım, IoT cihazları,
Bitki kütüphanesi, Besinler, Profiller ve Fotoğraf arşivi** sol menüde ayrı ayrı
bulunur. Telefonda aynı liste menü düğmesiyle açılır.

## Günlük kullanım

1. Alanını aç, gün şeridinden tarihi seç ve doğrudan notunu yaz. Döngü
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
   Soldaki **Tüm kayıtlar** bütün alanların geçmişini açar.
5. Sağdaki **Yaklaşan işler → İş planla** ile tarihli/tekrarlı bakım oluştur.
   Kutucuğuyla tamamla, İptal ile kapat. Tamamlama günlüğe eklenir; tekrarlı
   işin sonraki tarihi açılır. Kaçırılan her gün için ayrı iş çoğaltılmaz.
6. **Günün sensör ve su özeti** ölçümleri ve su/besin toplamlarını gösterir.
   Sensörün bağlantısı ve veri kalitesi “Sensörler ve cihazlar” içinde kalır.
7. Hatalı kaydın **Ayrıntı** düğmesinden neden yazarak iptal et. Birlikte
   kaydedilen not, ölçüm, işlem ve fotoğraf tek grup olarak iptal edilir.
   İlk kayıt ve iptal nedeni “Tüm hareketler ve iptaller” filtresinde korunur.
   Hasat miktarı için “Miktarı düzelt” kullanılır.

Taslaklar bu tarayıcıda alan, gün ve filtreye göre saklanır; alan değiştirince
birbirine karışmaz. Fotoğraf dahil taslak sayfa yenilense de geri gelir.
Bağlantı kesilirse **Yeniden dene** aynı işlem kimliğini kullanır; aynı kayıt
iki kere oluşturulmaz. Kayıt sonucu belirsizken içerik değiştirilmez.
Tarayıcı verileri temizlenirse kaydedilmemiş taslaklar silinir; Pi'ye
kaydedilmiş günlük bu işlemden etkilenmez.

## Bitkinin yaşamı

Bitki kimliği, döngü kimliği ve fiziksel ortam farklıdır. Bitkiyi önce
Bitkiler ekranında kaydedip daha sonra bir döngüye dahil edebilirsin.

- **Gözlem:** Sağlık değerlendirmesi, açıklama, fotoğraf ve ölçüm bitkinin
  tarihli geçmişinde saklanır. Bu kayıt bir otomatik hastalık teşhisi değildir.
- **Taşı:** Hedef ortamı ve varsa hedef alanın açık döngüsünü seç. Tek bir
  bitkinin taşınması kaynak alandaki diğer bitkilerin döngüsünü bitirmez.
- **Kısmi hasat:** Miktar ve tartım biçimini kaydet; bitki yaşamaya devam eder.
- **Son hasat / kayıp / çıkarma:** Sonucu kaydedilen bitki arşivlenir; eski
  ölçümleri, yerleşimleri ve fotoğrafları tutulur.
- **Döngüyü tamamla:** Her bitki için sonuç seç. “Yaşamaya devam ediyor” seçilen
  bitki aynı ortamda kalır, döngü bağlantısı kapanır ve sonraki döngüde seçilebilir.
  Bitki veya döngüye bağlı açık bakım işleri kapanır; bağımsız alan işleri sürer.

Fotoğraf ve ölçümlerin kapsamı gerçekleşme zamanına göre belirlenir. Geçmişe
kayıt girerken doğru gün/saat seçilmelidir. Saat girilen formlar cihazın yerel
saatini kullanır; günlük günü kayıtlı alan/ortam saat diliminde hesaplanır.
Eski gün filtresinden açılan günlük ve fotoğraf formları seçili günü kullanır;
saat bilinmiyorsa yalnızca gün bilgisiyle kayıt tutar. Günlükte tarih seçimi
öndedir; döngü, bitki ve kayıt türü filtreleri isteğe bağlı açılır. “Filtreleri
temizle” döngü, bitki ve kayıt türü seçimini kaldırır; gün seçimi korunur.

## Saklama ve sınırlar

### Prob kurulumu ve deneme kabı

0.34.0.dev5 ile **Sensörler ve cihazlar → Prob kurulumu** üzerinden her pH, EC, DO, ORP veya
RTD kartı için probun kullanım yeri kaydedilir. Bu bir kullanıcı bildirimidir;
kartın bağlantı hatası, sayısal okuma ve kalibrasyon kaydı ayrıca gösterilir.

- **Prob takılı değil / Takılı, ölçümde değil:** Yeni sayılar yetiştirme
  ölçümü sayılmaz. Ham kart yanıtı inceleme için korunur.
- **Deneme kabında:** Sayılar görünür, ortam ve döngüyle ilişkilendirilmez;
  günlük ortalamalara katılmaz. Geçmişte “Deneme kabı ölçümleri” ile incelenir.
- **Yetiştirme ortamında:** Yeni okumalar mevcut ortam eşlemesini kullanır.
  Eşleme yoksa “Ortam seç” ile bağla. Bu seçim kalibrasyon yapmaz ve kart
  hatasını geçerli okumaya dönüştürmez.
- **Kurulum belirtilmedi:** Ek bir kullanıcı varsayımı uygulanmaz; kart
  tanısı ve mevcut ortam eşlemesi geçerlidir.

Değişiklik yeni okumalar içindir; eski değerler yeniden etiketlenmez.
Kurulum değiştiğinde yeni ölçüm beklenir. Deneme ölçümleri de zamanında
yenilenmezse eskimiş olarak gösterilir. Kalibrasyon kaydının varlığı tek başına
ölçüm doğruluğu garantisi değildir.

Bildirimlerin geçmişi günlüğe eklenir. Tam cihaz yedeği güncel prob kurulumunu
ve ham ölçümleri korur. Günlük JSON aktarımı bildirim olaylarını taşır;
başka bir cihaza aktarıldığında fiziksel prob kurulumu yeniden belirtilmelidir.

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

İsteğe bağlı `python tests/ui/garden_journey.py` ayrı, geçici bir veritabanı
kullanır; canlı Pi'ye bağlanmaz. Playwright ve Chromium gerekir.
`GROWASIST_BROWSER_PATH` tarayıcıyı, `GROWASIST_QA_OUTPUT` ekran görüntülerinin
klasörünü seçer. Günlük, birleşik kayıt, taslak, tarih/alan filtreleri, bağımsız
döngüler ve bütün menülerin 390/720/1440 piksel görünümü için senaryolar içerir.

Canlı sisteme yayın öncesi veritabanı ve fotoğraflar yedeklenir. Örnek bitkiler
ve tasarım fotoğrafları yalnızca ayrı test veritabanında kullanılır.
