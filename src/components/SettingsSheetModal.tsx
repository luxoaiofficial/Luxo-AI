import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  Bell,
  Bug,
  Check,
  ChevronRight,
  HelpCircle,
  LayoutGrid,
  Monitor,
  Moon,
  MoreHorizontal,
  RefreshCw,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import type {
  DiagnosticProbeItem,
  DiagnosticSummary,
} from '../utils/diagnosticsLogic';
import type {
  LuxoPlugin,
  LuxoUser,
  NotificationPreferences,
} from '../types/luxo';

interface SettingsSheetModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'general' | 'notifications' | 'connectors';
  user: LuxoUser;
  onUpdateUser: (partial: Partial<LuxoUser>) => void;
  onOpenAuthModal: () => void;
  onOpenAccountModal: () => void;
  onOpenAdvancedSettings: (sub?: string) => void;
  onOpenFeedbackModal: () => void;
  onOpenNotifications?: () => void;
  onOpenGmail?: () => void;
  notificationPrefs: NotificationPreferences;
  onUpdateNotificationPrefs: (partial: Partial<NotificationPreferences>) => void;
  plugins: LuxoPlugin[];
  onTogglePlugin: (id: string) => void;
  connectedProviderCount?: number;
  activeCatalogCount?: number;
}

export const SettingsSheetModal: React.FC<SettingsSheetModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'general',
  user,
  onUpdateUser,
  onOpenAuthModal,
  onOpenAccountModal,
  onOpenAdvancedSettings,
  onOpenFeedbackModal,
  onOpenNotifications,
  onOpenGmail,
  notificationPrefs,
  onUpdateNotificationPrefs,
  plugins,
  onTogglePlugin,
  connectedProviderCount = 0,
  activeCatalogCount = 0,
}) => {
  const [activeTab, setActiveTab] = useState<'general' | 'notifications' | 'connectors'>(
    initialTab
  );
  const [supportPanel, setSupportPanel] = useState<'help' | 'status' | null>(null);
  const [liveHealth, setLiveHealth] = useState<{
    ok: boolean;
    connectedProviders: string[];
    activeModels: number;
  } | null>(null);
  const [diagLoading, setDiagLoading] = useState(false);
  const [diagError, setDiagError] = useState<string | null>(null);
  const [diagReport, setDiagReport] = useState<{
    ranAt: string;
    durationMs: number;
    summary: DiagnosticSummary;
    results: DiagnosticProbeItem[];
  } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setSupportPanel(null);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen || supportPanel !== 'status') return;
    let active = true;
    fetch('/api/diagnostics/models')
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        const providersObj = (data?.providers || {}) as Record<string, boolean>;
        const connectedProviders = Object.entries(providersObj)
          .filter(([, v]) => Boolean(v))
          .map(([k]) => k);
        setLiveHealth({
          ok: Boolean(data?.ok),
          connectedProviders,
          activeModels: Number(
            data?.executableModelCount ??
              data?.activeCatalogModels ??
              activeCatalogCount ??
              0
          ),
        });
        if (data?.report) {
          setDiagReport(data.report);
        }
      })
      .catch(() => {
        if (active) {
          setLiveHealth({
            ok: false,
            connectedProviders: [],
            activeModels: activeCatalogCount,
          });
        }
      });
    return () => {
      active = false;
    };
  }, [isOpen, supportPanel, activeCatalogCount]);

  const handleRunDiagnostics = async () => {
    if (diagLoading) return;
    setDiagLoading(true);
    setDiagError(null);
    try {
      const res = await fetch('/api/diagnostics/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ forceVerify: true }),
      });
      const json = await res.json();
      if (!res.ok || !json?.report) {
        throw new Error(json?.error || `HTTP ${res.status}`);
      }
      setDiagReport(json.report);
      const providersObj = (json.report.providers || {}) as Record<string, boolean>;
      const connectedProviders = Object.entries(providersObj)
        .filter(([, v]) => Boolean(v))
        .map(([k]) => k);
      setLiveHealth({
        ok: true,
        connectedProviders,
        activeModels: Number(json.report.summary?.passed || activeCatalogCount || 0),
      });
    } catch (err) {
      setDiagError(
        err instanceof Error ? err.message : 'Tanılama raporu çalıştırılamadı.'
      );
    } finally {
      setDiagLoading(false);
    }
  };

  const userInitial = (user.name || 'T').trim().charAt(0).toUpperCase() || 'T';
  const accountLabel = user.isGuest
    ? 'Misafir Oturumu'
    : user.email || user.name || 'Theo Hesabı';

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Settings"
          data-testid="settings-sheet-modal"
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[2px] p-0 sm:p-4 select-none"
        >
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 18 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="w-full sm:max-w-[460px] bg-white dark:bg-[#232220] text-[#1b1a18] dark:text-[#f3f2ee] rounded-t-3xl sm:rounded-3xl border border-stone-200 dark:border-[#383631] shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden"
          >
            {/* Mobile Drag Handle Pill */}
            <div className="pt-3 pb-1 flex justify-center shrink-0">
              <div className="w-11 h-1 rounded-full bg-stone-300 dark:bg-[#4a4843]" />
            </div>

            {/* Header */}
            <div className="px-5 pt-2 pb-3 flex items-center justify-between shrink-0">
              <h2 className="font-serif text-[23px] font-normal tracking-tight text-[#1b1a18] dark:text-[#f3f2ee]">
                Settings
              </h2>
              <button
                type="button"
                onClick={onClose}
                data-testid="settings-sheet-close-btn"
                aria-label="Close settings"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-stone-500 dark:text-[#9e9b94] hover:text-stone-900 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-[#2d2c28] transition cursor-pointer"
              >
                <X className="w-4.5 h-4.5" />
              </button>
            </div>

            {/* Underline Tabs matching Screenshot 195356 */}
            <div className="px-4 border-b border-stone-200 dark:border-[#34322e] flex items-center gap-1 overflow-x-auto shrink-0">
              <button
                type="button"
                data-testid="settings-tab-general"
                onClick={() => setActiveTab('general')}
                className={`relative flex items-center gap-2 px-3.5 py-2.5 text-[13px] font-medium whitespace-nowrap transition cursor-pointer rounded-t-lg ${
                  activeTab === 'general'
                    ? 'bg-stone-100 dark:bg-[#2c2b28] text-[#1b1a18] dark:text-white'
                    : 'text-stone-500 dark:text-[#9e9b94] hover:text-stone-900 dark:hover:text-[#f3f2ee]'
                }`}
              >
                <Settings className="w-3.5 h-3.5 shrink-0" />
                <span>General</span>
                {activeTab === 'general' && (
                  <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#1b1a18] dark:bg-[#f3f2ee]" />
                )}
              </button>

              <button
                type="button"
                data-testid="settings-tab-notifications"
                onClick={() => setActiveTab('notifications')}
                className={`relative flex items-center gap-2 px-3.5 py-2.5 text-[13px] font-medium whitespace-nowrap transition cursor-pointer rounded-t-lg ${
                  activeTab === 'notifications'
                    ? 'bg-stone-100 dark:bg-[#2c2b28] text-[#1b1a18] dark:text-white'
                    : 'text-stone-500 dark:text-[#9e9b94] hover:text-stone-900 dark:hover:text-[#f3f2ee]'
                }`}
              >
                <Bell className="w-3.5 h-3.5 shrink-0" />
                <span>Notifications</span>
                {activeTab === 'notifications' && (
                  <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#1b1a18] dark:bg-[#f3f2ee]" />
                )}
              </button>

              <button
                type="button"
                data-testid="settings-tab-connectors"
                onClick={() => setActiveTab('connectors')}
                className={`relative flex items-center gap-2 px-3.5 py-2.5 text-[13px] font-medium whitespace-nowrap transition cursor-pointer rounded-t-lg ${
                  activeTab === 'connectors'
                    ? 'bg-stone-100 dark:bg-[#2c2b28] text-[#1b1a18] dark:text-white'
                    : 'text-stone-500 dark:text-[#9e9b94] hover:text-stone-900 dark:hover:text-[#f3f2ee]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                <span>Connectors</span>
                {activeTab === 'connectors' && (
                  <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#1b1a18] dark:bg-[#f3f2ee]" />
                )}
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
              {activeTab === 'general' && (
                <>
                  <div>
                    <h3 className="text-[17px] font-semibold text-[#1b1a18] dark:text-[#f3f2ee]">
                      General
                    </h3>
                    <p className="text-[13px] text-stone-500 dark:text-[#9e9b94] mt-0.5">
                      Your account, the look of Theo, and support.
                    </p>
                    <button
                      type="button"
                      data-testid="settings-sheet-open-full-luxo-btn"
                      onClick={() => {
                        onClose();
                        onOpenAdvancedSettings();
                      }}
                      className="mt-3 w-full px-3.5 py-2.5 rounded-xl bg-stone-900 dark:bg-[#f3f2ee] text-white dark:text-[#1b1a18] text-xs font-semibold flex items-center justify-between gap-2 hover:opacity-90 transition cursor-pointer"
                    >
                      <span>Luxo AI Tam Ayarları Aç (Plan, Modeller, Kişiselleştirme, Bellek)</span>
                      <ChevronRight className="w-4 h-4 shrink-0" />
                    </button>
                  </div>

                  {/* ACCOUNT Section */}
                  <section className="space-y-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-[#9e9b94]">
                      ACCOUNT
                    </div>
                    <div className="rounded-2xl border border-stone-200 dark:border-[#36342f] bg-stone-50 dark:bg-[#272623] p-4 space-y-4">
                      <div className="flex items-center gap-3.5">
                        <div className="w-12 h-12 rounded-full bg-[#0284c7] text-white flex items-center justify-center text-xl font-medium shrink-0">
                          {userInitial}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="text-[15px] font-semibold text-[#1b1a18] dark:text-[#f3f2ee] truncate">
                            {user.isGuest ? 'Misafir Kullanıcı' : user.name}
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                if (user.isGuest) {
                                  onOpenAuthModal();
                                } else {
                                  onOpenAccountModal();
                                }
                              }}
                              className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#ece9e2] dark:bg-[#33312d] text-[12px] text-[#3b3935] dark:text-[#dcd9d0] max-w-[215px] cursor-pointer hover:opacity-90 transition"
                            >
                              <svg
                                className="w-3.5 h-3.5 shrink-0"
                                viewBox="0 0 24 24"
                                aria-hidden="true"
                              >
                                <path
                                  fill="#4285F4"
                                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                                />
                                <path
                                  fill="#34A853"
                                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                                />
                                <path
                                  fill="#FBBC05"
                                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                                />
                                <path
                                  fill="#EA4335"
                                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                                />
                              </svg>
                              <span className="truncate">{accountLabel}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenAdvancedSettings();
                              }}
                              aria-label="Open full workspace settings"
                              title="Advanced workspace settings"
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-stone-500 dark:text-[#9e9b94] hover:text-stone-900 dark:hover:text-white hover:bg-stone-200/70 dark:hover:bg-[#35332f] transition cursor-pointer shrink-0"
                            >
                              <MoreHorizontal className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>

                      <label className="flex items-center gap-2.5 text-[13px] text-stone-700 dark:text-[#d5d2c9] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(user.newsletterOptIn)}
                          onChange={(e) =>
                            onUpdateUser({ newsletterOptIn: e.target.checked })
                          }
                          className="w-4 h-4 rounded border border-stone-300 dark:border-[#4c4943] bg-transparent accent-[#1b1a18] dark:accent-white cursor-pointer"
                        />
                        <span>Yes, keep me posted on what&apos;s new</span>
                      </label>
                    </div>
                  </section>

                  {/* THEME Section */}
                  <section className="space-y-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-[#9e9b94]">
                      THEME
                    </div>
                    <div className="grid grid-cols-3 gap-1 p-1 rounded-xl border border-stone-200 dark:border-[#36342f] bg-stone-100 dark:bg-[#272623]">
                      {(
                        [
                          { id: 'system', label: 'System', Icon: Monitor },
                          { id: 'light', label: 'Light', Icon: Sun },
                          { id: 'dark', label: 'Dark', Icon: Moon },
                        ] as const
                      ).map(({ id, label, Icon }) => {
                        const selected = (user.theme || 'dark') === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            data-testid={`settings-theme-${id}`}
                            onClick={() => onUpdateUser({ theme: id })}
                            className={`py-2 px-2.5 rounded-lg text-[13px] font-medium flex items-center justify-center gap-2 transition cursor-pointer ${
                              selected
                                ? 'bg-white dark:bg-[#33322e] text-[#1b1a18] dark:text-white shadow-xs'
                                : 'text-stone-600 dark:text-[#a8a49c] hover:text-stone-900 dark:hover:text-white'
                            }`}
                          >
                            <Icon className="w-4 h-4 shrink-0" />
                            <span>{label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </section>

                  {/* SUPPORT Section */}
                  <section className="space-y-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-[#9e9b94]">
                      SUPPORT
                    </div>
                    <div className="rounded-2xl border border-stone-200 dark:border-[#36342f] bg-stone-50 dark:bg-[#272623] divide-y divide-stone-200 dark:divide-[#36342f] overflow-hidden">
                      <button
                        type="button"
                        onClick={() =>
                          setSupportPanel((p) => (p === 'help' ? null : 'help'))
                        }
                        className="w-full px-4 py-3.5 flex items-center justify-between text-[14px] text-[#1b1a18] dark:text-[#f3f2ee] hover:bg-stone-100 dark:hover:bg-[#2f2e2a] transition cursor-pointer text-left"
                      >
                        <span className="flex items-center gap-3">
                          <HelpCircle className="w-4.5 h-4.5 text-stone-500 dark:text-[#9e9b94]" />
                          <span>Help Center</span>
                        </span>
                        <ChevronRight className="w-4 h-4 text-stone-400 dark:text-[#78756e]" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setSupportPanel((p) => (p === 'status' ? null : 'status'))
                        }
                        className="w-full px-4 py-3.5 flex items-center justify-between text-[14px] text-[#1b1a18] dark:text-[#f3f2ee] hover:bg-stone-100 dark:hover:bg-[#2f2e2a] transition cursor-pointer text-left"
                      >
                        <span className="flex items-center gap-3">
                          <Activity className="w-4.5 h-4.5 text-stone-500 dark:text-[#9e9b94]" />
                          <span>Status</span>
                        </span>
                        <ChevronRight className="w-4 h-4 text-stone-400 dark:text-[#78756e]" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenFeedbackModal();
                        }}
                        className="w-full px-4 py-3.5 flex items-center justify-between text-[14px] text-[#1b1a18] dark:text-[#f3f2ee] hover:bg-stone-100 dark:hover:bg-[#2f2e2a] transition cursor-pointer text-left"
                      >
                        <span className="flex items-center gap-3">
                          <Bug className="w-4.5 h-4.5 text-stone-500 dark:text-[#9e9b94]" />
                          <span>Report Bugs</span>
                        </span>
                        <ChevronRight className="w-4 h-4 text-stone-400 dark:text-[#78756e]" />
                      </button>
                    </div>

                    {supportPanel === 'status' && (
                      <div
                        data-testid="settings-live-diagnostics-panel"
                        className="p-3.5 rounded-xl border border-stone-200 dark:border-[#36342f] bg-stone-50 dark:bg-[#2a2926] text-xs space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="font-semibold text-[#1b1a18] dark:text-[#f3f2ee]">
                              Live API &amp; Model Status
                            </div>
                            <div className="text-[11px] text-stone-500 dark:text-[#a8a49c] tabular-nums">
                              Providers:{' '}
                              {liveHealth
                                ? liveHealth.connectedProviders.join(', ') || connectedProviderCount
                                : connectedProviderCount}{' '}
                              · Aktif:{' '}
                              {liveHealth ? liveHealth.activeModels : activeCatalogCount}
                            </div>
                          </div>
                          <button
                            type="button"
                            data-testid="run-live-diagnostics-btn"
                            disabled={diagLoading}
                            onClick={handleRunDiagnostics}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1b1a18] dark:bg-[#f3f2ee] text-white dark:text-[#1b1a18] text-[11px] font-medium hover:opacity-90 disabled:opacity-50 transition cursor-pointer shrink-0"
                          >
                            <RefreshCw
                              className={`w-3 h-3 ${diagLoading ? 'animate-spin' : ''}`}
                            />
                            <span>
                              {diagLoading ? 'Test Ediliyor...' : 'Canlı Tanılama Çalıştır'}
                            </span>
                          </button>
                        </div>

                        {diagError && (
                          <div className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-[11px]">
                            {diagError}
                          </div>
                        )}

                        {diagReport && (
                          <div
                            data-testid="live-diagnostics-results"
                            className="space-y-2 pt-1 border-t border-stone-200/80 dark:border-[#36342f]"
                          >
                            <div className="grid grid-cols-3 gap-1.5 text-center">
                              <div className="p-1.5 rounded-lg bg-white dark:bg-[#232220] border border-stone-200/70 dark:border-[#383631]">
                                <div className="text-[10px] text-stone-500 dark:text-[#9e9b94]">
                                  Başarılı
                                </div>
                                <div className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                                  {diagReport.summary.passed}/{diagReport.summary.total}
                                </div>
                              </div>
                              <div className="p-1.5 rounded-lg bg-white dark:bg-[#232220] border border-stone-200/70 dark:border-[#383631]">
                                <div className="text-[10px] text-stone-500 dark:text-[#9e9b94]">
                                  Ort. Gecikme
                                </div>
                                <div className="font-mono font-semibold text-[#1b1a18] dark:text-[#f3f2ee] tabular-nums">
                                  {diagReport.summary.avgLatencyMs} ms
                                </div>
                              </div>
                              <div className="p-1.5 rounded-lg bg-white dark:bg-[#232220] border border-stone-200/70 dark:border-[#383631]">
                                <div className="text-[10px] text-stone-500 dark:text-[#9e9b94]">
                                  En Hızlı
                                </div>
                                <div className="font-mono font-semibold text-[#1b1a18] dark:text-[#f3f2ee] tabular-nums">
                                  {diagReport.summary.minLatencyMs} ms
                                </div>
                              </div>
                            </div>

                            <div className="max-h-44 overflow-y-auto divide-y divide-stone-200/70 dark:divide-[#36342f] rounded-lg border border-stone-200/70 dark:border-[#383631] bg-white dark:bg-[#232220]">
                              {diagReport.results.map((item) => (
                                <div
                                  key={item.id}
                                  className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                                >
                                  <div className="min-w-0 flex-1">
                                    <div className="font-medium text-[#1b1a18] dark:text-[#f3f2ee] truncate">
                                      {item.name}
                                    </div>
                                    <div className="text-[10px] text-stone-500 dark:text-[#9e9b94] truncate">
                                      {item.providerLabel} · {item.upstreamModelId}
                                      {!item.ok && item.error ? ` — ${item.error}` : ''}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0 font-mono tabular-nums">
                                    <span className="text-stone-500 dark:text-[#9e9b94]">
                                      {item.latencyMs}ms
                                    </span>
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                        item.ok
                                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                                          : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                      }`}
                                    >
                                      {item.ok ? 'OK' : `HTTP ${item.httpStatus}`}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {supportPanel === 'help' && (
                      <div className="p-3.5 rounded-xl border border-stone-200 dark:border-[#36342f] bg-stone-50 dark:bg-[#2a2926] text-xs text-stone-600 dark:text-[#b8b4ac] space-y-1.5">
                        <p className="font-semibold text-[#1b1a18] dark:text-white">
                          Theo AI Yardım Merkezi
                        </p>
                        <p>
                          Kısayollar: Cmd/Ctrl+K ile komut arama, Cmd/Ctrl+B ile kenar çubuğu, Ajan/Sohbet modları arasında alt satırdan geçiş yapabilirsiniz.
                        </p>
                      </div>
                    )}
                  </section>

                  <div className="pt-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenAdvancedSettings();
                      }}
                      className="text-xs font-medium text-stone-500 dark:text-[#9e9b94] hover:text-stone-900 dark:hover:text-white underline underline-offset-4 cursor-pointer"
                    >
                      Advanced Workspace Settings
                    </button>
                  </div>
                </>
              )}

              {activeTab === 'notifications' && (
                <div className="space-y-4">
                  <div>
                    <h3 className="text-[17px] font-semibold text-[#1b1a18] dark:text-[#f3f2ee]">
                      Notifications
                    </h3>
                    <p className="text-[13px] text-stone-500 dark:text-[#9e9b94] mt-0.5">
                      Control inbox alerts, model updates, and sound cues.
                    </p>
                  </div>

                  <div className="rounded-2xl border border-stone-200 dark:border-[#36342f] bg-stone-50 dark:bg-[#272623] divide-y divide-stone-200 dark:divide-[#36342f]">
                    {(
                      [
                        {
                          key: 'messagesEnabled',
                          label: 'Inbox & Direct Messages',
                          desc: 'Show incoming replies and collaboration messages in Inbox',
                        },
                        {
                          key: 'systemUpdatesEnabled',
                          label: 'Live Model & Evolution Updates',
                          desc: 'Notify when verified providers or models update',
                        },
                        {
                          key: 'postActivityEnabled',
                          label: 'Workspace & Community Activity',
                          desc: 'Alerts for benchmark runs and project changes',
                        },
                        {
                          key: 'soundEnabled',
                          label: 'Notification Sound',
                          desc: 'Play a subtle chime for important alerts',
                        },
                      ] as const
                    ).map((item) => {
                      const checked = Boolean(notificationPrefs[item.key]);
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() =>
                            onUpdateNotificationPrefs({
                              [item.key]: !checked,
                            } as Partial<NotificationPreferences>)
                          }
                          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-stone-100 dark:hover:bg-[#2f2e2a] transition"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-[#1b1a18] dark:text-[#f3f2ee]">
                              {item.label}
                            </div>
                            <div className="text-xs text-stone-500 dark:text-[#9e9b94]">
                              {item.desc}
                            </div>
                          </div>
                          <span
                            className={`w-9 h-5 rounded-full p-0.5 transition flex items-center shrink-0 ${
                              checked
                                ? 'bg-[#3cc746] justify-end'
                                : 'bg-stone-300 dark:bg-[#43413b] justify-start'
                            }`}
                          >
                            <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {onOpenNotifications && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenNotifications();
                      }}
                      className="w-full py-2.5 px-4 rounded-xl bg-stone-900 dark:bg-white text-white dark:text-[#1b1a18] text-xs font-semibold cursor-pointer hover:opacity-90 transition"
                    >
                      Open Notification Inbox
                    </button>
                  )}
                </div>
              )}

              {activeTab === 'connectors' && (
                <div className="space-y-4">
                  <div>
                    <h3 className="text-[17px] font-semibold text-[#1b1a18] dark:text-[#f3f2ee]">
                      Connectors
                    </h3>
                    <p className="text-[13px] text-stone-500 dark:text-[#9e9b94] mt-0.5">
                      Connect GitHub, Google Drive, Gmail, and active capabilities.
                    </p>
                  </div>

                  <div className="rounded-2xl border border-stone-200 dark:border-[#36342f] bg-stone-50 dark:bg-[#272623] divide-y divide-stone-200 dark:divide-[#36342f]">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenAdvancedSettings('github');
                      }}
                      className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-stone-100 dark:hover:bg-[#2f2e2a] transition cursor-pointer"
                    >
                      <div>
                        <div className="text-sm font-medium">GitHub Repository</div>
                        <div className="text-xs text-stone-500 dark:text-[#9e9b94]">
                          Link and review your repository in Theo
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-stone-400" />
                    </button>

                    {onOpenGmail && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenGmail();
                        }}
                        className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-stone-100 dark:hover:bg-[#2f2e2a] transition cursor-pointer"
                      >
                        <div>
                          <div className="text-sm font-medium">Gmail &amp; Google Drive</div>
                          <div className="text-xs text-stone-500 dark:text-[#9e9b94]">
                            Read emails and organize workspace files
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-stone-400" />
                      </button>
                    )}

                    {plugins.map((pl) => (
                      <button
                        key={pl.id}
                        type="button"
                        onClick={() => onTogglePlugin(pl.id)}
                        className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-stone-100 dark:hover:bg-[#2f2e2a] transition cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium truncate">{pl.name}</div>
                          <div className="text-xs text-stone-500 dark:text-[#9e9b94] truncate">
                            {pl.description}
                          </div>
                        </div>
                        {pl.enabled ? (
                          <Check className="w-4 h-4 text-[#3cc746] shrink-0" />
                        ) : (
                          <span className="text-[11px] text-stone-400 shrink-0">Off</span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
