import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Calendar,
  Check,
  Clock,
  Database,
  FileText,
  Mail,
  Mic,
  MicOff,
  PenLine,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Workflow,
} from 'lucide-react';
import { PanelShell } from './SimplePanels';
import type { CatalogModelEntry, ChatThread, LuxoUser } from '../types/luxo';

/* ----------------------------------- Tipler ----------------------------------- */

export interface AssistantItem {
  id: string;
  name: string;
  description: string;
  prompt: string;
}

export interface KnowledgeDoc {
  id: string;
  title: string;
  content: string;
  createdAt: number;
}

export interface PromptItem {
  id: string;
  title: string;
  text: string;
  category: string;
  builtin?: boolean;
}

export interface WorkflowItem {
  id: string;
  name: string;
  description: string;
  steps: string[];
}

export interface CalendarEventItem {
  id: string;
  title: string;
  date: string;
  note: string;
}

export interface ContentDraft {
  id: string;
  title: string;
  keywords: string;
  tone: string;
  text: string;
  savedAt: number;
}

const inputCls =
  'w-full px-3 py-2 rounded-xl bg-transparent border border-stone-200 dark:border-[#34322e] text-sm text-[#1b1a18] dark:text-[#f3f2ee] placeholder:text-stone-400 focus:outline-hidden focus:border-stone-400 dark:focus:border-[#5a564f]';
const primaryBtn =
  'h-9 px-4 rounded-xl bg-[#1b1a18] dark:bg-[#f3f2ee] text-white dark:text-[#1b1a18] text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 disabled:opacity-40 cursor-pointer';
const ghostBtn =
  'h-8 px-2.5 rounded-lg border border-stone-200 dark:border-[#34322e] text-[11px] font-medium text-stone-600 dark:text-[#b5b1a8] hover:bg-stone-100 dark:hover:bg-[#2c2b28] cursor-pointer inline-flex items-center gap-1';
const labelCls = 'block text-xs font-medium text-stone-600 dark:text-[#b5b1a8] mb-1';

/* ---------------------------------- Asistanlar -------------------------------- */

export const AssistantsPanel: React.FC<{
  assistants: AssistantItem[];
  onAdd: (a: Omit<AssistantItem, 'id'>) => void;
  onDelete: (id: string) => void;
  onUse: (a: AssistantItem) => void;
  onBack: () => void;
}> = ({ assistants, onAdd, onDelete, onUse, onBack }) => {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [prompt, setPrompt] = useState('');

  const save = () => {
    if (!name.trim() || !prompt.trim()) return;
    onAdd({
      name: name.trim(),
      description: description.trim(),
      prompt: prompt.trim(),
    });
    setName('');
    setDescription('');
    setPrompt('');
    setOpen(false);
  };

  return (
    <PanelShell
      title="Asistanlar"
      subtitle="Kendi talimatıyla çalışan hazır kişiler"
      onBack={onBack}
      actions={
        <button type="button" onClick={() => setOpen((v) => !v)} className={primaryBtn}>
          <Plus className="w-3.5 h-3.5" />
          Yeni asistan
        </button>
      }
    >
      {open && (
        <div className="rounded-xl border border-stone-200 dark:border-[#34322e] p-4 mb-6 space-y-3">
          <label className={labelCls}>
            Ad
            <input
              className={`${inputCls} mt-1`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Örn. İngilizce Öğretmeni"
            />
          </label>
          <label className={labelCls}>
            Kısa açıklama
            <input
              className={`${inputCls} mt-1`}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ne işe yarar?"
            />
          </label>
          <label className={labelCls}>
            Talimat
            <textarea
              rows={4}
              className={`${inputCls} mt-1 resize-y`}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Bu asistan nasıl davransın?"
            />
          </label>
          <button
            type="button"
            onClick={save}
            disabled={!name.trim() || !prompt.trim()}
            className={primaryBtn}
          >
            <Check className="w-3.5 h-3.5" />
            Kaydet
          </button>
        </div>
      )}

      {assistants.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <Bot className="w-5 h-5 text-stone-400 mb-3" />
          <p className="text-sm text-stone-500 dark:text-[#9e9b94]">
            Henüz asistan yok. “Yeni asistan” ile ilkini oluştur.
          </p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-2.5">
          {assistants.map((a) => (
            <div
              key={a.id}
              className="rounded-xl border border-stone-200 dark:border-[#34322e] p-4 flex flex-col gap-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#1b1a18] dark:text-[#f3f2ee] truncate">
                    {a.name}
                  </div>
                  {a.description && (
                    <div className="text-xs text-stone-500 dark:text-[#9e9b94] line-clamp-2">
                      {a.description}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onDelete(a.id)}
                  aria-label={`${a.name} asistanını sil`}
                  className="p-1.5 rounded-lg text-stone-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="text-[11px] text-stone-500 dark:text-[#9e9b94] line-clamp-2">
                {a.prompt}
              </p>
              <button
                type="button"
                onClick={() => onUse(a)}
                className="mt-auto self-start h-8 px-3 rounded-lg bg-[#1b1a18] dark:bg-[#f3f2ee] text-white dark:text-[#1b1a18] text-xs font-medium cursor-pointer hover:opacity-90"
              >
                Bununla sohbet başlat
              </button>
            </div>
          ))}
        </div>
      )}
    </PanelShell>
  );
};

/* --------------------------------- Bilgi Tabanı ------------------------------- */

export const KnowledgePanel: React.FC<{
  docs: KnowledgeDoc[];
  onAdd: (d: Omit<KnowledgeDoc, 'id' | 'createdAt'>) => void;
  onDelete: (id: string) => void;
  onUse: (d: KnowledgeDoc) => void;
  onBack: () => void;
}> = ({ docs, onAdd, onDelete, onUse, onBack }) => {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return docs;
    return docs.filter((d) => `${d.title} ${d.content}`.toLowerCase().includes(q));
  }, [docs, query]);

  const save = () => {
    if (!title.trim() || !content.trim()) return;
    onAdd({ title: title.trim(), content: content.trim() });
    setTitle('');
    setContent('');
    setOpen(false);
  };

  return (
    <PanelShell
      title="Bilgi Tabanı"
      subtitle="Notlarını ve belgelerini sakla, sohbette kullan"
      onBack={onBack}
      actions={
        <button type="button" onClick={() => setOpen((v) => !v)} className={primaryBtn}>
          <Plus className="w-3.5 h-3.5" />
          Yeni belge
        </button>
      }
    >
      {open && (
        <div className="rounded-xl border border-stone-200 dark:border-[#34322e] p-4 mb-6 space-y-3">
          <label className={labelCls}>
            Başlık
            <input
              className={`${inputCls} mt-1`}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Örn. Proje notları"
            />
          </label>
          <label className={labelCls}>
            İçerik
            <textarea
              rows={6}
              className={`${inputCls} mt-1 resize-y`}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Metni buraya yapıştır veya yaz…"
            />
          </label>
          <button
            type="button"
            onClick={save}
            disabled={!title.trim() || !content.trim()}
            className={primaryBtn}
          >
            <Check className="w-3.5 h-3.5" />
            Kaydet
          </button>
        </div>
      )}

      <div className="relative mb-5">
        <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Belgelerde ara"
          className={`${inputCls} pl-9`}
        />
      </div>

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <Database className="w-5 h-5 text-stone-400 mb-3" />
          <p className="text-sm text-stone-500 dark:text-[#9e9b94]">
            {docs.length === 0
              ? "Henüz belge yok. “Yeni belge” ile ekleyebilirsin."
              : 'Eşleşen belge yok.'}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-stone-200 dark:divide-[#2e2d29] border-y border-stone-200 dark:border-[#2e2d29]">
          {filtered.map((d) => (
            <div key={d.id} className="flex items-start gap-3 py-3">
              <FileText className="w-4 h-4 text-stone-400 mt-1 shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-[#1b1a18] dark:text-[#f3f2ee] truncate">
                  {d.title}
                </div>
                <div className="text-xs text-stone-500 dark:text-[#9e9b94] line-clamp-2">
                  {d.content}
                </div>
              </div>
              <button type="button" onClick={() => onUse(d)} className={ghostBtn}>
                Sohbette kullan
              </button>
              <button
                type="button"
                onClick={() => onDelete(d.id)}
                aria-label={`${d.title} belgesini sil`}
                className="p-1.5 rounded-lg text-stone-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </PanelShell>
  );
};

/* -------------------------------- İstem Kitaplığı ------------------------------ */

export const PromptsPanel: React.FC<{
  prompts: PromptItem[];
  onAdd: (p: Omit<PromptItem, 'id'>) => void;
  onDelete: (id: string) => void;
  onUse: (p: PromptItem) => void;
  onBack: () => void;
}> = ({ prompts, onAdd, onDelete, onUse, onBack }) => {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Genel');
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return prompts;
    return prompts.filter((p) =>
      `${p.title} ${p.text} ${p.category}`.toLowerCase().includes(q),
    );
  }, [prompts, query]);

  const save = () => {
    if (!title.trim() || !text.trim()) return;
    onAdd({ title: title.trim(), text: text.trim(), category: category.trim() || 'Genel' });
    setTitle('');
    setText('');
    setOpen(false);
  };

  return (
    <PanelShell
      title="İstem Kitaplığı"
      subtitle="Sık kullandığın istemleri kaydet ve tek tıkla başlat"
      onBack={onBack}
      actions={
        <button type="button" onClick={() => setOpen((v) => !v)} className={primaryBtn}>
          <Plus className="w-3.5 h-3.5" />
          Yeni istem
        </button>
      }
    >
      {open && (
        <div className="rounded-xl border border-stone-200 dark:border-[#34322e] p-4 mb-6 space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <label className={labelCls}>
              Başlık
              <input
                className={`${inputCls} mt-1`}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Örn. Kısa özet çıkar"
              />
            </label>
            <label className={labelCls}>
              Kategori
              <input
                className={`${inputCls} mt-1`}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Yazı, Kod, Çeviri…"
              />
            </label>
          </div>
          <label className={labelCls}>
            İstem metni
            <textarea
              rows={4}
              className={`${inputCls} mt-1 resize-y`}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Modele göndermek istediğin metin…"
            />
          </label>
          <button
            type="button"
            onClick={save}
            disabled={!title.trim() || !text.trim()}
            className={primaryBtn}
          >
            <Check className="w-3.5 h-3.5" />
            Kaydet
          </button>
        </div>
      )}

      <div className="relative mb-5">
        <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="İstemlerde ara"
          className={`${inputCls} pl-9`}
        />
      </div>

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <Sparkles className="w-5 h-5 text-stone-400 mb-3" />
          <p className="text-sm text-stone-500 dark:text-[#9e9b94]">
            {prompts.length === 0
              ? "Henüz istem yok. “Yeni istem” ile ekleyebilirsin."
              : 'Eşleşen istem yok.'}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-stone-200 dark:divide-[#2e2d29] border-y border-stone-200 dark:border-[#2e2d29]">
          {filtered.map((p) => (
            <div key={p.id} className="flex items-start gap-3 py-3">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-[#1b1a18] dark:text-[#f3f2ee] truncate">
                    {p.title}
                  </span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-stone-100 dark:bg-[#2c2b28] text-stone-500 dark:text-[#9e9b94] shrink-0">
                    {p.category}
                  </span>
                </div>
                <div className="text-xs text-stone-500 dark:text-[#9e9b94] line-clamp-2">
                  {p.text}
                </div>
              </div>
              <button type="button" onClick={() => onUse(p)} className={ghostBtn}>
                Kullan
              </button>
              {!p.builtin && (
                <button
                  type="button"
                  onClick={() => onDelete(p.id)}
                  aria-label={`${p.title} istemini sil`}
                  className="p-1.5 rounded-lg text-stone-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </PanelShell>
  );
};

/* ---------------------------------- İş Akışları -------------------------------- */

export const WorkflowsPanel: React.FC<{
  workflows: WorkflowItem[];
  onAdd: (w: Omit<WorkflowItem, 'id'>) => void;
  onDelete: (id: string) => void;
  onRun: (w: WorkflowItem) => void;
  onBack: () => void;
}> = ({ workflows, onAdd, onDelete, onRun, onBack }) => {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [stepsText, setStepsText] = useState('');

  const save = () => {
    const steps = stepsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!name.trim() || steps.length === 0) return;
    onAdd({ name: name.trim(), description: description.trim(), steps });
    setName('');
    setDescription('');
    setStepsText('');
    setOpen(false);
  };

  return (
    <PanelShell
      title="İş Akışları"
      subtitle="Adımları sırayla tek bir istemde çalıştır"
      onBack={onBack}
      actions={
        <button type="button" onClick={() => setOpen((v) => !v)} className={primaryBtn}>
          <Plus className="w-3.5 h-3.5" />
          Yeni iş akışı
        </button>
      }
    >
      {open && (
        <div className="rounded-xl border border-stone-200 dark:border-[#34322e] p-4 mb-6 space-y-3">
          <label className={labelCls}>
            Ad
            <input
              className={`${inputCls} mt-1`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Örn. Blog yazısı hazırla"
            />
          </label>
          <label className={labelCls}>
            Kısa açıklama
            <input
              className={`${inputCls} mt-1`}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ne yapar?"
            />
          </label>
          <label className={labelCls}>
            Adımlar (her satır bir adım)
            <textarea
              rows={4}
              className={`${inputCls} mt-1 resize-y`}
              value={stepsText}
              onChange={(e) => setStepsText(e.target.value)}
              placeholder={'Konuyu araştır\nAna başlıkları çıkar\nTaslağı yaz'}
            />
          </label>
          <button
            type="button"
            onClick={save}
            disabled={!name.trim() || !stepsText.trim()}
            className={primaryBtn}
          >
            <Check className="w-3.5 h-3.5" />
            Kaydet
          </button>
        </div>
      )}

      {workflows.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <Workflow className="w-5 h-5 text-stone-400 mb-3" />
          <p className="text-sm text-stone-500 dark:text-[#9e9b94]">
            Henüz iş akışı yok. “Yeni iş akışı” ile ekleyebilirsin.
          </p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-2.5">
          {workflows.map((w) => (
            <div
              key={w.id}
              className="rounded-xl border border-stone-200 dark:border-[#34322e] p-4 flex flex-col gap-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#1b1a18] dark:text-[#f3f2ee] truncate">
                    {w.name}
                  </div>
                  {w.description && (
                    <div className="text-xs text-stone-500 dark:text-[#9e9b94]">{w.description}</div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onDelete(w.id)}
                  aria-label={`${w.name} iş akışını sil`}
                  className="p-1.5 rounded-lg text-stone-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <ol className="text-xs text-stone-500 dark:text-[#9e9b94] space-y-1 pl-4 list-decimal">
                {w.steps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
              <button
                type="button"
                onClick={() => onRun(w)}
                className="mt-auto self-start h-8 px-3 rounded-lg bg-[#1b1a18] dark:bg-[#f3f2ee] text-white dark:text-[#1b1a18] text-xs font-medium cursor-pointer hover:opacity-90"
              >
                Çalıştır
              </button>
            </div>
          ))}
        </div>
      )}
    </PanelShell>
  );
};

/* --------------------------- Kontrol Paneli / Performans ----------------------- */

export const StatsPanel: React.FC<{
  title: string;
  subtitle?: string;
  chats: ChatThread[];
  models: CatalogModelEntry[];
  onOpenChat: (id: string) => void;
  onBack: () => void;
}> = ({ title, subtitle, chats, models, onOpenChat, onBack }) => {
  const totalMessages = chats.reduce((s, c) => s + c.messages.length, 0);
  const userMessages = chats.reduce(
    (s, c) => s + c.messages.filter((m) => m.role === 'user').length,
    0,
  );
  const pageSeconds = useMemo(() => {
    const t = performance.getEntriesByType?.('navigation')?.[0] as
      | PerformanceNavigationTiming
      | undefined;
    return t ? Math.max(0, (t.domContentLoadedEventEnd - t.startTime) / 1000) : 0;
  }, []);

  const perChat = useMemo(
    () =>
      [...chats]
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 12)
        .map((c) => ({
          id: c.id,
          title: c.title,
          count: c.messages.length,
          updatedAt: c.updatedAt,
        })),
    [chats],
  );
  const maxCount = Math.max(1, ...perChat.map((c) => c.count));

  return (
    <PanelShell title={title} subtitle={subtitle} onBack={onBack}>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-6">
        {[
          { label: 'Sohbet', value: String(chats.length) },
          { label: 'Mesaj', value: String(totalMessages) },
          { label: 'Senin mesajın', value: String(userMessages) },
          { label: 'Çalışan model', value: String(models.length) },
        ].map((c) => (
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

      <h2 className="text-xs font-medium text-stone-500 dark:text-[#9e9b94] mb-2">
        Sohbet başına mesaj
      </h2>
      {perChat.length === 0 ? (
        <p className="text-sm text-stone-500 dark:text-[#9e9b94] mb-6">Henüz sohbet yok.</p>
      ) : (
        <div className="space-y-2 mb-6">
          {perChat.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onOpenChat(c.id)}
              className="w-full flex items-center gap-3 text-left cursor-pointer group"
            >
              <span className="w-40 sm:w-56 text-xs text-[#1b1a18] dark:text-[#e6e4dc] truncate group-hover:underline">
                {c.title}
              </span>
              <span className="flex-1 h-1.5 rounded-full bg-stone-200 dark:bg-[#2e2d29] overflow-hidden">
                <span
                  className="block h-full rounded-full bg-[#1b1a18] dark:bg-[#f3f2ee]"
                  style={{ width: `${Math.max(4, (c.count / maxCount) * 100)}%` }}
                />
              </span>
              <span className="w-7 text-right text-[11px] tabular-nums text-stone-500 dark:text-[#9e9b94]">
                {c.count}
              </span>
            </button>
          ))}
        </div>
      )}

      <h2 className="text-xs font-medium text-stone-500 dark:text-[#9e9b94] mb-2">Açılış süresi</h2>
      <p className="text-sm text-[#1b1a18] dark:text-[#e6e4dc]">
        {pageSeconds > 0 ? `${pageSeconds.toFixed(2)} sn` : 'Ölçülemedi'}
      </p>
    </PanelShell>
  );
};

/* --------------------------------- E-posta Taslağı ---------------------------- */

export const EmailDraftPanel: React.FC<{
  onUse: (prompt: string) => void;
  onBack: () => void;
}> = ({ onUse, onBack }) => {
  const [to, setTo] = useState('');
  const [subject, setSubject] = useState('');
  const [points, setPoints] = useState('');
  const [tone, setTone] = useState('Resmi');

  const ready = subject.trim() || points.trim();

  const generate = () => {
    const prompt = [
      'Aşağıdaki bilgilerle kısa ve net bir e-posta taslağı yaz. Konu satırı, hitap ve kapanış ekle.',
      '',
      `Kime: ${to.trim() || '(belirtilmedi)'}`,
      `Konu: ${subject.trim() || '(belirtilmedi)'}`,
      `Ton: ${tone}`,
      'Değinilmesi gerekenler:',
      points.trim() || '(belirtilmedi)',
    ].join('\n');
    onUse(prompt);
  };

  return (
    <PanelShell
      title="E-posta Taslağı"
      subtitle="Bilgileri yaz, e-postayı sohbette hazırlat"
      onBack={onBack}
    >
      <div className="space-y-3">
        <div className="grid sm:grid-cols-2 gap-3">
          <label className={labelCls}>
            Kime
            <input
              className={`${inputCls} mt-1`}
              value={to}
              onChange={(e) => setTo(e.target.value)}
              placeholder="Örn. müşteri, müdür"
            />
          </label>
          <label className={labelCls}>
            Ton
            <select
              value={tone}
              onChange={(e) => setTone(e.target.value)}
              className={`${inputCls} mt-1`}
            >
              {['Resmi', 'Samimi', 'Kısa ve net', 'Kibarca takip'].map((t) => (
                <option key={t} value={t} className="bg-white dark:bg-[#232220]">
                  {t}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className={labelCls}>
          Konu
          <input
            className={`${inputCls} mt-1`}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Örn. Toplantı saati değişikliği"
          />
        </label>
        <label className={labelCls}>
          Değinilmesi gerekenler
          <textarea
            rows={5}
            className={`${inputCls} mt-1 resize-y`}
            value={points}
            onChange={(e) => setPoints(e.target.value)}
            placeholder="Kısa maddeler hâlinde yaz…"
          />
        </label>
        <button type="button" onClick={generate} disabled={!ready} className={primaryBtn}>
          <Mail className="w-3.5 h-3.5" />
          Taslağı hazırla
        </button>
      </div>
    </PanelShell>
  );
};

/* ---------------------------------- Etkinlikler ------------------------------- */

export const EventsPanel: React.FC<{
  events: CalendarEventItem[];
  onAdd: (e: Omit<CalendarEventItem, 'id'>) => void;
  onDelete: (id: string) => void;
  onPrepare: (e: CalendarEventItem) => void;
  onBack: () => void;
}> = ({ events, onAdd, onDelete, onPrepare, onBack }) => {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [note, setNote] = useState('');

  const sorted = useMemo(
    () => [...events].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999')),
    [events],
  );
  const today = new Date().toISOString().slice(0, 10);

  const save = () => {
    if (!title.trim()) return;
    onAdd({ title: title.trim(), date: date || today, note: note.trim() });
    setTitle('');
    setDate('');
    setNote('');
  };

  return (
    <PanelShell
      title="Etkinlikler"
      subtitle="Tarihleri takip et, hazırlık metnini sohbette oluştur"
      onBack={onBack}
    >
      <div className="rounded-xl border border-stone-200 dark:border-[#34322e] p-4 mb-6 space-y-3">
        <div className="grid sm:grid-cols-2 gap-3">
          <label className={labelCls}>
            Etkinlik adı
            <input
              className={`${inputCls} mt-1`}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Örn. Ekip toplantısı"
            />
          </label>
          <label className={labelCls}>
            Tarih
            <input
              type="date"
              className={`${inputCls} mt-1`}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
        </div>
        <label className={labelCls}>
          Not
          <input
            className={`${inputCls} mt-1`}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="İsteğe bağlı"
          />
        </label>
        <button type="button" onClick={save} disabled={!title.trim()} className={primaryBtn}>
          <Plus className="w-3.5 h-3.5" />
          Ekle
        </button>
      </div>

      {sorted.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 text-center">
          <Calendar className="w-5 h-5 text-stone-400 mb-3" />
          <p className="text-sm text-stone-500 dark:text-[#9e9b94]">Henüz etkinlik yok.</p>
        </div>
      ) : (
        <div className="divide-y divide-stone-200 dark:divide-[#2e2d29] border-y border-stone-200 dark:border-[#2e2d29]">
          {sorted.map((e) => {
            const past = e.date < today;
            return (
              <div key={e.id} className="flex items-start gap-3 py-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-sm font-medium truncate ${
                        past
                          ? 'text-stone-400 line-through'
                          : 'text-[#1b1a18] dark:text-[#f3f2ee]'
                      }`}
                    >
                      {e.title}
                    </span>
                    <span className="text-[11px] tabular-nums text-stone-500 dark:text-[#9e9b94] shrink-0 inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {new Date(e.date + 'T00:00:00').toLocaleDateString('tr-TR', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </span>
                  </div>
                  {e.note && (
                    <div className="text-xs text-stone-500 dark:text-[#9e9b94]">{e.note}</div>
                  )}
                </div>
                <button type="button" onClick={() => onPrepare(e)} className={ghostBtn}>
                  Hazırlık yaz
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(e.id)}
                  aria-label={`${e.title} etkinliğini sil`}
                  className="p-1.5 rounded-lg text-stone-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </PanelShell>
  );
};

/* ------------------------------- İçerik & SEO -------------------------------- */

export const ContentStudioPanel: React.FC<{
  drafts: ContentDraft[];
  onSaveDraft: (d: Omit<ContentDraft, 'id' | 'savedAt'>) => void;
  onDeleteDraft: (id: string) => void;
  onUse: (prompt: string) => void;
  onBack: () => void;
}> = ({ drafts, onSaveDraft, onDeleteDraft, onUse, onBack }) => {
  const [topic, setTopic] = useState('');
  const [keywords, setKeywords] = useState('');
  const [tone, setTone] = useState('Bilgilendirici');

  const buildPrompt = () =>
    [
      'Aşağıdaki konu için kısa bir içerik taslağı yaz: başlık önerileri, giriş, alt başlıklar ve kapanış.',
      '',
      `Konu: ${topic.trim()}`,
      keywords.trim() ? `Anahtar kelimeler: ${keywords.trim()}` : '',
      `Ton: ${tone}`,
    ]
      .filter(Boolean)
      .join('\n');

  const ready = topic.trim().length > 0;

  return (
    <PanelShell
      title="İçerik & SEO Stüdyosu"
      subtitle="Konuyu yaz, taslağı sohbette hazırla"
      onBack={onBack}
    >
      <div className="space-y-3 mb-6">
        <label className={labelCls}>
          Konu
          <input
            className={`${inputCls} mt-1`}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Örn. Evde kahve demleme rehberi"
          />
        </label>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className={labelCls}>
            Anahtar kelimeler
            <input
              className={`${inputCls} mt-1`}
              value={keywords}
              onChange={(e) => setKeywords(e.target.value)}
              placeholder="virgülle ayır"
            />
          </label>
          <label className={labelCls}>
            Ton
            <select
              value={tone}
              onChange={(e) => setTone(e.target.value)}
              className={`${inputCls} mt-1`}
            >
              {['Bilgilendirici', 'Samimi', 'Satış odaklı', 'Teknik'].map((t) => (
                <option key={t} value={t} className="bg-white dark:bg-[#232220]">
                  {t}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onUse(buildPrompt())}
            disabled={!ready}
            className={primaryBtn}
          >
            <PenLine className="w-3.5 h-3.5" />
            Taslağı yaz
          </button>
          <button
            type="button"
            onClick={() =>
              onSaveDraft({
                title: topic.trim(),
                keywords: keywords.trim(),
                tone,
                text: buildPrompt(),
              })
            }
            disabled={!ready}
            className={ghostBtn}
          >
            <Plus className="w-3.5 h-3.5" />
            Kaydet
          </button>
        </div>
      </div>

      <h2 className="text-xs font-medium text-stone-500 dark:text-[#9e9b94] mb-2">
        Kayıtlı taslaklar
      </h2>
      {drafts.length === 0 ? (
        <p className="text-sm text-stone-500 dark:text-[#9e9b94]">Henüz kayıtlı taslak yok.</p>
      ) : (
        <div className="divide-y divide-stone-200 dark:divide-[#2e2d29] border-y border-stone-200 dark:border-[#2e2d29]">
          {drafts.map((d) => (
            <div key={d.id} className="flex items-start gap-3 py-3">
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-[#1b1a18] dark:text-[#f3f2ee] truncate">
                  {d.title}
                </div>
                <div className="text-xs text-stone-500 dark:text-[#9e9b94] truncate">
                  {d.tone}
                  {d.keywords ? ` · ${d.keywords}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onUse(d.text)}
                className={ghostBtn}
              >
                Çalıştır
              </button>
              <button
                type="button"
                onClick={() => onDeleteDraft(d.id)}
                aria-label={`${d.title} taslağını sil`}
                className="p-1.5 rounded-lg text-stone-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </PanelShell>
  );
};

/* --------------------------------- Sesli Komut -------------------------------- */

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
};

function getSpeechRecognition(): (new () => SpeechRecognitionLike) | null {
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export const VoicePanel: React.FC<{
  onSend: (text: string) => void;
  onBack: () => void;
}> = ({ onSend, onBack }) => {
  const [supported] = useState(() => Boolean(getSpeechRecognition()));
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState('');
  const recRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    return () => {
      try {
        recRef.current?.stop();
      } catch {
        // yoksay
      }
    };
  }, []);

  const start = () => {
    const Ctor = getSpeechRecognition();
    if (!Ctor) return;
    setError('');
    const rec = new Ctor();
    rec.lang = 'tr-TR';
    rec.continuous = true;
    rec.interimResults = true;
    let finalText = '';
    rec.onresult = (e) => {
      let interim = '';
      for (let i = 0; i < e.results.length; i++) {
        const res = e.results[i];
        const alt = res[0]?.transcript ?? '';
        if (i === 0 && finalText) {
          // ilk sonuç zaten finalText içinde
        }
        interim += alt;
      }
      // Basit yaklaşım: her güncellemede tüm sonuçları yaz
      finalText = '';
      setTranscript(interim.trim());
    };
    rec.onerror = (e) => {
      setError(
        e.error === 'not-allowed'
          ? 'Mikrofon izni verilmedi. Tarayıcı adres çubuğundan izin verebilirsin.'
          : 'Dinleme sırasında bir sorun oldu.',
      );
    };
    rec.onend = () => setListening(false);
    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setError('Dinleme başlatılamadı.');
    }
  };

  const stop = () => {
    try {
      recRef.current?.stop();
    } catch {
      // yoksay
    }
    setListening(false);
  };

  return (
    <PanelShell
      title="Sesli Komut"
      subtitle="Konuşarak yaz, metni sohbete gönder"
      onBack={onBack}
    >
      {!supported ? (
        <p className="text-sm text-stone-500 dark:text-[#9e9b94]">
          Tarayıcın sesle yazmayı desteklemiyor. Chrome veya Edge ile açabilirsin.
        </p>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={listening ? stop : start}
              className={`h-9 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                listening
                  ? 'bg-rose-600 text-white hover:bg-rose-700'
                  : 'bg-[#1b1a18] dark:bg-[#f3f2ee] text-white dark:text-[#1b1a18] hover:opacity-90'
              }`}
            >
              {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              {listening ? 'Dinlemeyi durdur' : 'Dinlemeye başla'}
            </button>
            {listening && (
              <span className="text-xs text-rose-500">Dinleniyor… konuşabilirsin</span>
            )}
          </div>

          {error && <p className="text-xs text-rose-500">{error}</p>}

          <label className={labelCls}>
            Yazıya dökülen metin
            <textarea
              rows={5}
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              placeholder="Buraya konuştukların yazılır; istersen düzenleyebilirsin."
              className={`${inputCls} mt-1 resize-y`}
            />
          </label>

          <button
            type="button"
            onClick={() => {
              const t = transcript.trim();
              if (!t) return;
              onSend(t);
              setTranscript('');
            }}
            disabled={!transcript.trim()}
            className={primaryBtn}
          >
            Sohbete gönder
          </button>
        </div>
      )}
    </PanelShell>
  );
};

/* ----------------------------------- Yönetim ---------------------------------- */

export const AdminPanel: React.FC<{
  user: LuxoUser;
  providerStatus: Record<string, boolean | undefined>;
  onBack: () => void;
}> = ({ user, providerStatus, onBack }) => {
  const connected = Object.entries(providerStatus)
    .filter(([, v]) => v)
    .map(([k]) => k);
  return (
    <PanelShell title="Yönetim" subtitle="Hesap ve bağlantı durumu" onBack={onBack}>
      <div className="divide-y divide-stone-200 dark:divide-[#2e2d29] border-y border-stone-200 dark:border-[#2e2d29] text-sm">
        <div className="flex items-center justify-between gap-3 py-3">
          <span className="text-stone-500 dark:text-[#9e9b94]">Hesap</span>
          <span className="text-[#1b1a18] dark:text-[#f3f2ee]">
            {user.isGuest ? 'Misafir' : user.email || user.name}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3 py-3">
          <span className="text-stone-500 dark:text-[#9e9b94]">E-posta doğrulandı</span>
          <span className="text-[#1b1a18] dark:text-[#f3f2ee]">
            {user.emailVerified ? 'Evet' : 'Hayır'}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3 py-3">
          <span className="text-stone-500 dark:text-[#9e9b94]">Bağlı sağlayıcılar</span>
          <span className="text-[#1b1a18] dark:text-[#f3f2ee] text-right">
            {connected.length ? connected.join(', ') : 'Yok'}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3 py-3">
          <span className="text-stone-500 dark:text-[#9e9b94]">Bulut senkronu</span>
          <span className="text-[#1b1a18] dark:text-[#f3f2ee]">
            {user.isGuest ? 'Kapalı (misafir)' : 'Açık (Firebase)'}
          </span>
        </div>
      </div>
      <p className="text-xs text-stone-500 dark:text-[#9e9b94] mt-4">
        Yönetim işlemleri Firebase Console üzerinden yapılır.
      </p>
    </PanelShell>
  );
};
