<div align="center">

# Theo AI — Çok modelli yapay zekâ çalışma masası

**Tek arayüzde birden fazla yapay zekâ modeli:** sohbet, araştırma, görsel ve daha fazlası.

[🌐 Canlı site](https://theoai.freecode.page/) · [💻 Kaynak kod](https://github.com/luxoaiofficial/Luxo-AI) · [📦 ZIP indir](https://github.com/luxoaiofficial/Luxo-AI/archive/refs/heads/main.zip)

</div>

---

## ✨ Nedir?

**Theo AI**, farklı sağlayıcılardaki birçok dil modelini tek bir modern çalışma masasında buluşturan açık kaynaklı bir web uygulamasıdır. Google, OpenRouter, Kilo, TokenRouter ve OpenLLM gibi sağlayıcıların **çalışan modelleri** canlı olarak katalogdan alınır; yalnızca gerçekten yanıt verebilen modeller listede görünür.

> Hızlı başla 👉 **[theoai.freecode.page](https://theoai.freecode.page/)** adresine git, **Google ile devam edin** düğmesine bas ve sohbete başla.

## 🚀 Özellikler

- 🤖 **Çoklu model desteği** — Gemini, Claude, GPT, DeepSeek, Gemma, GLM ve daha fazlası; katalog her açılışta sağlayıcılardan doğrulanır.
- 💬 **Akıcı sohbet** — Markdown, kod blokları, tablolar ve akış halinde (streaming) yanıtlar.
- 🔐 **Google ile giriş** — Firebase Authentication ile güvenli, tek tıkla oturum.
- ☁️ **Sohbet geçmişi** — Sohbetlerin cihazlar arasında Firestore ile eşitlenir; ara, yıldızla, dışa aktar.
- 🗂️ **Çalışma alanı** — Projeler, belgeler, çalışma öğeleri ve geçmiş tek yerde.
- ⚔️ **Model Arenası** — İki modeli aynı soruda yan yana yarıştır.
- 🧩 **Asistanlar, istemler, iş akışları, bilgi bankası** — hazır şablonlar ve kişisel araçlar.
- 🎨 **Görsel oluşturma ve web'de arama** — sohbetin içinden doğrudan.
- 👥 **Topluluk** — duyurular, etkinlikler, forum, anketler ve makaleler.
- 🌗 **Açık / koyu tema** — sade, göz yormayan arayüz.

## 📸 Ekran görüntüleri

<div align="center">

| | |
|:---:|:---:|
| ![Alp gün batımı](public/assets/showcase/alps-sunset.jpg) | ![Uzayda astronot](public/assets/showcase/astronaut-space.jpg) |
| Görsel oluşturma örneği | Görsel oluşturma örneği |
| ![Video önizleme](public/assets/showcase/showcase-veo-poster.jpg) | |
| Video oluşturma önizlemesi | |

</div>

## 🛠️ Teknolojiler

| Katman | Kullanılan |
|---|---|
| Ön yüz | React 18, TypeScript, Vite 5, Tailwind CSS 4 |
| Kimlik doğrulama & veri | Firebase Auth, Cloud Firestore |
| Arka uç | Cloudflare Workers (`worker/index.ts`) |
| E-posta | Resend (isteğe bağlı Gmail) |
| İkonlar & görseller | lucide-react, sağlayıcı logoları |

## 📦 Kaynak kodu indir

Projenin tamamını tek dosya olarak indirmek için:

- **[⬇️ Theo AI — kaynak kodu (ZIP)](https://github.com/luxoaiofficial/Luxo-AI/archive/refs/heads/main.zip)** — her zaman güncel `main` dalını içerir.
- Ya da depo sayfasında yeşil **Code → Download ZIP** düğmesini kullan.

## ⚡ Yerelde çalıştırma

```bash
# 1. Depoyu klonla
git clone https://github.com/luxoaiofficial/Luxo-AI.git
cd Luxo-AI

# 2. Bağımlılıkları kur
npm install

# 3. Geliştirme sunucusunu başlat
npm run dev

# Üretim derlemesi
npm run build
```

Tarayıcıda `http://localhost:5173` (veya terminalde yazan adres) adresini aç.

### Ortam değişkenleri

Sağlayıcı anahtarları koda **yazılmaz**; ortam değişkeni ya da Worker sırları olarak eklenir. Ayrıntılı liste için [`.env.example`](.env.example) dosyasına bak. En sık gerekenler:

| Değişken | Açıklama |
|---|---|
| `GEMINI_API_KEY` | Google Gemini modelleri |
| `OPENROUTER_API_KEY` | OpenRouter modelleri |
| `KILO_API_KEY` | Kilo Gateway modelleri |
| `TOKENROUTER_API_KEY`, `OPENLLM_API_KEY` | TokenRouter ve OpenLLM modelleri |
| `RESEND_API_KEY`, `EMAIL_FROM` | E-posta doğrulama kodu gönderimi (isteğe bağlı) |

### Firebase

- Web yapılandırması: [`firebase-applet-config.json`](firebase-applet-config.json)
- Güvenlik kuralları: [`firestore.rules`](firestore.rules) — Firestore → **Rules** sekmesine yapıştırılıp yayınlanır.

### Cloudflare Workers

Yapılandırma [`wrangler.jsonc`](wrangler.jsonc) içindedir. `worker/index.ts` şu uç noktaları sunar: `/api/chat`, `/api/catalog`, `/api/models`, `/api/providers/status`. Sırlar Worker'ın **Secrets** bölümüne eklenir.

## 📁 Proje yapısı

```
├── src/
│   ├── components/      # Arayüz bileşenleri (sohbet, paneller, modallar)
│   ├── config/          # Model kataloğu ve sağlayıcı listesi
│   ├── server/          # Sağlayıcı adaptörleri ve platform motoru
│   ├── utils/           # Logo ve sağlayıcı kayıtları
│   ├── firebase.ts      # Firebase Auth + Firestore işlemleri
│   └── App.tsx          # Uygulama giriş noktası
├── worker/              # Cloudflare Worker (API + e-posta kodu)
├── public/              # Logolar, görseller, vitrin içerikleri
├── server.ts            # Yerel geliştirme sunucusu
├── firestore.rules      # Firestore güvenlik kuralları
└── wrangler.jsonc       # Worker yapılandırması
```

## 🤝 Katkı

Hata bildirimi, öneri ya da yeni fikir için **Issue** açabilir; kodu geliştirip **Pull Request** gönderebilirsin. Katkılarını bekliyoruz!

## 📄 Lisans

Bu proje kök dizindeki [`Lisans`](Lisans) dosyasında belirtilen şartlarla sunulur.

---

<div align="center">

**Theo AI** ile tek çalışma masasında birçok zekâ. ✦

[theoai.freecode.page](https://theoai.freecode.page/)

</div>
