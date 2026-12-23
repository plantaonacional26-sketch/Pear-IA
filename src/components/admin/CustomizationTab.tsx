import React, { useState } from 'react';
import { Save, RotateCcw } from 'lucide-react';
import {
  DEFAULT_PLATFORM_SETTINGS,
  type ChatBubbleStyle,
  type PlatformSettings,
  type SphereStyle,
  type UserProfile,
} from '../../types';
import { savePlatformSettings, writeAuditLog } from '../../lib/firebase';
import { LiquidSphere } from '../LiquidSphere';

interface CustomizationTabProps {
  settings: PlatformSettings;
  currentUser: UserProfile;
  onSaved: (next: PlatformSettings) => void;
}

const COLOR_PRESETS = [
  { name: 'Verde tecnológico', hex: '#10b981' },
  { name: 'Esmeralda vivo', hex: '#22c55e' },
  { name: 'Menta cristal', hex: '#2dd4bf' },
  { name: 'Prata pura', hex: '#cbd5e1' },
];

const SPHERE_OPTIONS: Array<{ value: SphereStyle; label: string }> = [
  { value: 'liquid-glass', label: 'Esfera líquida 3D' },
  { value: 'silver-orb', label: 'Orbe prateado' },
  { value: 'pulse-ring', label: 'Anel orbital' },
  { value: 'reference-image', label: 'Esfera PEAR original' },
];

const BUBBLE_OPTIONS: Array<{ value: ChatBubbleStyle; label: string }> = [
  { value: 'glass', label: 'Vidro translúcido' },
  { value: 'bordered', label: 'Borda fina' },
  { value: 'minimal', label: 'Minimalista' },
];

export function CustomizationTab({
  settings,
  currentUser,
  onSaved,
}: CustomizationTabProps) {
  const [draft, setDraft] = useState<PlatformSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  React.useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const handleSave = async () => {
    setSaving(true);
    setErrorMsg(null);
    setSavedMsg(false);
    try {
      const scope = currentUser.role === 'MASTER' ? 'all' : 'ui';
      await savePlatformSettings(currentUser.uid, draft, scope);
      await writeAuditLog(currentUser, {
        action: 'ui.customize.update',
        targetType: 'settings',
        targetId: 'platform',
        summary: `Personalizou aparência (${draft.aiName}, esfera ${draft.theme.sphereStyle}, cor ${draft.theme.primaryColor}).`,
      });
      onSaved(draft);
      setSavedMsg(true);
      setTimeout(() => setSavedMsg(false), 2500);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao salvar personalização.');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setDraft({
      ...draft,
      aiName: DEFAULT_PLATFORM_SETTINGS.aiName,
      tagline: DEFAULT_PLATFORM_SETTINGS.tagline,
      welcomeTitle: DEFAULT_PLATFORM_SETTINGS.welcomeTitle,
      welcomeMessage: DEFAULT_PLATFORM_SETTINGS.welcomeMessage,
      theme: { ...DEFAULT_PLATFORM_SETTINGS.theme },
    });
  };

  const accent = draft.theme.primaryColor || '#10b981';

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-8">
      {/* Controls */}
      <div className="xl:col-span-7 space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="font-display text-xl font-medium text-white">
              Personalização da interface
            </h3>
            <p className="text-xs text-[#98a8a2] mt-1">
              Ajuste nome, cores, logo, esfera 3D, animações e aparência das mensagens.
            </p>
          </div>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300/12 text-xs text-[#98a8a2] hover:text-white cursor-pointer shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Padrão
          </button>
        </div>

        {errorMsg ? (
          <div className="px-4 py-3 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-300">
            {errorMsg}
          </div>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-[#cbd5e1] mb-1.5">Nome da IA</label>
            <input
              type="text"
              value={draft.aiName}
              onChange={(e) => setDraft({ ...draft, aiName: e.target.value.slice(0, 60) })}
              className="w-full rounded-xl bg-[#050807] border border-slate-300/12 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#10b981]/60"
            />
          </div>
          <div>
            <label className="block text-xs text-[#cbd5e1] mb-1.5">
              Identificação do ecossistema
            </label>
            <input
              type="text"
              value={draft.tagline}
              onChange={(e) => setDraft({ ...draft, tagline: e.target.value.slice(0, 120) })}
              className="w-full rounded-xl bg-[#050807] border border-slate-300/12 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#10b981]/60"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs text-[#cbd5e1] mb-1.5">URL da logo (opcional)</label>
          <input
            type="url"
            value={draft.theme.logoUrl}
            onChange={(e) =>
              setDraft({
                ...draft,
                theme: { ...draft.theme, logoUrl: e.target.value.slice(0, 500) },
              })
            }
            placeholder="https://... (deixe vazio para usar o emblema PEAR AI)"
            className="w-full rounded-xl bg-[#050807] border border-slate-300/12 px-3.5 py-2.5 text-sm text-white placeholder:text-[#647470] focus:outline-none focus:border-[#10b981]/60"
          />
        </div>

        <div>
          <label className="block text-xs text-[#cbd5e1] mb-1.5">Título de boas-vindas</label>
          <input
            type="text"
            value={draft.welcomeTitle}
            onChange={(e) =>
              setDraft({ ...draft, welcomeTitle: e.target.value.slice(0, 140) })
            }
            className="w-full rounded-xl bg-[#050807] border border-slate-300/12 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#10b981]/60"
          />
        </div>

        <div>
          <label className="block text-xs text-[#cbd5e1] mb-1.5">
            Mensagem de boas-vindas
          </label>
          <textarea
            value={draft.welcomeMessage}
            onChange={(e) =>
              setDraft({ ...draft, welcomeMessage: e.target.value.slice(0, 500) })
            }
            rows={3}
            className="w-full rounded-xl bg-[#050807] border border-slate-300/12 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#10b981]/60 resize-none"
          />
        </div>

        {/* Colors */}
        <div className="space-y-3 pt-3 border-t border-slate-300/10">
          <label className="block text-xs text-[#cbd5e1]">Cor principal de destaque</label>
          <div className="flex flex-wrap items-center gap-2.5">
            {COLOR_PRESETS.map((c) => (
              <button
                key={c.hex}
                type="button"
                onClick={() =>
                  setDraft({ ...draft, theme: { ...draft.theme, primaryColor: c.hex } })
                }
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs cursor-pointer ${
                  draft.theme.primaryColor.toLowerCase() === c.hex.toLowerCase()
                    ? 'border-white/50 text-white bg-white/[0.06]'
                    : 'border-slate-300/12 text-[#98a8a2] hover:text-white'
                }`}
              >
                <span
                  className="w-3 h-3 rounded-full shrink-0"
                  style={{ backgroundColor: c.hex }}
                />
                {c.name}
              </button>
            ))}
            <input
              type="color"
              aria-label="Cor personalizada"
              value={draft.theme.primaryColor}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  theme: { ...draft.theme, primaryColor: e.target.value },
                })
              }
              className="w-9 h-8 rounded border border-slate-300/20 bg-transparent cursor-pointer"
            />
          </div>
        </div>

        {/* 3D Sphere */}
        <div className="space-y-4 pt-3 border-t border-slate-300/10">
          <label className="block text-xs text-[#cbd5e1]">Modelo da esfera 3D</label>
          <div className="grid grid-cols-2 gap-2">
            {SPHERE_OPTIONS.map((opt) => {
              const active = draft.theme.sphereStyle === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      theme: { ...draft.theme, sphereStyle: opt.value },
                    })
                  }
                  className={`px-3.5 py-2.5 rounded-xl border text-xs text-left cursor-pointer ${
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex justify-between text-xs text-[#cbd5e1] mb-1.5">
                <span>Escala da esfera</span>
                <span className="font-mono">{draft.theme.sphereScale.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min={0.65}
                max={1.3}
                step={0.05}
                value={draft.theme.sphereScale}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    theme: { ...draft.theme, sphereScale: parseFloat(e.target.value) },
                  })
                }
                className="w-full accent-[#10b981]"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs text-[#cbd5e1] mb-1.5">
                <span>Velocidade da animação</span>
                <span className="font-mono">{draft.theme.animationSpeed.toFixed(1)}x</span>
              </div>
              <input
                type="range"
                min={0.3}
                max={2.2}
                step={0.1}
                value={draft.theme.animationSpeed}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    theme: { ...draft.theme, animationSpeed: parseFloat(e.target.value) },
                  })
                }
                className="w-full accent-[#10b981]"
              />
            </div>
          </div>
        </div>

        {/* Chat Appearance */}
        <div className="space-y-3 pt-3 border-t border-slate-300/10">
          <label className="block text-xs text-[#cbd5e1]">Aparência das respostas</label>
          <div className="flex flex-wrap gap-2">
            {BUBBLE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() =>
                  setDraft({
                    ...draft,
                    theme: { ...draft.theme, chatBubbleStyle: opt.value },
                  })
                }
                className={`px-3.5 py-2 rounded-lg border text-xs cursor-pointer ${
                  draft.theme.chatBubbleStyle === opt.value
                    ? 'border-[#10b981]/60 bg-[#10b981]/10 text-white'
                    : 'border-slate-300/12 text-[#98a8a2] hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2">
            <label className="flex items-center gap-2 text-xs text-[#cbd5e1] cursor-pointer">
              <input
                type="checkbox"
                checked={draft.theme.animationsEnabled}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    theme: { ...draft.theme, animationsEnabled: e.target.checked },
                  })
                }
                className="w-3.5 h-3.5 accent-[#10b981]"
              />
              Animações ativas
            </label>
            <label className="flex items-center gap-2 text-xs text-[#cbd5e1] cursor-pointer">
              <input
                type="checkbox"
                checked={draft.theme.showSphereInChat}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    theme: { ...draft.theme, showSphereInChat: e.target.checked },
                  })
                }
                className="w-3.5 h-3.5 accent-[#10b981]"
              />
              Esfera no topo do chat
            </label>
            <label className="flex items-center gap-2 text-xs text-[#cbd5e1] cursor-pointer">
              <input
                type="checkbox"
                checked={draft.theme.compactMode}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    theme: { ...draft.theme, compactMode: e.target.checked },
                  })
                }
                className="w-3.5 h-3.5 accent-[#10b981]"
              />
              Modo compacto
            </label>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-300/10 flex items-center justify-between">
          <span className="text-xs" style={{ color: accent }}>
            {savedMsg ? 'Personalização aplicada!' : ''}
          </span>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-semibold text-[#030504] cursor-pointer disabled:opacity-50"
            style={{ backgroundColor: accent }}
          >
            <Save className="w-4 h-4" />
            {saving ? 'Salvando...' : 'Aplicar personalização'}
          </button>
        </div>
      </div>

      {/* Live Preview */}
      <div className="xl:col-span-5">
        <div className="sticky top-6 rounded-2xl border border-slate-300/10 bg-[#020403] p-6 flex flex-col items-center text-center">
          <span className="text-xs text-[#98a8a2] mb-4">Prévia em tempo real</span>
          <LiquidSphere
            size={210}
            state="idle"
            primaryColor={accent}
            sphereStyle={draft.theme.sphereStyle}
            scale={draft.theme.sphereScale}
            animationSpeed={draft.theme.animationSpeed}
            animationsEnabled={draft.theme.animationsEnabled}
          />
          <h4 className="font-display text-xl font-medium text-white mt-4">
            {draft.aiName || 'PEAR AI'}
          </h4>
          <p className="text-xs text-[#98a8a2] mt-1 max-w-xs leading-relaxed">
            {draft.welcomeTitle}
          </p>
          <div className="w-full mt-5 space-y-2.5 text-left">
            <div className="ml-auto max-w-[80%] rounded-xl px-3 py-2 bg-[#151c1a] border border-slate-300/10 text-xs text-white">
              Resuma meus objetivos do trimestre
            </div>
            <div
              className={`max-w-[90%] rounded-xl px-3.5 py-2.5 text-xs text-[#e7efec] ${
                draft.theme.chatBubbleStyle === 'glass'
                  ? 'pear-ai-bubble-glass'
                  : draft.theme.chatBubbleStyle === 'bordered'
                  ? 'pear-ai-bubble-bordered'
                  : 'pear-ai-bubble-minimal'
              }`}
            >
              Com base nas suas informações, aqui está um plano organizado em etapas claras.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
