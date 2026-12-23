import React, { useState } from 'react';
import { Save, Plus, X } from 'lucide-react';
import type {
  PersonalityPreset,
  PlatformSettings,
  ThinkingLevel,
  UserProfile,
} from '../../types';
import { savePlatformSettings, writeAuditLog } from '../../lib/firebase';

interface AiConfigTabProps {
  settings: PlatformSettings;
  currentUser: UserProfile;
  onSaved: (next: PlatformSettings) => void;
}

const PERSONALITY_OPTIONS: Array<{ value: PersonalityPreset; label: string; desc: string }> = [
  { value: 'executivo', label: 'Executivo', desc: 'Direto, estratégico e estruturado.' },
  { value: 'tecnico', label: 'Técnico', desc: 'Rigoroso, detalhado e preciso.' },
  { value: 'criativo', label: 'Criativo', desc: 'Articulado e orientado a novas ideias.' },
  { value: 'conciso', label: 'Conciso', desc: 'Respostas breves e objetivas.' },
  { value: 'didatico', label: 'Didático', desc: 'Explicações passo a passo acessíveis.' },
];

const THINKING_OPTIONS: Array<{ value: ThinkingLevel; label: string }> = [
  { value: 'minimal', label: 'Rápido (mínimo)' },
  { value: 'low', label: 'Leve' },
  { value: 'medium', label: 'Equilibrado' },
  { value: 'high', label: 'Profundo' },
];

export function AiConfigTab({ settings, currentUser, onSaved }: AiConfigTabProps) {
  const [draft, setDraft] = useState<PlatformSettings>(settings);
  const [newPrompt, setNewPrompt] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  React.useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const addPrompt = () => {
    const clean = newPrompt.trim().slice(0, 120);
    if (!clean || draft.quickPrompts.length >= 6) return;
    setDraft({ ...draft, quickPrompts: [...draft.quickPrompts, clean] });
    setNewPrompt('');
  };

  const removePrompt = (idx: number) => {
    setDraft({
      ...draft,
      quickPrompts: draft.quickPrompts.filter((_, i) => i !== idx),
    });
  };

  const handleSave = async () => {
    setSaving(true);
    setErrorMsg(null);
    setSavedMsg(false);
    try {
      const scope = currentUser.role === 'MASTER' ? 'all' : 'ai';
      await savePlatformSettings(currentUser.uid, draft, scope);
      await writeAuditLog(currentUser, {
        action: 'ai.config.update',
        targetType: 'settings',
        targetId: 'platform',
        summary: `Atualizou instruções, personalidade (${draft.personalityPreset}) e funcionalidades da IA.`,
      });
      onSaved(draft);
      setSavedMsg(true);
      setTimeout(() => setSavedMsg(false), 2500);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao salvar configurações.');
    } finally {
      setSaving(false);
    }
  };

  const accent = settings.theme.primaryColor || '#10b981';

  return (
    <div className="space-y-7 max-w-3xl">
      <div>
        <h3 className="font-display text-xl font-medium text-white">
          Personalidade, instruções e funcionalidades
        </h3>
        <p className="text-xs text-[#98a8a2] mt-1">
          Configure o comportamento oficial da IA e ative ou desative recursos da plataforma.
        </p>
      </div>

      {errorMsg ? (
        <div className="px-4 py-3 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-300">
          {errorMsg}
        </div>
      ) : null}

      {/* Personality preset */}
      <div>
        <label className="block text-xs text-[#cbd5e1] mb-2.5">
          Estilo de personalidade
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {PERSONALITY_OPTIONS.map((opt) => {
            const active = draft.personalityPreset === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setDraft({ ...draft, personalityPreset: opt.value })}
                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-[#10b981]/60 bg-[#10b981]/10 text-white'
                    : 'border-slate-300/12 bg-[#050807] text-[#cbd5e1] hover:bg-white/[0.04]'
                }`}
              >
                <span className="text-sm font-medium block">{opt.label}</span>
                <span className="text-[11px] text-[#98a8a2] block mt-0.5">{opt.desc}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* System instruction */}
      <div>
        <label className="block text-xs text-[#cbd5e1] mb-2">
          Instruções do sistema
        </label>
        <textarea
          value={draft.systemInstruction}
          onChange={(e) =>
            setDraft({ ...draft, systemInstruction: e.target.value.slice(0, 6000) })
          }
          rows={6}
          className="w-full rounded-xl bg-[#050807] border border-slate-300/12 px-4 py-3 text-sm text-white focus:outline-none focus:border-[#10b981]/60 leading-relaxed"
        />
        <span className="text-[11px] font-mono text-[#647470] block mt-1">
          {draft.systemInstruction.length} / 6000 caracteres
        </span>
      </div>

      {/* Reasoning depth */}
      <div>
        <label className="block text-xs text-[#cbd5e1] mb-2">
          Profundidade de raciocínio do modelo
        </label>
        <div className="flex flex-wrap gap-2">
          {THINKING_OPTIONS.map((opt) => {
            const active = draft.thinkingLevel === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setDraft({ ...draft, thinkingLevel: opt.value })}
                className={`px-3.5 py-2 rounded-lg text-xs border transition-colors cursor-pointer ${
                  active
                    ? 'border-[#10b981]/60 bg-[#10b981]/10 text-white'
                    : 'border-slate-300/12 text-[#98a8a2] hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Feature Flags */}
      <div className="pt-4 border-t border-slate-300/10 space-y-3">
        <h4 className="text-sm font-medium text-white">Funcionalidades da plataforma</h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(
            [
              { key: 'webSearchEnabled', label: 'Pesquisa na internet' },
              { key: 'voiceEnabled', label: 'Microfone e modo de voz' },
              { key: 'memoryEnabled', label: 'Memória e preferências' },
              { key: 'knowledgeBaseEnabled', label: 'Consulta à base PEAR BRASIL' },
              { key: 'fileUploadEnabled', label: 'Envio de arquivos no chat' },
            ] as const
          ).map((f) => (
            <label
              key={f.key}
              className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl border border-slate-300/10 bg-[#050807] cursor-pointer"
            >
              <span className="text-xs text-[#e2e8f0]">{f.label}</span>
              <input
                type="checkbox"
                checked={draft.features[f.key]}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    features: { ...draft.features, [f.key]: e.target.checked },
                  })
                }
                className="w-4 h-4 accent-[#10b981]"
              />
            </label>
          ))}
        </div>
      </div>

      {/* Quick prompts */}
      <div className="pt-4 border-t border-slate-300/10 space-y-3">
        <h4 className="text-sm font-medium text-white">
          Sugestões rápidas na tela inicial (máx. 6)
        </h4>
        <div className="flex gap-2">
          <input
            type="text"
            value={newPrompt}
            onChange={(e) => setNewPrompt(e.target.value.slice(0, 120))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addPrompt();
              }
            }}
            placeholder="Adicionar nova sugestão..."
            className="flex-1 rounded-xl bg-[#050807] border border-slate-300/12 px-3.5 py-2 text-sm text-white placeholder:text-[#647470] focus:outline-none focus:border-[#10b981]/60"
          />
          <button
            type="button"
            onClick={addPrompt}
            disabled={draft.quickPrompts.length >= 6 || !newPrompt.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300/15 text-xs text-white hover:bg-white/5 disabled:opacity-40 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Adicionar
          </button>
        </div>
        <div className="space-y-2">
          {draft.quickPrompts.map((qp, idx) => (
            <div
              key={`${qp}-${idx}`}
              className="flex items-center justify-between gap-3 px-3.5 py-2 rounded-lg bg-[#050807] border border-slate-300/10 text-xs text-[#cbd5e1]"
            >
              <span className="truncate">{qp}</span>
              <button
                type="button"
                onClick={() => removePrompt(idx)}
                className="text-[#98a8a2] hover:text-red-300 cursor-pointer"
                aria-label="Remover sugestão"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="pt-4 border-t border-slate-300/10 flex items-center justify-between">
        <span className="text-xs" style={{ color: accent }}>
          {savedMsg ? 'Configurações salvas com sucesso.' : ''}
        </span>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-semibold text-[#030504] cursor-pointer disabled:opacity-50"
          style={{ backgroundColor: accent }}
        >
          <Save className="w-4 h-4" />
          {saving ? 'Salvando...' : 'Salvar configurações'}
        </button>
      </div>
    </div>
  );
}
