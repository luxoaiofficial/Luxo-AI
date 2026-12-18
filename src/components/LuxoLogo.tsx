import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Code, Copy } from 'lucide-react';
import { cleanAssistantResponse } from '../utils/luxoLogic';
import { resolveLogoForEntity } from '../utils/logoRegistry';

export const TheoLogo: React.FC<{ className?: string; size?: number }> = ({
  className = 'w-16 h-16 text-stone-900 dark:text-[#f3f2ee]',
  size = 64,
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 32 32"
    fill="none"
    className={className}
    aria-label="Theo Logo"
  >
    <path
      d="M6.5 7.5H25.5"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <path
      d="M8.5 11H23.5"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
    <path
      d="M11.5 11V24M14.5 11V24M17.5 11V24M20.5 11V24"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
    <path
      d="M8.5 24.5H23.5"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  </svg>
);

export const LuxoLogo = TheoLogo;

export const ModelBrandAvatar: React.FC<{
  name: string;
  logoUrl?: string;
  provider?: string;
  modelId?: string;
  logoKey?: string;
  accentColor?: string;
  sizeClass?: string;
  imgClass?: string;
}> = ({
  name,
  logoUrl,
  provider,
  modelId,
  logoKey,
  accentColor,
  sizeClass = 'w-6 h-6 rounded-lg',
  imgClass = 'w-full h-full object-contain p-0.5',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const resolvedEntry = resolveLogoForEntity({ provider, modelId, logoKey });
  const src = logoUrl || resolvedEntry.logoPath;
  const bgFallback = accentColor || resolvedEntry.accentColor || '#0284c7';
  const glyph =
    resolvedEntry.fallbackGlyph ||
    name
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0] || '')
      .join('')
      .toUpperCase() ||
    'AI';

  if (src && !imgFailed) {
    return (
      <span
        className={`${sizeClass} inline-flex items-center justify-center overflow-hidden bg-white dark:bg-[#232220] border border-stone-200 dark:border-[#34322e] shrink-0`}
      >
        <img
          src={src}
          alt={resolvedEntry.alt || `${name} logo`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className={imgClass}
          loading="lazy"
        />
      </span>
    );
  }

  return (
    <span
      className={`${sizeClass} inline-flex items-center justify-center text-white font-semibold text-[10px] tracking-tight shrink-0`}
      style={{ backgroundColor: bgFallback }}
      aria-label={name}
    >
      {glyph}
    </span>
  );
};

function fallbackCopyText(text: string) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  } catch {
    // ignore
  }
}

const CODE_TOKEN_REGEX =
  /(\/\/[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/|`[^`]*`|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b(?:const|let|var|function|return|import|export|from|default|async|await|if|else|for|while|switch|case|break|continue|try|catch|finally|throw|new|class|extends|interface|type|enum|def|elif|pass|with|as|in|not|and|or|True|False|None|true|false|null|undefined|SELECT|FROM|WHERE|INSERT|INTO|UPDATE|DELETE|JOIN|CREATE|TABLE)\b|\b\d+(?:\.\d+)?\b)/g;

function renderSyntaxHighlightedLine(line: string, lineIdx: number): React.ReactNode {
  if (!line) return '\n';
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  CODE_TOKEN_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  let seg = 0;

  while ((match = CODE_TOKEN_REGEX.exec(line)) !== null) {
    if (match.index > lastIndex) {
      parts.push(line.slice(lastIndex, match.index));
    }
    const token = match[0];
    let cls = 'text-neutral-200';
    if (
      token.startsWith('//') ||
      token.startsWith('#') ||
      token.startsWith('/*')
    ) {
      cls = 'text-stone-500 italic';
    } else if (
      token.startsWith('"') ||
      token.startsWith("'") ||
      token.startsWith('`')
    ) {
      cls = 'text-amber-300';
    } else if (/^\d/.test(token)) {
      cls = 'text-sky-300';
    } else {
      cls = 'text-emerald-400 font-medium';
    }
    parts.push(
      <span key={`${lineIdx}-${seg++}`} className={cls}>
        {token}
      </span>
    );
    lastIndex = match.index + token.length;
  }

  if (lastIndex < line.length) {
    parts.push(line.slice(lastIndex));
  }
  return parts;
}

const CodeBlockBox: React.FC<{ lang: string; code: string }> = ({
  lang,
  code,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    const clean = code.trimEnd();
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(clean).catch(() => fallbackCopyText(clean));
      } else {
        fallbackCopyText(clean);
      }
    } catch {
      fallbackCopyText(clean);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const lines = code.trimEnd().split('\n');

  return (
    <div className="my-3 rounded-2xl overflow-hidden border border-stone-200 dark:border-[#34322e] bg-[#161513] text-[#e4e2db] font-mono text-xs shadow-sm">
      <div className="flex items-center justify-between px-4 py-2 bg-[#232220] border-b border-[#34322e] text-stone-400 select-none">
        <div className="flex items-center gap-1.5 font-sans font-semibold text-[11px] tracking-wide">
          <Code className="w-3.5 h-3.5 text-emerald-400" />
          <span>{lang || 'code'}</span>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-1 text-[11px] font-sans text-neutral-300 hover:text-white transition cursor-pointer whitespace-nowrap shrink-0"
          aria-label="Kopyala"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-emerald-400">Kopyalandı</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>Kopyala</span>
            </>
          )}
        </button>
      </div>
      <div className="p-4 overflow-x-auto leading-relaxed">
        <pre className="whitespace-pre font-mono text-neutral-200">
          {lines.map((line, i) => (
            <React.Fragment key={i}>
              {renderSyntaxHighlightedLine(line, i)}
              {i < lines.length - 1 ? '\n' : ''}
            </React.Fragment>
          ))}
        </pre>
      </div>
    </div>
  );
};

export function renderInlineMarkdownNodes(text: string): React.ReactNode[] {
  return [<React.Fragment key={0}>{text}</React.Fragment>];
}

export const MarkdownContent: React.FC<{
  content: string;
}> = ({ content }) => {
  const safeContent = cleanAssistantResponse(content, true);

  return (
    <div className="space-y-2.5 text-sm leading-relaxed text-stone-900 dark:text-[#f3f2ee] break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h1 className="text-lg font-semibold text-stone-900 dark:text-[#f3f2ee] pt-1.5">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="text-base font-semibold text-stone-900 dark:text-[#f3f2ee] pt-1">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="text-sm font-semibold text-stone-900 dark:text-[#f3f2ee] pt-0.5">
              {children}
            </h3>
          ),
          p: ({ children }) => (
            <p className="text-sm leading-relaxed">{children}</p>
          ),
          ul: ({ children }) => (
            <ul className="list-disc pl-5 space-y-1 text-sm leading-relaxed">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal pl-5 space-y-1 text-sm leading-relaxed">
              {children}
            </ol>
          ),
          li: ({ children }) => <li className="leading-relaxed">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote className="border-l-2 border-[#3cc746]/70 pl-3.5 py-0.5 text-sm text-stone-700 dark:text-[#cfcdc5] italic space-y-1">
              {children}
            </blockquote>
          ),
          hr: () => (
            <hr className="border-stone-200 dark:border-[#34322e] my-2.5" />
          ),
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-[#3cc746]/60 underline-offset-2 text-emerald-700 dark:text-[#7ee787] hover:opacity-80"
            >
              {children}
            </a>
          ),
          table: ({ children }) => (
            <div className="my-2.5 overflow-x-auto rounded-xl border border-stone-200 dark:border-[#34322e]">
              <table className="w-full text-left text-xs border-collapse">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-stone-100 dark:bg-[#232220] text-stone-800 dark:text-[#f3f2ee]">
              {children}
            </thead>
          ),
          tbody: ({ children }) => (
            <tbody className="divide-y divide-stone-200 dark:divide-[#2e2d29]">
              {children}
            </tbody>
          ),
          th: ({ children }) => (
            <th className="px-3 py-2 font-semibold border-b border-stone-200 dark:border-[#34322e]">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="px-3 py-2 text-stone-800 dark:text-[#d8d6cf]">
              {children}
            </td>
          ),
          code: ({ className, children, ...props }) => {
            const match = /language-([^\s]+)/.exec(className || '');
            const textStr = String(children || '');
            const isBlock = Boolean(match) || textStr.includes('\n');
            if (isBlock) {
              return <CodeBlockBox lang={match?.[1] || 'code'} code={textStr} />;
            }
            return (
              <code
                {...props}
                className="px-1.5 py-0.5 rounded bg-stone-200/70 dark:bg-[#2b2a27] text-emerald-700 dark:text-emerald-400 font-mono text-[13px]"
              >
                {children}
              </code>
            );
          },
          pre: ({ children }) => <>{children}</>,
        }}
      >
        {safeContent}
      </ReactMarkdown>
    </div>
  );
};

