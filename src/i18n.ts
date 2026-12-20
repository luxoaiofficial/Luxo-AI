// Theo AI — basit, bağımlılıksız arayüz dili katmanı (TR / EN)
// Anahtar olarak Türkçe kaynak metin kullanılır; İngilizce sözlükte yoksa Türkçe kalır.

export type AppLanguage = 'tr' | 'en';

export const APP_LANGUAGES: {
  id: AppLanguage;
  label: string;
  nativeLabel: string;
  description: string;
}[] = [
  {
    id: 'tr',
    label: 'Türkçe',
    nativeLabel: 'Türkçe',
    description: 'Arayüz ve varsayılan yanıt dili Türkçe',
  },
  {
    id: 'en',
    label: 'English',
    nativeLabel: 'English',
    description: 'Interface and default reply language in English',
  },
];

const EN: Record<string, string> = {
  // Sol menü
  'Yeni Sohbet': 'New Chat',
  'Model Sıralaması': 'Model Leaderboard',
  'Bildirimler': 'Notifications',
  'Ara': 'Search',
  'Sohbetlerde ara...': 'Search chats...',
  'Sabitlenenler': 'Pinned',
  'Bugün': 'Today',
  'Dün': 'Yesterday',
  'Önceki Günler': 'Previous Days',
  'Henüz sohbet geçmişi yok.': 'No chat history yet.',
  'Daha fazla sohbet yükle': 'Load more chats',
  'Daha fazla yükleniyor...': 'Loading more...',
  'Ayarlar': 'Settings',
  'Giriş Yap': 'Sign In',
  'Çıkış Yap': 'Sign Out',
  'Daha fazla': 'More',
  'Daha az': 'Less',
  'Kenar Çubuğunu Daralt': 'Collapse Sidebar',
  'Menüyü Kapat': 'Close Menu',
  'Yeniden adlandır': 'Rename',
  'Sabitle': 'Pin',
  'Sabitlemeyi kaldır': 'Unpin',
  'Kullanım Koşulları': 'Terms of Use',
  'Gizlilik': 'Privacy',
  'Çerezler': 'Cookies',
  'Sohbetler': 'Chats',
  'Sohbet': 'Chat',
  'Hesap': 'Account',
  'Çalışma Alanı': 'Workspace',

  // Model seçici
  'Modeller': 'Models',
  'Tümü': 'All',
  'Ücretsiz': 'Free',
  'Ücretli': 'Paid',
  'Ücretli · Plus': 'Paid · Plus',
  'Plus': 'Plus',
  'Anahtar Eksik': 'Key Missing',
  'Canlı & Hazır': 'Live & Ready',
  'Plus Planı Gerekli': 'Plus Plan Required',
  'Hızlı Seçim': 'Quick Pick',
  'Son Kullanılanlar': 'Recently Used',
  'Favoriler': 'Favorites',
  'Sadece favoriler': 'Favorites only',
  'Doğrula': 'Verify',
  'Bağlantıyı test et': 'Test connection',
  'Favorilere ekle': 'Add to favorites',
  'Favorilerden çıkar': 'Remove from favorites',
  'Gemini, OpenRouter, UnoRouter ara...': 'Search Gemini, OpenRouter, UnoRouter...',
  'Hazır': 'Ready',
  'Eksik': 'Missing',
  'Hızlı': 'Fast',
  'Muhakeme': 'Reasoning',
  'Doğrulandı': 'Verified',
  'Doğrulanamadı': 'Unverified',
  'Upstream doğrulandı': 'Upstream verified',
  'Model seçiciyi kapat': 'Close model selector',
  'Model listesinde ara': 'Search models',
  'Model aramasını temizle': 'Clear model search',

  // Sohbet alanı
  'Ne yapmak istersiniz?': 'What would you like to do?',
  'Bir web sitesi oluşturun': 'Build a website',
  'Görüntüler oluşturun': 'Generate images',
  'Görüntüler oluştur': 'Generate images',
  "Web'de Ara": 'Search the web',
  'Video oluştur': 'Generate video',
  'Sohbet başlat': 'Start a chat',
  'Daha fazlasını görüntüle': 'See more',
  'Daha azını görüntüle': 'Show less',
  'Bir şey yazın...': 'Type something...',
  'Üretilecek görseli tarif edin...': 'Describe the image to generate...',
  'Üretilecek video sahnesini tarif edin...': 'Describe the video scene to generate...',
  'Mesaj yaz...': 'Type a message...',

  // Ayarlar
  'Kişiselleştirme': 'Personalization',
  'Sistem talimatları': 'System instructions',
  'Temel üslup ve ton': 'Base style and tone',
  'Samimiyet': 'Warmth',
  'Coşku': 'Enthusiasm',
  'Başlıklar ve listeler': 'Headers and lists',
  'Emoji': 'Emoji',
  'Dil': 'Language',
  'Dil ve bölge': 'Language & region',
  'Uygulama': 'Application',
  'Görünüm': 'Appearance',
  'Yapay Zeka & Model Ayarları': 'AI & Model Settings',
  'Geri Bildirim & Destek Merkezi': 'Feedback & Support Center',
  'Eklentiler & Araçlar': 'Plugins & Tools',
  'Varsayılan': 'Default',
  'Standart akıl yürütme': 'Standard reasoning',
  'Profesyonel': 'Professional',
  'Dostane': 'Friendly',
  'İçten': 'Candid',
  'Etkili': 'Effective',
  'Dengeli': 'Balanced',
  'Derin Analitik': 'Deep Analytical',
  'Standart': 'Standard',
  'Koyu': 'Dark',
  'Açık': 'Light',
  'Sistem': 'System',
  'Geri Dön': 'Back',
  'Kaydet': 'Save',
  'Kaydediliyor...': 'Saving...',
  'Kaydedildi': 'Saved',
  'Temizle': 'Clear',
  'Varsayılana sıfırla': 'Reset to defaults',
  'Ayar ara (Gmail, Tema, GitHub, AI Model...)': 'Search settings (Gmail, Theme, GitHub, AI Model...)',
  'Ayar ara': 'Search settings',
  'Bellek': 'Memory',
};

let activeLanguage: AppLanguage = 'tr';

export function normalizeLanguage(value: unknown): AppLanguage {
  return value === 'en' ? 'en' : 'tr';
}

export function applyLanguage(value: unknown): AppLanguage {
  activeLanguage = normalizeLanguage(value);
  if (typeof document !== 'undefined') {
    document.documentElement.lang = activeLanguage;
  }
  return activeLanguage;
}

export function getAppLanguage(): AppLanguage {
  return activeLanguage;
}

/** Türkçe kaynak metni aktif dile çevirir. */
export function t(tr: string): string {
  if (activeLanguage === 'tr') return tr;
  return EN[tr] ?? tr;
}

/** Sistem istemine eklenecek varsayılan yanıt dili talimatı. */
export function getLanguageSystemRule(): string {
  return activeLanguage === 'en'
    ? 'Default response language: English. If the user writes in another language, reply in that language. Keep code identifiers in their original language.'
    : 'Varsayılan yanıt dili: Türkçe. Kullanıcı farklı bir dilde yazarsa o dilde yanıtla. Kod değişken adlarını ve teknik terimleri gerektiğinde özgün haliyle bırak.';
}
