import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Plus,
  Send,
  Mic,
  AudioLines,
  Globe,
  Paperclip,
  Trash2,
  Menu,
  X,
  LogOut,
  Shield,
  SlidersHorizontal,
  Search,
  MessageSquare,
  FileText,
} from 'lucide-react';
import {
  auth,
  createConversation,
  deleteAllConversations,
  deleteConversationWithMessages,
  ensureUserProfile,
  getIdToken,
  getPlatformSettings,
  listConversations,
  listKnowledgeDocs,
  listMessages,
  logUsageMetric,
  renameConversation,
  saveMessage,
  signInWithGoogle,
  signOutUser,
  updateUserPreferences,
} from './lib/firebase';
import {
  DEFAULT_PLATFORM_SETTINGS,
  hasAnyAdminPermission,
  type ChatMessage,
  type Conversation,
  type KnowledgeDoc,
  type PlatformSettings,
  type SourceCitation,
  type SphereState,
  type UserPreferences,
  type UserProfile,
} from './types';
import { BrandMark } from './components/BrandMark';
import { LiquidSphere } from './components/LiquidSphere';
import { LoginScreen } from './components/LoginScreen';
import { ChatMessageItem } from './components/ChatMessageItem';
import { VoiceModeOverlay } from './components/VoiceModeOverlay';
import { MemoryPrivacyModal } from './components/MemoryPrivacyModal';
import { AdminPanel } from './components/AdminPanel';

interface SpeechRecognitionSimple {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function selectRelevantKnowledge(query: string, docs: KnowledgeDoc[]): KnowledgeDoc[] {
  if (!query.trim() || docs.length === 0) return [];
  const tokens = query
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);

  const scored = docs
    .filter((d) => d.active)
    .map((doc) => {
      const hay = `${doc.title} ${doc.category} ${doc.tags.join(' ')} ${doc.content}`
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      let score = 0;
      for (const tok of tokens) {
        if (hay.includes(tok)) {
          score += doc.title.toLowerCase().includes(tok) ? 4 : 1;
        }
      }
      // Small baseline inclusion for compact knowledge bases so PEAR BRASIL docs remain discoverable
      if (docs.length <= 5 && score === 0) {
        score = 0.2;
      }
      return { doc, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);

  return scored.map((s) => s.doc);
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [settings, setSettings] = useState<PlatformSettings>(DEFAULT_PLATFORM_SETTINGS);
  const [knowledgeDocs, setKnowledgeDocs] = useState<KnowledgeDoc[]>([]);

  const [viewMode, setViewMode] = useState<'chat' | 'admin'>('chat');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [memoryModalOpen, setMemoryModalOpen] = useState(false);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [convSearch, setConvSearch] = useState('');
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [input, setInput] = useState('');
  const [webSearchActive, setWebSearchActive] = useState(false);
  const [attachment, setAttachment] = useState<{ fileName: string; content: string } | null>(
    null
  );
  const [sending, setSending] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [chatError, setChatError] = useState<string | null>(null);
  const [sphereState, setSphereState] = useState<SphereState>('idle');
  const [dictating, setDictating] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dictationRef = useRef<SpeechRecognitionSimple | null>(null);

  const accent = settings.theme.primaryColor || '#10b981';

  // Apply dynamic theme CSS variables
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--pear-accent', accent);
    root.style.setProperty('--pear-bg', settings.theme.backgroundColor || '#030504');
    root.style.setProperty('--pear-surface', settings.theme.surfaceColor || '#0a0f0d');
    document.title = `${settings.aiName || 'PEAR AI'} — ${settings.tagline || 'PEAR BRASIL'}`;
  }, [accent, settings.theme.backgroundColor, settings.theme.surfaceColor, settings.aiName, settings.tagline]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setUserProfile(null);
        setConversations([]);
        setMessages([]);
        setActiveConvId(null);
        setViewMode('chat');
        setAuthReady(true);
        return;
      }

      try {
        const profile = await ensureUserProfile(user);
        setUserProfile(profile);
        const [loadedSettings, loadedConvs, loadedKb] = await Promise.all([
          getPlatformSettings(),
          listConversations(user.uid),
          listKnowledgeDocs(false).catch(() => [] as KnowledgeDoc[]),
        ]);
        setSettings(loadedSettings);
        setConversations(loadedConvs);
        setKnowledgeDocs(loadedKb);
        setAuthError(null);
      } catch (err) {
        console.error('Initialization error:', err);
        setAuthError(
          'Não foi possível carregar seu perfil no momento. Tente entrar novamente.'
        );
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  // Load messages when active conversation changes
  useEffect(() => {
    if (!firebaseUser || !activeConvId) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    setLoadingMessages(true);
    listMessages(firebaseUser.uid, activeConvId)
      .then((list) => {
        if (!cancelled) setMessages(list);
      })
      .catch((err) => {
        console.error('Error loading messages:', err);
        if (!cancelled) setChatError('Erro ao carregar mensagens desta conversa.');
      })
      .finally(() => {
        if (!cancelled) setLoadingMessages(false);
      });
    return () => {
      cancelled = true;
    };
  }, [firebaseUser, activeConvId]);

  // Scroll to bottom on new messages / streaming
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streamingText, sending]);

  const handleSignIn = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(
        err instanceof Error && err.message.includes('popup-closed')
          ? 'Janela de login fechada antes da conclusão.'
          : 'Não foi possível concluir o login com Google. Tente novamente.'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    stopSpeaking();
    await signOutUser();
  };

  const stopSpeaking = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMsgId(null);
    if (!sending) setSphereState('idle');
  }, [sending]);

  const speakText = useCallback(
    (text: string, id: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      if (speakingMsgId === id) {
        stopSpeaking();
        return;
      }
      window.speechSynthesis.cancel();
      const cleaned = text.replace(/[#*_`>~[\]()]/g, ' ').replace(/\s+/g, ' ').trim();
      const utter = new SpeechSynthesisUtterance(cleaned);
      utter.lang = 'pt-BR';
      utter.rate = 1.02;
      utter.onstart = () => {
        setSpeakingMsgId(id);
        setSphereState('speaking');
      };
      utter.onend = () => {
        setSpeakingMsgId(null);
        setSphereState('idle');
      };
      utter.onerror = () => {
        setSpeakingMsgId(null);
        setSphereState('idle');
      };
      window.speechSynthesis.speak(utter);
    },
    [speakingMsgId, stopSpeaking]
  );

  const handleNewConversation = () => {
    setActiveConvId(null);
    setMessages([]);
    setStreamingText('');
    setChatError(null);
    setAttachment(null);
    setSidebarOpen(false);
    setViewMode('chat');
    textareaRef.current?.focus();
  };

  const handleDeleteConversation = async (convId: string) => {
    if (!firebaseUser) return;
    try {
      await deleteConversationWithMessages(firebaseUser.uid, convId);
      setConversations((prev) => prev.filter((c) => c.id !== convId));
      if (activeConvId === convId) {
        setActiveConvId(null);
        setMessages([]);
      }
    } catch {
      setChatError('Não foi possível excluir a conversa.');
    }
  };

  const handleDeleteAllHistory = async () => {
    if (!firebaseUser) return;
    await deleteAllConversations(firebaseUser.uid);
    setConversations([]);
    setActiveConvId(null);
    setMessages([]);
  };

  const handleSavePreferences = async (prefs: UserPreferences) => {
    if (!firebaseUser || !userProfile) return;
    await updateUserPreferences(firebaseUser.uid, prefs);
    setUserProfile({ ...userProfile, preferences: prefs });
  };

  const handleFileAttach = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    if (file.size > 350 * 1024) {
      setChatError('O arquivo anexado deve ter no máximo 350 KB.');
      return;
    }
    try {
      const content = (await file.text()).slice(0, 12000);
      setAttachment({ fileName: file.name, content });
      setChatError(null);
    } catch {
      setChatError('Não foi possível ler este arquivo.');
    }
  };

  const toggleDictation = () => {
    if (dictating) {
      dictationRef.current?.stop();
      setDictating(false);
      setSphereState('idle');
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionSimple;
      webkitSpeechRecognition?: new () => SpeechRecognitionSimple;
    };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      setChatError('Seu navegador não suporta ditado por voz. Use Chrome ou Edge.');
      return;
    }
    const rec = new SR();
    rec.lang = 'pt-BR';
    rec.continuous = false;
    rec.interimResults = true;
    const baseInput = input;
    rec.onresult = (event) => {
      let spoken = '';
      for (let i = 0; i < event.results.length; i++) {
        spoken += `${event.results[i][0].transcript} `;
      }
      setInput(`${baseInput}${baseInput ? ' ' : ''}${spoken.trim()}`.slice(0, 8000));
    };
    rec.onerror = () => {
      setDictating(false);
      setSphereState('idle');
    };
    rec.onend = () => {
      setDictating(false);
      setSphereState('idle');
    };
    dictationRef.current = rec;
    setDictating(true);
    setSphereState('listening');
    try {
      rec.start();
    } catch {
      setDictating(false);
      setSphereState('idle');
    }
  };

  // Core send message function calling real secure backend (/api/chat) with SSE streaming
  const sendMessageCore = async (
    rawPrompt: string,
    opts?: { usedVoice?: boolean }
  ): Promise<string | null> => {
    const text = rawPrompt.trim();
    if (!text || !firebaseUser || !userProfile || sending) return null;

    setSending(true);
    setChatError(null);
    setStreamingText('');
    setSphereState('thinking');

    const currentAttachment = attachment;
    setAttachment(null);
    if (!opts?.usedVoice) setInput('');

    let convId = activeConvId;
    try {
      if (!convId) {
        const title = text.replace(/\s+/g, ' ').slice(0, 62);
        const created = await createConversation(firebaseUser.uid, title);
        convId = created.id;
        setActiveConvId(convId);
        setConversations((prev) => [created, ...prev]);
      } else if (messages.length === 0) {
        const title = text.replace(/\s+/g, ' ').slice(0, 62);
        await renameConversation(firebaseUser.uid, convId, title);
        setConversations((prev) =>
          prev.map((c) => (c.id === convId ? { ...c, title, updatedAtMs: Date.now() } : c))
        );
      }

      const displayPrompt = currentAttachment
        ? `${text}\n\n[Anexo: ${currentAttachment.fileName}]`
        : text;
      const savedUserMsg = await saveMessage(firebaseUser.uid, convId, 'user', displayPrompt);
      const historyForApi = [...messages, savedUserMsg].map((m) => ({
        role: m.role,
        content: m.content,
      }));
      setMessages((prev) => [...prev, savedUserMsg]);

      // Select relevant active PEAR BRASIL knowledge base docs
      const relevantKb = settings.features.knowledgeBaseEnabled
        ? selectRelevantKnowledge(text, knowledgeDocs)
        : [];

      const memoryAllowed =
        settings.features.memoryEnabled && userProfile.preferences.memoryEnabled;
      const useWeb = settings.features.webSearchEnabled && webSearchActive;

      const token = await getIdToken();
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          messages: memoryAllowed ? historyForApi : historyForApi.slice(-1),
          aiName: settings.aiName,
          systemInstruction: settings.systemInstruction,
          personalityPreset: settings.personalityPreset,
          thinkingLevel: settings.thinkingLevel,
          enableWebSearch: useWeb,
          knowledgeContext: relevantKb.map((d) => ({
            title: d.title,
            category: d.category,
            content: d.content,
          })),
          attachment: currentAttachment || undefined,
          userPreferences: memoryAllowed ? userProfile.preferences : undefined,
          stream: true,
        }),
      });

      if (!response.ok) {
        let errMessage = 'Não foi possível obter resposta da inteligência artificial.';
        try {
          const data = await response.json();
          if (data?.error) errMessage = data.error;
        } catch {
          // keep fallback
        }
        throw new Error(errMessage);
      }

      let finalText = '';
      let finalSources: SourceCitation[] = [];
      let finalKbRefs: string[] = relevantKb.map((d) => d.title);

      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error('Falha ao abrir fluxo de resposta do servidor.');
      }

      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split('\n\n');
        buffer = frames.pop() || '';

        for (const frame of frames) {
          const lines = frame.split('\n');
          let evName = 'message';
          let dataRaw = '';
          for (const line of lines) {
            if (line.startsWith('event:')) evName = line.slice(6).trim();
            else if (line.startsWith('data:')) dataRaw += line.slice(5).trim();
          }
          if (!dataRaw) continue;
          const payload = JSON.parse(dataRaw) as {
            text?: string;
            sources?: SourceCitation[];
            knowledgeRefs?: string[];
            error?: string;
          };
          if (evName === 'delta' && payload.text) {
            finalText += payload.text;
            setStreamingText(finalText);
            setSphereState('speaking');
          } else if (evName === 'done') {
            if (payload.text) finalText = payload.text;
            if (Array.isArray(payload.sources)) finalSources = payload.sources;
            if (Array.isArray(payload.knowledgeRefs)) finalKbRefs = payload.knowledgeRefs;
          } else if (evName === 'error') {
            throw new Error(payload.error || 'Erro ao gerar resposta.');
          }
        }
      }

      if (!finalText.trim()) {
        throw new Error('A API retornou uma resposta vazia.');
      }

      const savedAssistant = await saveMessage(
        firebaseUser.uid,
        convId,
        'assistant',
        finalText,
        finalSources,
        finalKbRefs
      );
      setMessages((prev) => [...prev, savedAssistant]);
      setStreamingText('');
      setConversations((prev) =>
        prev
          .map((c) =>
            c.id === convId
              ? { ...c, messageCount: c.messageCount + 2, updatedAtMs: Date.now() }
              : c
          )
          .sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0))
      );

      void logUsageMetric({
        uid: firebaseUser.uid,
        usedWebSearch: useWeb,
        usedVoice: Boolean(opts?.usedVoice),
        usedKnowledge: finalKbRefs.length > 0,
        promptChars: text.length,
        responseChars: finalText.length,
      });

      if (!opts?.usedVoice && userProfile.preferences.voiceAutoSpeak) {
        speakText(finalText, savedAssistant.id);
      } else {
        setSphereState('idle');
      }

      return finalText;
    } catch (err) {
      setStreamingText('');
      setSphereState('idle');
      setChatError(
        err instanceof Error
          ? err.message
          : 'Erro ao comunicar com o servidor de inteligência artificial.'
      );
      return null;
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    void sendMessageCore(input, { usedVoice: false });
  };

  const filteredConversations = useMemo(() => {
    const q = convSearch.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => c.title.toLowerCase().includes(q));
  }, [conversations, convSearch]);

  // Loading gate
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#030504] flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-10 h-10 rounded-full border-2 border-[#10b981]/30 border-t-[#10b981] animate-spin" />
          <span className="text-xs text-[#98a8a2]">Carregando PEAR AI...</span>
        </div>
      </div>
    );
  }

  // Unauthenticated gate
  if (!firebaseUser || !userProfile) {
    return (
      <LoginScreen
        settings={settings}
        onSignIn={handleSignIn}
        loading={authLoading}
        error={authError}
      />
    );
  }

  const canAccessAdmin = hasAnyAdminPermission(userProfile);

  // Separate Admin View
  if (viewMode === 'admin' && canAccessAdmin) {
    return (
      <AdminPanel
        currentUser={userProfile}
        settings={settings}
        onSettingsChange={setSettings}
        onKnowledgeChange={setKnowledgeDocs}
        onClose={() => setViewMode('chat')}
      />
    );
  }

  const isWelcomeState = !activeConvId && messages.length === 0 && !sending;

  return (
    <div
      className="h-screen w-full flex overflow-hidden"
      style={{ backgroundColor: settings.theme.backgroundColor || '#030504' }}
    >
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen ? (
        <div
          className="fixed inset-0 z-30 bg-black/70 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      ) : null}

      {/* Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-[272px] shrink-0 bg-[#050908] border-r border-slate-300/10 flex flex-col transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="px-4 py-4 border-b border-slate-300/10 flex items-center justify-between gap-2">
          <BrandMark
            name={settings.aiName || 'PEAR AI'}
            logoUrl={settings.theme.logoUrl}
            primaryColor={accent}
            size="sm"
            showTagline={settings.tagline}
          />
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-[#98a8a2] hover:text-white cursor-pointer"
            aria-label="Fechar menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* New Chat Button */}
        <div className="p-3 space-y-2.5">
          <button
            type="button"
            onClick={handleNewConversation}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-[#030504] cursor-pointer transition-opacity hover:opacity-90"
            style={{ backgroundColor: accent }}
          >
            <Plus className="w-4 h-4" />
            Nova conversa
          </button>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#647470] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={convSearch}
              onChange={(e) => setConvSearch(e.target.value)}
              placeholder="Buscar histórico..."
              className="w-full rounded-lg bg-[#0a0f0d] border border-slate-300/10 pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-[#647470] focus:outline-none focus:border-[#10b981]/50"
            />
          </div>
        </div>

        {/* Conversation History */}
        <div className="flex-1 overflow-y-auto px-2 py-1 space-y-0.5">
          {filteredConversations.length === 0 ? (
            <div className="px-3 py-8 text-center text-xs text-[#647470]">
              {conversations.length === 0
                ? 'Suas conversas aparecerão aqui.'
                : 'Nenhuma conversa encontrada.'}
            </div>
          ) : (
            filteredConversations.map((conv) => {
              const active = conv.id === activeConvId;
              return (
                <div
                  key={conv.id}
                  className={`group flex items-center gap-2 px-2.5 py-2 rounded-lg transition-colors cursor-pointer ${
                    active
                      ? 'bg-white/[0.07] text-white'
                      : 'text-[#98a8a2] hover:bg-white/[0.03] hover:text-[#e2e8f0]'
                  }`}
                  onClick={() => {
                    setActiveConvId(conv.id);
                    setSidebarOpen(false);
                    setChatError(null);
                  }}
                >
                  <MessageSquare className="w-3.5 h-3.5 shrink-0 opacity-70" />
                  <span className="text-xs truncate flex-1">{conv.title}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDeleteConversation(conv.id);
                    }}
                    title="Excluir conversa"
                    aria-label="Excluir conversa"
                    className="opacity-0 group-hover:opacity-100 p-1 rounded text-[#98a8a2] hover:text-red-300 transition-opacity cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Footer Actions & Profile */}
        <div className="p-3 border-t border-slate-300/10 space-y-1">
          <button
            type="button"
            onClick={() => {
              setMemoryModalOpen(true);
              setSidebarOpen(false);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-[#cbd5e1] hover:text-white hover:bg-white/[0.04] transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Memória e privacidade
          </button>

          {canAccessAdmin ? (
            <button
              type="button"
              onClick={() => {
                setViewMode('admin');
                setSidebarOpen(false);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-[#cbd5e1] hover:text-white hover:bg-white/[0.04] transition-colors cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5" style={{ color: accent }} />
              Painel administrativo
            </button>
          ) : null}

          <div className="pt-2 mt-2 border-t border-slate-300/10 flex items-center justify-between gap-2 px-2">
            <div className="min-w-0">
              <span className="text-xs font-medium text-white block truncate">
                {userProfile.displayName}
              </span>
              <span className="text-[11px] text-[#71817c] block truncate">
                {userProfile.role === 'MASTER'
                  ? 'MASTER'
                  : userProfile.role === 'ADMIN'
                  ? 'ADMIN'
                  : 'USUÁRIO'}
              </span>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              title="Sair"
              aria-label="Sair da conta"
              className="p-2 rounded-lg text-[#98a8a2] hover:text-white hover:bg-white/5 cursor-pointer shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Chat Area */}
      <div className="flex-1 min-w-0 flex flex-col relative">
        {/* Clean Single-Row Top Header */}
        <header className="h-14 shrink-0 px-4 sm:px-6 border-b border-slate-300/10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-[#cbd5e1] hover:text-white cursor-pointer"
              aria-label="Abrir histórico"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="font-display text-sm font-medium text-white truncate whitespace-nowrap">
              {settings.aiName || 'PEAR AI'}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {settings.features.voiceEnabled ? (
              <button
                type="button"
                onClick={() => setVoiceModalOpen(true)}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-300/15 text-xs text-[#e2e8f0] hover:bg-white/[0.06] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <AudioLines className="w-3.5 h-3.5" style={{ color: accent }} />
                <span className="hidden sm:inline">Modo de voz</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={handleNewConversation}
              className="p-2 rounded-lg text-[#98a8a2] hover:text-white hover:bg-white/5 cursor-pointer sm:hidden"
              aria-label="Nova conversa"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Conversation Viewport */}
        <main className="flex-1 overflow-y-auto px-4 sm:px-6">
          <div className="max-w-3xl mx-auto h-full flex flex-col">
            {isWelcomeState ? (
              <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
                <div className="mb-4">
                  <LiquidSphere
                    size={220}
                    state={sphereState}
                    primaryColor={accent}
                    sphereStyle={settings.theme.sphereStyle}
                    scale={settings.theme.sphereScale}
                    animationSpeed={settings.theme.animationSpeed}
                    animationsEnabled={settings.theme.animationsEnabled}
                  />
                </div>
                <h1 className="font-display text-2xl sm:text-4xl font-medium tracking-tight text-white mb-2.5 text-balance">
                  {settings.welcomeTitle || 'Como posso ajudar você hoje?'}
                </h1>
                <p className="text-sm text-[#98a8a2] max-w-lg leading-relaxed mb-8">
                  {settings.welcomeMessage}
                </p>

                {settings.quickPrompts.length > 0 ? (
                  <div className="w-full max-w-2xl grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {settings.quickPrompts.map((qp, idx) => (
                      <button
                        key={`${qp}-${idx}`}
                        type="button"
                        onClick={() => void sendMessageCore(qp)}
                        className="px-4 py-3 rounded-xl border border-slate-300/12 bg-[#070c0a] hover:bg-[#0c1411] hover:border-[#10b981]/35 text-left text-xs text-[#cbd5e1] hover:text-white transition-colors cursor-pointer"
                      >
                        {qp}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="py-5 space-y-1 flex-1">
                {settings.theme.showSphereInChat ? (
                  <div className="flex justify-center pb-4">
                    <LiquidSphere
                      size={112}
                      state={sphereState}
                      primaryColor={accent}
                      sphereStyle={settings.theme.sphereStyle}
                      scale={Math.min(1.1, settings.theme.sphereScale)}
                      animationSpeed={settings.theme.animationSpeed}
                      animationsEnabled={settings.theme.animationsEnabled}
                    />
                  </div>
                ) : null}

                {loadingMessages ? (
                  <div className="space-y-3 py-6">
                    <div className="h-10 w-2/5 ml-auto rounded-xl bg-white/[0.04] animate-pulse" />
                    <div className="h-24 w-4/5 rounded-xl bg-white/[0.03] animate-pulse" />
                  </div>
                ) : (
                  messages.map((msg) => (
                    <ChatMessageItem
                      key={msg.id}
                      message={msg}
                      aiName={settings.aiName || 'PEAR AI'}
                      primaryColor={accent}
                      bubbleStyle={settings.theme.chatBubbleStyle}
                      compactMode={settings.theme.compactMode}
                      onSpeak={settings.features.voiceEnabled ? speakText : undefined}
                      isSpeaking={speakingMsgId === msg.id}
                    />
                  ))
                )}

                {sending && streamingText ? (
                  <ChatMessageItem
                    message={{
                      id: 'streaming',
                      ownerId: userProfile.uid,
                      role: 'assistant',
                      content: streamingText,
                    }}
                    aiName={settings.aiName || 'PEAR AI'}
                    primaryColor={accent}
                    bubbleStyle={settings.theme.chatBubbleStyle}
                    compactMode={settings.theme.compactMode}
                  />
                ) : sending ? (
                  <div className="py-3 flex items-center gap-2.5 text-xs text-[#98a8a2]">
                    <span className="inline-block w-2 h-2 rounded-full animate-pulse" style={{ backgroundColor: accent }} />
                    <span>Processando resposta...</span>
                  </div>
                ) : null}

                <div ref={messagesEndRef} />
              </div>
            )}
          </div>
        </main>

        {/* Bottom Composer */}
        <div className="shrink-0 px-4 sm:px-6 pb-4 pt-2">
          <div className="max-w-3xl mx-auto">
            {chatError ? (
              <div
                role="alert"
                className="mb-2.5 px-4 py-2.5 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-300 flex items-center justify-between gap-3"
              >
                <span>{chatError}</span>
                <button
                  type="button"
                  onClick={() => setChatError(null)}
                  className="text-red-300 hover:text-white cursor-pointer"
                  aria-label="Fechar aviso"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : null}

            {attachment ? (
              <div className="mb-2 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-300/15 bg-[#0a0f0d] text-xs text-[#e2e8f0]">
                <FileText className="w-3.5 h-3.5" style={{ color: accent }} />
                <span className="truncate max-w-[240px]">{attachment.fileName}</span>
                <button
                  type="button"
                  onClick={() => setAttachment(null)}
                  className="text-[#98a8a2] hover:text-white cursor-pointer"
                  aria-label="Remover anexo"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : null}

            <form
              onSubmit={handleSubmit}
              className="rounded-2xl border border-slate-300/15 bg-[#0a0f0d] focus-within:border-[#10b981]/50 transition-colors p-2.5"
            >
              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value.slice(0, 8000))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmit();
                  }
                }}
                placeholder={`Pergunte para a ${settings.aiName || 'PEAR AI'}...`}
                className="w-full bg-transparent px-2 py-1.5 text-[15px] text-white placeholder:text-[#647470] focus:outline-none resize-none max-h-36"
              />

              <div className="flex items-center justify-between gap-2 pt-1.5">
                <div className="flex items-center gap-1.5">
                  {settings.features.fileUploadEnabled ? (
                    <>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".txt,.md,.csv,.json"
                        onChange={handleFileAttach}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        title="Anexar arquivo de texto"
                        aria-label="Anexar arquivo"
                        className="p-2 rounded-lg text-[#98a8a2] hover:text-white hover:bg-white/[0.05] transition-colors cursor-pointer"
                      >
                        <Paperclip className="w-4 h-4" />
                      </button>
                    </>
                  ) : null}

                  {settings.features.webSearchEnabled ? (
                    <button
                      type="button"
                      onClick={() => setWebSearchActive((v) => !v)}
                      title="Pesquisar na internet"
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border transition-colors cursor-pointer ${
                        webSearchActive
                          ? 'text-white border-[#10b981]/50 bg-[#10b981]/12'
                          : 'text-[#98a8a2] border-transparent hover:text-white hover:bg-white/[0.04]'
                      }`}
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Web</span>
                    </button>
                  ) : null}
                </div>

                <div className="flex items-center gap-1.5">
                  {settings.features.voiceEnabled ? (
                    <button
                      type="button"
                      onClick={toggleDictation}
                      title={dictating ? 'Parar ditado' : 'Ditar pergunta'}
                      aria-label={dictating ? 'Parar ditado' : 'Ditar pergunta'}
                      className={`p-2 rounded-xl transition-colors cursor-pointer ${
                        dictating
                          ? 'text-[#030504]'
                          : 'text-[#98a8a2] hover:text-white hover:bg-white/[0.06]'
                      }`}
                      style={dictating ? { backgroundColor: accent } : undefined}
                    >
                      <Mic className="w-4 h-4" />
                    </button>
                  ) : null}

                  <button
                    type="submit"
                    disabled={sending || !input.trim()}
                    aria-label="Enviar mensagem"
                    className="h-9 w-9 rounded-xl flex items-center justify-center text-[#030504] transition-opacity cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                    style={{ backgroundColor: accent }}
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      </div>

      {/* Full-Screen Voice Mode */}
      <VoiceModeOverlay
        open={voiceModalOpen}
        onClose={() => setVoiceModalOpen(false)}
        settings={settings}
        onSendVoicePrompt={(spoken) => sendMessageCore(spoken, { usedVoice: true })}
      />

      {/* Memory & Privacy Modal */}
      <MemoryPrivacyModal
        open={memoryModalOpen}
        onClose={() => setMemoryModalOpen(false)}
        preferences={userProfile.preferences}
        primaryColor={accent}
        conversationCount={conversations.length}
        onSavePreferences={handleSavePreferences}
        onDeleteAllHistory={handleDeleteAllHistory}
      />
    </div>
  );
}
