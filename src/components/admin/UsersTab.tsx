import React, { useState } from 'react';
import { Shield, Save } from 'lucide-react';
import type { AdminPermissions, UserProfile, UserRole } from '../../types';
import { EMPTY_PERMISSIONS, FULL_PERMISSIONS } from '../../types';
import { updateUserRoleAndPermissions, writeAuditLog } from '../../lib/firebase';

interface UsersTabProps {
  users: UserProfile[];
  currentUser: UserProfile;
  primaryColor: string;
  onRefresh: () => Promise<void>;
}

const PERMISSION_LABELS: Array<{ key: keyof AdminPermissions; label: string }> = [
  { key: 'manageKnowledge', label: 'Base de conhecimento' },
  { key: 'manageUsers', label: 'Usuários e acessos' },
  { key: 'configureAI', label: 'Configurar IA' },
  { key: 'viewMetrics', label: 'Métricas e auditoria' },
  { key: 'customizeUI', label: 'Personalizar interface' },
];

const ROLE_LABELS: Record<UserRole, string> = {
  MASTER: 'MASTER',
  ADMIN: 'ADMIN',
  USER: 'USUÁRIO',
};

export function UsersTab({
  users,
  currentUser,
  primaryColor,
  onRefresh,
}: UsersTabProps) {
  const isMaster = currentUser.role === 'MASTER';
  const [drafts, setDrafts] = useState<
    Record<string, { role: UserRole; permissions: AdminPermissions }>
  >({});
  const [savingUid, setSavingUid] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const getDraft = (u: UserProfile) =>
    drafts[u.uid] || { role: u.role, permissions: { ...u.permissions } };

  const setRole = (u: UserProfile, role: UserRole) => {
    const permissions =
      role === 'MASTER'
        ? { ...FULL_PERMISSIONS }
        : role === 'USER'
        ? { ...EMPTY_PERMISSIONS }
        : { ...getDraft(u).permissions };
    setDrafts((prev) => ({
      ...prev,
      [u.uid]: { role, permissions },
    }));
  };

  const togglePerm = (u: UserProfile, key: keyof AdminPermissions) => {
    const cur = getDraft(u);
    if (cur.role !== 'ADMIN') return;
    setDrafts((prev) => ({
      ...prev,
      [u.uid]: {
        role: cur.role,
        permissions: { ...cur.permissions, [key]: !cur.permissions[key] },
      },
    }));
  };

  const handleSave = async (u: UserProfile) => {
    const d = getDraft(u);
    setSavingUid(u.uid);
    setErrorMsg(null);
    setNotice(null);
    try {
      await updateUserRoleAndPermissions(u.uid, d.role, d.permissions);
      await writeAuditLog(currentUser, {
        action: 'user.permissions.update',
        targetType: 'user',
        targetId: u.uid,
        summary: `Alterou nível de ${u.email} para ${ROLE_LABELS[d.role]}`,
      });
      await onRefresh();
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[u.uid];
        return next;
      });
      setNotice(`Permissões de ${u.displayName} atualizadas.`);
      setTimeout(() => setNotice(null), 2500);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Erro ao atualizar permissões do usuário.'
      );
    } finally {
      setSavingUid(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="font-display text-xl font-medium text-white">
            Usuários e níveis de acesso
          </h3>
          <p className="text-xs text-[#98a8a2] mt-1">
            O nível MASTER possui controle total. Administradores acessam apenas as permissões concedidas.
          </p>
        </div>
        <span className="text-xs font-mono text-[#98a8a2]">
          {users.length} {users.length === 1 ? 'conta registrada' : 'contas registradas'}
        </span>
      </div>

      {!isMaster ? (
        <div className="px-4 py-3 rounded-xl border border-slate-300/15 bg-white/[0.03] text-xs text-[#cbd5e1] flex items-center gap-2.5">
          <Shield className="w-4 h-4 shrink-0" style={{ color: primaryColor }} />
          Visualização somente leitura. Apenas o perfil MASTER pode alterar papéis e permissões.
        </div>
      ) : null}

      {notice ? (
        <div className="px-4 py-3 rounded-xl border border-[#10b981]/30 bg-[#10b981]/10 text-xs text-[#a7f3d0]">
          {notice}
        </div>
      ) : null}

      {errorMsg ? (
        <div className="px-4 py-3 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-300">
          {errorMsg}
        </div>
      ) : null}

      <div className="border border-slate-300/10 rounded-xl overflow-hidden divide-y divide-slate-300/10">
        {users.map((u) => {
          const draft = getDraft(u);
          const isDirty = Boolean(drafts[u.uid]);
          const isSelfMaster = u.uid === currentUser.uid && u.role === 'MASTER';

          return (
            <div key={u.uid} className="p-5 bg-[#060a09] space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5">
                    <span className="font-medium text-sm text-white truncate">
                      {u.displayName}
                    </span>
                    <span className="text-xs text-[#98a8a2]">
                      · {ROLE_LABELS[u.role]}
                    </span>
                  </div>
                  <p className="text-xs text-[#98a8a2] mt-0.5 truncate">{u.email}</p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <select
                    value={draft.role}
                    disabled={!isMaster || isSelfMaster}
                    onChange={(e) => setRole(u, e.target.value as UserRole)}
                    className="rounded-lg bg-[#0a0f0d] border border-slate-300/15 px-3 py-1.5 text-xs text-white disabled:opacity-50 focus:outline-none focus:border-[#10b981]/60"
                  >
                    <option value="USER">USUÁRIO</option>
                    <option value="ADMIN">ADMIN</option>
                    <option value="MASTER">MASTER</option>
                  </select>

                  {isMaster && isDirty ? (
                    <button
                      type="button"
                      disabled={savingUid === u.uid}
                      onClick={() => handleSave(u)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-[#030504] cursor-pointer disabled:opacity-50"
                      style={{ backgroundColor: primaryColor }}
                    >
                      <Save className="w-3.5 h-3.5" />
                      {savingUid === u.uid ? 'Salvando...' : 'Salvar'}
                    </button>
                  ) : null}
                </div>
              </div>

              {draft.role === 'ADMIN' ? (
                <div className="pt-3 border-t border-slate-300/8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {PERMISSION_LABELS.map((perm) => (
                    <label
                      key={perm.key}
                      className="flex items-center gap-2.5 text-xs text-[#cbd5e1] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        disabled={!isMaster}
                        checked={Boolean(draft.permissions[perm.key])}
                        onChange={() => togglePerm(u, perm.key)}
                        className="w-3.5 h-3.5 accent-[#10b981] disabled:opacity-50"
                      />
                      <span>{perm.label}</span>
                    </label>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
