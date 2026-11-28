# FutTahmin

Futbol bilgisi, oyuncu tanıma ve kadro kurma üzerine tarayıcıdan oynanan bir oyun koleksiyonu. Statik oyun arayüzü, isteğe bağlı hesap özellikleri ve yönetim işlevleri için bir Node.js servisiyle birlikte çalışır.

![FutTahmin oyun merkezi](docs/screenshots/game-hub.png)

## Oyunlar ve özellikler

| Oyun | Nasıl oynanır? |
| --- | --- |
| Oyuncu tahmini | İsim yazarak arayın ve ipuçlarıyla doğru oyuncuya ulaşın. |
| Günlük tahmin | Günün oyuncusunu tahmin ederek günlük oyunu tamamlayın. |
| Düello | Bir oyun odasına katılıp diğer oyuncuyla yarışın. |
| Draft ve kadro oyunları | Pozisyonlara uygun futbolcular seçip bir takım kurun. |
| Bingo, Connections ve Tiki-Taka-Toe | Futbolcuları lig, takım veya ortak özelliklerine göre eşleştirin. |

<details>
<summary>Oyuncu tahmini ekranı</summary>

![Oyuncu tahmini ekranı](docs/screenshots/player-guess.png)

</details>

## Yerel kurulum

Node.js 22.5 veya üzeri gerekir. Repo kökünde:

```sh
FUTTAHMIN_INSECURE_DEV=1 node server.mjs
```

PowerShell kullanıyorsanız:

```powershell
$env:FUTTAHMIN_INSECURE_DEV = "1"
node server.mjs
```

`http://127.0.0.1:8766` adresini açın. Bu ayar yerel HTTP demosu içindir. Yönetici hesabını ilk kurulumda terminalden oluşturun. Sunucu ve ters proxy ayarları kurulum belgesinde yer alır. [Kurulum belgesi](KURULUM.md)

## Proje yapısı

- `site/` — oyun sayfaları, stiller, tarayıcı kodu ve çeviriler
- `site/data/players/` — oyunların kullandığı futbolcu veri setleri
- `server.mjs` — hesaplar, oyun sonuçları, yönetim API’si ve yerel SQLite bağlantısı

Yerel çalışma veritabanı ilk çalıştırmada oluşur. Arayüz ve API değişikliklerini kontrol etmek için önce `node --check server.mjs` çalıştırın. Ardından oyun merkezini, oyuncu aramasını ve hesap girişini yerel kopyada deneyin.
