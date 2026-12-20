import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart2,
  Bell,
  BookOpen,
  Bot,
  Brain,
  Calendar,
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  Clock,
  Columns2,
  Compass,
  Database,
  Folder,
  Globe,
  Home,
  Image as ImageIcon,
  Keyboard,
  Laptop,
  LayoutDashboard,
  Lock,
  Mail,
  MessageSquarePlus,
  Mic,
  PanelLeftClose,
  Pencil,
  Pin,
  PinOff,
  Play,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  SquarePen,
  ToggleLeft,
  ToggleRight,
  Trash2,
  User as UserIcon,
  Workflow,
  X,
} from 'lucide-react';
import {
  AppView,
  ChatThread,
  LuxoModelId,
  LuxoUser,
  ProviderConnectionStatusMap,
  ScheduledRoutine,
} from '../types/luxo';
import { LUXO_MODELS, sanitizeLuxoBrand } from '../utils/luxoLogic';
import { DEFAULT_WORKING_MODEL_ID } from '../utils/tokenLimitsEngine';
import { t } from '../i18n';
import {
  searchSidebarChats,
  type SidebarChatSearchResult,
} from '../utils/sidebarChatSearch';
import { ModelBrandAvatar, TheoLogo } from './LuxoLogo';

interface SidebarDrawerProps {
  isOpen: boolean;
  isDesktopOpen?: boolean;
  onToggleDesktop?: () => void;
  onClose: () => void;
  currentView?: AppView;
  chats: ChatThread[];
  activeChatId: string | null;
  onSelectChat: (id: string) => void;
  onNewChat: () => void;
  onDeleteChat: (id: string) => void;
  onRenameChat?: (id: string, title: string) => void;
  onTogglePinChat?: (id: string) => void;
  onOpenHome?: () => void;
  onOpenModels?: () => void;
  onOpenArena?: () => void;
  onOpenAssistants?: () => void;
  onOpenKnowledge?: () => void;
  onOpenPrompts?: () => void;
  onOpenWorkflows?: () => void;
  onOpenAdmin?: () => void;
  isAdminUser?: boolean;
  zeroCostEnabled?: boolean;
  connectedProviderCount?: number;
  onOpenImages: () => void;
  onOpenDashboard?: () => void;
  onOpenVoiceCommands?: () => void;
  onSignOut?: () => void;
  onOpenEvolution: () => void;
  onOpenHub?: () => void;
  onOpenContentStudio?: () => void;
  onOpenSocial?: () => void;
  onOpenGmail?: () => void;
  onOpenEmailDraft?: () => void;
  onOpenLibrary: () => void;
  onOpenProjects: () => void;
  onOpenStudio: () => void;
  onOpenSettings: (subModal?: string) => void;
  onOpenAccountModal?: () => void;
  onOpenSettingsSheet?: () => void;
  onOpenKeyboardShortcuts?: () => void;
  onOpenFeedback?: () => void;
  unreadNotificationCount?: number;
  onOpenNotifications?: () => void;
  onSelectModel: (modelId: LuxoModelId) => void;
  onOpenAuthModal: () => void;
  routines: ScheduledRoutine[];
  onToggleRoutine: (id: string) => void;
  onAddRoutine: (routine: Omit<ScheduledRoutine, 'id'>) => void;
  onRunRoutineNow: (routine: ScheduledRoutine) => void;
  hasMoreChats?: boolean;
  isLoadingMoreChats?: boolean;
  onLoadMoreChats?: () => void;
  user: LuxoUser;
  providerStatus?: ProviderConnectionStatusMap;
  isDarkTheme?: boolean;
  onToggleTheme?: () => void;
}

type ChronologicalBucketLabel = 'Sabitlenenler' | 'Bugün' | 'Dün' | 'Önceki Günler';

function groupChatsChronologically(
  results: SidebarChatSearchResult[]
): { label: ChronologicalBucketLabel; items: SidebarChatSearchResult[] }[] {
  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;

  const today: SidebarChatSearchResult[] = [];
  const yesterday: SidebarChatSearchResult[] = [];
  const older: SidebarChatSearchResult[] = [];

  for (const item of results) {
    const ts = item.chat.updatedAt || item.chat.createdAt || 0;
    if (ts >= startOfToday) {
      today.push(item);
    } else if (ts >= startOfYesterday) {
      yesterday.push(item);
    } else {
      older.push(item);
    }
  }

  const buckets: {
    label: ChronologicalBucketLabel;
    items: SidebarChatSearchResult[];
  }[] = [];
  if (today.length > 0) buckets.push({ label: 'Bugün', items: today });
  if (yesterday.length > 0) buckets.push({ label: 'Dün', items: yesterday });
  if (older.length > 0) buckets.push({ label: 'Önceki Günler', items: older });
  return buckets;
}

export const SidebarDrawer: React.FC<SidebarDrawerProps> = ({
  isOpen,
  isDesktopOpen = true,
  onToggleDesktop,
  onClose,
  currentView,
  chats,
  activeChatId,
  onSelectChat,
  onNewChat,
  onDeleteChat,
  onRenameChat,
  onTogglePinChat,
  onOpenHome,
  onOpenModels,
  onOpenArena,
  onOpenAssistants,
  onOpenKnowledge,
  onOpenPrompts,
  onOpenWorkflows,
  onOpenAdmin,
  isAdminUser = false,
  onOpenImages,
  onOpenDashboard,
  onOpenVoiceCommands,
  onOpenEvolution,
  onOpenHub,
  onOpenContentStudio,
  onOpenSocial,
  onOpenGmail,
  onOpenEmailDraft,
  onOpenLibrary,
  onOpenProjects,
  onOpenStudio,
  onOpenSettings,
  onOpenAccountModal,
  onOpenSettingsSheet,
  onOpenKeyboardShortcuts,
  onOpenFeedback,
  unreadNotificationCount = 0,
  onOpenNotifications,
  onOpenAuthModal,
  routines,
  onToggleRoutine,
  onAddRoutine,
  onRunRoutineNow,
  hasMoreChats = false,
  isLoadingMoreChats = false,
  onLoadMoreChats,
  user,
}) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [seeMoreOpen, setSeeMoreOpen] = useState(false);
  const [showAllChats, setShowAllChats] = useState(false);
  const [renamingChatId, setRenamingChatId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement | null>(null);

  const [showScheduledModal, setShowScheduledModal] = useState(false);
  const [showNewRoutineForm, setShowNewRoutineForm] = useState(false);
  const [newRoutineTitle, setNewRoutineTitle] = useState('');
  const [newRoutineTime, setNewRoutineTime] = useState('Her gün 09:00');
  const [newRoutinePrompt, setNewRoutinePrompt] = useState('');
  const [newRoutineModel, setNewRoutineModel] =
    useState<LuxoModelId>(DEFAULT_WORKING_MODEL_ID);

  useEffect(() => {
    if (!userMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [userMenuOpen]);

  const isSearching = searchQuery.trim().length > 0;
  const searchResults = useMemo(
    () => searchSidebarChats(chats, searchQuery),
    [chats, searchQuery]
  );
  const visibleResults = useMemo(() => {
    if (isSearching || showAllChats) return searchResults;
    const pinned = searchResults.filter((r) => r.chat.pinned);
    const rest = searchResults.filter((r) => !r.chat.pinned);
    return [
      ...pinned,
      ...rest.slice(0, Math.max(0, 12 - pinned.length)),
    ];
  }, [searchResults, isSearching, showAllChats]);
  const groupedChats = useMemo(() => {
    if (isSearching) return [];
    const pinned = visibleResults.filter((r) => r.chat.pinned);
    const unpinned = visibleResults.filter((r) => !r.chat.pinned);
    const buckets = groupChatsChronologically(unpinned);
    return pinned.length > 0
      ? [{ label: 'Sabitlenenler' as ChronologicalBucketLabel, items: pinned }, ...buckets]
      : buckets;
  }, [isSearching, visibleResults]);

  const handleCreateRoutine = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoutineTitle.trim() || !newRoutinePrompt.trim()) return;
    onAddRoutine({
      title: sanitizeLuxoBrand(newRoutineTitle.trim()),
      time: newRoutineTime.trim() || 'Her gün 09:00',
      modelId: newRoutineModel,
      prompt: sanitizeLuxoBrand(newRoutinePrompt.trim()),
      active: true,
      lastRun: 'Yeni oluşturuldu',
    });
    setNewRoutineTitle('');
    setNewRoutinePrompt('');
    setShowNewRoutineForm(false);
  };

  const userDisplayLabel = user.isGuest
    ? 'Giriş Yap'
    : user.email || user.name || 'Theo Kullanıcısı';

  const userInitial = (user.email || user.name || 'T').charAt(0).toUpperCase();

  return (
    <>
      {isOpen && (
        <div
          onClick={onClose}
          className="fixed inset-0 bg-black/55 z-40 lg:hidden transition-opacity duration-200"
          aria-hidden="true"
        />
      )}

      <aside
        data-testid="workspace-sidebar-rail"
        className={`fixed lg:static top-0 left-0 bottom-0 h-[100dvh] lg:h-full max-h-[100dvh] bg-[#f5f4ef] dark:bg-[#232220] text-[#1b1a18] dark:text-[#e6e4dc] z-50 lg:z-20 flex flex-col justify-between border-r border-stone-200 dark:border-[#34322e] overflow-hidden transition-all duration-200 ease-out shrink-0 ${
          isOpen
            ? 'translate-x-0 w-[290px] max-w-[82vw] visible shadow-2xl lg:shadow-none'
            : '-translate-x-full invisible pointer-events-none w-[290px]'
        } ${
          isDesktopOpen
            ? 'lg:translate-x-0 lg:w-[272px] lg:visible lg:pointer-events-auto'
            : 'lg:w-0 lg:border-r-0 lg:-translate-x-full lg:invisible lg:pointer-events-none'
        }`}
      >
        {/* Top Brand Bar matching Screenshots 195335 / 195342 */}
        <div className="px-4 pt-4 pb-2 shrink-0">
          <div className="flex items-center justify-between mb-4">
            <button
              type="button"
              onClick={() => {
                if (onOpenHome) {
                  onOpenHome();
                } else {
                  onNewChat();
                }
                onClose();
              }}
              className="flex items-center gap-2 min-w-0 cursor-pointer text-left"
            >
              <TheoLogo
                className="w-6 h-6 text-[#1b1a18] dark:text-[#f3f2ee] shrink-0"
                size={24}
              />
              <span className="font-serif text-[23px] font-normal text-[#1b1a18] dark:text-[#f3f2ee] tracking-tight leading-none truncate">
                Theo
              </span>
            </button>

            <div className="flex items-center gap-0.5 shrink-0">
              {onToggleDesktop && (
                <button
                  type="button"
                  data-testid="sidebar-collapse-desktop-btn"
                  onClick={onToggleDesktop}
                  className="hidden lg:flex w-8 h-8 rounded-lg items-center justify-center text-stone-500 hover:text-stone-900 dark:text-[#9e9b94] dark:hover:text-white hover:bg-stone-200/70 dark:hover:bg-[#2d2c28] transition cursor-pointer"
                  aria-label="Kenar Çubuğunu Daralt"
                  title="Kenar Çubuğunu Daralt"
                >
                  <PanelLeftClose className="w-4.5 h-4.5" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="lg:hidden w-8 h-8 rounded-lg flex items-center justify-center text-stone-500 hover:text-stone-900 dark:text-[#9e9b94] dark:hover:text-white hover:bg-stone-200/70 dark:hover:bg-[#2d2c28] transition cursor-pointer"
                aria-label="Menüyü Kapat"
              >
                <PanelLeftClose className="w-4.5 h-4.5" />
              </button>
            </div>
          </div>

          {/* Primary Clean Navigation List matching Screenshots 195335 / 195342 */}
          <nav aria-label="Ana Kenar Çubuğu Menüsü" className="space-y-0.5">
            <button
              type="button"
              data-testid="sidebar-main-new-chat-btn"
              onClick={() => {
                onNewChat();
                onClose();
              }}
              className="w-full flex items-center gap-3 px-2.5 py-2.5 rounded-xl text-[15px] font-normal text-[#1b1a18] dark:text-[#e6e4dc] hover:bg-stone-200/70 dark:hover:bg-[#2d2c28] transition cursor-pointer text-left"
            >
              <MessageSquarePlus className="w-4.5 h-4.5 text-stone-600 dark:text-[#b0aca4] shrink-0" />
              <span>{t('Yeni Sohbet')}</span>
            </button>

            <button
              type="button"
              data-testid="sidebar-nav-arena-btn"
              onClick={() => {
                if (onOpenArena) {
                  onOpenArena();
                } else {
                  onOpenModels?.();
                }
                onClose();
              }}
              className={`w-full flex items-center gap-3 px-2.5 py-2.5 rounded-xl text-[15px] font-normal transition cursor-pointer text-left ${
                currentView === 'arena'
                  ? 'bg-stone-200/90 dark:bg-[#2f2e2a] text-[#1b1a18] dark:text-white font-medium'
                  : 'text-[#1b1a18] dark:text-[#e6e4dc] hover:bg-stone-200/70 dark:hover:bg-[#2d2c28]'
              }`}
            >
              <BarChart2 className="w-4.5 h-4.5 text-stone-600 dark:text-[#b0aca4] shrink-0" />
              <span>{t('Model Sıralaması')}</span>
            </button>

            <button
              type="button"
              data-testid="sidebar-notifications-btn"
              onClick={() => {
                onOpenNotifications?.();
                onClose();
              }}
              className="w-full flex items-center justify-between gap-3 px-2.5 py-2.5 rounded-xl text-[15px] font-normal text-[#1b1a18] dark:text-[#e6e4dc] hover:bg-stone-200/70 dark:hover:bg-[#2d2c28] transition cursor-pointer text-left"
            >
              <span className="flex items-center gap-3">
                <Bell className="w-4.5 h-4.5 text-stone-600 dark:text-[#b0aca4] shrink-0" />
                <span>{t('Bildirimler')}</span>
              </span>
              {unreadNotificationCount > 0 && (
                <span className="w-2 h-2 rounded-full bg-[#3cc746] shrink-0" />
              )}
            </button>

            <button
              type="button"
              data-testid="sidebar-search-toggle-btn"
              onClick={() => {
                setSearchOpen((prev) => {
                  const next = !prev;
                  if (next) {
                    setTimeout(() => searchInputRef.current?.focus(), 40);
                  } else {
                    setSearchQuery('');
                  }
                  return next;
                });
              }}
              className={`w-full flex items-center gap-3 px-2.5 py-2.5 rounded-xl text-[15px] font-normal transition cursor-pointer text-left ${
                searchOpen
                  ? 'bg-stone-200/80 dark:bg-[#2d2c28]'
                  : 'hover:bg-stone-200/70 dark:hover:bg-[#2d2c28]'
              } text-[#1b1a18] dark:text-[#e6e4dc]`}
            >
              <Search className="w-4.5 h-4.5 text-stone-600 dark:text-[#b0aca4] shrink-0" />
              <span>{t('Ara')}</span>
            </button>

            {searchOpen && (
              <div className="px-1 py-1.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    data-testid="sidebar-chat-search-input"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('Sohbetlerde ara...')}
                    aria-label="Geçmiş sohbet ve mesajlarda ara"
                    className="w-full pl-8 pr-7 py-1.5 bg-white dark:bg-[#1b1a18] border border-stone-200 dark:border-[#383631] rounded-xl text-xs text-stone-900 dark:text-[#f3f2ee] placeholder:text-stone-400 focus:outline-hidden focus:border-stone-500"
                  />
                  {isSearching && (
                    <button
                      type="button"
                      data-testid="sidebar-chat-search-clear"
                      onClick={() => {
                        setSearchQuery('');
                        searchInputRef.current?.focus();
                      }}
                      aria-label="Aramayı temizle"
                      className="w-6 h-6 rounded-md flex items-center justify-center text-stone-400 hover:text-stone-700 dark:hover:text-white absolute right-1 top-1/2 -translate-y-1/2 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}

            <button
              type="button"
              data-testid="sidebar-see-more-btn"
              aria-expanded={seeMoreOpen}
              onClick={() => setSeeMoreOpen((v) => !v)}
              className="w-full flex items-center gap-3 px-2.5 py-2.5 rounded-xl text-[15px] font-normal text-stone-500 dark:text-[#8c8981] hover:text-stone-800 dark:hover:text-[#d6d3cb] hover:bg-stone-200/50 dark:hover:bg-[#2a2926] transition cursor-pointer text-left"
            >
              {seeMoreOpen ? (
                <ChevronUp className="w-4.5 h-4.5 shrink-0" />
              ) : (
                <ChevronDown className="w-4.5 h-4.5 shrink-0" />
              )}
              <span>{t('Daha fazla')}</span>
            </button>
          </nav>
        </div>

        {/* Expandable Workspaces & Chat History (revealed when Search or See more is opened) */}
        <div className="flex-1 overflow-y-auto px-3 py-1 space-y-3 min-h-0">
          {(seeMoreOpen || searchOpen || isSearching) && (
            <>
              {/* Chats List */}
              <div className="space-y-2 pt-1" data-testid="sidebar-chat-list">
                {!isSearching ? (
                  <>
                    {groupedChats.map((bucket) => (
                      <div key={bucket.label} className="space-y-0.5">
                        <div className="px-2 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-stone-400 dark:text-[#78756e]">
                          {t(bucket.label)}
                        </div>
                        {bucket.items.map(({ chat }) => (
                          <div
                            key={chat.id}
                            className={`group px-1.5 py-0.5 rounded-xl text-xs transition flex items-center justify-between gap-1 ${
                              activeChatId === chat.id
                                ? 'bg-stone-200 dark:bg-[#2e2d29] text-[#1b1a18] dark:text-white font-medium'
                                : 'text-stone-700 dark:text-[#c8c5bd] hover:bg-stone-200/60 dark:hover:bg-[#2b2a27]'
                            }`}
                          >
                            {renamingChatId === chat.id ? (
                              <input
                                type="text"
                                autoFocus
                                value={renameDraft}
                                maxLength={80}
                                data-testid={`sidebar-chat-rename-input-${chat.id}`}
                                aria-label="Sohbet adını düzenle"
                                onChange={(e) => setRenameDraft(e.target.value)}
                                onFocus={(e) => e.currentTarget.select()}
                                onBlur={() => {
                                  const trimmed = renameDraft.trim();
                                  if (trimmed && onRenameChat) {
                                    onRenameChat(chat.id, trimmed);
                                  }
                                  setRenamingChatId(null);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    e.currentTarget.blur();
                                  } else if (e.key === 'Escape') {
                                    e.preventDefault();
                                    setRenameDraft(chat.title);
                                    setRenamingChatId(null);
                                  }
                                }}
                                className="flex-1 min-w-0 px-1.5 py-1 rounded-lg bg-white dark:bg-[#1b1a18] border border-stone-300 dark:border-[#494640] text-xs text-stone-900 dark:text-white focus:outline-hidden focus:border-stone-500 dark:focus:border-stone-400"
                              />
                            ) : (
                              <>
                                <button
                                  type="button"
                                  data-testid={`sidebar-chat-item-${chat.id}`}
                                  onClick={() => {
                                    onSelectChat(chat.id);
                                    onClose();
                                  }}
                                  onDoubleClick={() => {
                                    if (!onRenameChat) return;
                                    setRenamingChatId(chat.id);
                                    setRenameDraft(chat.title);
                                  }}
                                  className="flex-1 min-w-0 text-left px-1.5 py-1.5 truncate cursor-pointer"
                                >
                                  {sanitizeLuxoBrand(chat.title)}
                                </button>
                                {onTogglePinChat && (
                                  <button
                                    type="button"
                                    data-testid={`sidebar-chat-pin-${chat.id}`}
                                    onClick={() => onTogglePinChat(chat.id)}
                                    className={`${
                                      chat.pinned
                                        ? 'opacity-100 text-amber-500'
                                        : 'opacity-0 group-hover:opacity-100 focus:opacity-100 text-stone-400 hover:text-stone-900 dark:hover:text-white'
                                    } p-1 transition cursor-pointer shrink-0`}
                                    aria-label={
                                      chat.pinned
                                        ? `Sabitlemeyi kaldır: ${chat.title}`
                                        : `Sohbeti sabitle: ${chat.title}`
                                    }
                                    aria-pressed={Boolean(chat.pinned)}
                                    title={chat.pinned ? 'Sabitlemeyi kaldır' : 'Sabitle'}
                                  >
                                    {chat.pinned ? (
                                      <PinOff className="w-3.5 h-3.5" />
                                    ) : (
                                      <Pin className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                )}
                                {onRenameChat && (
                                  <button
                                    type="button"
                                    data-testid={`sidebar-chat-rename-${chat.id}`}
                                    onClick={() => {
                                      setRenamingChatId(chat.id);
                                      setRenameDraft(chat.title);
                                    }}
                                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 text-stone-400 hover:text-stone-900 dark:hover:text-white transition cursor-pointer shrink-0"
                                    aria-label={`Sohbeti Yeniden Adlandır: ${chat.title}`}
                                    title="Yeniden adlandır"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onDeleteChat(chat.id)}
                                  className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 text-stone-400 hover:text-rose-500 transition cursor-pointer shrink-0"
                                  aria-label={`Sohbeti Sil: ${chat.title}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        ))}
                      </div>
                    ))}
                    {chats.length === 0 && (
                      <p className="text-xs text-stone-400 px-2.5 py-2 text-center">
                        {t('Henüz sohbet geçmişi yok.')}
                      </p>
                    )}
                    {searchResults.length > 12 && !showAllChats && (
                      <button
                        type="button"
                        onClick={() => setShowAllChats(true)}
                        className="w-full text-left px-2.5 py-1 text-xs text-stone-500 hover:text-stone-900 dark:hover:text-white font-medium cursor-pointer"
                      >
                        Tümünü gör ({searchResults.length})
                      </button>
                    )}
                    {hasMoreChats && onLoadMoreChats && (
                      <button
                        type="button"
                        data-testid="sidebar-load-more-chats-btn"
                        disabled={isLoadingMoreChats}
                        onClick={onLoadMoreChats}
                        className="w-full text-left px-2.5 py-1.5 text-xs text-stone-500 hover:text-stone-900 dark:text-[#9e9b94] dark:hover:text-white font-medium cursor-pointer disabled:opacity-50"
                      >
                        {isLoadingMoreChats
                          ? t('Daha fazla yükleniyor...')
                          : t('Daha fazla sohbet yükle')}
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    {visibleResults.map(({ chat, matchCount, snippet }) => (
                      <button
                        key={chat.id}
                        type="button"
                        data-testid={`sidebar-chat-item-${chat.id}`}
                        onClick={() => {
                          onSelectChat(chat.id);
                          onClose();
                        }}
                        className="w-full text-left px-2.5 py-2 rounded-xl text-xs text-stone-700 dark:text-[#d6d3cb] hover:bg-stone-200/70 dark:hover:bg-[#2c2b28] transition cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-medium">
                            {sanitizeLuxoBrand(chat.title)}
                          </span>
                          <span className="text-[10px] font-mono text-stone-400 tabular-nums shrink-0">
                            {matchCount}×
                          </span>
                        </div>
                        {snippet && (
                          <div className="mt-0.5 text-[11px] text-stone-500 dark:text-[#9e9b94] line-clamp-2">
                            {snippet.before}
                            <mark className="bg-emerald-500/25 text-[#1b1a18] dark:text-white px-0.5 rounded-xs">
                              {snippet.match}
                            </mark>
                            {snippet.after}
                          </div>
                        )}
                      </button>
                    ))}
                    {searchResults.length === 0 && (
                      <p className="text-xs text-stone-400 px-2 py-3 text-center">
                        Eşleşen sohbet bulunamadı.
                      </p>
                    )}
                  </>
                )}
              </div>

              {seeMoreOpen && (
                <div className="pt-2 border-t border-stone-200 dark:border-[#34322e] space-y-0.5">
                  <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-stone-400 dark:text-[#78756e]">
                    Çalışma Alanı
                  </div>

                  {onOpenHome && (
                    <button
                      type="button"
                      data-testid="sidebar-nav-home-btn"
                      onClick={() => {
                        onOpenHome();
                        onClose();
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-xs text-stone-700 dark:text-[#d6d3cb] hover:bg-stone-200/60 dark:hover:bg-[#2c2b28] transition cursor-pointer text-left"
                    >
                      <Home className="w-3.5 h-3.5 shrink-0" />
                      <span>Ana Panel</span>
                    </button>
                  )}

                  {onOpenModels && (
                    <button
                      type="button"
                      data-testid="sidebar-nav-models-btn"
                      onClick={() => {
                        onOpenModels();
                        onClose();
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-xs text-stone-700 dark:text-[#d6d3cb] hover:bg-stone-200/60 dark:hover:bg-[#2c2b28] transition cursor-pointer text-left"
                    >
                      <Compass className="w-3.5 h-3.5 shrink-0" />
                      <span>Model Merkezi</span>
                    </button>
                  )}

                  {onOpenAssistants && (
                    <button
                      type="button"
                      data-testid="sidebar-nav-assistants-btn"
                      onClick={() => {
                        onOpenAssistants();
                        onClose();
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-xs text-stone-700 dark:text-[#d6d3cb] hover:bg-stone-200/60 dark:hover:bg-[#2c2b28] transition cursor-pointer text-left"
                    >
                      <Bot className="w-3.5 h-3.5 shrink-0" />
                      <span>Asistanlar</span>
                    </button>
                  )}

                  {onOpenKnowledge && (
                    <button
                      type="button"
                      data-testid="sidebar-nav-knowledge-btn"
                      onClick={() => {
                        onOpenKnowledge();
                        onClose();
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-xs text-stone-700 dark:text-[#d6d3cb] hover:bg-stone-200/60 dark:hover:bg-[#2c2b28] transition cursor-pointer text-left"
                    >
                      <Database className="w-3.5 h-3.5 shrink-0" />
                      <span>Bilgi Tabanı</span>
                    </button>
                  )}

                  {onOpenPrompts && (
                    <button
                      type="button"
                      data-testid="sidebar-nav-prompts-btn"
                      onClick={() => {
                        onOpenPrompts();
                        onClose();
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-xs text-stone-700 dark:text-[#d6d3cb] hover:bg-stone-200/60 dark:hover:bg-[#2c2b28] transition cursor-pointer text-left"
                    >
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      <span>İstem Kitaplığı</span>
                    </button>
                  )}

                  {onOpenWorkflows && (
                    <button
                      type="button"
                      data-testid="sidebar-nav-workflows-btn"
                      onClick={() => {
                        onOpenWorkflows();
                        onClose();
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-xs text-stone-700 dark:text-[#d6d3cb] hover:bg-stone-200/60 dark:hover:bg-[#2c2b28] transition cursor-pointer text-left"
                    >
                      <Workflow className="w-3.5 h-3.5 shrink-0" />
                      <span>İş Akışları</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      onOpenImages();
                      onClose();
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-xs text-stone-700 dark:text-[#d6d3cb] hover:bg-stone-200/60 dark:hover:bg-[#2c2b28] transition cursor-pointer text-left"
                  >
                    <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                    <span>Görsel Stüdyo</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onOpenProjects();
                      onClose();
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-xs text-stone-700 dark:text-[#d6d3cb] hover:bg-stone-200/60 dark:hover:bg-[#2c2b28] transition cursor-pointer text-left"
                  >
                    <Folder className="w-3.5 h-3.5 shrink-0" />
                    <span>Projeler</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onOpenStudio();
                      onClose();
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-xs text-stone-700 dark:text-[#d6d3cb] hover:bg-stone-200/60 dark:hover:bg-[#2c2b28] transition cursor-pointer text-left"
                  >
                    <Laptop className="w-3.5 h-3.5 shrink-0" />
                    <span>Kod Stüdyosu</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onOpenLibrary();
                      onClose();
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-xs text-stone-700 dark:text-[#d6d3cb] hover:bg-stone-200/60 dark:hover:bg-[#2c2b28] transition cursor-pointer text-left"
                  >
                    <BookOpen className="w-3.5 h-3.5 shrink-0" />
                    <span>Kitaplık</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onOpenEvolution();
                      onClose();
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-xs text-stone-700 dark:text-[#d6d3cb] hover:bg-stone-200/60 dark:hover:bg-[#2c2b28] transition cursor-pointer text-left"
                  >
                    <Brain className="w-3.5 h-3.5 shrink-0" />
                    <span>AI Gelişim &amp; Benchmark</span>
                  </button>

                  {onOpenDashboard && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenDashboard();
                        onClose();
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-xs text-stone-700 dark:text-[#d6d3cb] hover:bg-stone-200/60 dark:hover:bg-[#2c2b28] transition cursor-pointer text-left"
                    >
                      <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
                      <span>Kontrol Paneli</span>
                    </button>
                  )}

                  {onOpenGmail && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenGmail();
                        onClose();
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-xs text-stone-700 dark:text-[#d6d3cb] hover:bg-stone-200/60 dark:hover:bg-[#2c2b28] transition cursor-pointer text-left"
                    >
                      <Mail className="w-3.5 h-3.5 shrink-0" />
                      <span>Gmail Çalışma Alanı</span>
                    </button>
                  )}

                  {onOpenEmailDraft && (
                    <button
                      type="button"
                      data-testid="sidebar-nav-email-draft-btn"
                      onClick={() => {
                        onOpenEmailDraft();
                        onClose();
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-xs text-stone-700 dark:text-[#d6d3cb] hover:bg-stone-200/60 dark:hover:bg-[#2c2b28] transition cursor-pointer text-left"
                    >
                      <Mail className="w-3.5 h-3.5 shrink-0" />
                      <span>E-posta Taslağı</span>
                    </button>
                  )}

                  {onOpenSocial && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenSocial();
                        onClose();
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-xs text-stone-700 dark:text-[#d6d3cb] hover:bg-stone-200/60 dark:hover:bg-[#2c2b28] transition cursor-pointer text-left"
                    >
                      <Calendar className="w-3.5 h-3.5 shrink-0" />
                      <span>Etkinlikler</span>
                    </button>
                  )}

                  {onOpenContentStudio && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenContentStudio();
                        onClose();
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-xs text-stone-700 dark:text-[#d6d3cb] hover:bg-stone-200/60 dark:hover:bg-[#2c2b28] transition cursor-pointer text-left"
                    >
                      <SquarePen className="w-3.5 h-3.5 shrink-0" />
                      <span>İçerik &amp; SEO Stüdyosu</span>
                    </button>
                  )}

                  {onOpenHub && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenHub();
                        onClose();
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-xs text-stone-700 dark:text-[#d6d3cb] hover:bg-stone-200/60 dark:hover:bg-[#2c2b28] transition cursor-pointer text-left"
                    >
                      <Globe className="w-3.5 h-3.5 shrink-0" />
                      <span>Performans</span>
                    </button>
                  )}

                  {onOpenVoiceCommands && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenVoiceCommands();
                        onClose();
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-xs text-stone-700 dark:text-[#d6d3cb] hover:bg-stone-200/60 dark:hover:bg-[#2c2b28] transition cursor-pointer text-left"
                    >
                      <Mic className="w-3.5 h-3.5 shrink-0" />
                      <span>Sesli Komut</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowScheduledModal(true)}
                    className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-xs text-stone-700 dark:text-[#d6d3cb] hover:bg-stone-200/60 dark:hover:bg-[#2c2b28] transition cursor-pointer text-left"
                  >
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>Zamanlanmış Görevler</span>
                  </button>

                  {onOpenKeyboardShortcuts && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenKeyboardShortcuts();
                        onClose();
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-xs text-stone-700 dark:text-[#d6d3cb] hover:bg-stone-200/60 dark:hover:bg-[#2c2b28] transition cursor-pointer text-left"
                    >
                      <Keyboard className="w-3.5 h-3.5 shrink-0" />
                      <span>Kısayollar</span>
                    </button>
                  )}

                  {onOpenAdmin && (
                    <button
                      type="button"
                      data-testid="sidebar-nav-admin-btn"
                      onClick={() => {
                        onOpenAdmin();
                        onClose();
                      }}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-xs text-stone-700 dark:text-[#d6d3cb] hover:bg-stone-200/60 dark:hover:bg-[#2c2b28] transition cursor-pointer text-left"
                    >
                      <span className="flex items-center gap-2.5">
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                        <span>Yönetim Merkezi</span>
                      </span>
                      {!isAdminUser && <Lock className="w-3 h-3 text-stone-400 shrink-0" />}
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid="sidebar-nav-settings-btn"
                    onClick={() => {
                      onOpenSettings();
                      onClose();
                    }}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-xs transition cursor-pointer text-left ${
                      currentView === 'settings'
                        ? 'bg-stone-200 dark:bg-[#2e2d29] text-[#1b1a18] dark:text-white font-medium'
                        : 'text-stone-700 dark:text-[#d6d3cb] hover:bg-stone-200/60 dark:hover:bg-[#2c2b28]'
                    }`}
                  >
                    <Settings className="w-3.5 h-3.5 shrink-0" />
                    <span>{t('Ayarlar')}</span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Bottom Pinned User Menu & Legal Footer matching Screenshots 195335 & 195342 */}
        <div
          ref={userMenuRef}
          className="px-3.5 pb-4 pt-2 shrink-0 bg-[#f5f4ef] dark:bg-[#232220] relative"
        >
          {userMenuOpen && (
            <div
              data-testid="sidebar-user-popover"
              className="mb-2 rounded-2xl bg-white dark:bg-[#262522] border border-stone-200 dark:border-[#3c3a35] divide-y divide-stone-200 dark:divide-[#34322e] overflow-hidden shadow-xl"
            >
              <button
                type="button"
                data-testid="sidebar-popover-account-btn"
                onClick={() => {
                  setUserMenuOpen(false);
                  onClose();
                  if (user.isGuest) {
                    onOpenAuthModal();
                  } else if (onOpenAccountModal) {
                    onOpenAccountModal();
                  } else {
                    onOpenSettings('profile');
                  }
                }}
                className="w-full px-4 py-3 flex items-center gap-3 text-[15px] text-[#1b1a18] dark:text-[#e6e4dc] hover:bg-stone-100 dark:hover:bg-[#2f2e2a] transition cursor-pointer text-left"
              >
                <UserIcon className="w-4.5 h-4.5 text-stone-500 dark:text-[#a3a098] shrink-0" />
                <span>Account</span>
              </button>

              <button
                type="button"
                data-testid="sidebar-popover-settings-btn"
                onClick={() => {
                  setUserMenuOpen(false);
                  onClose();
                  onOpenSettings();
                }}
                className="w-full px-4 py-3 flex items-center gap-3 text-[15px] text-[#1b1a18] dark:text-[#e6e4dc] hover:bg-stone-100 dark:hover:bg-[#2f2e2a] transition cursor-pointer text-left"
              >
                <Settings className="w-4.5 h-4.5 text-stone-500 dark:text-[#a3a098] shrink-0" />
                <span>Ayarlar</span>
              </button>
            </div>
          )}

          <button
            type="button"
            data-testid="sidebar-user-trigger-btn"
            aria-expanded={userMenuOpen}
            onClick={() => setUserMenuOpen((prev) => !prev)}
            className="w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl border border-stone-300 dark:border-[#403e39] bg-white dark:bg-[#232220] hover:bg-stone-100 dark:hover:bg-[#2a2926] transition cursor-pointer text-left"
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <span className="w-6 h-6 rounded-full bg-[#0284c7] text-white text-xs font-semibold flex items-center justify-center shrink-0 overflow-hidden">
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  userInitial
                )}
              </span>
              <span className="text-[14px] text-[#1b1a18] dark:text-[#e6e4dc] truncate font-normal">
                {userDisplayLabel}
              </span>
            </div>
            <ChevronsUpDown className="w-4 h-4 text-stone-500 dark:text-[#9e9b94] shrink-0" />
          </button>

          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1.5 pt-3 text-[11px] text-stone-500 dark:text-[#9e9b94]">
            <button
              type="button"
              onClick={() => {
                onClose();
                if (onOpenSettingsSheet) onOpenSettingsSheet();
                else onOpenSettings();
              }}
              className="hover:text-stone-900 dark:hover:text-white transition cursor-pointer"
            >
              {t('Kullanım Koşulları')}
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                if (onOpenSettingsSheet) onOpenSettingsSheet();
                else onOpenSettings();
              }}
              className="hover:text-stone-900 dark:hover:text-white transition cursor-pointer"
            >
              {t('Gizlilik')}
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                if (onOpenFeedback) onOpenFeedback();
                else onOpenSettings();
              }}
              className="hover:text-stone-900 dark:hover:text-white transition cursor-pointer"
            >
              {t('Çerezler')}
            </button>
          </div>
        </div>
      </aside>

      {showScheduledModal && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowScheduledModal(false);
          }}
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
        >
          <div className="w-full max-w-lg bg-white dark:bg-[#232220] rounded-3xl p-6 shadow-2xl border border-stone-200 dark:border-[#383631] max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-stone-100 dark:border-[#34322e]">
              <div className="flex items-center gap-2">
                <Clock className="w-5 h-5 text-emerald-500" />
                <h3 className="text-base font-bold text-stone-900 dark:text-[#f3f2ee]">
                  Zamanlanmış Otomasyonlar &amp; Görevler
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowScheduledModal(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-stone-400 hover:text-black dark:hover:text-white cursor-pointer"
                aria-label="Kapat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5 mb-4">
              {routines.map((routine) => {
                const rModel =
                  LUXO_MODELS[routine.modelId] ||
                  LUXO_MODELS[DEFAULT_WORKING_MODEL_ID];
                return (
                  <div
                    key={routine.id}
                    className="p-3.5 bg-stone-50 dark:bg-[#2b2a27] rounded-2xl border border-stone-200/70 dark:border-[#3c3a35] flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <ModelBrandAvatar
                        name={rModel?.name || routine.modelId}
                        logoUrl={rModel?.logoUrl}
                        accentColor={rModel?.accentColor}
                        sizeClass="w-8 h-8 rounded-xl"
                      />
                      <div className="min-w-0 flex-1">
                        <h4 className="text-xs font-bold text-stone-900 dark:text-[#f3f2ee] truncate">
                          {routine.title}
                        </h4>
                        <p className="text-[11px] text-stone-500 dark:text-[#9e9b94] mt-0.5 truncate">
                          {routine.time} · {rModel?.name || routine.modelId}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setShowScheduledModal(false);
                          onClose();
                          onRunRoutineNow(routine);
                        }}
                        className="px-2.5 py-1.5 rounded-xl bg-emerald-600/15 hover:bg-emerald-600/25 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
                      >
                        <Play className="w-3 h-3" />
                        <span>Çalıştır</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleRoutine(routine.id)}
                        className="p-1 cursor-pointer text-emerald-500 hover:scale-105 transition"
                        aria-label={`${routine.title} durumunu değiştir`}
                      >
                        {routine.active ? (
                          <ToggleRight className="w-6 h-6 text-emerald-500" />
                        ) : (
                          <ToggleLeft className="w-6 h-6 text-stone-400" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {showNewRoutineForm ? (
              <form
                onSubmit={handleCreateRoutine}
                className="p-4 rounded-2xl bg-stone-100 dark:bg-[#2b2a27] border border-stone-200 dark:border-[#3c3a35] space-y-3 mb-4"
              >
                <input
                  type="text"
                  value={newRoutineTitle}
                  onChange={(e) => setNewRoutineTitle(e.target.value)}
                  placeholder="Görev adı (Örn: Günlük Yazılım Özeti)"
                  required
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1b1a18] text-xs text-stone-900 dark:text-[#f3f2ee] border border-stone-200 dark:border-[#383631] outline-none"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={newRoutineTime}
                    onChange={(e) => setNewRoutineTime(e.target.value)}
                    placeholder="Zaman (Her gün 09:00)"
                    className="px-3 py-2 rounded-xl bg-white dark:bg-[#1b1a18] text-xs text-stone-900 dark:text-[#f3f2ee] border border-stone-200 dark:border-[#383631] outline-none"
                  />
                  <select
                    value={newRoutineModel}
                    onChange={(e) =>
                      setNewRoutineModel(e.target.value as LuxoModelId)
                    }
                    className="px-3 py-2 rounded-xl bg-white dark:bg-[#1b1a18] text-xs text-stone-900 dark:text-[#f3f2ee] border border-stone-200 dark:border-[#383631] outline-none"
                  >
                    <option value={DEFAULT_WORKING_MODEL_ID}>
                      {LUXO_MODELS[DEFAULT_WORKING_MODEL_ID]?.name || DEFAULT_WORKING_MODEL_ID}
                    </option>
                  </select>
                </div>
                <textarea
                  value={newRoutinePrompt}
                  onChange={(e) => setNewRoutinePrompt(e.target.value)}
                  placeholder="Çalıştırılacak Theo komutu..."
                  rows={2}
                  required
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1b1a18] text-xs text-stone-900 dark:text-[#f3f2ee] border border-stone-200 dark:border-[#383631] outline-none resize-none"
                />
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="flex-1 py-2 bg-[#1b1a18] dark:bg-white text-white dark:text-[#1b1a18] rounded-xl text-xs font-semibold cursor-pointer"
                  >
                    Görevi Kaydet
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowNewRoutineForm(false)}
                    className="px-3 py-2 bg-stone-200 dark:bg-[#383631] text-stone-700 dark:text-[#e4e2db] rounded-xl text-xs font-medium cursor-pointer"
                  >
                    Vazgeç
                  </button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setShowNewRoutineForm(true)}
                className="w-full py-2.5 border border-dashed border-stone-300 dark:border-[#494640] rounded-2xl text-xs font-medium text-stone-600 dark:text-[#c8c5bd] hover:border-emerald-500 transition flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Yeni Otomatik Görev Oluştur</span>
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
};
