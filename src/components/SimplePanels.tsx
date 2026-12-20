import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Check,
  ChevronRight,
  Code2,
  MessageSquarePlus,
  Play,
  RefreshCw,
  Search,
} from 'lucide-react';
import type { CatalogModelEntry, LuxoModelId, LuxoUser } from '../types/luxo';

export interface PanelTestResult {
  ok: boolean;
  latencyMs?: number;
  error?: string;
}

export function PanelShell({
  title,
  subtitle,
  onBack,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  onBack: () => void;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-3xl px-4 sm:px-6 py-6">
        <div className="flex items-center justify-between gap-3 mb-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="Sohbete dön"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-stone-500 dark:text-[#a3a098] hover:bg-stone-200/70 dark:hover:bg-[#2c2b28] cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-[17px] font-semibold text-[#1b1a18] dark:text-[#f3f2ee] leading-tight truncate">
                {title}
              </h1>
              {subtitle && (
                <p className="text-xs text-stone-500 dark:text-[#9e9b94] truncate">{subtitle}</p>
              )}
            </div>
          </div>
          {actions}
        </div>
        {children}
      </div>
    </div>
  );
}

/* ---------------------------------- Ana Panel --------------------------------- */

export const HomePanel: React.FC<{
  user: LuxoUser;
  chats: { id: string; title: string; messages: unknown[]; updatedAt: number }[];
  models: CatalogModelEntry[];
  connectedProviders: number;
  onNewChat: () => void;
  onOpen: (view: 'models' | 'settings' | 'projects' | 'library') => void;
  onOpenChat: (id: string) => void;
  onBack: () => void;
}> = ({ user, chats, models, connectedProviders, onNewChat, onOpen, onOpenChat, onBack }) => {
  const messageCount = chats.reduce((sum, c) => sum + c.messages.length, 0);
  const recent = [...chats].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 5);

  const cards = [
    { label: 'Sohbet', value: String(chats.length) },
    { label: 'Mesaj', value: String(messageCount) },
    { label: 'Model', value: String(models.length) },
    { label: 'Bağlı sağlayıcı', value: String(connectedProviders) },
  ];

  const shortcuts: { label: string; hint: string; view: 'models' | 'settings' | 'projects' | 'library' }[] = [
    { label: 'Model Merkezi', hint: 'Çalışan modelleri gör, model seç', view: 'models' },
    { label: 'Projeler', hint: 'Proje talimatlarıyla çalış', view: 'projects' },
    { label: 'Kitaplık', hint: 'Kaydettiğin yanıtlar', view: 'library' },
    { label: 'Ayarlar', hint: 'Hesap, görünüm, model varsayılanları', view: 'settings' },
  ];

  return (
    <PanelShell
      title="Ana Panel"
      subtitle={`Merhaba ${user.name}`}
      onBack={onBack}
      actions={
        <button
          type="button"
          onClick={onNewChat}
          className="h-8 px-3 rounded-lg bg-[#1b1a18] dark:bg-[#f3f2ee] text-white dark:text-[#1b1a18] text-xs font-medium flex items-center gap-1.5 hover:opacity-90 cursor-pointer shrink-0"
        >
          <MessageSquarePlus className="w-3.5 h-3.5" />
          Yeni sohbet
        </button>
      }
    >
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-6">
        {cards.map((c) => (
          <div
            key={c.label}
            className="rounded-xl border border-stone-200 dark:border-[#34322e] px-4 py-3"
          >
            <div className="text-xl font-semibold tabular-nums text-[#1b1a18] dark:text-[#f3f2ee]">
              {c.value}
            </div>
            <div className="text-[11px] text-stone-500 dark:text-[#9e9b94]">{c.label}</div>
          </div>
        ))}
      </div>

      <h2 className="text-xs font-medium text-stone-500 dark:text-[#9e9b94] mb-2">Kısayollar</h2>
      <div className="grid sm:grid-cols-2 gap-2 mb-6">
        {shortcuts.map((s) => (
          <button
            key={s.view}
            type="button"
            onClick={() => onOpen(s.view)}
            className="group flex items-center justify-between gap-3 px-4 py-3 rounded-xl border border-stone-200 dark:border-[#34322e] hover:bg-stone-100/70 dark:hover:bg-[#242320] text-left cursor-pointer transition"
          >
            <span className="min-w-0">
              <span className="block text-sm font-medium text-[#1b1a18] dark:text-[#f3f2ee]">
                {s.label}
              </span>
              <span className="block text-xs text-stone-500 dark:text-[#9e9b94] truncate">{s.hint}</span>
            </span>
            <ChevronRight className="w-4 h-4 text-stone-400 group-hover:translate-x-0.5 transition-transform shrink-0" />
          </button>
        ))}
      </div>

      <h2 className="text-xs font-medium text-stone-500 dark:text-[#9e9b94] mb-2">Son sohbetler</h2>
      {recent.length === 0 ? (
        <p className="text-sm text-stone-500 dark:text-[#9e9b94]">Henüz sohbet yok.</p>
      ) : (
        <div className="divide-y divide-stone-200 dark:divide-[#2e2d29] border-y border-stone-200 dark:border-[#2e2d29]">
          {recent.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onOpenChat(c.id)}
              className="w-full flex items-center justify-between gap-3 py-2.5 px-1 text-left hover:bg-stone-100/60 dark:hover:bg-[#242320] cursor-pointer"
            >
              <span className="text-sm text-[#1b1a18] dark:text-[#e6e4dc] truncate">{c.title}</span>
              <span className="text-[11px] text-stone-400 tabular-nums shrink-0">
                {new Date(c.updatedAt).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })}
              </span>
            </button>
          ))}
        </div>
      )}
    </PanelShell>
  );
};

/* -------------------------------- Model Merkezi ------------------------------- */

function groupByProvider(models: CatalogModelEntry[]): [string, CatalogModelEntry[]][] {
  const map = new Map<string, CatalogModelEntry[]>();
  for (const m of models) {
    const key = m.providerLabel || m.providerId;
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(m);
  }
  return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0], 'tr'));
}

export const ModelsPanel: React.FC<{
  models: CatalogModelEntry[];
  activeModelId: LuxoModelId;
  onSelectModel: (id: LuxoModelId) => void;
  onTestModel: (id: string) => Promise<PanelTestResult>;
  onBack: () => void;
}> = ({ models, activeModelId, onSelectModel, onTestModel, onBack }) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Record<string, PanelTestResult | 'testing'>>({});

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return models;
    return models.filter((m) =>
      [m.name, m.providerLabel, m.sellerName || '', m.upstreamModelId]
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [models, query]);

  const groups = useMemo(() => groupByProvider(filtered), [filtered]);

  const runTest = async (id: string) => {
    setResults((r) => ({ ...r, [id]: 'testing' }));
    const res = await onTestModel(id);
    setResults((r) => ({ ...r, [id]: res }));
  };

  return (
    <PanelShell
      title="Model Merkezi"
      subtitle={`${models.length} çalışan model`}
      onBack={onBack}
    >
      <div className="relative mb-5">
        <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Model veya sağlayıcı ara"
          className="w-full pl-9 pr-3 py-2 rounded-xl bg-transparent border border-stone-200 dark:border-[#34322e] text-sm text-[#1b1a18] dark:text-[#f3f2ee] placeholder:text-stone-400 focus:outline-hidden focus:border-stone-400 dark:focus:border-[#5a564f]"
        />
      </div>

      {groups.length === 0 ? (
        <p className="text-sm text-stone-500 dark:text-[#9e9b94]">Eşleşen model yok.</p>
      ) : (
        <div className="space-y-6">
          {groups.map(([provider, list]) => (
            <section key={provider}>
              <h2 className="text-xs font-medium text-stone-500 dark:text-[#9e9b94] mb-1.5">
                {provider} · {list.length}
              </h2>
              <div className="divide-y divide-stone-200 dark:divide-[#2e2d29] border-y border-stone-200 dark:border-[#2e2d29]">
                {list.map((m) => {
                  const active = m.id === activeModelId;
                  const r = results[m.id];
                  return (
                    <div key={m.id} className="flex items-center gap-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => onSelectModel(m.id as LuxoModelId)}
                        className="flex-1 min-w-0 text-left cursor-pointer group"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-medium text-[#1b1a18] dark:text-[#f3f2ee] truncate">
                            {m.name}
                          </span>
                          {active && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400 shrink-0">
                              <Check className="w-3 h-3" /> Seçili
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-stone-500 dark:text-[#9e9b94] truncate">
                          {m.sellerName && m.sellerName !== provider ? `${m.sellerName} · ` : ''}
                          {Math.round((m.contextLength || 0) / 1000)}K bağlam
                          {r && r !== 'testing' && (
                            <>
                              {' · '}
                              {r.ok ? (
                                <span className="text-emerald-600 dark:text-emerald-400">
                                  çalışıyor{r.latencyMs ? ` (${(r.latencyMs / 1000).toFixed(1)} sn)` : ''}
                                </span>
                              ) : (
                                <span className="text-rose-600 dark:text-rose-400">yanıt vermedi</span>
                              )}
                            </>
                          )}
                        </div>
                      </button>
                      <button
                        type="button"
                        disabled={r === 'testing'}
                        onClick={() => void runTest(m.id)}
                        className="h-7 px-2.5 rounded-lg border border-stone-200 dark:border-[#34322e] text-[11px] font-medium text-stone-600 dark:text-[#b5b1a8] hover:bg-stone-100 dark:hover:bg-[#2c2b28] disabled:opacity-50 cursor-pointer shrink-0"
                      >
                        {r === 'testing' ? 'Test ediliyor…' : 'Test et'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </PanelShell>
  );
};

/* ---------------------------------- Benchmark --------------------------------- */

export const BenchmarkPanel: React.FC<{
  title: string;
  subtitle?: string;
  models: CatalogModelEntry[];
  onTestModel: (id: string) => Promise<PanelTestResult>;
  onBack: () => void;
}> = ({ title, subtitle, models, onTestModel, onBack }) => {
  const [results, setResults] = useState<Record<string, PanelTestResult>>({});
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(0);

  const runAll = async () => {
    if (running) return;
    setRunning(true);
    setDone(0);
    setResults({});
    const queue = [...models];
    const out: Record<string, PanelTestResult> = {};
    const worker = async () => {
      for (;;) {
        const m = queue.shift();
        if (!m) return;
        const r = await onTestModel(m.id);
        out[m.id] = r;
        setDone((d) => d + 1);
        setResults({ ...out });
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    setRunning(false);
  };

  const rows = useMemo(() => {
    return models
      .map((m) => ({ m, r: results[m.id] }))
      .filter((x) => x.r)
      .sort((a, b) => {
        if (a.r!.ok !== b.r!.ok) return a.r!.ok ? -1 : 1;
        return (a.r!.latencyMs ?? 1e9) - (b.r!.latencyMs ?? 1e9);
      });
  }, [models, results]);

  const okCount = rows.filter((x) => x.r?.ok).length;

  return (
    <PanelShell
      title={title}
      subtitle={subtitle}
      onBack={onBack}
      actions={
        <button
          type="button"
          onClick={() => void runAll()}
          disabled={running || models.length === 0}
          className="h-8 px-3 rounded-lg bg-[#1b1a18] dark:bg-[#f3f2ee] text-white dark:text-[#1b1a18] text-xs font-medium flex items-center gap-1.5 hover:opacity-90 disabled:opacity-50 cursor-pointer shrink-0"
        >
          {running ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
          {running ? `Test ediliyor ${done}/${models.length}` : 'Tümünü test et'}
        </button>
      }
    >
      {rows.length === 0 ? (
        <p className="text-sm text-stone-500 dark:text-[#9e9b94]">
          Her modele kısa bir “Merhaba” isteği gönderilir ve yanıt süresi ölçülür. Başlamak için
          “Tümünü test et”e bas.
        </p>
      ) : (
        <>
          <p className="text-xs text-stone-500 dark:text-[#9e9b94] mb-3">
            {okCount}/{rows.length} model yanıt verdi
          </p>
          <div className="border-y border-stone-200 dark:border-[#2e2d29] divide-y divide-stone-200 dark:divide-[#2e2d29]">
            {rows.map(({ m, r }, i) => (
              <div key={m.id} className="flex items-center gap-3 py-2.5">
                <span className="w-5 text-xs text-stone-400 tabular-nums shrink-0">{i + 1}</span>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-[#1b1a18] dark:text-[#f3f2ee] truncate">
                    {m.name}
                  </div>
                  <div className="text-[11px] text-stone-500 dark:text-[#9e9b94] truncate">
                    {m.providerLabel}
                    {m.sellerName && m.sellerName !== m.providerLabel ? ` · ${m.sellerName}` : ''}
                  </div>
                </div>
                <span
                  className={`text-xs tabular-nums shrink-0 ${
                    r?.ok
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {r?.ok
                    ? r.latencyMs
                      ? `${(r.latencyMs / 1000).toFixed(2)} sn`
                      : 'tamam'
                    : 'yanıt yok'}
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </PanelShell>
  );
};

/* --------------------------------- Bildirimler -------------------------------- */

export const NotificationsPanel: React.FC<{ onBack: () => void }> = ({ onBack }) => (
  <PanelShell title="Bildirimler" onBack={onBack}>
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <Bell className="w-5 h-5 text-stone-400 mb-3" />
      <p className="text-sm text-stone-500 dark:text-[#9e9b94]">Yeni bildirim yok.</p>
    </div>
  </PanelShell>
);

/* --------------------------------- Kod Stüdyosu -------------------------------- */

export const CodeStudioPanel: React.FC<{
  models: CatalogModelEntry[];
  activeModelId: LuxoModelId;
  onSend: (prompt: string, modelId: LuxoModelId) => void;
  onBack: () => void;
}> = ({ models, activeModelId, onSend, onBack }) => {
  const [prompt, setPrompt] = useState('');
  const [modelId, setModelId] = useState<LuxoModelId>(activeModelId);

  const submit = () => {
    const p = prompt.trim();
    if (!p) return;
    onSend(
      `Aşağıdaki istek için çalışır, eksiksiz bir kod örneği ver ve kısaca açıkla:\n\n${p}`,
      modelId,
    );
    setPrompt('');
  };

  return (
    <PanelShell
      title="Kod Stüdyosu"
      subtitle="Kod isteğini yaz, seçtiğin modelle sohbette yanıtla"
      onBack={onBack}
    >
      <div className="space-y-3">
        <label className="block text-xs font-medium text-stone-600 dark:text-[#b5b1a8]">
          Model
          <select
            value={modelId}
            onChange={(e) => setModelId(e.target.value as LuxoModelId)}
            className="mt-1 w-full h-9 px-3 rounded-xl bg-transparent border border-stone-200 dark:border-[#34322e] text-sm text-[#1b1a18] dark:text-[#f3f2ee] focus:outline-hidden"
          >
            {models.map((m) => (
              <option key={m.id} value={m.id} className="bg-white dark:bg-[#232220]">
                {m.name} — {m.providerLabel}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs font-medium text-stone-600 dark:text-[#b5b1a8]">
          Ne yazmak istiyorsun?
          <textarea
            rows={6}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Örn. TypeScript ile bir tarih biçimlendirme fonksiyonu yaz."
            className="mt-1 w-full p-3 rounded-xl bg-transparent border border-stone-200 dark:border-[#34322e] text-sm text-[#1b1a18] dark:text-[#f3f2ee] placeholder:text-stone-400 focus:outline-hidden resize-y"
          />
        </label>
        <button
          type="button"
          onClick={submit}
          disabled={!prompt.trim() || models.length === 0}
          className="h-9 px-4 rounded-xl bg-[#1b1a18] dark:bg-[#f3f2ee] text-white dark:text-[#1b1a18] text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 disabled:opacity-40 cursor-pointer"
        >
          <Code2 className="w-3.5 h-3.5" />
          Sohbette yanıtla
        </button>
      </div>
    </PanelShell>
  );
};
