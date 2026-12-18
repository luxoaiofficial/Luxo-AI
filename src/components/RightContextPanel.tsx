import React from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  Bot,
  Check,
  Database,
  ExternalLink,
  PanelRightClose,
  Settings,
  Swords,
  X,
} from 'lucide-react';
import type {
  AssistantPersona,
  CatalogModelEntry,
  KnowledgeDocSummary,
  ProviderConnectionStatusMap,
} from '../types/luxo';
import { formatTokenCount } from '../utils/tokenLimitsEngine';
import { ModelBrandAvatar } from './LuxoLogo';

interface RightContextPanelProps {
  isOpen: boolean;
  onClose: () => void;
  activeModelId: string;
  catalogModels: CatalogModelEntry[];
  providerStatus: ProviderConnectionStatusMap;
  zeroCostEnabled: boolean;
  activeAssistant: AssistantPersona | null;
  assistants: AssistantPersona[];
  onSelectAssistant: (assistantId: string | null) => void;
  knowledgeDocs: KnowledgeDocSummary[];
  attachedKnowledgeDocIds: string[];
  onToggleKnowledgeDoc: (docId: string) => void;
  sessionTokens: number;
  todayTokens: number;
  dailyLimitTokens: number;
  onOpenModels: () => void;
  onOpenArena: () => void;
  onOpenKnowledge: () => void;
  onOpenSettings: () => void;
}

function pricingLabelText(status?: string): string {
  switch (status) {
    case 'FREE':
      return 'Free';
    case 'FREE_TIER':
      return 'Free Tier';
    case 'PAID':
      return 'Paid';
    case 'REQUIRES_CREDITS':
      return 'Credits Required';
    case 'UNAVAILABLE':
      return 'Unavailable';
    default:
      return 'Unknown Pricing';
  }
}

export const RightContextPanel: React.FC<RightContextPanelProps> = ({
  isOpen,
  onClose,
  activeModelId,
  catalogModels,
  providerStatus,
  zeroCostEnabled,
  activeAssistant,
  assistants,
  onSelectAssistant,
  knowledgeDocs = [],
  attachedKnowledgeDocIds = [],
  onToggleKnowledgeDoc,
  sessionTokens,
  todayTokens,
  dailyLimitTokens,
  onOpenModels,
  onOpenArena,
  onOpenKnowledge,
  onOpenSettings,
}) => {
  const modelEntry =
    catalogModels.find((m) => m.id === activeModelId) || catalogModels[0];

  const isProviderConnected = modelEntry
    ? Boolean(providerStatus[modelEntry.providerId])
    : false;
  const usagePct =
    dailyLimitTokens > 0
      ? Math.min(100, Math.round((todayTokens / dailyLimitTokens) * 100))
      : 0;

  const panelBody = (
    <div className="flex flex-col h-full bg-[#faf9f5] dark:bg-[#1b1a18] text-[#1b1a18] dark:text-[#f3f2ee]">
      <div className="h-12 px-4 flex items-center justify-between border-b border-stone-200 dark:border-[#34322e] shrink-0">
        <span className="text-xs font-semibold tracking-tight text-[#1b1a18] dark:text-[#f3f2ee]">
          Model &amp; Bağlam
        </span>
        <button
          type="button"
          data-testid="right-context-close-btn"
          onClick={onClose}
          aria-label="Bağlam panelini kapat"
          className="w-8 h-8 rounded-lg flex items-center justify-center text-stone-500 hover:text-stone-900 dark:text-[#9e9b94] dark:hover:text-white hover:bg-stone-200/70 dark:hover:bg-[#2a2926] transition cursor-pointer"
        >
          <PanelRightClose className="w-4 h-4 hidden lg:block" />
          <X className="w-4 h-4 lg:hidden" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {modelEntry && (
          <section className="space-y-3">
            <div className="flex items-start gap-3">
              <ModelBrandAvatar
                name={modelEntry.name}
                logoUrl={modelEntry.logoPath}
                provider={modelEntry.providerId}
                modelId={modelEntry.id}
                accentColor={modelEntry.accentColor}
                sizeClass="w-10 h-10 rounded-xl"
              />
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-semibold text-[#1b1a18] dark:text-[#f3f2ee] truncate">
                  {modelEntry.name}
                </h3>
                <p className="text-xs text-stone-500 dark:text-[#9e9b94] truncate mt-0.5">
                  {modelEntry.providerLabel} ·{' '}
                  <span
                    className={
                      isProviderConnected
                        ? 'text-emerald-600 dark:text-[#3cc746] font-medium'
                        : 'text-amber-600 dark:text-amber-400 font-medium'
                    }
                  >
                    {isProviderConnected ? 'Bağlı' : 'API Yapılandırılmadı'}
                  </span>
                </p>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-stone-600 dark:text-[#c7c3ba]">
              {modelEntry.description}
            </p>

            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 pt-2 border-t border-stone-200/80 dark:border-[#34322e] text-xs">
              <div>
                <dt className="text-[11px] text-stone-500 dark:text-[#9e9b94]">
                  Ücretlendirme
                </dt>
                <dd className="font-medium text-[#1b1a18] dark:text-[#f3f2ee] mt-0.5">
                  {pricingLabelText(modelEntry.pricingStatus)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-stone-500 dark:text-[#9e9b94]">
                  Politika
                </dt>
                <dd className="font-medium text-[#1b1a18] dark:text-[#f3f2ee] mt-0.5">
                  {zeroCostEnabled
                    ? modelEntry.zeroCostAllowed
                      ? 'Sıfır Maliyet'
                      : 'Kısıtlı'
                    : 'Standart'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-stone-500 dark:text-[#9e9b94]">
                  Bağlam Penceresi
                </dt>
                <dd className="font-mono font-medium text-[#1b1a18] dark:text-[#f3f2ee] tabular-nums mt-0.5">
                  {formatTokenCount(modelEntry.contextLength)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-stone-500 dark:text-[#9e9b94]">
                  Maks. Çıktı
                </dt>
                <dd className="font-mono font-medium text-[#1b1a18] dark:text-[#f3f2ee] tabular-nums mt-0.5">
                  {formatTokenCount(modelEntry.maxOutputTokens)}
                </dd>
              </div>
            </dl>

            {(modelEntry.capabilities || []).length > 0 && (
              <div className="pt-2 border-t border-stone-200/80 dark:border-[#34322e]">
                <div className="text-[11px] text-stone-500 dark:text-[#9e9b94] mb-1">
                  Yetenekler
                </div>
                <p className="text-xs text-stone-700 dark:text-[#dcd9d0] leading-relaxed">
                  {(modelEntry.capabilities || []).join(' · ')}
                </p>
              </div>
            )}
          </section>
        )}

        <section className="pt-4 border-t border-stone-200 dark:border-[#34322e] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="right-panel-assistant-select"
              className="flex items-center gap-1.5 text-xs font-semibold text-[#1b1a18] dark:text-[#f3f2ee]"
            >
              <Bot className="w-3.5 h-3.5 text-stone-500 dark:text-[#9e9b94] shrink-0" />
              <span>Aktif Asistan</span>
            </label>
          </div>
          <select
            id="right-panel-assistant-select"
            data-testid="right-panel-assistant-select"
            value={activeAssistant?.id || ''}
            onChange={(e) => onSelectAssistant(e.target.value || null)}
            className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#232220] border border-stone-200 dark:border-[#34322e] text-xs text-[#1b1a18] dark:text-[#f3f2ee] focus:outline-hidden focus:border-stone-400 cursor-pointer"
          >
            <option value="">Varsayılan Asistan</option>
            {assistants.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.role})
              </option>
            ))}
          </select>
          {activeAssistant && (
            <p className="text-[11px] leading-relaxed text-stone-500 dark:text-[#9e9b94]">
              {activeAssistant.description}
            </p>
          )}
        </section>

        <section className="pt-4 border-t border-stone-200 dark:border-[#34322e] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-[#1b1a18] dark:text-[#f3f2ee]">
              <Database className="w-3.5 h-3.5 text-stone-500 dark:text-[#9e9b94] shrink-0" />
              <span>Bilgi Bağlamı</span>
            </span>
            <button
              type="button"
              onClick={onOpenKnowledge}
              className="text-[11px] font-medium text-stone-700 dark:text-[#d8d5cd] hover:underline cursor-pointer whitespace-nowrap shrink-0"
            >
              Yönet
            </button>
          </div>
          {(knowledgeDocs || []).length === 0 ? (
            <p className="text-xs text-stone-500 dark:text-[#9e9b94]">
              Henüz dizine eklenmiş belge yok. Yanıtları kaynaklandırmak için Bilgi Tabanı&apos;na dosya yükleyin.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {(knowledgeDocs || []).map((doc) => {
                const attached = attachedKnowledgeDocIds.includes(doc.id);
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => onToggleKnowledgeDoc(doc.id)}
                    className={`w-full px-2.5 py-2 rounded-lg border text-left transition flex items-center justify-between gap-2 cursor-pointer ${
                      attached
                        ? 'bg-stone-200/80 dark:bg-[#2c2b28] border-stone-400 dark:border-[#4c4943] text-[#1b1a18] dark:text-white'
                        : 'bg-white dark:bg-[#232220] border-stone-200/80 dark:border-[#34322e] text-stone-700 dark:text-[#d8d5cd] hover:border-stone-300 dark:hover:border-[#4c4943]'
                    }`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-medium truncate">
                        {doc.title}
                      </span>
                      <span className="block text-[10px] text-stone-500 dark:text-[#9e9b94] tabular-nums truncate">
                        {doc.chunkCount} parça · {doc.fileName}
                      </span>
                    </span>
                    {attached && (
                      <Check className="w-3.5 h-3.5 text-[#3cc746] shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {(sessionTokens > 0 || todayTokens > 0) && (
          <section className="pt-4 border-t border-stone-200 dark:border-[#34322e] space-y-2">
            <div className="text-xs font-semibold text-[#1b1a18] dark:text-[#f3f2ee]">
              Kullanım Özeti
            </div>
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-stone-500 dark:text-[#9e9b94]">
                  Bu oturum
                </span>
                <span className="font-mono font-medium tabular-nums">
                  {sessionTokens.toLocaleString()} tok
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-stone-500 dark:text-[#9e9b94] truncate min-w-0">
                  Bugün ({modelEntry?.name || 'Model'})
                </span>
                <span className="font-mono font-medium tabular-nums whitespace-nowrap shrink-0">
                  {todayTokens.toLocaleString()} / {formatTokenCount(dailyLimitTokens)}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-stone-200 dark:bg-[#2c2b28] overflow-hidden">
                <div
                  className="h-full bg-[#3cc746] transition-all"
                  style={{ width: `${usagePct}%` }}
                />
              </div>
            </div>
          </section>
        )}

        <section className="pt-4 border-t border-stone-200 dark:border-[#34322e] space-y-1.5">
          <div className="text-xs font-semibold text-[#1b1a18] dark:text-[#f3f2ee] mb-2">
            Hızlı İşlemler
          </div>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenModels();
            }}
            className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#34322e] bg-white dark:bg-[#232220] hover:bg-stone-100 dark:hover:bg-[#2c2b28] text-xs font-medium text-[#1b1a18] dark:text-[#f3f2ee] flex items-center justify-between gap-2 transition cursor-pointer"
          >
            <span className="flex items-center gap-2 min-w-0">
              <ArrowLeftRight className="w-3.5 h-3.5 text-stone-500 dark:text-[#9e9b94] shrink-0" />
              <span className="truncate">Tüm Modelleri Keşfet</span>
            </span>
            <ExternalLink className="w-3 h-3 text-stone-400 shrink-0" />
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenArena();
            }}
            className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#34322e] bg-white dark:bg-[#232220] hover:bg-stone-100 dark:hover:bg-[#2c2b28] text-xs font-medium text-[#1b1a18] dark:text-[#f3f2ee] flex items-center justify-between gap-2 transition cursor-pointer"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Swords className="w-3.5 h-3.5 text-stone-500 dark:text-[#9e9b94] shrink-0" />
              <span className="truncate">Model Arenasında Kıyasla</span>
            </span>
            <ExternalLink className="w-3 h-3 text-stone-400 shrink-0" />
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenKnowledge();
            }}
            className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#34322e] bg-white dark:bg-[#232220] hover:bg-stone-100 dark:hover:bg-[#2c2b28] text-xs font-medium text-[#1b1a18] dark:text-[#f3f2ee] flex items-center justify-between gap-2 transition cursor-pointer"
          >
            <span className="flex items-center gap-2 min-w-0">
              <BookOpen className="w-3.5 h-3.5 text-stone-500 dark:text-[#9e9b94] shrink-0" />
              <span className="truncate">Bilgi Tabanını Aç</span>
            </span>
            <ExternalLink className="w-3 h-3 text-stone-400 shrink-0" />
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSettings();
            }}
            className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#34322e] bg-white dark:bg-[#232220] hover:bg-stone-100 dark:hover:bg-[#2c2b28] text-xs font-medium text-[#1b1a18] dark:text-[#f3f2ee] flex items-center justify-between gap-2 transition cursor-pointer"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Settings className="w-3.5 h-3.5 text-stone-500 dark:text-[#9e9b94] shrink-0" />
              <span className="truncate">Çalışma Alanı Ayarları</span>
            </span>
            <ExternalLink className="w-3 h-3 text-stone-400 shrink-0" />
          </button>
        </section>
      </div>
    </div>
  );

  return (
    <>
      {isOpen && (
        <div
          onClick={onClose}
          className="fixed inset-0 bg-black/50 backdrop-blur-xs z-40 lg:hidden"
          aria-hidden="true"
        />
      )}
      <aside
        data-testid="right-context-panel"
        aria-label="Model ve çalışma alanı bağlam paneli"
        className={`fixed lg:static top-0 right-0 bottom-0 h-[100dvh] lg:h-full z-50 lg:z-20 border-l border-stone-200 dark:border-[#34322e] overflow-hidden transition-all duration-200 ease-out shrink-0 ${
          isOpen
            ? 'translate-x-0 w-[300px] max-w-[88vw] visible'
            : 'translate-x-full invisible pointer-events-none w-[300px] lg:w-0 lg:border-l-0'
        }`}
      >
        {panelBody}
      </aside>
    </>
  );
};
