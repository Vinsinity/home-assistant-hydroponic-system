# Aktif yetiştirme günlüğü

0.34.0.dev6 ile günlük kullanım **Bugün, Günlük, Bitkiler, Döngüler, Alanlar**
ekranlarında toplanır. Alanlar ekranında
oda veya çadırını, onun altında yetiştirme ortamlarını tanımla. Seçili alan ve
varsayılan ortam saklanır; yeni döngü bunları kullanır.

## Başlama ve alan değiştirme

1. **Alanlar → Alan ekle:** Çadır veya odanı adlandır, yöntemi ve medyayı seç.
   Ölçüler ve ışıklar isteğe bağlıdır. Alanla ilk ortam tek işlemde oluşturulur.
2. **Bitkiler → Bitki ekle:** Etiketini yaz, bulunduğu ortamı seç. Açık döngü
   varsa katılım seçeneği görünür; bitkiyi döngü dışında da saklayabilirsin.
3. **Bugün → Döngü başlat:** Kayıtlı bitkilerini seç veya yeni bitkilerin türünü
   ve sayısını gir. Varsayılan ortam otomatik kullanılır. Profil zorunlu değildir.
   Günlük takibinde hedef değerler ve aşama süreleri uydurulmaz. İstersen
   “Hedef profili ve besin programı kullan” bölümünden ayrıntılı akışa geç.
4. Üstteki **Seçili alan** menüsü tüm günlük işleri o alana taşır; her alan kendi
   açık döngüsünü ve varsayılan ortamını hatırlar. Diğer alanın döngüsü sürer.
5. **Döngüler:** Açık döngünün aşamasını değiştir, yeni bitki ekle veya her
   bitkinin sonucunu belirleyerek döngüyü tamamla. Eski döngüler burada kalır.

Bitki listesi günlük filtresinden bağımsızdır. Varsayılan olarak seçili alandaki
ve henüz yerleştirilmemiş bitkiler görünür. Başka alandaki bitki önce açıkça
“Taşı / döngüye kat” işlemiyle taşınır; döngü başlatma onu sessizce taşımaz.

Donanım ve kütüphaneler masaüstünde **Cihazlar ve ayarlar**, telefonda **Diğer**
bölümündedir. Mevcut bağlantı, dozaj ve profil işlevleri buradan erişilebilir.

## Günlük kullanım

1. **Bugün → Bugünün işleri:** Ölçüm, not, su/besin kaydı, fotoğraf ve
   bakım planına buradan ulaş. Döngü başlamadan da alan günlüğü tutulabilir.
2. **Ölçüm gir:** Ölçtüğün pH, EC, sıcaklık, nem, hacim veya diğer alanları
   doldur. Ölçmediğini boş bırak. Birimler formda yazılıdır. Elle girilen değer,
   bağlı sensörün canlı ya da sağlıklı olduğunu göstermez.
3. **Su ve besin:** Eklenen/boşaltılan suyu, ürün adını, uygulanan miktarı ve
   gerekiyorsa karışım hacmini yaz. Yapılandırılmış su/besin kayıtlarında açıklama isteğe bağlıdır.
   Su-besin özeti bunları ortam bazında toplar.
   Depo kapasitesi ile son ölçtüğün su hacmi ayrı bilgilerdir.
4. **Bakım planla:** Yapılacak işi, günü ve tekrarını belirle. “Yaptım” işlemi
   günlüğe düşer. Tekrarlı iş için sonraki tarih açılır; kaçırılmış her gün için
   ayrı ayrı iş çoğaltılmaz. Uyarılar Bugün ve Günlük içinde görünür.
5. **Günlük:** Bugün, önceki/sonraki gün veya tüm günleri aç. Bitki filtresi o
   bitkinin farklı alanlardaki geçmişini birleştirir. Normal görünümde kayıtlar
   seçili alanla sınırlıdır; “Tüm alanları göster” ile kapsamı genişletebilirsin.
6. **Hatalı kayıt:** “Kaydı iptal et” ile nedenini yaz. Kayıt özetlerden çıkarılır;
   ilk kayıt ve iptal nedeni “Tüm kayıtlar · iptaller dahil” seçeneğinde saklanır.
   Doğru bilgiyi yeni kayıtla gir. Hasat miktarları için “Miktarı düzelt” kullanılır.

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
temizle” seçili alanın tüm günlük geçmişini yeniden gösterir.

## Saklama ve sınırlar

### Prob kurulumu ve deneme kabı

0.34.0.dev5 ile **İzleme → Prob kurulumu** üzerinden her pH, EC, DO, ORP veya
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

Temel iş akışı testleri `tests/test_garden_workflows.py` içindedir. İsteğe bağlı
`python tests/ui/garden_journey.py` tarayıcı senaryosu ayrı, geçici bir veritabanı
oluşturur; canlı Pi'ye bağlanmaz. Playwright ve Chromium gerekir. Yüklü bir
tarayıcıyı seçmek için `GROWASIST_BROWSER_PATH`, ekran görüntülerinin klasörü
için `GROWASIST_QA_OUTPUT` kullanılabilir.

Senaryo iki alan, bağımsız döngüler, kayıtlı ve yeni bitkiler, not/ölçüm/su kaydı,
gözlem, bakım tamamlama, geçmiş tarihli fotoğraf, aşama değişimi, döngü bitirme,
yaşayan bitkilerle yeniden başlama ve 390/720/1440 piksel ekranları kapsar.
