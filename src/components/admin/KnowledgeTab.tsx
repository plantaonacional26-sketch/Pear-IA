import React, { useMemo, useRef, useState } from 'react';
import {
  Plus,
  Search,
  Upload,
  Pencil,
  Trash2,
  BookOpen,
  X,
  Save,
  Wand2,
} from 'lucide-react';
import type { KnowledgeDoc, KnowledgeSourceType, UserProfile } from '../../types';
import {
  createKnowledgeDoc,
  updateKnowledgeDoc,
  deleteKnowledgeDoc,
  getIdToken,
  writeAuditLog,
} from '../../lib/firebase';

interface KnowledgeTabProps {
  docs: KnowledgeDoc[];
  currentUser: UserProfile;
  primaryColor: string;
  onRefresh: () => Promise<void>;
}

const SOURCE_LABELS: Record<KnowledgeSourceType, string> = {
  note: 'Nota interna',
  document: 'Documento',
  faq: 'Perguntas frequentes',
  policy: 'Política / Norma',
};

export function KnowledgeTab({
  docs,
  currentUser,
  primaryColor,
  onRefresh,
}: KnowledgeTabProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [editing, setEditing] = useState<KnowledgeDoc | null>(null);
  const [creating, setCreating] = useState(false);

  // Form state
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [content, setContent] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [sourceType, setSourceType] = useState<KnowledgeSourceType>('note');
  const [fileName, setFileName] = useState('');
  const [active, setActive] = useState(true);

  const [saving, setSaving] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const categories = useMemo(() => {
    const set = new Set<string>();
    docs.forEach((d) => set.add(d.category || 'Geral'));
    return Array.from(set).sort();
  }, [docs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return docs.filter((d) => {
      if (categoryFilter !== 'all' && d.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        d.content.toLowerCase().includes(q) ||
        d.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [docs, search, categoryFilter]);

  const openCreate = () => {
    setEditing(null);
    setCreating(true);
    setTitle('');
    setCategory('Geral');
    setContent('');
    setTagsInput('');
    setSourceType('note');
    setFileName('');
    setActive(true);
    setErrorMsg(null);
  };

  const openEdit = (doc: KnowledgeDoc) => {
    setCreating(false);
    setEditing(doc);
    setTitle(doc.title);
    setCategory(doc.category);
    setContent(doc.content);
    setTagsInput(doc.tags.join(', '));
    setSourceType(doc.sourceType);
    setFileName(doc.fileName || '');
    setActive(doc.active);
    setErrorMsg(null);
  };

  const closeForm = () => {
    setCreating(false);
    setEditing(null);
    setErrorMsg(null);
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    if (file.size > 400 * 1024) {
      setErrorMsg('Arquivo muito grande. Envie arquivos de texto de até 400 KB.');
      return;
    }
    try {
      const text = await file.text();
      setContent(text.slice(0, 24000));
      setFileName(file.name.slice(0, 180));
      setSourceType('document');
      if (!title.trim()) {
        setTitle(file.name.replace(/\.[^.]+$/, '').slice(0, 180));
      }
      setErrorMsg(null);
    } catch {
      setErrorMsg('Não foi possível ler o conteúdo deste arquivo.');
    }
  };

  const handleAiExtract = async () => {
    if (content.trim().length < 20) {
      setErrorMsg('Insira pelo menos 20 caracteres de conteúdo antes de organizar automaticamente.');
      return;
    }
    setAnalyzing(true);
    setErrorMsg(null);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/analyze-document', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ content, fileName }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao analisar documento.');
      if (data.title && !title.trim()) setTitle(data.title);
      if (data.category) setCategory(data.category);
      if (Array.isArray(data.tags) && data.tags.length > 0) {
        setTagsInput(data.tags.join(', '));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao organizar documento.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) {
      setErrorMsg('Preencha o título e o conteúdo do conhecimento.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    const tags = tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 10);

    try {
      if (editing) {
        await updateKnowledgeDoc(editing.id, currentUser.uid, {
          title,
          category: category || 'Geral',
          content,
          tags,
          sourceType,
          fileName: fileName || undefined,
          active,
        });
        await writeAuditLog(currentUser, {
          action: 'knowledge.update',
          targetType: 'knowledge',
          targetId: editing.id,
          summary: `Atualizou conhecimento: "${title.trim().slice(0, 120)}"`,
        });
      } else {
        const created = await createKnowledgeDoc(currentUser.uid, {
          title,
          category: category || 'Geral',
          content,
          tags,
          sourceType,
          fileName: fileName || undefined,
          active,
        });
        await writeAuditLog(currentUser, {
          action: 'knowledge.create',
          targetType: 'knowledge',
          targetId: created.id,
          summary: `Cadastrou conhecimento: "${created.title.slice(0, 120)}"`,
        });
      }
      await onRefresh();
      closeForm();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Não foi possível salvar este registro.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (doc: KnowledgeDoc) => {
    try {
      await deleteKnowledgeDoc(doc.id);
      await writeAuditLog(currentUser, {
        action: 'knowledge.delete',
        targetType: 'knowledge',
        targetId: doc.id,
        summary: `Excluiu conhecimento: "${doc.title.slice(0, 120)}"`,
      });
      setConfirmDeleteId(null);
      await onRefresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Não foi possível excluir este registro.'
      );
    }
  };

  if (creating || editing) {
    return (
      <form onSubmit={handleSubmit} className="space-y-5 max-w-3xl">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-300/10">
          <div>
            <h3 className="font-display text-xl font-medium text-white">
              {editing ? 'Editar conhecimento' : 'Novo conhecimento PEAR BRASIL'}
            </h3>
            <p className="text-xs text-[#98a8a2] mt-1">
              Cadastre fatos reais, documentos, políticas ou FAQs oficiais da empresa.
            </p>
          </div>
          <button
            type="button"
            onClick={closeForm}
            className="p-2 rounded-lg text-[#98a8a2] hover:text-white hover:bg-white/5 cursor-pointer"
            aria-label="Cancelar edição"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {errorMsg ? (
          <div className="px-4 py-3 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-300">
            {errorMsg}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={fileRef}
            type="file"
            accept=".txt,.md,.csv,.json"
            onChange={handleFileImport}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300/15 bg-white/[0.03] text-xs text-[#e2e8f0] hover:bg-white/[0.07] cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Importar arquivo (.txt, .md, .csv, .json)
          </button>
          <button
            type="button"
            onClick={handleAiExtract}
            disabled={analyzing || content.trim().length < 20}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300/15 text-xs text-[#cbd5e1] hover:text-white hover:bg-white/[0.05] disabled:opacity-40 cursor-pointer"
          >
            <Wand2 className="w-3.5 h-3.5" style={{ color: primaryColor }} />
            {analyzing ? 'Analisando...' : 'Sugerir título, categoria e tags'}
          </button>
          {fileName ? (
            <span className="text-xs text-[#98a8a2]">Arquivo: {fileName}</span>
          ) : null}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-[#cbd5e1] mb-1.5">Título</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value.slice(0, 180))}
              required
              placeholder="Ex.: Política comercial 2026"
              className="w-full rounded-xl bg-[#050807] border border-slate-300/12 px-3.5 py-2.5 text-sm text-white placeholder:text-[#647470] focus:outline-none focus:border-[#10b981]/60"
            />
          </div>
          <div>
            <label className="block text-xs text-[#cbd5e1] mb-1.5">Categoria</label>
            <input
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value.slice(0, 80))}
              placeholder="Ex.: Institucional, Produtos, Suporte"
              className="w-full rounded-xl bg-[#050807] border border-slate-300/12 px-3.5 py-2.5 text-sm text-white placeholder:text-[#647470] focus:outline-none focus:border-[#10b981]/60"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-[#cbd5e1] mb-1.5">Tipo de fonte</label>
            <select
              value={sourceType}
              onChange={(e) => setSourceType(e.target.value as KnowledgeSourceType)}
              className="w-full rounded-xl bg-[#050807] border border-slate-300/12 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#10b981]/60"
            >
              <option value="note">Nota interna</option>
              <option value="document">Documento</option>
              <option value="faq">Perguntas frequentes</option>
              <option value="policy">Política / Norma</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#cbd5e1] mb-1.5">
              Palavras-chave (separadas por vírgula)
            </label>
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="Ex.: suporte, contrato, onboarding"
              className="w-full rounded-xl bg-[#050807] border border-slate-300/12 px-3.5 py-2.5 text-sm text-white placeholder:text-[#647470] focus:outline-none focus:border-[#10b981]/60"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs text-[#cbd5e1] mb-1.5">Conteúdo oficial</label>
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value.slice(0, 24000))}
            required
            rows={10}
            placeholder="Cole ou escreva aqui as informações oficiais da PEAR BRASIL que a IA deverá consultar ao responder os usuários."
            className="w-full rounded-xl bg-[#050807] border border-slate-300/12 px-4 py-3 text-sm text-white placeholder:text-[#647470] focus:outline-none focus:border-[#10b981]/60 leading-relaxed"
          />
          <span className="text-[11px] font-mono text-[#647470] block mt-1">
            {content.length} / 24000 caracteres
          </span>
        </div>

        <label className="inline-flex items-center gap-2.5 text-sm text-[#e2e8f0] cursor-pointer">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
            className="w-4 h-4 accent-[#10b981]"
          />
          Ativo para consulta nas conversas
        </label>

        <div className="pt-4 border-t border-slate-300/10 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={closeForm}
            className="px-4 py-2 rounded-lg text-xs text-[#98a8a2] hover:text-white cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs font-semibold text-[#030504] cursor-pointer disabled:opacity-50"
            style={{ backgroundColor: primaryColor }}
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Salvando...' : editing ? 'Salvar alterações' : 'Cadastrar conhecimento'}
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="font-display text-xl font-medium text-white">
            Base de conhecimento PEAR BRASIL
          </h3>
          <p className="text-xs text-[#98a8a2] mt-1">
            Nenhum dado fictício é pré-carregado. Cadastre apenas informações oficiais da empresa.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-[#030504] cursor-pointer whitespace-nowrap shrink-0"
          style={{ backgroundColor: primaryColor }}
        >
          <Plus className="w-4 h-4" />
          Adicionar conhecimento
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#647470] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por título, categoria ou conteúdo..."
            className="w-full rounded-xl bg-[#050807] border border-slate-300/12 pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-[#647470] focus:outline-none focus:border-[#10b981]/60"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-xl bg-[#050807] border border-slate-300/12 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#10b981]/60"
        >
          <option value="all">Todas as categorias</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </div>

      {errorMsg ? (
        <div className="px-4 py-3 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-300">
          {errorMsg}
        </div>
      ) : null}

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300/15 py-16 px-6 text-center">
          <BookOpen className="w-8 h-8 mx-auto mb-3 text-[#647470]" />
          <h4 className="font-display text-base font-medium text-white mb-1">
            {docs.length === 0
              ? 'Nenhum conhecimento cadastrado ainda'
              : 'Nenhum registro encontrado para este filtro'}
          </h4>
          <p className="text-xs text-[#98a8a2] max-w-sm mx-auto mb-5">
            {docs.length === 0
              ? 'Adicione notas, documentos ou políticas oficiais para que a IA responda com base em dados reais da PEAR BRASIL.'
              : 'Tente ajustar o termo de busca ou selecionar outra categoria.'}
          </p>
          {docs.length === 0 ? (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-[#030504] cursor-pointer"
              style={{ backgroundColor: primaryColor }}
            >
              <Plus className="w-3.5 h-3.5" />
              Cadastrar primeiro documento
            </button>
          ) : null}
        </div>
      ) : (
        <div className="border border-slate-300/10 rounded-xl overflow-hidden divide-y divide-slate-300/10">
          {filtered.map((doc) => (
            <div
              key={doc.id}
              className="p-4 sm:p-5 bg-[#060a09] hover:bg-[#0a100e] transition-colors flex flex-col sm:flex-row sm:items-start justify-between gap-4"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#98a8a2] mb-1">
                  <span>{doc.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{SOURCE_LABELS[doc.sourceType]}</span>
                  <span aria-hidden="true">·</span>
                  <span className={doc.active ? 'text-[#34d399]' : 'text-[#94a3b8]'}>
                    {doc.active ? 'Ativo' : 'Inativo'}
                  </span>
                </div>
                <h4 className="font-display text-base font-medium text-white truncate">
                  {doc.title}
                </h4>
                <p className="text-xs text-[#98a8a2] mt-1.5 line-clamp-2 leading-relaxed">
                  {doc.content}
                </p>
                {doc.tags.length > 0 ? (
                  <p className="text-[11px] text-[#647470] mt-2">
                    Tags: {doc.tags.join(' · ')}
                  </p>
                ) : null}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => openEdit(doc)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300/12 text-xs text-[#cbd5e1] hover:text-white hover:bg-white/5 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Editar
                </button>
                {confirmDeleteId === doc.id ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleDelete(doc)}
                      className="px-3 py-1.5 rounded-lg bg-red-500 text-xs font-medium text-white hover:bg-red-400 cursor-pointer"
                    >
                      Confirmar
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-2 py-1.5 text-xs text-[#98a8a2] hover:text-white cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(doc.id)}
                    aria-label="Excluir conhecimento"
                    className="p-2 rounded-lg border border-slate-300/12 text-[#98a8a2] hover:text-red-300 hover:border-red-500/30 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
