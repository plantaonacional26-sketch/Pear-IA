import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import type { AuditLog, UsageMetric } from '../../types';

interface MetricsAndAuditTabProps {
  metrics: UsageMetric[];
  auditLogs: AuditLog[];
  knowledgeCount: number;
  userCount: number;
  primaryColor: string;
}

function formatDateTime(ms?: number): string {
  if (!ms) return '—';
  return new Date(ms).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function MetricsAndAuditTab({
  metrics,
  auditLogs,
  knowledgeCount,
  userCount,
  primaryColor,
}: MetricsAndAuditTabProps) {
  const totals = useMemo(() => {
    let webCount = 0;
    let voiceCount = 0;
    let kbCount = 0;
    for (const m of metrics) {
      if (m.usedWebSearch) webCount++;
      if (m.usedVoice) voiceCount++;
      if (m.usedKnowledge) kbCount++;
    }
    return {
      interactions: metrics.length,
      webCount,
      voiceCount,
      kbCount,
    };
  }, [metrics]);

  const dailyData = useMemo(() => {
    const byDay = new Map<string, number>();
    for (const m of metrics) {
      byDay.set(m.dateKey, (byDay.get(m.dateKey) || 0) + 1);
    }
    return Array.from(byDay.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-14)
      .map(([date, count]) => ({
        day: date.slice(5).split('-').reverse().join('/'),
        interacoes: count,
      }));
  }, [metrics]);

  return (
    <div className="space-y-8">
      <div>
        <h3 className="font-display text-xl font-medium text-white">
          Métricas de utilização e auditoria
        </h3>
        <p className="text-xs text-[#98a8a2] mt-1">
          Dados reais coletados a partir das interações e ações administrativas registradas.
        </p>
      </div>

      {/* KPI Strip (clean hairline grid) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-300/10 rounded-xl overflow-hidden divide-y lg:divide-y-0 divide-x-0 sm:divide-x divide-slate-300/10 bg-[#060a09]">
        <div className="p-5">
          <span className="text-xs text-[#98a8a2] block mb-1">Interações totais</span>
          <span className="font-mono text-2xl font-medium text-white tabular-nums">
            {totals.interactions}
          </span>
        </div>
        <div className="p-5">
          <span className="text-xs text-[#98a8a2] block mb-1">Pesquisas na web</span>
          <span className="font-mono text-2xl font-medium text-white tabular-nums">
            {totals.webCount}
          </span>
        </div>
        <div className="p-5">
          <span className="text-xs text-[#98a8a2] block mb-1">Usos por voz</span>
          <span className="font-mono text-2xl font-medium text-white tabular-nums">
            {totals.voiceCount}
          </span>
        </div>
        <div className="p-5">
          <span className="text-xs text-[#98a8a2] block mb-1">Base / Usuários</span>
          <span className="font-mono text-2xl font-medium text-white tabular-nums">
            {knowledgeCount} / {userCount}
          </span>
        </div>
      </div>

      {/* Daily Chart */}
      <div className="p-5 rounded-xl border border-slate-300/10 bg-[#060a09]">
        <h4 className="text-sm font-medium text-white mb-4">
          Interações por dia (últimos 14 dias ativos)
        </h4>
        {dailyData.length === 0 ? (
          <div className="h-[220px] flex items-center justify-center text-xs text-[#647470]">
            Nenhuma interação registrada ainda. Envie mensagens no chat para acompanhar o uso.
          </div>
        ) : (
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailyData}>
                <CartesianGrid stroke="rgba(203,213,225,0.08)" vertical={false} />
                <XAxis
                  dataKey="day"
                  tick={{ fill: '#98a8a2', fontSize: 11 }}
                  axisLine={{ stroke: 'rgba(203,213,225,0.12)' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#98a8a2', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0a0f0d',
                    border: '1px solid rgba(203,213,225,0.18)',
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: '#f4f7f6',
                  }}
                />
                <Bar dataKey="interacoes" name="Interações" fill={primaryColor} radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Audit Log Table */}
      <div className="space-y-3">
        <h4 className="text-sm font-medium text-white">
          Registro de ações administrativas (auditoria)
        </h4>
        {auditLogs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300/12 py-10 text-center text-xs text-[#647470]">
            Nenhuma ação administrativa registrada ainda.
          </div>
        ) : (
          <div className="border border-slate-300/10 rounded-xl overflow-x-auto bg-[#060a09]">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-300/10 text-[#98a8a2]">
                  <th className="px-4 py-3 font-medium">Data</th>
                  <th className="px-4 py-3 font-medium">Responsável</th>
                  <th className="px-4 py-3 font-medium">Ação</th>
                  <th className="px-4 py-3 font-medium">Descrição</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300/8">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-3 font-mono text-[#98a8a2] whitespace-nowrap">
                      {formatDateTime(log.createdAtMs)}
                    </td>
                    <td className="px-4 py-3 text-[#e2e8f0] whitespace-nowrap">
                      {log.actorEmail}{' '}
                      <span className="text-[#647470]">({log.actorRole})</span>
                    </td>
                    <td className="px-4 py-3 font-mono text-[#cbd5e1] whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="px-4 py-3 text-[#98a8a2]">{log.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
