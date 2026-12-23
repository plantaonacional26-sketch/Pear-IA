import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Users,
  SlidersHorizontal,
  BarChart3,
  Palette,
  RefreshCw,
} from 'lucide-react';
import {
  canPerform,
  type AuditLog,
  type KnowledgeDoc,
  type PlatformSettings,
  type UsageMetric,
  type UserProfile,
} from '../types';
import {
  listAllUsers,
  listAuditLogs,
  listKnowledgeDocs,
  listUsageMetrics,
} from '../lib/firebase';
import { BrandMark } from './BrandMark';
import { KnowledgeTab } from './admin/KnowledgeTab';
import { UsersTab } from './admin/UsersTab';
import { AiConfigTab } from './admin/AiConfigTab';
import { MetricsAndAuditTab } from './admin/MetricsAndAuditTab';
import { CustomizationTab } from './admin/CustomizationTab';

interface AdminPanelProps {
  currentUser: UserProfile;
  settings: PlatformSettings;
  onSettingsChange: (next: PlatformSettings) => void;
  onKnowledgeChange: (docs: KnowledgeDoc[]) => void;
  onClose: () => void;
}

type AdminSection = 'knowledge' | 'users' | 'ai' | 'metrics' | 'customization';

export function AdminPanel({
  currentUser,
  settings,
  onSettingsChange,
  onKnowledgeChange,
  onClose,
}: AdminPanelProps) {
  const tabs = useMemo(() => {
    const items: Array<{ id: AdminSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [];
    if (canPerform(currentUser, 'manageKnowledge')) {
      items.push({ id: 'knowledge', label: 'Base de conhecimento', icon: BookOpen });
    }
    if (canPerform(currentUser, 'manageUsers')) {
      items.push({ id: 'users', label: 'Usuários e permissões', icon: Users });
    }
    if (canPerform(currentUser, 'configureAI')) {
      items.push({ id: 'ai', label: 'IA e funcionalidades', icon: SlidersHorizontal });
    }
    if (canPerform(currentUser, 'viewMetrics')) {
      items.push({ id: 'metrics', label: 'Métricas e auditoria', icon: BarChart3 });
    }
    if (canPerform(currentUser, 'customizeUI')) {
      items.push({ id: 'customization', label: 'Personalização', icon: Palette });
    }
    return items;
  }, [currentUser]);

  const [activeTab, setActiveTab] = useState<AdminSection>(tabs[0]?.id || 'knowledge');
  const [knowledgeDocs, setKnowledgeDocs] = useState<KnowledgeDoc[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [metrics, setMetrics] = useState<UsageMetric[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const tasks: Promise<void>[] = [];
      if (canPerform(currentUser, 'manageKnowledge') || canPerform(currentUser, 'viewMetrics')) {
        tasks.push(
          listKnowledgeDocs(canPerform(currentUser, 'manageKnowledge')).then((docs) => {
            setKnowledgeDocs(docs);
            onKnowledgeChange(docs.filter((d) => d.active));
          })
        );
      }
      if (canPerform(currentUser, 'manageUsers') || canPerform(currentUser, 'viewMetrics')) {
        tasks.push(listAllUsers().then(setUsers));
      }
      if (canPerform(currentUser, 'viewMetrics')) {
        tasks.push(listUsageMetrics().then(setMetrics));
        tasks.push(listAuditLogs().then(setAuditLogs));
      }
      await Promise.all(tasks);
    } catch (err) {
      let readable = 'Erro ao carregar dados administrativos.';
      if (err instanceof Error) {
        try {
          const parsed = JSON.parse(err.message);
          readable = parsed.error || err.message;
        } catch {
          readable = err.message;
        }
      }
      setErrorMsg(readable);
    } finally {
      setLoading(false);
    }
  }, [currentUser, onKnowledgeChange]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (tabs.length > 0 && !tabs.some((t) => t.id === activeTab)) {
      setActiveTab(tabs[0].id);
    }
  }, [tabs, activeTab]);

  const accent = settings.theme.primaryColor || '#10b981';
  const roleLabel = currentUser.role === 'MASTER' ? 'MASTER' : 'ADMIN';

  return (
    <div
      className="min-h-screen w-full flex flex-col lg:flex-row"
      style={{ backgroundColor: settings.theme.backgroundColor || '#030504' }}
    >
      {/* Left Admin Sidebar */}
      <aside className="w-full lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-300/10 bg-[#050908] flex flex-col">
        <div className="px-5 py-5 border-b border-slate-300/10 flex items-center justify-between lg:block">
          <BrandMark
            name={settings.aiName || 'PEAR AI'}
            logoUrl={settings.theme.logoUrl}
            primaryColor={accent}
            size="sm"
            showTagline={`Painel ${roleLabel}`}
          />
          <button
            type="button"
            onClick={onClose}
            className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300/15 text-xs text-[#cbd5e1] cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Voltar ao chat
          </button>
        </div>

        <nav className="flex lg:flex-col gap-1 p-3 overflow-x-auto lg:overflow-visible flex-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 text-left ${
                  active
                    ? 'text-white bg-white/[0.06] border border-slate-300/15'
                    : 'text-[#98a8a2] border border-transparent hover:text-white hover:bg-white/[0.03]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="hidden lg:block p-4 border-t border-slate-300/10">
          <button
            type="button"
            onClick={onClose}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300/15 text-xs font-medium text-[#e2e8f0] hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Voltar ao chat
          </button>
        </div>
      </aside>

      {/* Main Admin Content */}
      <main className="flex-1 min-w-0 flex flex-col">
        <header className="px-6 py-4 border-b border-slate-300/10 flex items-center justify-between gap-4">
          <div className="text-xs text-[#98a8a2] truncate">
            <span>Administração</span>
            <span className="mx-2">/</span>
            <span className="text-white">
              {tabs.find((t) => t.id === activeTab)?.label || 'Acesso restrito'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300/12 text-xs text-[#cbd5e1] hover:text-white hover:bg-white/5 cursor-pointer disabled:opacity-50 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
        </header>

        <div className="flex-1 overflow-y-auto p-6 sm:p-8 max-w-6xl w-full mx-auto">
          {errorMsg ? (
            <div className="mb-6 px-4 py-3 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-300">
              {errorMsg}
            </div>
          ) : null}

          {loading ? (
            <div className="space-y-4">
              <div className="h-8 w-64 rounded-lg bg-white/[0.04] animate-pulse" />
              <div className="h-24 w-full rounded-xl bg-white/[0.03] animate-pulse" />
              <div className="h-24 w-full rounded-xl bg-white/[0.03] animate-pulse" />
            </div>
          ) : activeTab === 'knowledge' && canPerform(currentUser, 'manageKnowledge') ? (
            <KnowledgeTab
              docs={knowledgeDocs}
              currentUser={currentUser}
              primaryColor={accent}
              onRefresh={loadData}
            />
          ) : activeTab === 'users' && canPerform(currentUser, 'manageUsers') ? (
            <UsersTab
              users={users}
              currentUser={currentUser}
              primaryColor={accent}
              onRefresh={loadData}
            />
          ) : activeTab === 'ai' && canPerform(currentUser, 'configureAI') ? (
            <AiConfigTab
              settings={settings}
              currentUser={currentUser}
              onSaved={onSettingsChange}
            />
          ) : activeTab === 'metrics' && canPerform(currentUser, 'viewMetrics') ? (
            <MetricsAndAuditTab
              metrics={metrics}
              auditLogs={auditLogs}
              knowledgeCount={knowledgeDocs.length}
              userCount={users.length}
              primaryColor={accent}
            />
          ) : activeTab === 'customization' && canPerform(currentUser, 'customizeUI') ? (
            <CustomizationTab
              settings={settings}
              currentUser={currentUser}
              onSaved={onSettingsChange}
            />
          ) : (
            <div className="rounded-xl border border-slate-300/12 p-8 text-center text-sm text-[#98a8a2]">
              Você não possui permissão para acessar esta seção.
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
