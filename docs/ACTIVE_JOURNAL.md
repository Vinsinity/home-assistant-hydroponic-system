# Aktif yetiştirme günlüğü

0.34.0.dev4 ile günlük işler seçili alanın etrafında toplanır. Alanlarım ekranında
oda veya çadırını, onun altında yetiştirme ortamlarını tanımla. Seçili alan ve
varsayılan ortam saklanır; yeni döngü bunları kullanır.

## Günlük kullanım

1. **Genel Bakış → Bugünün günlüğü:** Ölçüm, not, su/besin kaydı, fotoğraf ve
   bakım planına buradan ulaş. Döngü başlamadan da alan günlüğü tutulabilir.
2. **Ölçüm gir:** Ölçtüğün pH, EC, sıcaklık, nem, hacim veya diğer alanları
   doldur. Ölçmediğini boş bırak. Birimler formda yazılıdır. Elle girilen değer,
   bağlı sensörün canlı ya da sağlıklı olduğunu göstermez.
3. **Su ve besin:** Eklenen/boşaltılan suyu, ürün adını, uygulanan miktarı ve
   gerekiyorsa karışım hacmini yaz. Su-besin özeti bunları ortam bazında toplar.
   Depo kapasitesi ile son ölçtüğün su hacmi ayrı bilgilerdir.
4. **Bakım planla:** Yapılacak işi, günü ve tekrarını belirle. “Yaptım” işlemi
   günlüğe düşer. Tekrarlı iş için sonraki tarih açılır; kaçırılmış her gün için
   ayrı ayrı iş çoğaltılmaz. Uyarılar Genel Bakış ve Günlük içinde görünür.
5. **Günlük:** Bugün, önceki/sonraki gün veya tüm günleri aç. Bitki filtresi o
   bitkinin farklı alanlardaki geçmişini birleştirir. Normal görünümde kayıtlar
   seçili alanla sınırlıdır; “Tüm alanları göster” ile kapsamı genişletebilirsin.
6. **Hatalı kayıt:** “Kaydı iptal et” ile nedenini yaz. Kayıt özetlerden çıkarılır;
   ilk kayıt ve iptal nedeni “Tüm kayıtlar · iptaller dahil” seçeneğinde saklanır.
   Doğru bilgiyi yeni kayıtla gir. Hasat miktarları için “Miktarı düzelt” kullanılır.

## Bitkinin yaşamı

Bitki kimliği, döngü kimliği ve fiziksel ortam farklıdır. Bitkiyi önce
Bitkilerim ekranında kaydedip daha sonra bir döngüye dahil edebilirsin.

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
Eski gün filtresinden açılan günlük formu yalnızca gün bilgisiyle kayıt tutar.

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
