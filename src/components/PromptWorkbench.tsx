import React, { useState } from 'react';
import { ArrowUpRight, Code2, Compass, Feather, Search } from 'lucide-react';
import type { SynthesisMode } from '../types/luxo';

type Category = 'Yaz' | 'Öğren' | 'Kodla' | 'Planla';
interface Starter {
  title: string;
  description: string;
  prompt: string;
  mode: SynthesisMode;
}
const starters: Record<Category, Starter[]> = {
  Yaz: [
    { title: 'Fikrini bir metne dönüştür', description: 'Hedef kitle, ton ve net bir ilk taslak.', prompt: 'Bir metin hazırlamak istiyorum. Önce konu, hedef kitle, yayın kanalı ve istediğim tonu sor. Yanıtlarımdan sonra güçlü bir başlık ve sade bir ilk taslak oluştur.', mode: 'yaratici-vizyon' },
    { title: 'Metnine editör gözüyle bak', description: 'Anlamı koru, anlatımı güçlendir.', prompt: 'Bir sonraki mesajımda paylaşacağım metni düzenle. Anlamını ve kişisel üslubumu koru; tekrarları azalt, belirsiz ifadeleri netleştir. Düzenlenmiş metnin ardından en önemli üç değişikliği açıkla.', mode: 'standart' },
  ],
  Öğren: [
    { title: 'Zor bir konuyu sadeleştir', description: 'Somut örneklerle, adım adım öğren.', prompt: 'Yeni bir konuyu öğrenmek istiyorum. Önce hangi konuyu öğrenmek istediğimi ve mevcut seviyemi sor. Sonra günlük hayattan bir benzetmeyle açıkla, bir örnek çöz ve anladığımı ölçmek için üç soru sor.', mode: 'akademik-kanit' },
    { title: 'İki seçeneği karşılaştır', description: 'Ölçütler, artılar ve eksiler tek tabloda.', prompt: 'İki seçeneği karşılaştırmama yardım et. Önce seçenekleri, kullanım amacımı, bütçemi ve önceliklerimi sor. Ardından artıları, eksileri ve belirsizlikleri bir tabloda sun. Kaynak gerektiren iddiaları belirt.', mode: 'akademik-kanit' },
  ],
  Kodla: [
    { title: 'Hatayı birlikte çöz', description: 'Belirtiden kök nedene, küçük adımlarla.', prompt: 'Bir yazılım hatasını çözmeme yardım et. Önce hata mesajını, ilgili kodu, kullandığım ortamı ve beklenen davranışı sor. Eksik bilgiyle kesin hüküm verme. Olası nedeni, en küçük düzeltmeyi ve doğrulama adımlarını açıkla.', mode: 'uzman-mimari' },
    { title: 'Kodunu gözden geçir', description: 'Doğruluk, okunabilirlik ve performans.', prompt: 'Paylaşacağım kodu gözden geçir. Önce dil, kullanım amacı ve kısıtları sor. Bulguları önem sırasıyla; hata, güvenlik, performans ve okunabilirlik açısından değerlendir. Her bulguya kısa gerekçe ve somut düzeltme ekle.', mode: 'uzman-mimari' },
  ],
  Planla: [
    { title: 'Fikrinden eylem planına', description: 'Öncelikler ve ulaşılabilir ilk adımlar.', prompt: 'Bir hedefi uygulanabilir bir plana dönüştürmek istiyorum. Önce hedefimi, bitiş tarihini, haftalık ayırabileceğim zamanı ve kısıtlarımı sor. Sonra öncelikli adımlar, bağımlılıklar ve başarı ölçütleriyle bir plan hazırla.', mode: 'standart' },
    { title: 'Toplantıdan aksiyona', description: 'Kararlar, sorumlular ve açık sorular.', prompt: 'Paylaşacağım toplantı notlarını kısa bir özete dönüştür. Kararları, aksiyonları, sorumluları ve tarihleri ayrı bir tabloda göster. Notlarda bulunmayan bilgileri uydurma; belirtilmemiş olarak işaretle. Açık kalan soruları listele.', mode: 'standart' },
  ],
};
const icons = { Yaz: Feather, Öğren: Search, Kodla: Code2, Planla: Compass };

export function PromptWorkbench({ onChoose }: { onChoose: (prompt: string, mode: SynthesisMode) => void }) {
  const [category, setCategory] = useState<Category>('Yaz');
  return (
    <section aria-labelledby="prompt-workbench-title" className="mb-7 overflow-hidden rounded-3xl border border-emerald-900/15 bg-[#f5f7f2] dark:border-emerald-100/15 dark:bg-[#202722]">
      <div className="p-5 sm:p-6">
        <div className="flex items-center gap-2 text-[10px] font-bold tracking-[0.18em] uppercase text-emerald-800 dark:text-emerald-300"><span className="h-1.5 w-1.5 rounded-full bg-emerald-600" /> Fikirden ilk adıma</div>
        <h2 id="prompt-workbench-title" className="mt-2 text-xl sm:text-2xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">Boş bir sayfayla başlamak zorunda değilsin.</h2>
        <p className="mt-2 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">Bir görev seç, hazır istemi kendine göre düzenle ve sohbeti başlat.</p>
        <div role="group" aria-label="Görev kategorisi" className="mt-5 flex flex-wrap gap-2">
          {(Object.keys(starters) as Category[]).map((name) => {
            const Icon = icons[name];
            return <button key={name} type="button" aria-pressed={category === name} onClick={() => setCategory(name)} className={`inline-flex min-h-10 items-center gap-2 rounded-full px-3.5 text-xs font-semibold transition-colors ${category === name ? 'bg-emerald-900 text-white dark:bg-emerald-200 dark:text-emerald-950' : 'text-neutral-600 hover:bg-emerald-900/5 dark:text-neutral-300 dark:hover:bg-white/5'}`}><Icon size={14} aria-hidden="true" />{name}</button>;
          })}
        </div>
      </div>
      <div className="grid sm:grid-cols-2 border-t border-emerald-900/10 dark:border-white/10">
        {starters[category].map((starter) => <button key={starter.title} type="button" onClick={() => onChoose(starter.prompt, starter.mode)} className="group flex items-start justify-between gap-3 p-5 sm:p-6 text-left hover:bg-white/70 dark:hover:bg-white/5 transition-colors first:border-b sm:first:border-b-0 sm:first:border-r border-emerald-900/10 dark:border-white/10"><span><span className="block text-sm font-semibold text-neutral-900 dark:text-white">{starter.title}</span><span className="mt-1 block text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">{starter.description}</span></span><ArrowUpRight size={17} aria-hidden="true" className="mt-0.5 shrink-0 text-emerald-800 dark:text-emerald-300 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" /></button>)}
      </div>
    </section>
  );
}
