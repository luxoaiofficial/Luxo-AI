import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChatWorkspace } from './components/ChatWorkspace';
import { SidebarDrawer } from './components/SidebarDrawer';
import { AuthModal, FeedbackModal } from './components/Modals';
import { GmailWorkspaceModal } from './components/GmailWorkspaceModal';
import { KeyboardShortcutsModal } from './components/KeyboardShortcutsModal';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import {
  AdminPanel,
  AssistantsPanel,
  ContentStudioPanel,
  EmailDraftPanel,
  EventsPanel,
  KnowledgePanel,
  PromptsPanel,
  StatsPanel,
  VoicePanel,
  WorkflowsPanel,
  type AssistantItem,
  type CalendarEventItem,
  type ContentDraft,
  type KnowledgeDoc,
  type PromptItem,
  type WorkflowItem,
} from './components/MorePanels';
import { SettingsView } from './components/SettingsView';
import { LibraryView, ProjectsView } from './components/LibraryAndProjectsView';
import { ImagesStudioView } from './components/ImagesStudioView';
import {
  BenchmarkPanel,
  CodeStudioPanel,
  HomePanel,
  ModelsPanel,
  NotificationsPanel,
} from './components/SimplePanels';
import type { ModelTestOutcome } from './components/ModelSelectorDropdown';
import { applyLanguage, normalizeLanguage } from './i18n';
import { composeSystemPrompt } from './utils/systemPrompt';
import { DEFAULT_PROVIDER_STATUS } from './utils/tokenLimitsEngine';
import {
  ensureAndSyncUserProfile,
  loginWithEmailPassword,
  refreshCurrentUserVerification,
  registerWithEmailPassword,
  removeChatFromFirestore,
  requestPasswordReset,
  resendVerificationEmail,
  saveChatToFirestore,
  isBootstrappedAdminEmail,
  isEmailCodeVerified,
  signInWithGoogleFirebase,
  signOutFirebase,
  submitFeedbackToFirestore,
  subscribeUserChats,
  updateUserProfileInFirestore,
} from './firebase';
import type {
  AppView,
  CatalogModelEntry,
  ChatMessage,
  ChatThread,
  GeneratedVisual,
  LibraryItem,
  LuxoModelId,
  LuxoProject,
  LuxoPlugin,
  LuxoUser,
  PlatformProviderConfig,
  ProviderConnectionStatusMap,
  ScheduledRoutine,
} from './types/luxo';

interface CatalogResponse {
  ok: boolean;
  models: CatalogModelEntry[];
  providers: PlatformProviderConfig[];
}

type View = AppView | 'notifications' | 'gmail' | 'content';

// Yerelde kalıcı tutulan tüm kullanıcı tercihleri (dil, kişiselleştirme, AI ayarları...)
const PREF_FIELDS = [
  'name',
  'customInstructions',
  'customTone',
  'customWarmth',
  'customEnthusiasm',
  'customFormatting',
  'customEmoji',
  'workspaceType',
  'voiceName',
  'voiceRate',
  'theme',
  'language',
  'fontSize',
  'codeTheme',
  'defaultModelId',
  'reasoningLevel',
  'showThinkingSteps',
  'temperature',
  'maxTokens',
  'compactLayout',
  'streamSpeed',
  'responseConciseness',
  'codeStrictness',
  'autoVerifyOutputs',
] as const;

type UserPrefs = Partial<Pick<LuxoUser, (typeof PREF_FIELDS)[number]>>;

const PREFS_KEY = 'theo_user_prefs_v1';
const PROJECTS_KEY = 'theo_projects_v1';
const LIBRARY_KEY = 'theo_library_v1';
const PINNED_CHATS_KEY = 'theo_pinned_chats_v1';
const FAVORITE_MODELS_KEY = 'theo_favorite_models_v1';
const RECENT_MODELS_KEY = 'theo_recent_models_v1';
const ROUTINES_KEY = 'theo_routines_v1';
const ASSISTANTS_KEY = 'theo_assistants_v1';
const KNOWLEDGE_KEY = 'theo_knowledge_v1';
const PROMPTS_KEY = 'theo_prompts_v1';
const WORKFLOWS_KEY = 'theo_workflows_v1';
const EVENTS_KEY = 'theo_events_v1';
const DRAFTS_KEY = 'theo_content_drafts_v1';
const FEEDBACK_KEY = 'theo_feedback_v1';

const BUILTIN_PROMPTS: PromptItem[] = [
  {
    id: 'builtin-summary',
    title: 'Kısa özet çıkar',
    category: 'Okuma',
    builtin: true,
    text: 'Aşağıdaki metni en fazla 5 maddede, sade bir dille özetle. Gereksiz tekrarı çıkar.',
  },
  {
    id: 'builtin-email',
    title: 'Profesyonel e-posta yaz',
    category: 'Yazışma',
    builtin: true,
    text: 'Aşağıdaki durum için kısa, nazik ve net bir e-posta yaz. Konu satırı ekle.',
  },
  {
    id: 'builtin-code-review',
    title: 'Kodu incele',
    category: 'Kod',
    builtin: true,
    text: 'Aşağıdaki kodu hatalar, güvenlik ve okunabilirlik açısından kısaca incele; düzeltilmiş hâlini ver.',
  },
  {
    id: 'builtin-explain',
    title: 'Basitçe anlat',
    category: 'Öğrenme',
    builtin: true,
    text: 'Aşağıdaki konuyu hiç bilmeyen birine, günlük hayattan örnekle ve kısa cümlelerle anlat.',
  },
];

const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

const GUEST_USER: LuxoUser = {
  id: 'guest',
  name: 'Misafir',
  avatarText: 'M',
  isGuest: true,
  isUnlockedDev: false,
  isUnlockedDevHelper: false,
  ageGroup: 'adult',
  theme: 'dark',
  accentColor: '#e8a33d',
  customInstructions: '',
  guestMessageCount: 0,
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // kota dolu olabilir; oturum boyunca bellekte kalır
  }
}

function toStatusMap(providers: PlatformProviderConfig[]): ProviderConnectionStatusMap {
  const map: ProviderConnectionStatusMap = { ...DEFAULT_PROVIDER_STATUS };
  for (const p of providers) {
    if (p.connected) map[p.id as keyof ProviderConnectionStatusMap] = true;
  }
  return map;
}

const DEFAULT_PLUGINS: LuxoPlugin[] = [
  {
    id: 'web',
    name: 'Web Araması',
    category: 'Araç',
    description: 'Sohbette web aramasını açar.',
    enabled: true,
    color: '#0ea5e9',
  },
  {
    id: 'code',
    name: 'Kod Çalıştırma',
    category: 'Araç',
    description: 'Kod örneklerini çalıştırmaya yardımcı olur.',
    enabled: false,
    color: '#8b5cf6',
  },
];

export default function App() {
  const [catalogModels, setCatalogModels] = useState<CatalogModelEntry[]>([]);
  const [providers, setProviders] = useState<PlatformProviderConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [chats, setChats] = useState<ChatThread[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [activeModelId, setActiveModelId] = useState<LuxoModelId>(
    'gemini-3-1-flash-lite' as LuxoModelId,
  );
  const [isStreaming, setIsStreaming] = useState(false);
  const isStreamingRef = useRef(false);
  const [prefs, setPrefs] = useState<UserPrefs>(() => readJson<UserPrefs>(PREFS_KEY, {}));
  const [isDarkTheme, setIsDarkTheme] = useState(true);
  const [sidebarMobileOpen, setSidebarMobileOpen] = useState(false);
  const [sidebarDesktopOpen, setSidebarDesktopOpen] = useState(true);
  const [view, setView] = useState<View>('chat');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [fbUser, setFbUser] = useState<import('firebase/auth').User | null>(null);
  const [syncedPrefs, setSyncedPrefs] = useState<UserPrefs>({});
  const [verifyTick, setVerifyTick] = useState(0);
  const [memoryItems, setMemoryItems] = useState<string[]>([]);
  const [plugins, setPlugins] = useState<LuxoPlugin[]>(DEFAULT_PLUGINS);
  const [projects, setProjects] = useState<LuxoProject[]>(() =>
    readJson<LuxoProject[]>(PROJECTS_KEY, []),
  );
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [libraryItems, setLibraryItems] = useState<LibraryItem[]>(() =>
    readJson<LibraryItem[]>(LIBRARY_KEY, []),
  );
  const [favoriteModelIds, setFavoriteModelIds] = useState<string[]>(() => {
    const stored = readJson<unknown>(FAVORITE_MODELS_KEY, []);
    return Array.isArray(stored)
      ? stored.filter((id): id is string => typeof id === 'string')
      : [];
  });
  const [recentModelIds, setRecentModelIds] = useState<string[]>(() => {
    const stored = readJson<unknown>(RECENT_MODELS_KEY, []);
    return Array.isArray(stored)
      ? stored.filter((id): id is string => typeof id === 'string').slice(0, 8)
      : [];
  });
  const [visuals, setVisuals] = useState<GeneratedVisual[]>([]);
  const [routines, setRoutines] = useState<ScheduledRoutine[]>(() =>
    readJson<ScheduledRoutine[]>(ROUTINES_KEY, []),
  );
  const [assistants, setAssistants] = useState<AssistantItem[]>(() =>
    readJson<AssistantItem[]>(ASSISTANTS_KEY, []),
  );
  const [knowledgeDocs, setKnowledgeDocs] = useState<KnowledgeDoc[]>(() =>
    readJson<KnowledgeDoc[]>(KNOWLEDGE_KEY, []),
  );
  const [customPrompts, setCustomPrompts] = useState<PromptItem[]>(() =>
    readJson<PromptItem[]>(PROMPTS_KEY, []),
  );
  const [workflows, setWorkflows] = useState<WorkflowItem[]>(() =>
    readJson<WorkflowItem[]>(WORKFLOWS_KEY, []),
  );
  const [events, setEvents] = useState<CalendarEventItem[]>(() =>
    readJson<CalendarEventItem[]>(EVENTS_KEY, []),
  );
  const [contentDrafts, setContentDrafts] = useState<ContentDraft[]>(() =>
    readJson<ContentDraft[]>(DRAFTS_KEY, []),
  );
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [gmailOpen, setGmailOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    isStreamingRef.current = isStreaming;
  }, [isStreaming]);

  // Ctrl+K / Cmd+K: komut paleti, ?: kısayollar (girdi alanında değilken)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Kullanıcı tercihleri (misafirde yerelde, girişte Firestore ile eşitlenir)
  const user: LuxoUser = useMemo(() => {
    const merged: UserPrefs = { ...prefs, ...syncedPrefs };
    if (!fbUser) return { ...GUEST_USER, ...prefs };
    const displayName =
      merged.name || fbUser.displayName || fbUser.email?.split('@')[0] || 'Kullanıcı';
    return {
      ...GUEST_USER,
      ...merged,
      id: fbUser.uid,
      name: displayName,
      email: fbUser.email ?? undefined,
      emailVerified: fbUser.emailVerified || isEmailCodeVerified(fbUser.email),
      avatarUrl: fbUser.photoURL ?? undefined,
      avatarText: displayName.slice(0, 1).toLocaleUpperCase('tr-TR'),
      isGuest: false,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fbUser, prefs, syncedPrefs, verifyTick]);

  // Aktif arayüz dilini uygula (TR/EN) — alt bileşenler bu render'da çevrilir
  applyLanguage(user.language);

  // Firebase oturumu
  useEffect(() => {
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    void (async () => {
      try {
        const mod = await import('./firebase');
        const unsubscribe = mod.onAuthStateChanged(mod.auth, (nextUser) => {
          if (cancelled) return;
          setFbUser(nextUser);
        });
        if (cancelled) unsubscribe();
        else cleanup = unsubscribe;
      } catch {
        // Firebase başlatılamazsa uygulama misafir olarak çalışmaya devam eder
      }
    })();
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, []);

  // Giriş yapılınca Firestore profili çek
  useEffect(() => {
    if (!fbUser) {
      setSyncedPrefs({});
      return;
    }
    let alive = true;
    (async () => {
      try {
        const synced = await ensureAndSyncUserProfile(fbUser, prefs);
        if (alive) setSyncedPrefs(synced || {});
      } catch {
        // profil senkronu başarısız olsa da oturum açık kalır
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fbUser]);

  // Girişte sohbetleri Firestore'dan dinle
  useEffect(() => {
    if (!fbUser) return;
    const unsubscribe = subscribeUserChats(fbUser.uid, (remoteChats) => {
      if (isStreamingRef.current) return;
      const pinnedRaw = readJson<unknown>(PINNED_CHATS_KEY, []);
      const pinnedIds = new Set(
        Array.isArray(pinnedRaw)
          ? pinnedRaw.filter((v): v is string => typeof v === 'string')
          : [],
      );
      setChats(
        remoteChats.map((c) =>
          pinnedIds.has(c.id) ? { ...c, pinned: true } : c,
        ),
      );
    });
    return () => unsubscribe();
  }, [fbUser]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDarkTheme);
  }, [isDarkTheme]);

  useEffect(() => {
    if (user.theme === 'light') setIsDarkTheme(false);
    else if (user.theme === 'dark') setIsDarkTheme(true);
  }, [user.theme]);

  // Katalog: yalnızca çalışan modelleri göster
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch('/api/catalog');
        const data = (await res.json()) as CatalogResponse;
        if (!alive) return;
        const working = (data.models || []).filter((m) => m.executable && m.enabled !== false);
        setProviders(data.providers || []);
        setCatalogModels(working);
        const preferred =
          working.find((m) => m.id === 'gemini-3-1-flash-lite') ||
          working.find((m) => m.providerId === 'google') ||
          working[0];
        if (preferred) setActiveModelId(preferred.id as LuxoModelId);
        if (!working.length)
          setLoadError('Şu an çalışır model bulunamadı. Anahtarlar kontrol edilmeli.');
      } catch {
        if (alive) setLoadError('Model listesi alınamadı. Bağlantıyı kontrol edip sayfayı yenileyin.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, []);

  const providerStatus = useMemo(() => toStatusMap(providers), [providers]);
  const connectedCount = useMemo(
    () => providers.filter((p) => p.connected).length,
    [providers],
  );
  const currentChat = useMemo(
    () => chats.find((c) => c.id === activeChatId) ?? null,
    [chats, activeChatId],
  );
  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? null,
    [projects, activeProjectId],
  );

  const persistPrefs = useCallback((partial: Partial<LuxoUser>) => {
    const source = partial as Record<string, unknown>;
    setPrefs((prev) => {
      const next: Record<string, unknown> = { ...prev };
      for (const key of PREF_FIELDS) {
        if (source[key] !== undefined) next[key] = source[key];
      }
      writeJson(PREFS_KEY, next);
      return next as UserPrefs;
    });
    if (partial.theme === 'light') setIsDarkTheme(false);
    if (partial.theme === 'dark') setIsDarkTheme(true);
    if (fbUser) {
      const mergedUser: LuxoUser = { ...user, ...partial };
      void updateUserProfileInFirestore(mergedUser).catch(() => {});
    }
  }, [fbUser, user]);

  const patchThread = useCallback(
    (threadId: string, updater: (t: ChatThread) => ChatThread) => {
      setChats((prev) => {
        const next = prev.map((t) => {
          if (t.id !== threadId) return t;
          const updated = updater(t);
          if (fbUser && updated.messages.length > 0) {
            void saveChatToFirestore(updated).catch(() => {});
          }
          return updated;
        });
        return next;
      });
    },
    [fbUser],
  );

  const newChat = useCallback(() => {
    const now = Date.now();
    const thread: ChatThread = {
      id: uid(),
      title: 'Yeni sohbet',
      modelId: activeModelId,
      createdAt: now,
      updatedAt: now,
      messages: [],
    };
    setChats((prev) => [thread, ...prev]);
    setActiveChatId(thread.id);
    setSidebarMobileOpen(false);
    setView('chat');
    return thread;
  }, [activeModelId]);

  const selectModel = useCallback((modelId: LuxoModelId) => {
    setActiveModelId(modelId);
    setRecentModelIds((prev) => {
      const next = [modelId, ...prev.filter((id) => id !== modelId)].slice(0, 8);
      writeJson(RECENT_MODELS_KEY, next);
      return next;
    });
  }, []);

  const toggleFavoriteModel = useCallback((modelId: string) => {
    setFavoriteModelIds((prev) => {
      const next = prev.includes(modelId)
        ? prev.filter((id) => id !== modelId)
        : [...prev, modelId];
      writeJson(FAVORITE_MODELS_KEY, next);
      return next;
    });
  }, []);

  const testModel = useCallback(async (modelId: string): Promise<ModelTestOutcome> => {
    try {
      const res = await fetch('/api/models/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ modelId }),
      });
      const data = await res.json().catch(() => null);
      if (data?.ok) return { ok: true, latencyMs: data.latencyMs, statusCode: 200 };
      return { ok: false, error: data?.error || `HTTP ${res.status}`, statusCode: res.status };
    } catch {
      return { ok: false, error: 'Test isteği ulaşmadı.' };
    }
  }, []);

  const sendMessage = useCallback(
    (
      text: string,
      opts?: {
        modelId?: LuxoModelId;
        newThread?: boolean;
        attachment?: File;
        system?: string;
      },
    ) => {
      const prompt = text.trim();
      if (!prompt || isStreamingRef.current) return;

      const modelId = opts?.modelId ?? activeModelId;
      const now = Date.now();
      let threadId = activeChatId;
      let history: ChatMessage[] = [];

      if (!threadId || opts?.newThread) {
        threadId = uid();
        history = [];
      } else {
        const existing = chats.find((c) => c.id === threadId);
        history = existing?.messages ?? [];
      }

      const userMsg: ChatMessage = {
        id: uid(),
        role: 'user',
        content: prompt,
        timestamp: now,
        modelId,
      };
      const assistantMsg: ChatMessage = {
        id: uid(),
        role: 'assistant',
        content: '',
        timestamp: now + 1,
        modelId,
      };
      const fullHistory = [...history, userMsg];

      if (!activeChatId || opts?.newThread) {
        const thread: ChatThread = {
          id: threadId,
          title: prompt.slice(0, 42) || 'Yeni sohbet',
          modelId,
          createdAt: now,
          updatedAt: now,
          messages: [...fullHistory, assistantMsg],
        };
        setChats((prev) => [thread, ...prev]);
        setActiveChatId(threadId);
      } else {
        patchThread(threadId, (t) => ({
          ...t,
          title: t.messages.length ? t.title : prompt.slice(0, 42) || 'Yeni sohbet',
          updatedAt: now,
          messages: [...fullHistory, assistantMsg],
        }));
      }

      setView('chat');
      setIsStreaming(true);
      isStreamingRef.current = true;
      const controller = new AbortController();
      abortRef.current = controller;
      let assistantText = '';
      let errorText = '';
      let latencyMs: number | undefined;

      const patchAssistant = () => {
        patchThread(threadId!, (t) => ({
          ...t,
          updatedAt: Date.now(),
          messages: t.messages.map((m) =>
            m.id === assistantMsg.id
              ? {
                  ...m,
                  content: assistantText,
                  errorDetail: errorText
                    ? { httpStatus: 500, provider: '', model: modelId, userMessage: errorText }
                    : m.errorDetail,
                }
              : m,
          ),
        }));
      };

      (async () => {
        try {
          const res = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              modelId,
              messages: fullHistory.map((m) => ({ role: m.role, content: m.content })),
              system:
                composeSystemPrompt({
                  customInstructions: prefs.customInstructions,
                  customTone: prefs.customTone,
                  customWarmth: prefs.customWarmth,
                  customEnthusiasm: prefs.customEnthusiasm,
                  customFormatting: prefs.customFormatting,
                  customEmoji: prefs.customEmoji,
                  responseConciseness: prefs.responseConciseness,
                  codeStrictness: prefs.codeStrictness,
                  autoVerifyOutputs: prefs.autoVerifyOutputs,
                  workspaceType: prefs.workspaceType,
                  language: normalizeLanguage(prefs.language),
                  projectContext: activeProject?.systemPrompt || undefined,
                  override: opts?.system || undefined,
                }) || undefined,
              projectContext: activeProject?.systemPrompt || undefined,
              temperature: typeof prefs.temperature === 'number' ? prefs.temperature : undefined,
              maxTokens: typeof prefs.maxTokens === 'number' ? prefs.maxTokens : undefined,
              stream: true,
            }),
            signal: controller.signal,
          });

          const ct = res.headers.get('content-type') || '';
          if (!res.ok || ct.includes('application/json')) {
            const data = await res.json().catch(() => null);
            if (data?.ok && typeof data.text === 'string') {
              assistantText = data.text;
              latencyMs = data.latencyMs;
            } else {
              errorText = data?.error || `İstek başarısız (HTTP ${res.status}).`;
            }
            if (errorText && !assistantText) assistantText = errorText;
            patchAssistant();
          } else if (res.body) {
            const reader = res.body.getReader();
            const decoder = new TextDecoder();
            let buffer = '';
            for (;;) {
              const { done, value } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });
              const lines = buffer.split('\n\n');
              buffer = lines.pop() || '';
              for (const block of lines) {
                const line = block.split('\n').find((l) => l.startsWith('data:'))?.slice(5).trim();
                if (!line || line === '[DONE]') continue;
                try {
                  const evt = JSON.parse(line);
                  if (typeof evt.text === 'string') assistantText += evt.text;
                  if (evt.error) errorText = String(evt.error);
                  if (evt.meta?.latencyMs) latencyMs = evt.meta.latencyMs;
                } catch { /* kısmi satır yoksay */ }
              }
              patchAssistant();
            }
            if (errorText && !assistantText) {
              assistantText = errorText;
              patchAssistant();
            }
          } else {
            assistantText = 'Yanıt alınamadı.';
            patchAssistant();
          }
        } catch (err) {
          if ((err as Error)?.name !== 'AbortError') {
            assistantText = assistantText || 'Bağlantı koptu. Tekrar deneyin.';
            patchAssistant();
          }
        } finally {
          setIsStreaming(false);
          isStreamingRef.current = false;
          abortRef.current = null;
        }
      })();
    },
    [activeChatId, activeModelId, activeProject, chats, patchThread, prefs],
  );

  const stopGenerating = useCallback(() => {
    abortRef.current?.abort();
    setIsStreaming(false);
    isStreamingRef.current = false;
  }, []);

  const renameChat = useCallback(
    (id: string, title: string) => {
      const clean = sanitizeLuxoBrand(title).trim().slice(0, 80);
      if (!clean) return;
      patchThread(id, (t) => ({ ...t, title: clean, updatedAt: Date.now() }));
    },
    [patchThread],
  );

  const togglePinChat = useCallback((id: string) => {
    setChats((prev) => {
      const next = prev.map((c) =>
        c.id === id ? { ...c, pinned: !c.pinned } : c,
      );
      writeJson(
        PINNED_CHATS_KEY,
        next.filter((c) => c.pinned).map((c) => c.id),
      );
      return next;
    });
  }, []);

  const deleteChat = useCallback(
    (id: string) => {
      setChats((prev) => {
        const next = prev.filter((c) => c.id !== id);
        if (activeChatId === id) setActiveChatId(next[0]?.id ?? null);
        return next;
      });
      if (fbUser) void removeChatFromFirestore(id).catch(() => {});
    },
    [activeChatId, fbUser],
  );

  const clearAllChats = useCallback(() => {
    if (fbUser) {
      for (const c of chats) void removeChatFromFirestore(c.id).catch(() => {});
    }
    setChats([]);
    setActiveChatId(null);
  }, [chats, fbUser]);

  const signOut = useCallback(async () => {
    if (abortRef.current) {
      try {
        abortRef.current.abort();
      } catch {
        // yoksay
      }
      abortRef.current = null;
    }
    try {
      await signOutFirebase();
    } catch {
      // Ağ hatası olsa da yerel oturum kapatılır
    } finally {
      setFbUser(null);
      setSyncedPrefs({});
      setChats([]);
      setActiveChatId(null);
      setView('chat');
    }
  }, []);

  const openView = useCallback((next: View) => {
    setView(next);
    setSidebarMobileOpen(false);
  }, []);

  const toggleTheme = useCallback(() => {
    setIsDarkTheme((v) => {
      const next = !v;
      persistPrefs({ theme: next ? 'dark' : 'light' });
      return next;
    });
  }, [persistPrefs]);

  const addLibraryItem = useCallback((item: Omit<LibraryItem, 'id' | 'createdAt'>) => {
    setLibraryItems((prev) => {
      const next: LibraryItem[] = [
        {
          ...item,
          id: uid(),
          createdAt: new Date().toLocaleDateString('tr-TR'),
        },
        ...prev,
      ];
      writeJson(LIBRARY_KEY, next);
      return next;
    });
  }, []);

  const createProject = useCallback(
    (proj: Omit<LuxoProject, 'id' | 'updatedAt' | 'filesCount'>) => {
      setProjects((prev) => {
        const next: LuxoProject[] = [
          ...prev,
          { ...proj, id: uid(), updatedAt: Date.now(), filesCount: 0 },
        ];
        writeJson(PROJECTS_KEY, next);
        return next;
      });
    },
    [],
  );

  const selectProject = useCallback((proj: LuxoProject) => {
    setActiveProjectId(proj.id);
    setView('chat');
  }, []);

  // ------------------------- Yerel kayıtlı paneller (kalıcı) ------------------------

  const addAssistant = useCallback((a: Omit<AssistantItem, 'id'>) => {
    setAssistants((prev) => {
      const next = [...prev, { ...a, id: uid() }];
      writeJson(ASSISTANTS_KEY, next);
      return next;
    });
  }, []);
  const deleteAssistant = useCallback((id: string) => {
    setAssistants((prev) => {
      const next = prev.filter((x) => x.id !== id);
      writeJson(ASSISTANTS_KEY, next);
      return next;
    });
  }, []);

  const addKnowledgeDoc = useCallback((d: Omit<KnowledgeDoc, 'id' | 'createdAt'>) => {
    setKnowledgeDocs((prev) => {
      const next = [{ ...d, id: uid(), createdAt: Date.now() }, ...prev];
      writeJson(KNOWLEDGE_KEY, next);
      return next;
    });
  }, []);
  const deleteKnowledgeDoc = useCallback((id: string) => {
    setKnowledgeDocs((prev) => {
      const next = prev.filter((x) => x.id !== id);
      writeJson(KNOWLEDGE_KEY, next);
      return next;
    });
  }, []);

  const addPrompt = useCallback((p: Omit<PromptItem, 'id'>) => {
    setCustomPrompts((prev) => {
      const next = [{ ...p, id: uid() }, ...prev];
      writeJson(PROMPTS_KEY, next);
      return next;
    });
  }, []);
  const deletePrompt = useCallback((id: string) => {
    setCustomPrompts((prev) => {
      const next = prev.filter((x) => x.id !== id);
      writeJson(PROMPTS_KEY, next);
      return next;
    });
  }, []);

  const addWorkflow = useCallback((w: Omit<WorkflowItem, 'id'>) => {
    setWorkflows((prev) => {
      const next = [{ ...w, id: uid() }, ...prev];
      writeJson(WORKFLOWS_KEY, next);
      return next;
    });
  }, []);
  const deleteWorkflow = useCallback((id: string) => {
    setWorkflows((prev) => {
      const next = prev.filter((x) => x.id !== id);
      writeJson(WORKFLOWS_KEY, next);
      return next;
    });
  }, []);

  const addEvent = useCallback((e: Omit<CalendarEventItem, 'id'>) => {
    setEvents((prev) => {
      const next = [{ ...e, id: uid() }, ...prev];
      writeJson(EVENTS_KEY, next);
      return next;
    });
  }, []);
  const deleteEvent = useCallback((id: string) => {
    setEvents((prev) => {
      const next = prev.filter((x) => x.id !== id);
      writeJson(EVENTS_KEY, next);
      return next;
    });
  }, []);

  const saveContentDraft = useCallback((d: Omit<ContentDraft, 'id' | 'savedAt'>) => {
    setContentDrafts((prev) => {
      const next = [{ ...d, id: uid(), savedAt: Date.now() }, ...prev];
      writeJson(DRAFTS_KEY, next);
      return next;
    });
  }, []);
  const deleteContentDraft = useCallback((id: string) => {
    setContentDrafts((prev) => {
      const next = prev.filter((x) => x.id !== id);
      writeJson(DRAFTS_KEY, next);
      return next;
    });
  }, []);

  const submitFeedback = useCallback(
    async (
      category: 'Hata Bildirimi' | 'Özellik Önerisi' | 'Genel Geri Bildirim',
      subject: string,
      message: string,
      details?: Record<string, unknown>,
    ) => {
      if (fbUser && fbUser.emailVerified) {
        await submitFeedbackToFirestore(category, subject, message, details);
        return;
      }
      // Misafir veya doğrulanmamış kullanıcı: geri bildirimi yerelde sakla
      const prev = readJson<unknown[]>(FEEDBACK_KEY, []);
      writeJson(FEEDBACK_KEY, [
        { category, subject, message, createdAt: Date.now() },
        ...prev,
      ].slice(0, 50));
    },
    [fbUser],
  );

  const noop = useCallback(() => {}, []);
  const newChatAndClose = useCallback(() => {
    newChat();
  }, [newChat]);

  // ------------------------------ Görünüm yönlendirme ------------------------------

  let mainContent: React.ReactNode;
  if (view === 'home') {
    mainContent = (
      <HomePanel
        user={user}
        chats={chats}
        models={catalogModels}
        connectedProviders={connectedCount}
        onNewChat={newChatAndClose}
        onOpen={(v) => setView(v)}
        onOpenChat={(id) => {
          setActiveChatId(id);
          setView('chat');
        }}
        onBack={() => setView('chat')}
      />
    );
  } else if (view === 'models') {
    mainContent = (
      <ModelsPanel
        models={catalogModels}
        activeModelId={activeModelId}
        onSelectModel={(id) => {
          selectModel(id);
          setView('chat');
        }}
        onTestModel={testModel}
        onBack={() => setView('chat')}
      />
    );
  } else if (view === 'arena') {
    mainContent = (
      <BenchmarkPanel
        title="Model Sıralaması"
        subtitle="Yanıt süresine göre sıralanır"
        models={catalogModels}
        onTestModel={testModel}
        onBack={() => setView('chat')}
      />
    );
  } else if (view === 'evolution') {
    mainContent = (
      <BenchmarkPanel
        title="AI Gelişim & Benchmark"
        subtitle="Modelleri kısa bir istekle dene"
        models={catalogModels}
        onTestModel={testModel}
        onBack={() => setView('chat')}
      />
    );
  } else if (view === 'notifications') {
    mainContent = <NotificationsPanel onBack={() => setView('chat')} />;
  } else if (view === 'settings') {
    mainContent = (
      <div className="flex-1 overflow-y-auto">
        <SettingsView
          onBack={() => setView('chat')}
          user={user}
          onUpdateUser={persistPrefs}
          memoryItems={memoryItems}
          onUpdateMemory={setMemoryItems}
          plugins={plugins}
          onTogglePlugin={(id) =>
            setPlugins((prev) => prev.map((p) => (p.id === id ? { ...p, enabled: !p.enabled } : p)))
          }
          onOpenUpgradeModal={() => setView('models')}
          onOpenFeedbackModal={() => setFeedbackOpen(true)}
          onOpenKeyboardShortcuts={() => setShortcutsOpen(true)}
          onOpenGmail={() => setGmailOpen(true)}
          onOpenAuthModal={() => setAuthModalOpen(true)}
          onSignOut={signOut}
          onClearAllChats={clearAllChats}
          onOpenNotifications={() => setView('notifications')}
          onResendVerification={async () => {
            try {
              await resendVerificationEmail();
            } catch {
              // yoksay
            }
          }}
          onRefreshVerification={async () => {
            const ok = await refreshCurrentUserVerification();
            setVerifyTick((t) => t + 1);
            return ok;
          }}
          onPasswordResetRequest={() => setAuthModalOpen(true)}
          providerStatus={providerStatus}
          activeModelId={activeModelId}
          onSelectModelFromSettings={selectModel}
        />
      </div>
    );
  } else if (view === 'library') {
    mainContent = (
      <div className="flex-1 overflow-y-auto">
        <LibraryView
          onBack={() => setView('chat')}
          items={libraryItems}
          onAddItem={addLibraryItem}
          onToggleFavorite={(id) =>
            setLibraryItems((prev) => {
              const next = prev.map((it) =>
                it.id === id ? { ...it, isFavorite: !it.isFavorite } : it,
              );
              writeJson(LIBRARY_KEY, next);
              return next;
            })
          }
          onSelectItemForChat={(_title, content) => {
            sendMessage(`Şu içeriği inceleyip kısaca özetle:\n\n${content}`, { newThread: true });
          }}
        />
      </div>
    );
  } else if (view === 'projects') {
    mainContent = (
      <div className="flex-1 overflow-y-auto">
        <ProjectsView
          onBack={() => setView('chat')}
          projects={projects}
          activeProjectId={activeProjectId}
          onSelectProject={selectProject}
          onCreateProject={createProject}
        />
      </div>
    );
  } else if (view === 'images') {
    mainContent = (
      <div className="flex-1 overflow-y-auto">
        <ImagesStudioView
          onBack={() => setView('chat')}
          visuals={visuals}
          onCreateVisual={(v) => setVisuals((prev) => [v, ...prev])}
          onDeleteVisual={(id) => setVisuals((prev) => prev.filter((v) => v.id !== id))}
          onSendToChat={(prompt) => sendMessage(prompt, { newThread: true })}
          catalogModels={catalogModels}
        />
      </div>
    );
  } else if (view === 'studio') {
    mainContent = (
      <CodeStudioPanel
        models={catalogModels}
        activeModelId={activeModelId}
        onSend={(prompt, modelId) => sendMessage(prompt, { modelId, newThread: true })}
        onBack={() => setView('chat')}
      />
    );
  } else if (view === 'assistants') {
    mainContent = (
      <AssistantsPanel
        assistants={assistants}
        onAdd={addAssistant}
        onDelete={deleteAssistant}
        onUse={(a) =>
          sendMessage(`Merhaba, aşağıdaki rolünle başlayalım.`, {
            newThread: true,
            system: a.prompt,
          })
        }
        onBack={() => setView('chat')}
      />
    );
  } else if (view === 'knowledge') {
    mainContent = (
      <KnowledgePanel
        docs={knowledgeDocs}
        onAdd={addKnowledgeDoc}
        onDelete={deleteKnowledgeDoc}
        onUse={(d) =>
          sendMessage(
            `Şu belgeyi bilgi kaynağı olarak kullan. Önce kısaca özetle, sonra soracağım sorulara bu belgeye dayanarak yanıt ver:\n\nBaşlık: ${d.title}\n\n${d.content}`,
            { newThread: true },
          )
        }
        onBack={() => setView('chat')}
      />
    );
  } else if (view === 'prompts') {
    mainContent = (
      <PromptsPanel
        prompts={[...customPrompts, ...BUILTIN_PROMPTS]}
        onAdd={addPrompt}
        onDelete={deletePrompt}
        onUse={(p) => sendMessage(p.text, { newThread: true })}
        onBack={() => setView('chat')}
      />
    );
  } else if (view === 'workflows') {
    mainContent = (
      <WorkflowsPanel
        workflows={workflows}
        onAdd={addWorkflow}
        onDelete={deleteWorkflow}
        onRun={(w) =>
          sendMessage(
            [
              `Şu iş akışını baştan sona uygula: ${w.name}.`,
              'Adımları sırayla yap ve her adımın başlığını yaz.',
              ...w.steps.map((s, i) => `${i + 1}. ${s}`),
            ].join('\n'),
            { newThread: true },
          )
        }
        onBack={() => setView('chat')}
      />
    );
  } else if (view === 'dashboard') {
    mainContent = (
      <StatsPanel
        title="Kontrol Paneli"
        subtitle="Kullanım özetin"
        chats={chats}
        models={catalogModels}
        onOpenChat={(id) => {
          setActiveChatId(id);
          setView('chat');
        }}
        onBack={() => setView('chat')}
      />
    );
  } else if (view === 'hub') {
    mainContent = (
      <StatsPanel
        title="Performans"
        subtitle="Uygulama ve sohbet ölçümleri"
        chats={chats}
        models={catalogModels}
        onOpenChat={(id) => {
          setActiveChatId(id);
          setView('chat');
        }}
        onBack={() => setView('chat')}
      />
    );
  } else if (view === 'gmail') {
    mainContent = (
      <EmailDraftPanel
        onUse={(prompt) => sendMessage(prompt, { newThread: true })}
        onBack={() => setView('chat')}
      />
    );
  } else if (view === 'social') {
    mainContent = (
      <EventsPanel
        events={events}
        onAdd={addEvent}
        onDelete={deleteEvent}
        onPrepare={(e) =>
          sendMessage(
            `Şu etkinlik için kısa bir hazırlık planı ve gündem önerisi hazırla:\n\nEtkinlik: ${e.title}\nTarih: ${e.date}\nNot: ${e.note || '-'}`,
            { newThread: true },
          )
        }
        onBack={() => setView('chat')}
      />
    );
  } else if (view === 'content') {
    mainContent = (
      <ContentStudioPanel
        drafts={contentDrafts}
        onSaveDraft={saveContentDraft}
        onDeleteDraft={deleteContentDraft}
        onUse={(prompt) => sendMessage(prompt, { newThread: true })}
        onBack={() => setView('chat')}
      />
    );
  } else if (view === 'voice') {
    mainContent = (
      <VoicePanel
        onSend={(text) => sendMessage(text, { newThread: true })}
        onBack={() => setView('chat')}
      />
    );
  } else if (view === 'admin') {
    mainContent = (
      <AdminPanel
        user={user}
        providerStatus={providerStatus as unknown as Record<string, boolean | undefined>}
        onBack={() => setView('chat')}
      />
    );
  } else {
    mainContent = (
      <ChatWorkspace
        currentChat={currentChat}
        activeModelId={activeModelId}
        activeProject={activeProject}
        onClearActiveProject={() => setActiveProjectId(null)}
        onSelectModel={selectModel}
        onSendMessage={(text) => sendMessage(text)}
        onToggleLikeMessage={noop}
        onRegenerate={noop}
        onOpenSidebar={() => setSidebarMobileOpen(true)}
        onOpenNewChat={newChatAndClose}
        onOpenUpgradeModal={noop}
        onOpenVoiceModal={noop}
        onOpenImagesView={() => setView('images')}
        onOpenAuthModal={() => setAuthModalOpen(true)}
        onSaveToLibrary={(title, content) =>
          addLibraryItem({
            title,
            summary: content.slice(0, 140),
            content,
            type: 'document',
            tab: 'Kaydedilenler',
          })
        }
        onUpdateUser={persistPrefs}
        isDarkTheme={isDarkTheme}
        onToggleTheme={toggleTheme}
        providerStatus={providerStatus}
        providersLoaded={!loading}
        catalogModels={catalogModels}
        favoriteModelIds={favoriteModelIds}
        recentModelIds={recentModelIds}
        onToggleFavoriteModel={toggleFavoriteModel}
        isStreaming={isStreaming}
        onStopGenerating={stopGenerating}
        onTestModel={testModel}
        user={user}
      />
    );
  }

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#faf9f5] text-[#1b1a18] dark:bg-[#1b1a18] dark:text-[#f3f2ee]">
      <SidebarDrawer
        isOpen={sidebarMobileOpen}
        isDesktopOpen={sidebarDesktopOpen}
        onToggleDesktop={() => setSidebarDesktopOpen((v) => !v)}
        onClose={() => setSidebarMobileOpen(false)}
        currentView={view as AppView}
        chats={chats}
        activeChatId={activeChatId}
        onSelectChat={(id) => {
          setActiveChatId(id);
          setView('chat');
          setSidebarMobileOpen(false);
        }}
        onNewChat={newChatAndClose}
        onDeleteChat={deleteChat}
        onRenameChat={renameChat}
        onTogglePinChat={togglePinChat}
        onOpenHome={() => openView('home')}
        onOpenModels={() => openView('models')}
        onOpenArena={() => openView('arena')}
        onOpenImages={() => openView('images')}
        onOpenEvolution={() => openView('evolution')}
        onOpenLibrary={() => openView('library')}
        onOpenProjects={() => openView('projects')}
        onOpenStudio={() => openView('studio')}
        onOpenSettings={() => openView('settings')}
        onOpenNotifications={() => openView('notifications')}
        onOpenAssistants={() => openView('assistants')}
        onOpenKnowledge={() => openView('knowledge')}
        onOpenPrompts={() => openView('prompts')}
        onOpenWorkflows={() => openView('workflows')}
        onOpenDashboard={() => openView('dashboard')}
        onOpenGmail={() => setGmailOpen(true)}
        onOpenEmailDraft={() => openView('gmail')}
        onOpenSocial={() => openView('social')}
        onOpenContentStudio={() => openView('content')}
        onOpenHub={() => openView('hub')}
        onOpenVoiceCommands={() => openView('voice')}
        onOpenAdmin={isBootstrappedAdminEmail(user.email) ? () => openView('admin') : undefined}
        onOpenKeyboardShortcuts={() => setShortcutsOpen(true)}
        onOpenFeedback={() => setFeedbackOpen(true)}
        isAdminUser={isBootstrappedAdminEmail(user.email)}
        onOpenAuthModal={() => setAuthModalOpen(true)}
        routines={routines}
        onToggleRoutine={(id) =>
          setRoutines((prev) => {
            const next = prev.map((r) => (r.id === id ? { ...r, active: !r.active } : r));
            writeJson(ROUTINES_KEY, next);
            return next;
          })
        }
        onAddRoutine={(routine) =>
          setRoutines((prev) => {
            const next = [...prev, { ...routine, id: uid() }];
            writeJson(ROUTINES_KEY, next);
            return next;
          })
        }
        onRunRoutineNow={(routine) =>
          sendMessage(routine.prompt, { modelId: routine.modelId, newThread: true })
        }
        user={user}
        providerStatus={providerStatus}
        isDarkTheme={isDarkTheme}
        onToggleTheme={toggleTheme}
        connectedProviderCount={connectedCount}
      />

      <main className="flex min-w-0 flex-1 flex-col">
        {loadError && (
          <p className="border-b border-red-200 bg-red-50 px-4 py-2.5 text-center text-sm text-red-800 dark:border-red-400/20 dark:bg-red-500/10 dark:text-red-100">
            {loadError}
          </p>
        )}
        {loading && (
          <p className="border-b border-stone-200 bg-white/60 px-4 py-2 text-center text-xs text-stone-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-[#a8a191]">
            Çalışan modeller yükleniyor…
          </p>
        )}
        {mainContent}
      </main>

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onGoogleSignIn={async () => {
          const signed = await signInWithGoogleFirebase();
          return { email: signed.email ?? '' };
        }}
        onOpenUpgradeModal={() => setAuthModalOpen(false)}
        onEmailRegister={async (email, pass, name) => {
          const res = await registerWithEmailPassword(email, pass, name);
          return { verificationSent: res.verificationSent };
        }}
        onEmailSignIn={async (email, pass) => {
          await loginWithEmailPassword(email, pass);
          setAuthModalOpen(false);
        }}
        onPasswordReset={requestPasswordReset}
        onCodeVerified={() => setVerifyTick((t) => t + 1)}
      />

      <GmailWorkspaceModal isOpen={gmailOpen} onClose={() => setGmailOpen(false)} />

      <FeedbackModal
        isOpen={feedbackOpen}
        onClose={() => setFeedbackOpen(false)}
        activeModelId={activeModelId}
        onSubmitFeedback={(category, subject, message, details) =>
          submitFeedback(
            category,
            subject,
            message,
            details as unknown as Record<string, unknown>,
          )
        }
      />

      <KeyboardShortcutsModal
        isOpen={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      <CommandPaletteModal
        isOpen={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        user={user}
        activeModelId={activeModelId}
        isDarkTheme={isDarkTheme}
        chats={chats}
        libraryItems={libraryItems}
        projects={projects}
        onSelectModel={(id) => {
          selectModel(id);
          setView('chat');
        }}
        onSelectChat={(id) => {
          setActiveChatId(id);
          setView('chat');
        }}
        onOpenLibrary={() => openView('library')}
        onOpenProjects={() => openView('projects')}
        onNewChat={newChatAndClose}
        onOpenImages={() => openView('images')}
        onOpenDashboard={() => openView('dashboard')}
        onOpenModelMetrics={() => openView('evolution')}
        onOpenVoiceCommands={() => openView('voice')}
        onOpenEvolution={() => openView('evolution')}
        onOpenHub={() => openView('hub')}
        onOpenContentStudio={() => openView('content')}
        onOpenSocial={() => openView('social')}
        onOpenGithubSettings={() => openView('settings')}
        onOpenCollab={noop}
        onToggleTheme={toggleTheme}
        onEnableCompareMode={noop}
        onOpenAuthModal={() => setAuthModalOpen(true)}
        onOpenUpgradeModal={() => setView('models')}
      />
    </div>
  );
}
