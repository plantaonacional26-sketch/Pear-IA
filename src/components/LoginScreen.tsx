import React from 'react';
import { ShieldCheck, ArrowRight, Globe, Mic, BookOpen, Lock } from 'lucide-react';
import { LiquidSphere } from './LiquidSphere';
import { BrandMark } from './BrandMark';
import type { PlatformSettings } from '../types';

interface LoginScreenProps {
  settings: PlatformSettings;
  onSignIn: () => Promise<void>;
  loading: boolean;
  error: string | null;
}

export function LoginScreen({ settings, onSignIn, loading, error }: LoginScreenProps) {
  const accent = settings.theme.primaryColor || '#10b981';

  return (
    <div
      className="min-h-screen w-full flex flex-col relative overflow-hidden"
      style={{ backgroundColor: settings.theme.backgroundColor || '#030504' }}
    >
      {/* Subtle atmospheric emerald radial */}
      <div
        className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[720px] h-[720px] rounded-full opacity-20"
        style={{
          background: `radial-gradient(circle, ${accent}55 0%, transparent 62%)`,
        }}
      />

      {/* Minimal Top Bar */}
      <header className="relative z-10 w-full max-w-6xl mx-auto px-6 py-6 flex items-center justify-between gap-8">
        <BrandMark
          name={settings.aiName || 'PEAR AI'}
          logoUrl={settings.theme.logoUrl}
          primaryColor={accent}
          size="md"
        />
        <span className="text-xs text-[#98a8a2] whitespace-nowrap shrink-0">
          Ecossistema {settings.tagline || 'PEAR BRASIL'}
        </span>
      </header>

      {/* Main Focal Content */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-6 py-8">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
          {/* Left: Sphere Anchor */}
          <div className="flex flex-col items-center justify-center order-1 lg:order-2">
            <div className="relative flex items-center justify-center">
              <div
                className="w-[290px] h-[290px] sm:w-[340px] sm:h-[340px] rounded-full border border-slate-300/10 absolute pointer-events-none pear-ripple-ring"
              />
              <LiquidSphere
                size={300}
                state="idle"
                primaryColor={accent}
                sphereStyle={settings.theme.sphereStyle}
                scale={settings.theme.sphereScale}
                animationSpeed={settings.theme.animationSpeed}
                animationsEnabled={settings.theme.animationsEnabled}
              />
            </div>
          </div>

          {/* Right: Editorial Sign-in Panel */}
          <div className="flex flex-col items-start order-2 lg:order-1">
            <p className="text-xs tracking-[0.18em] text-[#98a8a2] mb-4">
              {settings.tagline || 'PEAR BRASIL'} · Inteligência Artificial
            </p>
            <h1 className="font-display text-4xl sm:text-5xl font-medium tracking-tight text-white leading-[1.1] mb-5 text-balance">
              {settings.aiName || 'PEAR AI'}
            </h1>
            <p className="text-base text-[#a4b4ae] leading-relaxed max-w-md mb-8">
              {settings.welcomeMessage}
            </p>

            <button
              type="button"
              onClick={onSignIn}
              disabled={loading}
              className="group inline-flex items-center justify-center gap-3 px-6 py-3.5 rounded-xl text-sm font-semibold text-[#030504] transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
              style={{ backgroundColor: accent }}
            >
              <span>{loading ? 'Conectando...' : 'Entrar com Google'}</span>
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
            </button>

            {error ? (
              <div
                role="alert"
                className="mt-4 w-full max-w-md px-4 py-3 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-300 leading-relaxed"
              >
                {error}
              </div>
            ) : null}

            {/* Clean unboxed capabilities */}
            <div className="mt-10 pt-7 border-t border-slate-300/10 w-full max-w-md grid grid-cols-2 gap-y-4 gap-x-6 text-xs text-[#98a8a2]">
              <div className="flex items-center gap-2.5">
                <Globe className="w-4 h-4 text-[#cbd5e1] shrink-0" />
                <span>Pesquisa na web em tempo real</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Mic className="w-4 h-4 text-[#cbd5e1] shrink-0" />
                <span>Conversa por voz natural</span>
              </div>
              <div className="flex items-center gap-2.5">
                <BookOpen className="w-4 h-4 text-[#cbd5e1] shrink-0" />
                <span>Base de conhecimento própria</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Lock className="w-4 h-4 text-[#cbd5e1] shrink-0" />
                <span>Controle de acesso e auditoria</span>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="relative z-10 w-full max-w-6xl mx-auto px-6 py-5 flex items-center justify-between text-xs text-[#71817c]">
        <span>© {new Date().getFullYear()} {settings.tagline || 'PEAR BRASIL'}</span>
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5" />
          Chaves de API protegidas no servidor
        </span>
      </footer>
    </div>
  );
}
