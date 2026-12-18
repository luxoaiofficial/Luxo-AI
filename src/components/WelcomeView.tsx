import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowUp,
  ChevronDown,
  LayoutGrid,
  MessageCircle,
  PanelLeft,
} from 'lucide-react';
import {
  CatalogModelEntry,
  DailyModelTokenUsage,
  LuxoModelId,
  LuxoUser,
  ModelTokenLimitOverride,
  ProviderConnectionStatusMap,
} from '../types/luxo';
import { DEFAULT_PROVIDER_STATUS, DEFAULT_WORKING_MODEL_ID } from '../utils/tokenLimitsEngine';
import { TheoLogo } from './LuxoLogo';
import {
  ModelSelectorDropdown,
  ModelTestOutcome,
} from './ModelSelectorDropdown';

interface WelcomeViewProps {
  onGoogleSignIn: () => Promise<void>;
  onOpenAuthModal?: () => void;
  onOpenUpgradeModal?: () => void;
  onSkipToGuest: () => void;
  onOpenSidebar?: () => void;
  onOpenConnectors?: () => void;
  onStartWithPrompt?: (prompt: string) => void;
  activeModelId?: LuxoModelId;
  onSelectModel?: (modelId: LuxoModelId) => void;
  catalogModels?: CatalogModelEntry[];
  providerStatus?: ProviderConnectionStatusMap;
  providerEnvMap?: {
    GEMINI_API_KEY?: boolean;
    OPENROUTER_API_KEY?: boolean;
    UNOROUTER_API_KEY?: boolean;
  };
  onTestModel?: (modelId: string) => Promise<ModelTestOutcome>;
  onValidateModels?: () => Promise<{
    providers?: Record<string, { ok: boolean; reason?: string; upstreamCount?: number }>;
    report?: Array<{
      id: string;
      provider: string;
      existsUpstream: boolean;
      keyConfigured: boolean;
      note?: string;
    }>;
  } | null>;
  zeroCostEnabled?: boolean;
  user?: LuxoUser;
  tokenOverrides?: Partial<Record<string, ModelTokenLimitOverride>>;
  dailyTokenUsage?: Record<string, DailyModelTokenUsage>;
  favoriteModelIds?: string[];
  recentModelIds?: string[];
}

const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;

export const WelcomeView: React.FC<WelcomeViewProps> = ({
  onOpenAuthModal,
  onOpenUpgradeModal,
  onSkipToGuest,
  onOpenSidebar,
  onOpenConnectors,
  onStartWithPrompt,
  activeModelId = DEFAULT_WORKING_MODEL_ID,
  onSelectModel,
  catalogModels,
  providerStatus = DEFAULT_PROVIDER_STATUS,
  providerEnvMap,
  onTestModel,
  onValidateModels,
  zeroCostEnabled = false,
  user,
  tokenOverrides,
  dailyTokenUsage,
  favoriteModelIds = [],
  recentModelIds = [],
}) => {
  const [queryText, setQueryText] = useState('');
  const [agentMode, setAgentMode] = useState<'ajan' | 'sohbet'>('ajan');
  const [modeMenuOpen, setModeMenuOpen] = useState(false);

  const handleStart = (prompt: string) => {
    if (onStartWithPrompt) {
      onStartWithPrompt(prompt);
    } else {
      onSkipToGuest();
    }
  };

  return (
    <div className="min-h-full w-full flex flex-col justify-between px-4 py-4 sm:px-8 bg-[#faf9f5] dark:bg-[#1b1a18] text-[#1b1a18] dark:text-[#f3f2ee] select-none overflow-y-auto">
      {/* Top Header matching Arena Screenshot 195113 with Theo branding */}
      <header className="relative flex items-center justify-between max-w-5xl mx-auto w-full h-11 shrink-0">
        <button
          type="button"
          onClick={() => onOpenSidebar?.()}
          data-testid="welcome-sidebar-btn"
          className="w-9 h-9 rounded-lg flex items-center justify-center text-stone-600 dark:text-[#a8a49c] hover:text-stone-900 dark:hover:text-white hover:bg-stone-200/70 dark:hover:bg-[#262522] transition cursor-pointer z-10"
          aria-label="Menüyü Aç"
          title="Menüyü Aç"
        >
          <PanelLeft className="w-5 h-5" />
        </button>

        <div className="absolute left-1/2 -translate-x-1/2 flex items-center gap-2 pointer-events-none">
          <TheoLogo className="w-6 h-6 text-[#1b1a18] dark:text-[#f3f2ee]" size={24} />
          <span className="text-[22px] font-normal tracking-tight text-[#1b1a18] dark:text-[#f3f2ee] font-serif leading-none">
            Theo
          </span>
        </div>

        <div className="w-9" aria-hidden="true" />
      </header>

      {/* Main Content matching Screenshot 195113 */}
      <div className="my-auto py-4 w-full max-w-[540px] mx-auto flex flex-col items-center text-center">
        {/* Dual Auth Action Buttons */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: EASE_OUT_EXPO }}
          className="grid grid-cols-2 gap-3 w-full mb-9"
        >
          <button
            type="button"
            data-testid="welcome-login-btn"
            onClick={() => onOpenAuthModal?.()}
            className="w-full py-2.5 px-4 rounded-xl border border-stone-300 dark:border-[#3c3a35] bg-white dark:bg-[#252422] text-[#1b1a18] dark:text-[#f3f2ee] font-medium text-sm hover:bg-stone-100 dark:hover:bg-[#2e2d2a] transition cursor-pointer whitespace-nowrap"
          >
            Giriş yap
          </button>
          <button
            type="button"
            data-testid="welcome-signup-btn"
            onClick={() => onOpenAuthModal?.()}
            className="w-full py-2.5 px-4 rounded-xl bg-[#1b1a18] dark:bg-white text-white dark:text-[#1b1a18] font-medium text-sm hover:opacity-90 transition cursor-pointer whitespace-nowrap"
          >
            Ücretsiz kayıt olun
          </button>
        </motion.div>

        {/* Editorial Serif Headline matching Screenshot 195113 */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, delay: 0.04, ease: EASE_OUT_EXPO }}
          className="space-y-3 mb-7"
        >
          <h1 className="font-serif text-[29px] sm:text-[42px] font-normal text-[#1b1a18] dark:text-[#e6e4dc] tracking-tight leading-[1.18]">
            Oluştur{' '}
            <span className="inline-block bg-[#3cc746] text-[#1b1a18] px-2 py-0 rounded-[4px] font-serif italic font-normal tracking-tight">
              herhangi bir şey
            </span>
            <br />
            gerçekleşmek
          </h1>
          <p className="text-[14px] text-stone-600 dark:text-[#b0aca4] leading-relaxed max-w-[420px] mx-auto">
            En iyi yapay zeka modelleriyle nelerin mümkün olduğunu inşa edin, yaratın ve keşfedin.
          </p>
        </motion.div>

        {/* Composer Card matching Screenshot 195113 */}
        <motion.form
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.38, delay: 0.08, ease: EASE_OUT_EXPO }}
          onSubmit={(e) => {
            e.preventDefault();
            if (queryText.trim()) {
              handleStart(queryText.trim());
            } else {
              onSkipToGuest();
            }
          }}
          className="w-full rounded-2xl border border-stone-200 dark:border-[#34322e] bg-white dark:bg-[#21201d] p-3.5 text-left mb-7 focus-within:border-stone-400 dark:focus-within:border-[#4b4842] transition relative"
        >
          <div className="flex items-center gap-2 pb-3 border-b border-stone-100 dark:border-[#2e2d29]">
            <input
              type="text"
              data-testid="welcome-composer-input"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Fix this bug..."
              className="flex-1 min-w-0 bg-transparent text-[15px] text-[#1b1a18] dark:text-[#f3f2ee] placeholder:text-stone-400 dark:placeholder:text-[#78756e] focus:outline-hidden py-0.5"
            />
            {queryText.trim() && (
              <button
                type="submit"
                aria-label="Gönder"
                className="w-7 h-7 rounded-lg bg-[#1b1a18] dark:bg-white text-white dark:text-[#1b1a18] flex items-center justify-center shrink-0 cursor-pointer hover:opacity-90 transition"
              >
                <ArrowUp className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between pt-2.5 text-[13px] text-stone-600 dark:text-[#9e9b94]">
            <div className="relative">
              <button
                type="button"
                onClick={() => setModeMenuOpen((v) => !v)}
                className="flex items-center gap-1.5 px-1.5 py-1 rounded-lg hover:bg-stone-100 dark:hover:bg-[#2a2926] hover:text-stone-900 dark:hover:text-[#f3f2ee] transition cursor-pointer"
              >
                {agentMode === 'ajan' ? (
                  <LayoutGrid className="w-4 h-4" />
                ) : (
                  <MessageCircle className="w-4 h-4" />
                )}
                <span>{agentMode === 'ajan' ? 'Ajan' : 'Sohbet'}</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-75" />
              </button>

              {modeMenuOpen && (
                <div className="absolute left-0 bottom-full mb-2 w-44 rounded-xl bg-white dark:bg-[#252421] border border-stone-200 dark:border-[#383631] shadow-xl py-1 z-30">
                  <button
                    type="button"
                    onClick={() => {
                      setAgentMode('ajan');
                      setModeMenuOpen(false);
                    }}
                    className={`w-full px-3 py-2 text-left text-xs flex items-center gap-2 hover:bg-stone-100 dark:hover:bg-[#31302b] cursor-pointer ${
                      agentMode === 'ajan' ? 'font-semibold text-[#1b1a18] dark:text-white' : ''
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span>Ajan</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAgentMode('sohbet');
                      setModeMenuOpen(false);
                    }}
                    className={`w-full px-3 py-2 text-left text-xs flex items-center gap-2 hover:bg-stone-100 dark:hover:bg-[#31302b] cursor-pointer ${
                      agentMode === 'sohbet' ? 'font-semibold text-[#1b1a18] dark:text-white' : ''
                    }`}
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Sohbet</span>
                  </button>
                </div>
              )}
            </div>

            {onSelectModel && user ? (
              <ModelSelectorDropdown
                activeModelId={activeModelId}
                onSelectModel={onSelectModel}
                user={user}
                providerStatus={providerStatus}
                providerEnvMap={providerEnvMap}
                onTestModel={onTestModel}
                onValidateModels={onValidateModels}
                onOpenUpgradeModal={onOpenUpgradeModal}
                tokenOverrides={tokenOverrides}
                dailyTokenUsage={dailyTokenUsage}
                catalogModels={catalogModels}
                zeroCostEnabled={zeroCostEnabled}
                favoriteModelIds={favoriteModelIds}
                recentModelIds={recentModelIds}
                compact
                borderless
                testIdPrefix="welcome-model-selector"
              />
            ) : (
              <button
                type="button"
                onClick={onSkipToGuest}
                className="flex items-center gap-1 px-1.5 py-1 rounded-lg hover:bg-stone-100 dark:hover:bg-[#2a2926] hover:text-stone-900 dark:hover:text-[#f3f2ee] transition cursor-pointer"
              >
                <span>Model</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-75" />
              </button>
            )}
          </div>
        </motion.form>

        {/* 4 Connector Rows matching Screenshot 195113 */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.12, ease: EASE_OUT_EXPO }}
          className="w-full divide-y divide-stone-200 dark:divide-[#2e2d29] border-t border-b border-stone-200 dark:border-[#2e2d29] text-left"
        >
          <button
            type="button"
            onClick={() => handleStart('Depoma yönelik iyileştirme önerilerinde bulunun.')}
            className="w-full py-3.5 px-2 flex items-center gap-3.5 text-[14px] text-stone-800 dark:text-[#e4e2db] hover:bg-stone-100/80 dark:hover:bg-[#242320] transition text-left cursor-pointer"
          >
            <svg
              className="w-4.5 h-4.5 shrink-0 text-stone-900 dark:text-white"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z" />
            </svg>
            <span className="leading-snug">Depoma yönelik iyileştirme önerilerinde bulunun.</span>
          </button>

          <button
            type="button"
            onClick={() => handleStart('Drive dosyalarımı düzenlememe yardımcı olun.')}
            className="w-full py-3.5 px-2 flex items-center gap-3.5 text-[14px] text-stone-800 dark:text-[#e4e2db] hover:bg-stone-100/80 dark:hover:bg-[#242320] transition text-left cursor-pointer"
          >
            <svg className="w-4.5 h-4.5 shrink-0" viewBox="0 0 87.3 78" fill="none" aria-hidden="true">
              <path d="M6.6 66.85l3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8H0c0 1.55.4 3.1 1.2 4.5l5.4 9.35z" fill="#0066DA" />
              <path d="M43.65 25L29.9 1.2c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44c-.8 1.4-1.2 2.95-1.2 4.5h27.5L43.65 25z" fill="#00AC47" />
              <path d="M73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.3c.8-1.4 1.2-2.95 1.2-4.5H59.8l5.95 10.35 7.8 13.5z" fill="#EA4335" />
              <path d="M43.65 25L57.4 1.2C56.05.4 54.5 0 52.9 0H34.4c-1.6 0-3.15.4-4.5 1.2L43.65 25z" fill="#00832D" />
              <path d="M59.8 53H27.5L13.75 76.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.4 4.5-1.2L59.8 53z" fill="#2684FC" />
              <path d="M73.4 26.5l-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3L43.65 25 59.8 53h27.5c0-1.55-.4-3.1-1.2-4.5l-12.7-22z" fill="#FFBA00" />
            </svg>
            <span className="leading-snug">Drive dosyalarımı düzenlememe yardımcı olun.</span>
          </button>

          <button
            type="button"
            onClick={() => handleStart('Bu haftanın önemli e-postalarını bulun')}
            className="w-full py-3.5 px-2 flex items-center gap-3.5 text-[14px] text-stone-800 dark:text-[#e4e2db] hover:bg-stone-100/80 dark:hover:bg-[#242320] transition text-left cursor-pointer"
          >
            <svg className="w-4.5 h-4.5 shrink-0" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M1.5 5.25A2.25 2.25 0 013.75 3h16.5a2.25 2.25 0 012.25 2.25v13.5A2.25 2.25 0 0120.25 21H3.75A2.25 2.25 0 011.5 18.75V5.25z" fill="#fff" />
              <path d="M22.5 5.25v13.5c0 1.242-1.008 2.25-2.25 2.25H18V9.75l-6 4.5-6-4.5V21H3.75A2.25 2.25 0 011.5 18.75V5.25c0-1.242 1.008-2.25 2.25-2.25h.423l7.577 5.683L19.327 3h.923c1.242 0 2.25 1.008 2.25 2.25z" fill="#EA4335" />
              <path d="M6 21V9.75L1.5 6.375V18.75c0 1.242 1.008 2.25 2.25 2.25H6z" fill="#4285F4" />
              <path d="M18 21V9.75l4.5-3.375V18.75c0 1.242-1.008 2.25-2.25 2.25H18z" fill="#34A853" />
              <path d="M18 9.75L12 14.25 6 9.75V4.5l6 4.5 6-4.5v5.25z" fill="#FBBC05" />
            </svg>
            <span className="leading-snug">Bu haftanın önemli e-postalarını bulun</span>
          </button>

          <button
            type="button"
            onClick={() => (onOpenConnectors ? onOpenConnectors() : onOpenSidebar?.())}
            className="w-full py-3.5 px-2 flex items-center gap-3.5 text-[14px] text-stone-800 dark:text-[#e4e2db] hover:bg-stone-100/80 dark:hover:bg-[#242320] transition text-left cursor-pointer"
          >
            <LayoutGrid className="w-4.5 h-4.5 text-stone-500 dark:text-[#9e9b94] shrink-0" />
            <span className="leading-snug">Daha fazla uygulama bağlayın</span>
          </button>
        </motion.div>
      </div>

      {/* Subtle Bottom Spacer matching clean bottom edge */}
      <footer className="h-4 shrink-0" />
    </div>
  );
};
