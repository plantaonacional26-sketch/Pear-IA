import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Copy, Check, Volume2, Square, ExternalLink, BookOpen } from 'lucide-react';
import type { ChatBubbleStyle, ChatMessage } from '../types';
import { SPHERE_REFERENCE_URL } from '../types';

interface ChatMessageItemProps {
  message: ChatMessage;
  aiName: string;
  primaryColor: string;
  bubbleStyle: ChatBubbleStyle;
  compactMode: boolean;
  onSpeak?: (text: string, id: string) => void;
  isSpeaking?: boolean;
}

function isSafeExternalUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function ChatMessageItem({
  message,
  aiName,
  primaryColor,
  bubbleStyle,
  compactMode,
  onSpeak,
  isSpeaking,
}: ChatMessageItemProps) {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === 'user';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  if (isUser) {
    return (
      <div className={`flex justify-end ${compactMode ? 'py-1.5' : 'py-2.5'}`}>
        <div className="max-w-[85%] sm:max-w-[72%] rounded-2xl rounded-br-md px-4 py-3 bg-[#151c1a] border border-slate-300/12 text-[#f4f7f6] text-[15px] leading-relaxed whitespace-pre-wrap break-words">
          {message.content}
        </div>
      </div>
    );
  }

  const bubbleClass =
    bubbleStyle === 'minimal'
      ? 'pear-ai-bubble-minimal px-1 py-2'
      : bubbleStyle === 'bordered'
      ? 'pear-ai-bubble-bordered rounded-2xl rounded-bl-md px-5 py-4'
      : 'pear-ai-bubble-glass rounded-2xl rounded-bl-md px-5 py-4';

  const safeSources = (message.sources ?? []).filter((s) => isSafeExternalUrl(s.url));
  const knowledgeRefs = message.knowledgeRefs ?? [];

  return (
    <div className={`flex justify-start ${compactMode ? 'py-1.5' : 'py-2.5'}`}>
      <div className={`max-w-[95%] sm:max-w-[84%] w-full ${bubbleClass}`}>
        <div className="flex items-center justify-between gap-4 mb-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src={SPHERE_REFERENCE_URL}
              alt={aiName}
              referrerPolicy="no-referrer"
              className="w-5 h-5 rounded-full object-cover mix-blend-screen shrink-0"
            />
            <span className="text-xs font-medium tracking-wide text-[#cbd5e1] truncate">
              {aiName}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {onSpeak ? (
              <button
                type="button"
                onClick={() => onSpeak(message.content, message.id)}
                title={isSpeaking ? 'Parar leitura' : 'Ouvir resposta'}
                aria-label={isSpeaking ? 'Parar leitura' : 'Ouvir resposta'}
                className="p-1.5 rounded-lg text-[#98a8a2] hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
              >
                {isSpeaking ? (
                  <Square className="w-3.5 h-3.5" style={{ color: primaryColor }} />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
              </button>
            ) : null}
            <button
              type="button"
              onClick={handleCopy}
              title="Copiar resposta"
              aria-label="Copiar resposta"
              className="p-1.5 rounded-lg text-[#98a8a2] hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5" style={{ color: primaryColor }} />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        <div className="pear-markdown text-[15px] text-[#e7efec] break-words">
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{
              a: ({ href, children }) => {
                if (!href || !isSafeExternalUrl(href)) {
                  return <span>{children}</span>;
                }
                return (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline underline-offset-2"
                    style={{ color: primaryColor }}
                  >
                    {children}
                  </a>
                );
              },
            }}
          >
            {message.content}
          </ReactMarkdown>
        </div>

        {/* Unboxed quiet source citations & knowledge refs */}
        {(knowledgeRefs.length > 0 || safeSources.length > 0) && (
          <div className="mt-4 pt-3 border-t border-slate-300/10 flex flex-col gap-2 text-xs text-[#98a8a2]">
            {knowledgeRefs.length > 0 ? (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <BookOpen className="w-3.5 h-3.5 shrink-0" style={{ color: primaryColor }} />
                <span className="text-[#cbd5e1]">Base PEAR BRASIL:</span>
                <span>{knowledgeRefs.join(' · ')}</span>
              </div>
            ) : null}
            {safeSources.length > 0 ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <span className="text-[#cbd5e1]">Fontes da web:</span>
                {safeSources.map((src, idx) => (
                  <a
                    key={`${src.url}-${idx}`}
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 hover:text-white transition-colors underline underline-offset-2 decoration-slate-500/50 truncate max-w-[260px]"
                  >
                    <span className="truncate">{src.title || src.url}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                ))}
              </div>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
