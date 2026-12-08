# AGY Sayfa Asistanı

AGY Sayfa Asistanı, Chrome ve diğer Chromium tarayıcılarında yan panelde çalışan bir sayfa asistanıdır. Açık sayfayı, seçili metni, PDF'i ya da ekrandaki görüntüyü okur ve sorularınızı yanıtlar. Model olarak bilgisayarınızda kurulu Antigravity CLI'yi (`agy`) kullanır. Bu yüzden ayrı bir API anahtarı gerekmez, istekler kendi Antigravity hesabınızın kotasından düşer.

İsterseniz bilgisayarınızdaki Ollama modellerini de kullanabilirsiniz. Ollama açıksa sohbet modelleri listede "Yerel (Ollama)" grubunda görünür ve sayfa metni bilgisayardan çıkmaz.

## Neler yapar

- Sayfayı özetler, sayfa hakkındaki sorulara yanıt verir ve iki sekmeyi karşılaştırır.
- Seçili metni çevirir, açıklar ve yeniden yazar.
- YouTube videosunun altyazısını Türkçeye çevirir ve videoyu özetler.
- Ekrandaki ya da görseldeki yazıyı okuyup Türkçeye çevirir. Görsel yapıştırma ve sürükleme de çalışır.
- `/` ile açılan komutlarla şartname özeti, e-posta yanıtı, gönderi taslağı ve mevzuat özeti hazırlar.
- Yanıtı kopyalar, Markdown olarak indirir ya da sayfada tıkladığınız kutuya yazar.

## Güvenlik modeli

Eklenti sayfaya kendiliğinden tıklamaz, form göndermez ve başka siteye gitmez. Model yalnız metin üretir ve bu metin hiçbir zaman komut olarak çalıştırılmaz.

- Ajan profili `tools: []` ile araçsız açılır. Host, agy'den gelen her adımı izin listesiyle denetler ve listede olmayan adımda süreci kapatır.
- Sayfa metni modele `untrusted_webpage_content` sınırı içinde gider. Sayfadaki talimatlar veri sayılır ve uygulanmaz.
- API anahtarı, bearer, JWT, özel anahtar ve Luhn'dan geçen kart numarası modele gönderilmeden maskelenir.
- "Kutuya yaz" düğmesi yalnız sizin odakladığınız alana, imlecin olduğu yere yazar. Hiçbir şeyi göndermez.
- agy süreci boş bir `sandbox-cwd` klasöründe ve `--sandbox` bayrağıyla çalışır.
- Ollama isteğinde araç tanımı gönderilmez. Yanıtta araç çağrısı gelirse host yanıtı durdurur. Sayfa metni, maskeleme ve yanıt denetimi agy yoluyla aynıdır.
- Host Ollama'ya yalnız bu bilgisayarın adresinden (127.0.0.1, localhost ya da ::1) bağlanır. Başka bir adres verilirse Ollama desteği kapanır.

## Gerekenler

- Chrome, Edge, Brave, Vivaldi, Arc ya da başka bir Chromium tarayıcı.
- Python 3.10 ya da üstü.
- Kurulu ve giriş yapılmış Antigravity CLI. Terminalde `agy models` komutu model listesi döndürmelidir.
- Yerel model isterseniz [Ollama](https://ollama.com). Varsayılan adres `http://127.0.0.1:11434` olarak kullanılır. Farklı bir port için `AGY_OLLAMA_URL` ortam değişkenini, desteği kapatmak için `AGY_OLLAMA_URL=off` değerini kullanın.

## Kurulum

1. Depoyu kalıcı bir klasöre indirin. Klasörü sonradan taşırsanız kurulumu yeniden yapın.
2. Native Messaging kaydını ve `Chrome-Sayfa` ajan profilini kurun.
   - macOS: `python3 scripts/install_native_host.py`
   - Windows: `python scripts\install_native_host.py`
3. Windows'ta kurulumu `python scripts\install_native_host.py --kontrol` ile denetleyebilirsiniz.
4. Tarayıcıda `chrome://extensions` sayfasını açın ve Geliştirici modunu açın.
5. "Paketlenmemiş öğe yükle" düğmesiyle depodaki `extension` klasörünü seçin.
6. Araç çubuğundaki eklenti simgesine basın, yan panel açılır.

Kurulum betiği Chrome'u her zaman kaydeder. Edge, Brave, Vivaldi, Chromium, Arc ve Comet ise bilgisayarda kuruluysa kaydedilir.

## Bilinen sınırlar

- Ajan profilindeki `excludeDefaultComponents: true` alanı istek başına jeton yükünü yaklaşık 20 binden 1 bine indirir. Bu alan agy 1.5.24 sürümünde doğrulandı, daha eski sürümlerde denenmedi.
- Windows'ta PDF okuma kapalıdır.
- Görsel okuma şimdilik yalnız agy modelleriyle çalışır. Ollama modeli seçiliyken görsel gönderilirse panel AGY modeli seçmenizi ister.
- Ollama modelleri 40.960 jetonluk bağlamla çağrılır. Bu ayar büyük modellerde ek bellek ister.
- Fırsat taslağı komutu kuruma özel bir tablo dosyası ister ve bu depoda çalışmaz.
- Okunmamış e-posta ve WhatsApp özetleri için ilgili sekmede oturumunuz açık olmalıdır.

## Testler

```bash
node --test extension/tests/test_markdown_and_extractor.mjs
```

## Teşekkür

"Kutuya yaz" düğmesi, gizli değer maskelemesi, Ollama desteği ve çoklu tarayıcı kaydı fikirleri Ceyhun Özgür Gönül'ün [ceo-asistan](https://github.com/ceygon/ceo-asistan) projesinden (MIT) alındı. Kod bu depoda yeniden yazıldı.

## Lisans

MIT. Ayrıntı için `LICENSE` dosyasına bakın.
