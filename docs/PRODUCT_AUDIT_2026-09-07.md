# GrowAsist: gerçek yetiştirme akışı incelemesi

7 Eylül 2026 · İlk inceleme: 0.34.0.dev3 · Kod: 5fcbd4e24b83

## Uygulanan günlük iyileştirmeleri · 0.34.0.dev4

Bu bölüm ilk incelemenin ardından yapılan işleri kaydeder. Aşağıdaki ilk
inceleme bulguları, kontrol sistemi için kalan kapsamı korumak amacıyla saklanır.

- B1–B2: Anahtar olayları cihaz/kanalın alanına yazılır; anlık okuma aynı
  bağlamı korur. Atanmamış donanım seçili alana mal edilmez.
- B3: Yeni arayüz bitki seçmeden/kaydetmeden döngü başlatmaz. Görünen sayı
  güncel bitki bağlantılarından hesaplanır; eski başlangıç anlık görüntüleri korunur.
- B4: Açık hedef döngüye veya döngü dışında bir ortama taşıma, eski üyelikleri
  kapatıp yeni bağlantıyı tek işlemde kurar. Eski ölçüm/fotoğraf konumu korunur.
- B5: Kısmi hasat, son hasat, kayıp, çıkarma ve yaşamaya devam etme ayrılır.
  Yeni bitiş formunda devam eden bitki fiziksel ortamında kalır. Hasat miktarı,
  birimi ve tartım biçimi saklanır; miktar ayrı düzeltme kaydıyla düzeltilebilir.
- Günlük: Birimli elle ölçümler, sağlık gözlemleri, saatli olaylar, alan/bitki/
  döngü/gün/tür filtreleri, iptal geçmişi, su-besin toplamları ve kayıt sayfalaması.
- Bakım: Tarihli, tek seferlik veya tekrarlı işler; tamamlanan işin günlük kaydı;
  tamamlamada sonraki işin açılması; iptal; ilgili bitki/döngü bittiğinde iş kapatma.
- Manuel su hacmi kapasiteden ayrı tutulur. İşlem toplamı tüketim/buharlaşma
  ölçülmeden güncel tank hacmi olarak sunulmaz. Besin kaydı ürün adını içerir.
- Sensör özetleri ve fotoğraflar alan seçimine uyar; bitki geçmişi tüm alanlara uzanır.

Doğrulama: 324 otomatik test; ayrı veritabanında masaüstü ve 390 px mobil
akışları, yeniden yükleme, iki alan, düzeltmeler, fotoğraf ve yaşam döngüsü.
Gerçek cihaz anahtarlaması test edilmedi; adaptör taklitleri kullanıldı.
Kullanım: [Aktif yetiştirme günlüğü](ACTIVE_JOURNAL.md).

Yerel otomatik ışık/kimyasal kontrolü, dış bildirim teslimatı, Zigbee eşleştirme,
şişe stokları, reçete motoru ve gözetimsiz arıza yönetimi bu sürümde tamamlanmış
özellikler olarak sunulmaz. Bakım hatırlatmaları uygulama içinde gösterilir.

## İlk inceleme · 0.34.0.dev3

GrowAsist bugün alan/ortam kaydı, bağımsız bitki kimliği, döngü günlüğü,
cihaz okuma ve sınırlı manuel kontrol sunuyor. Gözetimsiz yetiştirmeyi yöneten
bir kontrol sistemi henüz tamamlanmış değil. Ürünün bir sonraki önceliği
kullanıcının her gün vereceği bakım kararlarını desteklemek ve cihaz işlemlerinin
doğru alana bağlanmasını sağlamak olmalı.

Canlı Raspberry Pi üzerinde 14 görünüm okundu; uygulama kodu incelendi.
Bitki taşıma, bitkisiz döngü, su ekleme ve cihaz/günlük eşlemesi ayrı, geçici
veritabanında denendi. Cihaz anahtarlama denemesinde adaptör taklidi kullanıldı;
fiziksel cihaza komut gönderilmedi. Bu çalışma ürün incelemesidir; aşağıdaki
eksikler bu incelemede giderilmiş değildir.

## Mevcut kurulum ve çalışan temel

İnceleme anında canlı sistemde bir alan, bir ortam, sıfır bitki ve sıfır döngü
vardı. Bağlantı hesabı ve kayıtlı ağ cihazı yoktu. pH okuması kontrol gerektiren,
RTD okuması geçersiz olarak bildiriliyordu. Bu gözlem fiziksel olarak hangi
ekipmanın satın alındığını veya masada bulunduğunu belirlemez.

Raspberry Pi servisi çalışıyor, saat eşzamanlı ve günlük yedek zamanlayıcısı
aktif. Son yedek tetiklenmesi 7 Eylül 03:23; sonraki tetiklenme 8 Eylül 03:27
olarak göründü. Bu zamanlayıcı bilgisi, tek başına son yedeğin geri yükleme
doğrulamasının kanıtı değildir. Canlı sayfalarda JavaScript hatası görülmedi.

Korunması gereken mevcut yetenekler:

- Alan başına ölçüler, ışık grupları, ortamlar ve kalıcı varsayılan seçim.
- Aynı anda birden fazla alanda bağımsız döngüler ve başlangıç bilgileri.
- Bağımsız bitkiler, tarihli yerleşimler, notlar ve fotoğraflar.
- Ham sensör geçmişi grafiği, günlük özet, ölçüm kalitesi ve veri boşlukları.
- Atlas kimliği/kalibrasyonu ve uygun kartlarda RTD sıcaklık eşlemesi.
- Shelly/Tapo yerel adaptörleri; MQTT, kamera ve isteğe bağlı HA bağlantıları.
- Sınırlı pompa denemeleri, ölçümlü kalibrasyon, tekrar çalıştırmayı engelleyen
  işlem kayıtları ve kapanışta durdurma mekanizmaları.
- SQLite, değiştirilemeyen günlük olayları ve fotoğrafları kapsayan yedek altyapısı.

## Önce düzeltilmesi gereken davranışlar

| Kimlik | Doğrulanan davranış | Yetiştirmedeki etkisi | Kabul koşulu |
|---|---|---|---|
| B1 | A seçiliyken B ortamına bağlı anahtarın işlemi `grow_A` günlüğüne yazıldı. | Başka alandaki müdahaleyi yanlış döngüde görürüm. | Cihaz/kanalın fiziksel ataması olayın alanını ve döngüsünü belirler; atanmamış cihaz işlemi genel kayıttır. |
| B2 | Anahtar işleminden sonraki anlık okuma `circuit_id` ve `cultivation_id` olmadan kaydedildi. | Sonraki normal okumaya kadar ölçümün alan bağlantısı kaybolabilir. | Manuel komut sonrasındaki okuma da normal izleme ile aynı bağlamdan geçer. |
| B3 | Bitki seçmeden ve yeni bitki oluşturmayı kapatarak başlayan döngü, sıfır bitki kaydına rağmen “1 bitki” taşıyor. | Kullanıcı bitkilerinin gerçekten kaydedildiğini sanabilir. | Bitkisiz döngü açıkça planlama/taslak durumundadır veya en az bir bitki seçimi istenir; görünen sayı gerçek bağlantılardan gelir. |
| B4 | Aktif bitki, fideden ana alana taşınmak istendiğinde önce döngüyü tamamlaması isteniyor. | Normal fide–şaşırtma–ana yetiştirme akışı kesiliyor. | Bitkinin kimliği ve ömrü korunur; kaynak/destinasyon döngü bağlantıları ile tarihli taşıma birlikte kaydolur. |
| B5 | Döngü bitişinde bitki aktif kalıyor; ayrı hasat sonucu veya verim kaydı yok. | Tek sefer hasat edilen bitki ile yaşamaya devam eden bitki ayırt edilemiyor. | Döngü bitişinde bitki bazında devam/hasat/kayıp/çıkarma seçilebilir; kısmi hasat bitkiyi kapatmaz. |

B1 ve B2 kontrol işlemleri öncesinde giderilmeli. B4 mevcut bir koruma kuralının
ürün akışındaki eksikliğidir; sadece kuralı kaldırmak doğru çözüm olmaz.
Hedef alandaki döngü, bitkinin biyolojik aşaması ve iki alanın sensör geçmişi
birlikte korunmalıdır.

Kod dayanakları:
[switch_device ve _audit_action](../growasist/features.py),
[döngü başlangıcı](../growasist/service.py),
[move_plant ve finish_cultivation_plants](../growasist/tracking.py).
İzole yeniden üretim çıktısı çalışma makinesinde
`/tmp/ga-grow-audit/scenarios.json` içindedir.

## Yetiştiren kişinin ihtiyaçları

| Günlük soru / işlem | Bugünkü durum | Gerekli tamamlayıcı iş |
|---|---|---|
| “Bu alan yetiştirmeye hazır mı?” | Ortam ve döngü oluşturulabilir; sensör/ekipman hazırlığı ayrı ekranlarda. | Yönteme göre hazır/eksik/bilinmiyor listesi; manuel takip, izleme ve otomatik kontrol hazırlığı ayrı değerlendirilir. |
| “Bugün ne yapmalıyım?” | Son olaylar, ölçümler ve profil hedefleri var. | Vadesi gelen bakım işleri, geciken kontroller, anormal durumlar ve son müdahalenin etkisi aynı ana ekranda. |
| “Gece su azaldı mı, pompa durdu mu?” | Ölçüm toplanıyor; alarm durum makinesi ve bildirim teslimatı yok. | Süreklilik şartlı eşikler, veri kaybı alarmı, alarmın açılma/onarılma kaydı, sessize alma ve teslimat durumu. |
| “Işık bugün gerçekten kaç saat yandı?” | Profilde ışık hedefi var; uygulanan yerel program yok. | Alan/ışık grubu başına program; hedef ile doğrulanmış çalışma süresi ayrı; yeniden başlatma ve manuel müdahale davranışı belirli. |
| “Hava ve su koşulları birbirinden farklı mı?” | Sensörler tek ortam ataması kullanıyor. | Hava sensörleri alanı; su sensörleri ilgili tank/ortamı temsil eder. Birden fazla tank ve sulama kaynağı açıkça modellenir. |
| “Tanka ne kadar su koydum, şimdi ne kadar var?” | Su ekleme/değiştirme miktarı günlük olayı; güncel hacim defteri yok. | Çalışma kapasitesi, ölçülen seviye ve hesaplanan hacim ayrı. Dolum, boşaltım, ekleme, tank karışımı/çözelti partisi ve belirsizlik kaydı. |
| “Hangi besinden ne kadar ekledim?” | Ürün kataloğu ve olay kaydı var. | Ürün ve çözelti partisine bağlı hazırlama reçetesi; önerilen/komutlanan/ölçülen miktar ayrımı; şişe stoğu ve tükenme takibi. |
| “Bu ölçüme güvenebilir miyim?” | Ham yanıt, veri kalitesi, kalibrasyon durumu ve bazı kompanzasyonlar var. | Kararlılık, kalibrasyon tarihi/bakımı, doğru tankla eşleme, manuel referans karşılaştırması; bilinmeyen durumların açık gösterimi. |
| “El ölçeriyle ölçtüğüm pH/EC'yi nereye yazacağım?” | Serbest not yazılabiliyor; birimli ve kaynak etiketli manuel ölçüm formu yok. | Değer, birim, ölçüm zamanı, el ölçeri/kalibrasyon bilgisi ve ortam; otomatik sensör verisinden ayırt edilen geçmiş. |
| “Bitkim gerçekten nasıl gelişiyor?” | Tür/çeşit/etiket, not ve fotoğraf var. | Ekim, çıkış, şaşırtma tarihleri; büyüme ölçüleri, kök/yaprak gözlemi, sağlık durumu ve aynı noktadan fotoğraf karşılaştırması. |
| “Zararlı veya kök problemi başladı mı?” | Serbest gözlem yazılabiliyor. | Yapılandırılmış belirti, etkilenen bitki/alan, başlangıç tarihi, yapılan müdahale, takip tarihi ve sonuç kaydı. Fotoğraftan kesin teşhis iddiası olmamalı. |
| “Hasatta ne elde ettim?” | Döngü tamamlanıyor; hasat aşaması etiketi var. | Tarihli bitki/parti hasadı, kısmi hasat, ağırlık/adet, kayıp nedeni ve yetiştirmeye göre uygun sonuç ölçütleri. |
| “Bir sonraki döngüyü neye göre iyileştireceğim?” | Geçmiş kayıtlar korunuyor. | Verim, süre, tüketim, hedef dışında geçen zaman ve uygulanan değişikliklerin döngüler arası karşılaştırılması. |

RDWC, coco ve toprak aynı bakım formuna zorlanmamalı. RDWC'de dolaşım,
su/oksijen ve tank çözelti geçmişi öne çıkar. Coco/toprakta sulama miktarı,
sıklığı, kap/medya hacmi ve varsa drenaj gözlemleri farklı kayıtlar gerektirir.
Tür, yetiştirme yöntemi ve aşama değiştikçe hedeflerin kaynağı ve kullanıcı
tarafından değiştirilme geçmişi gösterilmelidir. Tek bir evrensel pH/EC hedefi
kullanılmamalı; OSU'nun tablosunda da ürünlere göre farklı hedefler yer alır.
[OSU pH/EC rehberi](https://extension.okstate.edu/fact-sheets/electrical-conductivity-and-ph-guide-for-hydroponics)

Su kaynağının pH, EC ve alkalinitesi ayrıca kaydedilmeli. EC toplam iyon
yoğunluğu hakkında bilgi verir; tek tek besinlerin miktarını veya eksikliğini
tek başına belirlemez. Bu nedenle yalnız bir EC okumasından kesin besin reçetesi
çıkarılmamalı. Karıştırma sonrası kararlı okuma ve işlem sonrası yeniden ölçüm
hazırlama akışına dahil edilmeli.
[OSU besin ve su yönetimi](https://extension.okstate.edu/fact-sheets/electrical-conductivity-and-ph-guide-for-hydroponics)

Bakım görevleri sadece “not yaz” olmamalı: kök/yaprak inceleme, tesisat kontrolü,
temizlik ve bir sonraki kontrol tarihi kaydedilmeli. Minnesota Extension'ın
bakım rehberi de tesisat, bitki sağlığı, su seviyesi ve temizlik kontrollerini
birlikte ele alır. Rehberdeki NFT'ye özgü sıklıklar tüm RDWC sistemlerine otomatik
kopyalanmamalı.
[UMN küçük ölçekli hidroponik yetiştirme](https://extension.umn.edu/garden-and-home/yard-and-garden/gardening-in-minnesota/small-scale-hydroponics)

## Kontrol ve arıza davranışı

RDWC kurulumu için önce şu ölçüm/görev kapsamı netleştirilmeli: pH ve EC,
su sıcaklığı, düşük/yüksek su seviyesi, kaçak, dolaşımın gerçekten gerçekleşmesi,
hava sıcaklığı/nemi ve kök bölgesinin havalandırılması. Çözünmüş oksijen ölçümü
havalandırmayı nicel izlemeyi güçlendirir. Sensör bulunmayan yerde manuel kontrol
açıkça gösterilmeli; sistem o koşulu doğrulanmış saymamalı. Bu liste satın
alınacak belirli modellerin listesi değildir; canlı uygulamada tanımlı olmayan
ekipmanın fiziksel olarak bulunmadığı sonucu çıkarılmadı.

Işıkta armatürün watt değeri ile bitkiye ulaşan ışık aynı bilgi değildir.
Sonraki aşamada ölçülmüş PPFD, günlük ışık toplamı ve sensör yerleşimi
eklenebilir. Sadece marka/model veya watt bilgisinden kesin ışık miktarı
üretilmemeli.

Otomatik motor `engine_enabled=false`. Mevcut uygulamada kaydedilen besin
aralığı, karıştırma ve yeniden ölçüm beklemelerini işleten dozaj akışı yok.
Manuel pompa denemelerinin kendi sabit hacim/süre sınırları var; bunlar,
ekrandaki bütün “dozaj güvenlik sınırları” ayarlarının uygulandığı anlamına gelmiyor.
Waveshare kanalları ile Atlas pompa işlemleri de iki farklı ekranda bulunuyor.

Gerçek otomatik kontrolün kabul koşulları:

1. Her pompa/valf için bağlı sıvı, hedef tank/ortam ve görevi açıkça kayıtlıdır.
2. Kritik girdi geçersiz/eskiyse buna bağlı işlem başlamaz; diğer alanın sağlıklı
   işlemleri gereksiz yere durdurulmaz.
3. Su seviyesi ve dolaşım koşulları, tek işlem ve günlük toplam sınırlar ile
   karışım/yeniden ölçüm sırası uygulanır. Aynı komut tekrarlandığında ikinci
   kez sıvı verilmez. Mevcut tek kullanımlık işlem kimliği temeli korunur.
4. Komutun alındığı, cihazın açık olduğu ve suyun gerçekten aktığı birbirinden
   ayrılır; “priz açık” tek başına akış veya doz doğrulaması değildir.
5. Kullanıcı işi durdurabilir. Güvenli durum ekipmana göre tanımlanır; bütün
   cihazları gelişigüzel kapatmak havalandırma/dolaşımı da kesebilir.
6. Servis, ağ ve güç kaybından sonra bekleyen işlerin ne olacağı bellidir.
   Belirsiz kalmış bir doz açılışta otomatik tekrar edilmez.

Pi tamamen kapalıyken aynı Pi kendi kapanışını uzaktan bildiremez. Bu durum
için bağımsız izleme ve gerekiyorsa yedek güç düşünülmeli. Bunun yanında
GrowAsist ekranında son başarılı yedek, disk doluluğu, saat durumu ve bağlantı
kayıpları görünmeli. Mevcut systemd yeniden başlatma ve günlük yedek altyapısı
yeniden yazılmadan kullanılabilir.

## IoT desteğini yetiştirme açısından tamamlama

İhtiyaç, bir IP adresini listede görmekten sonra başlar. Her cihazda kullanıcı
şu zinciri tamamlayabilmeli: cihaz kimliği → gerçek kanal/yetenek → hangi alan
veya tank → yetiştirmedeki görev → bağlantı/arıza davranışı.

- Çoklu prizde her çıkış farklı ekipman olabilir. Sadece cihazın tek bir
  “ışık” rolü olması yeterli değildir; kanal başına görev ve alan gerekir.
- Kamera için anlık görüntü temeli var. Bitki/alan eşlemesi, zamanlanmış
  fotoğraf, aynı açıdan karşılaştırma, saklama sınırı ve isteğe bağlı timelapse
  henüz günlük takip deneyimi olarak tamamlanmamış.
- Mevcut MQTT desteği elle konu/kanal eşlemesi istiyor. Zigbee dongle takmak
  tek başına otomatik cihaz katılımını sağlamaz.
- Önerilen yerel genişleme: aynı Pi üzerinde Zigbee2MQTT ve MQTT broker,
  GrowAsist tarafında kanal/yetenek aktarımı, eşleştirme ekranı, pil ve
  erişilebilirlik takibi. Bu seçenek Home Assistant kurulumu gerektirmez;
  GrowAsist entegrasyonu ayrıca geliştirilmelidir.
  [Zigbee2MQTT kurulum gereksinimleri](https://www.zigbee2mqtt.io/guide/getting-started/)
- Dongle seçiminde koordinatör firmware'i, desteklenen adaptör ailesi ve
  hedef cihazın tam modeli kontrol edilmeli. “RP5 uyumlu” etiketi yeterli
  uyumluluk kanıtı değildir.
  [Desteklenen adaptörler](https://www.zigbee2mqtt.io/guide/adapters/)

## Önerilen geliştirme sırası

| Sıra | Teslimat | Bittiğinin kanıtı |
|---|---|---|
| 1 | B1–B3 veri doğruluğu; alan/tank/kanal ilişkileri; başlangıç hazırlık ekranı | İki alandaki müdahaleler doğru günlükte; kayıtlı bitki sayıları tutarlı; bilinmeyen durum “hazır” görünmüyor. |
| 2 | Günlük iş listesi, hedef dışı durumlar ve alarm/bildirim | Sensör kesintisi ve eşik aşımı testinde doğru alan uyarısı, teslimat ve normale dönüş kaydı. |
| 3 | Gerçek ışık programı ve ekipmana göre arıza davranışı | İnternet kesintisi ve Pi yeniden başlamasından sonra doğrulanmış program; yanlışlıkla yinelenen işlem yok. |
| 4 | Bitki taşıma/şaşırtma, sağlık ve hasat akışları; su/besin defteri | Bir domatesin fide alanından ana alana taşınması, günlük bakımı ve birden fazla tarihte hasadı aynı geçmişte tamamlanabiliyor. |
| 5 | Yerel Zigbee keşfi ve daha geniş kanal desteği | Seçilen gerçek sensör, çoklu priz ve kamera modeliyle kurulumdan kopma/yeniden bağlanmaya kadar test. |
| 6 | Ölçüme bağlı otomatik dozaj ve iklim kontrolü | Tank bazındaki bütün işlem koşulları ve arıza senaryoları önce simülasyonda, sonra ölçüm kabıyla fiziksel olarak doğrulanmış. |
| 7 | Kanıta dayalı asistan, tüketim/verim kıyasları | Öneri; kullandığı ölçümü, zamanı, yapılan son işlemi ve belirsizliği gösteriyor; eksik veriden doz uydurmuyor. |

Ürünün başarı ölçütü: kullanıcı bir sabah uygulamayı açtığında hangi alanın
iyi gittiğini, hangisinde neyin eksik olduğunu, bugün ne yapması gerektiğini
ve yaptığı işin sonucunu tek akışta anlayabiliyor. Kontrol özelliği açıldığında
aynı akış, verilen komutun uygulanıp uygulanmadığını da doğrulayabiliyor.
