# GrowAsist 0.34 geliştirme sürümü

Bu sürüm, Raspberry Pi üzerinde cihazlardan veri toplayan ve yetiştirmeyi
tekil bitki düzeyinde kaydeden yerel uygulamadır. Home Assistant kurulumu
zorunlu değildir; mevcut Home Assistant istenirse cihaz köprüsü olur.

## Kullanım sırası

1. **Yerel donanım**: I²C hattını tara, bulunan Atlas kartlarını tanımla.
   PCA9685 bulunursa fiziksel kartın Waveshare Motor Driver HAT olup olmadığını
   doğrula. Aynı yonga farklı motor ve servo kartlarında bulunabilir.
2. **Bağlantılar**: Shelly, Tapo/Kasa, Home Assistant, MQTT veya kamerayı seç;
   erişim bilgilerini kaydet, cihazları bul ve kullanılacak olanları ekle.
   Kamera hesap bilgileri ile Tapo bulut hesabı aynı olmak zorunda değildir.
3. **Alanlarım → Alan ekle**: çadır, oda, sera veya raf için ayrı bir kayıt
   oluştur. Ölçüler ve birden fazla ışık grubu bu alana aittir. İlk ortamı
   (RDWC, coco, toprak vb.) aynı formda ekleyebilirsin; sonradan aynı alana
   başka ortamlar da eklenebilir. Ölçüler, ışıklar ve çalışma hacmi isteğe bağlıdır.
   Üstteki **Seçili alan** menüsü kalıcıdır. Her alanın varsayılan ortamı ayrı hatırlanır.
4. **Bitkilerim**: döngü veya ortam zorunluluğu olmadan bitki kaydet; gözlem
   ve fotoğraf ekle. Tür kütüphanesiyle gerçek bitki kayıtları ayrıdır.
5. **Genel Bakış**: seçili alanda yetiştirme başlat. Varsayılan ortam otomatik kullanılır; her
   döngüde yöntem/medya/ortam tekrar seçilmez. Kayıtlı bitkileri dahil edebilir
   veya yeni bitki kayıtları oluşturabilirsin. Otomatik kova numarası uydurulmaz.
   Her alan aynı anda kendi aktif döngüsünü yürütebilir. Aynı alanda ikinci aktif
   döngü başlatılmaz. Bir alanın aşama geçişi veya döngü bitişi diğer alanı etkilemez.
6. **İzleme**: sensörü ölçtüğü ortama bağla. Ölçümler o ortamın alanındaki aktif döngüde
   saklanır. Bitki geçmişinde yalnızca o tarihte bulunduğu ortamın okumaları
   gösterilir. Atama değişikliği eski ölçümleri değiştirmez.
7. **Günlük / Fotoğraflar**: döngü başlamadan da not veya fotoğraf eklenebilir.
   “Bugün” ve “Tüm günler” görünür seçimlerdir. Tüm günler ölçüm bulunan günleri
   listeler; geçersiz okumalar da gün sayımında yer alır. 60 günden eski kayıtlar
   “Daha eski günler” ile açılır. Gün seçimi ölçüm özetini ve günlük kayıtlarını
   birlikte filtreler.
8. Döngü bitince bitki kimliği aktif kalır, döngü bağlantısı ve yerleşimi kapanır.
   Aynı bitki başka döngüye dahil edilebilir. Bitki arşivleme ayrı bir işlemdir;
   önceki döngüler, gözlemler, fotoğraflar ve yerleşimler korunur.

### 0.34.0.dev2 insan incelemesi düzeltmeleri

- Ortamın döngü başlangıcındaki kopyası saklanır; sonraki ortam düzenlemeleri
  eski döngüyü değiştirmez. Açık başlangıç formundan sonra seçili ortam değişirse
  işlem durdurulur ve güncel ortamı görmen istenir.
- IoT keşfi varsayılan olarak mDNS, SSDP/UPnP, ONVIF, Tapo ve Tuya keşif
  yanıtlarını kullanır. Alt ağdaki bütün adreslerde TCP port kontrolü yalnızca
  **Geniş ağ envanteri** seçildiğinde yapılır. MAC kayıt sahibi ürün markası,
  model veya kontrol yeteneği olarak sunulmaz. Kullanıcı tanımı ve cihaz yanıtı
  ayrıdır. Görülmeyen adaylar geçmiş kayıt olarak korunur.
- Kart yanıtının zamanı, sayısal ölçüm kalitesi, kalibrasyon ve prob teşhisi
  ayrıdır. RTD'nin belgeli `-1023` kodu prob yok bildirimi olarak yorumlanır.
  pH için bağlantı tahmini yapılmaz; `pHext,?` ile sorgulanan ölçek sınırındaki
  yanıtlar kontrol gerektiren okuma sayılır, günlük ortalamaya katılmaz. Ham
  yanıt görünür. Önceki sürümün Atlas pH sınır okumaları bir kez yeniden
  değerlendirilir; ham değer, önceki kalite ve değerlendirme zamanı korunur.
  Kart prob bağlantısını ayrı bildirmiyorsa bu açıkça yazılır.
  Kaynaklar: [Atlas pH veri sayfası](https://files.atlas-scientific.com/pH_EZO_Datasheet.pdf),
  [Atlas RTD veri sayfası](https://files.atlas-scientific.com/EZO_RTD_Datasheet.pdf).

### 0.34.0.dev3 alan ve bağımsız döngü düzeltmeleri

- Global ölçü/ışık formu kaldırıldı. Alanlarım ile Alan ve ışık kısayolu aynı
  alan kayıtlarını yönetir. Alan ve ilk ortam tek işlemle kaydolur; doğrulama
  hatasında yarım alan veya ortam bırakılmaz.
- Önceki genel ölçüler tek bir “Mevcut alan” kaydına taşınır. Yeni alanlara
  kopyalanmaz. Boş ışık bilgisi sahte armatür oluşturmaz. Eski ortam kimlikleri,
  bitkiler, günlükler ve döngü başlangıcındaki bilgiler korunur.
- Döngünün başlangıcında alanın ölçüleri, tüm ışıkları ve ortam bilgileri
  saklanır. Sonraki alan düzenlemeleri bu geçmişi değiştirmez.
- Aktif döngüler alan bazında saklanır; yeniden başlatma, yedek ve içe aktarma
  bir alanın döngüsünü diğerinin yerine geçirmez. Açık formdan sonra alan veya
  döngü değişmişse eski ekranın aşama/bitiş işlemi reddedilir.
- Sensör kayıtları arayüzde seçili alandan bağımsız olarak bağlı ortamın
  alanına ve onun aktif döngüsüne yazılır. Aynı ışık kontrolü iki aktif alana atanamaz.

## Gerçek destek kapsamı

| Bağlantı | Uygulanan yetenek | Sınır |
|---|---|---|
| Shelly Gen1 / Gen2+ | Yerel durum, sensör kanalları, doğrulamalı anahtar kontrolü | Cihazın bildirdiği kanallar; her model ayrı fiziksel doğrulama ister |
| Tapo / Kasa | python-kasa üzerinden sensör ve anahtar özellikleri | Kütüphanenin tanıdığı model ve firmware; bazı modeller hesap bilgisi ister |
| Home Assistant | Sensör, binary sensor, anahtar ve kamera köprüsü | Cihaz önce HA'da çalışmalı; yerel/bulut bağımlılığı aynen korunur |
| MQTT | Durum/komut konuları açıkça eşlenen sensör ve anahtarlar | Broker ve kanal eşlemesi gerekir; genel MQTT discovery uygulanmadı |
| Kameralar | ONVIF Media1, HTTP fotoğraf, sınırlı RTSP kare alma | PTZ, ses, sürekli video kaydı ve ONVIF Media2 bu sürümde yok |
| Atlas EZO I²C | PH, EC, DO, RTD, ORP, CO2, O2, HUM, PRS, FLO, RGB okuma | Çıkış ve birimler modele göre sorgulanır; özel UART/USB/OEM serileri ayrı sürücü gerektirir |
| Atlas kalibrasyonu | PH, EC, DO, RTD, ORP, HUM için modelin sunduğu adımlar | Diğer modellerde katalogda gösterilen okuma/durum sınırları geçerlidir |
| Atlas EZO-PMP / PMPL | Kimlik, kalibrasyon durumu, ölçüm kabında kalibrasyon ve sınırlı pompalama | Sürekli/açılışta dozaj ve otomatik besleme yok |
| Waveshare Motor Driver HAT | PCA9685 aday tanıma, iki DC kanal, ölçümlü kalibrasyon ve sınırlı deneme | Fiziksel kart tipi onaylanır; genel PCA9685'e Waveshare pinleri uygulanmaz |
| Diğer IoT | HA köprüsü veya uygun MQTT eşlemesi | Ağda keşfedilmek tek başına kullanılabilir sürücü veya kontrol yetkisi sağlamaz |

Zigbee/Thread/Bluetooth cihazları için uygun radyo veya ağ geçidi gerekir.
Doğrudan Tuya, her markanın özel bulut protokolü, bütün Atlas ürün serileri ve
Home Assistant'ın tüm entegrasyonlarının birebir yeniden yazılması bu sürümün
tamamlandığı anlamına gelmez. Destek kataloğu uygulanan yetenekleri ve sınırları
ayrı gösterir. Protokol testinden geçmek fiziksel ürün sertifikasyonu değildir.

## Ölçüm ve kontrol davranışı

- Geçersiz, ulaşılmayan veya bayat ölçüm güncel sayı olarak gösterilmez.
  RTD `-1023` prob bağlantısı hatasıdır. Su dışında duran pH probunun sayısal
  yanıtı gerçek rezervuar ölçümü olarak yorumlanmamalıdır.
- Günlük ortalamalar zaman ağırlıklıdır; kopuk süreleri doldurmaz. En düşük,
  en yüksek ve kapsanan zaman yüzdesi birlikte verilir. Grafik veri boşluğunun
  üzerinden çizgi geçirmez. Ham geçmiş sorgusu en yeni 10.000 kayıtla sınırlıdır.
- Şu anda ham ölçümler otomatik silinmez. Uzun dönemli kurulumda depolama
  kapasitesi ve yedekler izlenmelidir; günlük özet tabloları ayrıca kalıcıdır.
- Otomatik yetiştirme kontrolü kapalıdır. Anahtar kontrolü taze, doğrulanmış
  kanal ve açık kullanıcı işlemi ister. Pompa işlemleri süre/hacimle sınırlıdır,
  kapanışta durdurulur ve kalibrasyon fiziksel ölçümle ilişkilendirilir.
- Bağlantı sırları genel durum ve günlük JSON dışa aktarımına girmez. Tam
  veritabanı yedeği bu bilgileri içerir; fotoğraflı `backup-bundle` özel tutulur.

## Veri ve geliştirme

Çalışma alanları aynı yetkili API'yi kullanır. `tracking.py` ortam, bağımsız bitki, döngü bağlantısı ve
konum geçmişini; `telemetry.py` ölçümleri ve günlük özetleri; `media.py` fotoğraf
dosyalarını; `monitoring.py` okuma döngüsünü; `features.py` uygulama işlemlerini
yönetir. Adaptörler `growasist/adapters/`, model kataloğu `atlas_catalog.py`
içindedir. Ölçüm döngüsü tam durum revizyonu üretmez.

`backup` tutarlı SQLite yedeğidir. `backup-bundle` aynı anda alınan veritabanı
ve onun referans verdiği fotoğrafları checksum manifestiyle paketler. Günlük
JSON dışa aktarımı taşınabilir yetiştirme/bitki/yerleşim kayıtlarını içerir;
telemetri, fotoğraf baytları veya bağlantı sırlarının yedeği değildir. Eski
JSON içe aktarımı güncel bitki yerleşiminin üzerine sessizce yazamaz.

Resmi protokol kaynakları: [Atlas veri sayfaları](https://atlas-scientific.com/embedded-solutions/),
[Shelly](https://shelly-api-docs.shelly.cloud/),
[python-kasa](https://python-kasa.readthedocs.io/en/stable/),
[Home Assistant REST](https://developers.home-assistant.io/docs/api/rest/),
[Paho MQTT](https://eclipse.dev/paho/files/paho.mqtt.python/html/),
[ONVIF Media](https://www.onvif.org/specs/srv/media/ONVIF-Media-Service-Spec-v1606.pdf).

Geriye uyumluluk için eski `circuits` / `circuit_id` anahtarları ve kimlikleri
korunur; yeni ortam uçları `/tracking/environments/save` ve
`/tracking/environments/select` kullanılır. Alanlar için `/tracking/areas/save`
ve `/tracking/areas/select` uçları vardır. `domain_version: 3` projeksiyonu
`areas`, `selected_area_id`, alan başına `selected_environment_id`, ortamda
`area_id` ve bitki döngü bağlantılarını içerir. Döngü koleksiyonunda `scope: area`
ve `selected_area_id` bulunur; `active_id` yalnız seçili alanın aktif döngüsüdür.
Eski devreler RDWC/su
ortamı olarak okunur; kimlikleri, ölçümleri ve geçmiş olayları değiştirilmez.
Daha önce arşivlenmiş bitkiler kendiliğinden yeniden açılmaz.

0.34.0.dev2 doğrulaması: 302 otomatik test; masaüstü ve mobil Chromium'da
boş günlük, bağımsız bitki/gözlem/fotoğraf, kalıcı ortam seçimi, aynı bitkiyle iki
döngü, eski günlük, sensör kalite ayrımı ve tarama kapsamı akışları kontrol edildi.
Fiziksel motor veya priz çalıştırılmadı.

0.34.0.dev3 doğrulaması: 313 otomatik test; son küçük düzenlemelerden sonra
alan, bitki takibi ve HTTP servisinin ilgili 62 testi yeniden geçti. Chromium'da
iki farklı alan/ışık kurulumu, eşzamanlı döngüler, yeniden açılma, bağımsız aşama
ve bitiş, aynı alanda ikinci ortam ve kalıcı varsayılan seçimi kontrol edildi.
390 px mobil ekranda boş ölçü ve ışıkla alan oluşturma da doğrulandı.
