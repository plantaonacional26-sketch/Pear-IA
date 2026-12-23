import React, { useState } from 'react';
import { X, Trash2, Shield, Save } from 'lucide-react';
import type { UserPreferences } from '../types';

interface MemoryPrivacyModalProps {
  open: boolean;
  onClose: () => void;
  preferences: UserPreferences;
  primaryColor: string;
  conversationCount: number;
  onSavePreferences: (prefs: UserPreferences) => Promise<void>;
  onDeleteAllHistory: () => Promise<void>;
}

const TONE_OPTIONS = [
  { value: 'equilibrado', label: 'Equilibrado' },
  { value: 'objetivo', label: 'Objetivo e direto' },
  { value: 'detalhado', label: 'Detalhado e explicativo' },
  { value: 'formal', label: 'Formal corporativo' },
];

export function MemoryPrivacyModal({
  open,
  onClose,
  preferences,
  primaryColor,
  conversationCount,
  onSavePreferences,
  onDeleteAllHistory,
}: MemoryPrivacyModalProps) {
  const [draft, setDraft] = useState<UserPreferences>(preferences);
  const [saving, setSaving] = useState(false);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [wiping, setWiping] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  React.useEffect(() => {
    if (open) {
      setDraft(preferences);
      setConfirmWipe(false);
      setSavedNotice(false);
    }
  }, [open, preferences]);

  if (!open) return null;

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSavePreferences(draft);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  const handleWipe = async () => {
    setWiping(true);
    try {
      await onDeleteAllHistory();
      setConfirmWipe(false);
    } finally {
      setWiping(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75"
      role="dialog"
      aria-modal="true"
      aria-label="Memória e privacidade"
    >
      <div className="w-full max-w-lg rounded-2xl pear-glass-panel overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-300/10">
          <div className="flex items-center gap-2.5">
            <Shield className="w-4 h-4" style={{ color: primaryColor }} />
            <h2 className="font-display text-lg font-medium text-white">
              Memória e privacidade
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="p-1.5 rounded-lg text-[#98a8a2] hover:text-white hover:bg-white/5 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
          <label className="flex items-start justify-between gap-4 cursor-pointer">
            <div>
              <span className="text-sm font-medium text-white block">
                Memória de preferências e contexto
              </span>
              <span className="text-xs text-[#98a8a2] block mt-0.5 leading-relaxed">
                Permite que a IA utilize suas preferências autorizadas e o histórico da conversa aberta para responder com mais precisão.
              </span>
            </div>
            <input
              type="checkbox"
              checked={draft.memoryEnabled}
              onChange={(e) => setDraft({ ...draft, memoryEnabled: e.target.checked })}
              className="mt-1 w-4 h-4 accent-[#10b981] shrink-0"
            />
          </label>

          <label className="flex items-start justify-between gap-4 cursor-pointer">
            <div>
              <span className="text-sm font-medium text-white block">
                Leitura automática por voz
              </span>
              <span className="text-xs text-[#98a8a2] block mt-0.5 leading-relaxed">
                Reproduz automaticamente em áudio cada nova resposta recebida da IA.
              </span>
            </div>
            <input
              type="checkbox"
              checked={draft.voiceAutoSpeak}
              onChange={(e) => setDraft({ ...draft, voiceAutoSpeak: e.target.checked })}
              className="mt-1 w-4 h-4 accent-[#10b981] shrink-0"
            />
          </label>

          <div>
            <label className="block text-xs text-[#cbd5e1] mb-2">
              Tom preferido das respostas
            </label>
            <div className="grid grid-cols-2 gap-2">
              {TONE_OPTIONS.map((opt) => {
                const active = draft.preferredTone === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setDraft({ ...draft, preferredTone: opt.value })}
                    className={`px-3 py-2 rounded-lg text-xs border transition-colors cursor-pointer text-left ${
                      active
                        ? 'text-white border-[#10b981]/60 bg-[#10b981]/10'
                        : 'text-[#98a8a2] border-slate-300/12 hover:text-white hover:bg-white/[0.04]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs text-[#cbd5e1] mb-2">
              Notas de contexto autorizadas (opcional)
            </label>
            <textarea
              value={draft.customNotes}
              onChange={(e) => setDraft({ ...draft, customNotes: e.target.value.slice(0, 1500) })}
              rows={3}
              placeholder="Ex.: Sou responsável por operações e prefiro resumos em lista com próximos passos."
              className="w-full rounded-xl bg-[#050807] border border-slate-300/12 px-3.5 py-2.5 text-sm text-white placeholder:text-[#647470] focus:outline-none focus:border-[#10b981]/60 resize-none"
            />
            <span className="text-[11px] text-[#647470] font-mono block mt-1">
              {draft.customNotes.length} / 1500 caracteres
            </span>
          </div>

          <div className="pt-4 border-t border-slate-300/10">
            <div className="flex items-center justify-between gap-4">
              <div>
                <span className="text-sm font-medium text-white block">
                  Limpar histórico de conversas
                </span>
                <span className="text-xs text-[#98a8a2] font-mono">
                  {conversationCount} {conversationCount === 1 ? 'conversa salva' : 'conversas salvas'}
                </span>
              </div>
              {!confirmWipe ? (
                <button
                  type="button"
                  disabled={conversationCount === 0}
                  onClick={() => setConfirmWipe(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-500/30 bg-red-500/10 text-xs text-red-300 hover:bg-red-500/20 disabled:opacity-40 cursor-pointer transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Apagar tudo
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmWipe(false)}
                    className="px-3 py-1.5 rounded-lg text-xs text-[#98a8a2] hover:text-white cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleWipe}
                    disabled={wiping}
                    className="px-3 py-1.5 rounded-lg bg-red-500 text-xs font-medium text-white hover:bg-red-400 disabled:opacity-50 cursor-pointer"
                  >
                    {wiping ? 'Apagando...' : 'Confirmar'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-300/10 flex items-center justify-between gap-3">
          <span className="text-xs" style={{ color: primaryColor }}>
            {savedNotice ? 'Preferências salvas.' : ''}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs text-[#98a8a2] hover:text-white cursor-pointer"
            >
              Fechar
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-[#030504] cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: primaryColor }}
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Salvando...' : 'Salvar preferências'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
