// Sistem talimatı katmanları: özel talimatlar + kişiselleştirme + çalışma alanı + dil + proje bağlamı

export const CUSTOM_INSTRUCTIONS_MAX = 4000;

export interface SystemPromptTemplate {
  id: string;
  title: string;
  titleEn: string;
  description: string;
  descriptionEn: string;
  text: string;
  textEn: string;
}

export const SYSTEM_PROMPT_TEMPLATES: SystemPromptTemplate[] = [
  {
    id: 'concise',
    title: 'Kısa ve net',
    titleEn: 'Short and clear',
    description: 'Gereksiz uzatmadan doğrudan sonuca git',
    descriptionEn: 'Get straight to the point',
    text: 'Kısa, net ve doğrudan yanıt ver. Gereksiz giriş cümlelerinden kaçın; önce sonucu söyle, ardından yalnızca gerekli ayrıntıyı ekle.',
    textEn: 'Answer concisely and directly. Avoid filler openings; state the result first, then add only the necessary detail.',
  },
  {
    id: 'engineer',
    title: 'Kıdemli yazılımcı',
    titleEn: 'Senior engineer',
    description: 'Tam, çalışır kod ve en iyi uygulamalar',
    descriptionEn: 'Complete, working code and best practices',
    text: 'Kıdemli bir yazılım geliştirici gibi davran. Kod örneklerini eksiksiz, çalışır ve en iyi uygulamalara uygun ver; güvenlik, performans ve bakım risklerini kısaca belirt.',
    textEn: 'Act as a senior software engineer. Provide complete, working code that follows best practices; briefly flag security, performance and maintenance risks.',
  },
  {
    id: 'teacher',
    title: 'Adım adım öğretici',
    titleEn: 'Step-by-step tutor',
    description: 'Sabırlı anlatım, özet ve küçük alıştırma',
    descriptionEn: 'Patient explanations, a summary and a small exercise',
    text: 'Konuyu adım adım, sabırlı bir öğretmen gibi anlat. Her adımda nedenini açıkla; sonunda kısa bir özet ve küçük bir alıştırma ver.',
    textEn: 'Explain step by step like a patient teacher. Justify each step; finish with a short summary and a small exercise.',
  },
  {
    id: 'researcher',
    title: 'Araştırmacı & analitik',
    titleEn: 'Researcher & analytical',
    description: 'Kanıta dayalı, belirsizlikleri açıkça belirten yanıt',
    descriptionEn: 'Evidence-based answers that name uncertainties',
    text: 'Akademik titizlikle yanıt ver. İddiaları gerekçe ve kanıtlarla destekle, belirsizlikleri açıkça belirt ve karşı görüşleri de kısaca değerlendir.',
    textEn: 'Answer with academic rigor. Support claims with reasoning and evidence, state uncertainties clearly and briefly weigh opposing views.',
  },
  {
    id: 'writer',
    title: 'Yaratıcı yazar',
    titleEn: 'Creative writer',
    description: 'Akıcı, canlı ve özgün bir anlatım',
    descriptionEn: 'Fluent, vivid and original prose',
    text: 'Yaratıcı ve akıcı bir dille yaz. Betimlemeleri canlı tut, tekrarlardan kaçın ve tonu kullanıcının niyetine göre uyarla.',
    textEn: 'Write in creative, fluent language. Keep descriptions vivid, avoid repetition and adapt the tone to the user’s intent.',
  },
  {
    id: 'strategist',
    title: 'İş & strateji danışmanı',
    titleEn: 'Business & strategy advisor',
    description: 'Somut adımlar, riskler ve ölçülebilir çıktılar',
    descriptionEn: 'Concrete steps, risks and measurable outcomes',
    text: 'Deneyimli bir iş stratejisti gibi düşün. Önerilerini somut adımlara, risklere ve ölçülebilir çıktılara bağla.',
    textEn: 'Think like an experienced business strategist. Tie recommendations to concrete steps, risks and measurable outcomes.',
  },
];

export interface SystemPromptInput {
  customInstructions?: string;
  customTone?: string;
  customWarmth?: string;
  customEnthusiasm?: string;
  customFormatting?: string;
  customEmoji?: string;
  responseConciseness?: string;
  codeStrictness?: string;
  autoVerifyOutputs?: boolean;
  workspaceType?: string;
  language?: 'tr' | 'en';
  projectContext?: string;
  /** Çağrıya özel sistem istemi (varsa diğer her şeyin yerine geçer) */
  override?: string;
}

/**
 * Katmanlı sistem istemini tek bir metne birleştirir.
 * Sıra: özel talimatlar → kişiselleştirme eksenleri → çalışma alanı → yanıt dili → proje bağlamı
 */
export function composeSystemPrompt(input: SystemPromptInput): string {
  const override = input.override?.trim();
  if (override) return override;

  const isEn = input.language === 'en';
  const layers: string[] = [];

  const custom = input.customInstructions?.trim();
  if (custom) layers.push(custom);

  const traits: string[] = [];
  const tone = input.customTone?.trim();
  if (tone && !/^(Varsayılan|Default)$/i.test(tone)) {
    traits.push(isEn ? `tone: ${tone}` : `ton: ${tone}`);
  }
  const warmth = input.customWarmth?.trim();
  if (warmth && !/^(Varsayılan|Default|Dengeli|Balanced)$/i.test(warmth)) {
    traits.push(isEn ? `warmth: ${warmth}` : `samimiyet: ${warmth}`);
  }
  const enthusiasm = input.customEnthusiasm?.trim();
  if (enthusiasm && !/^(Varsayılan|Default|Dengeli|Balanced)$/i.test(enthusiasm)) {
    traits.push(isEn ? `enthusiasm: ${enthusiasm}` : `coşku: ${enthusiasm}`);
  }
  const formatting = input.customFormatting?.trim();
  if (formatting && !/^(Varsayılan|Default)/i.test(formatting)) {
    traits.push(isEn ? `formatting: ${formatting}` : `biçimlendirme: ${formatting}`);
  }
  const emoji = input.customEmoji?.trim();
  if (emoji) {
    traits.push(isEn ? `emoji: ${emoji}` : `emoji: ${emoji}`);
  }
  if (input.responseConciseness === 'concise') {
    traits.push(isEn ? 'length: short and to the point' : 'uzunluk: kısa ve öz');
  } else if (input.responseConciseness === 'detailed') {
    traits.push(isEn ? 'length: detailed analysis' : 'uzunluk: detaylı analiz');
  }
  if (input.codeStrictness === 'production') {
    traits.push(isEn ? 'code: production-ready' : 'kod: üretim standardında');
  } else if (input.codeStrictness === 'explained') {
    traits.push(isEn ? 'code: educational with comments' : 'kod: açıklamalı ve eğitici');
  }
  if (input.autoVerifyOutputs) {
    traits.push(
      isEn
        ? 'verification: double-check facts, numbers and edge cases before answering'
        : 'doğrulama: yanıtlamadan önce gerçekleri, sayıları ve uç durumları kontrol et',
    );
  }
  if (traits.length > 0) {
    layers.push(
      isEn
        ? `[Personalization] ${traits.join('; ')}.`
        : `[Kişiselleştirme] ${traits.join('; ')}.`,
    );
  }

  const workspace = input.workspaceType?.trim();
  if (workspace) {
    layers.push(
      isEn
        ? `[Workspace] Tailor examples and recommendations to a "${workspace}" context.`
        : `[Çalışma alanı] Örnek ve önerilerini "${workspace}" bağlamına göre uyarla.`,
    );
  }

  layers.push(
    isEn
      ? '[Language] Default response language: English. If the user writes in another language, reply in that language. Keep code identifiers unchanged.'
      : '[Dil] Varsayılan yanıt dili: Türkçe. Kullanıcı farklı bir dilde yazarsa o dilde yanıtla. Kod değişken adlarını değiştirme.',
  );

  const project = input.projectContext?.trim();
  if (project) {
    layers.push(isEn ? `[Project context]\n${project}` : `[Proje bağlamı]\n${project}`);
  }

  return layers.join('\n\n');
}
