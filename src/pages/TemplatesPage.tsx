import React, { useEffect, useState } from 'react';
import { ArrowRight, Edit2, FileSpreadsheet, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  ConfirmDialog,
  EmptyState,
  ModalDialog,
  SkeletonRows,
} from '../components/common/CommonUI';
import { LineInput, LineSelect, LineTextarea } from '../components/form/LineFields';
import {
  apiRequest,
  cachedApiRequest,
  getCachedApiData,
  invalidateApiCache,
  triggerBackgroundSync,
} from '../lib/api';
import { formatMoney } from '../lib/money';
import type { PdfTemplate } from '../schemas/index';
import type { QuotationTemplateRecord, TermsTemplateRecord } from '../types/index';

interface TemplatesPageProps {
  onNavigate: (path: string) => void;
}

export const TemplatesPage: React.FC<TemplatesPageProps> = ({ onNavigate }) => {
  const [tab, setTab] = useState<'quotations' | 'terms'>('quotations');
  const [qTemplates, setQTemplates] = useState<QuotationTemplateRecord[]>(
    () => getCachedApiData<QuotationTemplateRecord[]>('/api/templates') || [],
  );
  const [termsTemplates, setTermsTemplates] = useState<TermsTemplateRecord[]>(
    () => getCachedApiData<TermsTemplateRecord[]>('/api/terms') || [],
  );
  const [loading, setLoading] = useState<boolean>(
    () => !getCachedApiData('/api/templates') || !getCachedApiData('/api/terms'),
  );

  // Terms modal
  const [termsModalOpen, setTermsModalOpen] = useState(false);
  const [editingTermsId, setEditingTermsId] = useState<string | null>(null);
  const [termsName, setTermsName] = useState('');
  const [termsText, setTermsText] = useState('');
  const [termsDefault, setTermsDefault] = useState(false);

  // Quotation Template modal
  const [qtModalOpen, setQtModalOpen] = useState(false);
  const [editingQtId, setEditingQtId] = useState<string | null>(null);
  const [qtForm, setQtForm] = useState({
    name: '',
    projectDescription: '',
    paymentTerms: '50% advance, 50% on delivery',
    deliveryTimeline: '4 weeks',
    pdfTemplate: 'modern' as PdfTemplate,
    itemName: '',
    itemDesc: '',
    itemRate: '50000',
    itemTax: '18',
  });

  const [deleteInfo, setDeleteInfo] = useState<{ kind: 'qt' | 'terms'; id: string; name: string } | null>(null);

  const loadAll = async (force = false) => {
    const hasCached =
      !force &&
      Boolean(getCachedApiData('/api/templates') && getCachedApiData('/api/terms'));
    if (!hasCached) setLoading(true);
    try {
      await Promise.all([
        cachedApiRequest<QuotationTemplateRecord[]>('/api/templates', {
          force,
          onData: (qt) => setQTemplates(qt),
        }),
        cachedApiRequest<TermsTemplateRecord[]>('/api/terms', {
          force,
          onData: (tt) => setTermsTemplates(tt),
        }),
      ]);
    } catch (err) {
      if (!hasCached) {
        toast.error(err instanceof Error ? err.message : 'Failed to load templates');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSaveTerms = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = termsText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (!termsName.trim() || lines.length === 0) {
      toast.error('Provide template name and at least one term line');
      return;
    }
    try {
      if (editingTermsId) {
        await apiRequest(`/api/terms/${editingTermsId}`, {
          method: 'PUT',
          body: JSON.stringify({ name: termsName.trim(), terms: lines, isDefault: termsDefault }),
        });
        toast.success('Terms template updated');
      } else {
        await apiRequest('/api/terms', {
          method: 'POST',
          body: JSON.stringify({ name: termsName.trim(), terms: lines, isDefault: termsDefault }),
        });
        toast.success('Terms template created');
      }
      setTermsModalOpen(false);
      invalidateApiCache(['/api/terms']);
      void triggerBackgroundSync();
      loadAll(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save terms template');
    }
  };

  const handleSaveQuotationTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qtForm.name.trim() || !qtForm.itemName.trim()) {
      toast.error('Template name and default item name are required');
      return;
    }
    const payload = {
      name: qtForm.name.trim(),
      projectDescription: qtForm.projectDescription.trim(),
      paymentTerms: qtForm.paymentTerms.trim(),
      deliveryTimeline: qtForm.deliveryTimeline.trim(),
      pdfTemplate: qtForm.pdfTemplate,
      items: [
        {
          id: 'tpl-item-1',
          name: qtForm.itemName.trim(),
          description: qtForm.itemDesc.trim(),
          quantity: 1,
          unit: 'lot',
          rate: Number(qtForm.itemRate) || 0,
          discountType: 'percent',
          discount: 0,
          taxPercent: Number(qtForm.itemTax) || 18,
          order: 0,
        },
      ],
      terms: termsTemplates.find((t) => t.isDefault)?.terms || [],
    };
    try {
      if (editingQtId) {
        await apiRequest(`/api/templates/${editingQtId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        toast.success('Quotation template updated');
      } else {
        await apiRequest('/api/templates', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        toast.success('Quotation template created');
      }
      setQtModalOpen(false);
      invalidateApiCache(['/api/templates']);
      void triggerBackgroundSync();
      loadAll(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save template');
    }
  };

  const handleDelete = async () => {
    if (!deleteInfo) return;
    try {
      await apiRequest(
        deleteInfo.kind === 'qt' ? `/api/templates/${deleteInfo.id}` : `/api/terms/${deleteInfo.id}`,
        { method: 'DELETE' },
      );
      toast.success('Template deleted');
      setDeleteInfo(null);
      invalidateApiCache(['/api/templates', '/api/terms']);
      void triggerBackgroundSync();
      loadAll(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Reusable Templates</h1>
          <p className="text-sm text-[hsl(var(--muted-foreground))] mt-1">
            Pre-configured quotation packages and standard Terms & Conditions sets.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (tab === 'quotations') {
              setEditingQtId(null);
              setQtForm({
                name: '',
                projectDescription: '',
                paymentTerms: '50% advance, 50% on delivery',
                deliveryTimeline: '4 weeks',
                pdfTemplate: 'modern',
                itemName: '',
                itemDesc: '',
                itemRate: '50000',
                itemTax: '18',
              });
              setQtModalOpen(true);
            } else {
              setEditingTermsId(null);
              setTermsName('');
              setTermsText('');
              setTermsDefault(false);
              setTermsModalOpen(true);
            }
          }}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] rounded-xl hover:opacity-90 whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>{tab === 'quotations' ? 'New Quotation Template' : 'New Terms Set'}</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="inline-flex items-center gap-1 p-1 bg-[hsl(var(--surface))] rounded-xl">
        <button
          type="button"
          onClick={() => setTab('quotations')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
            tab === 'quotations'
              ? 'bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] font-semibold'
              : 'text-[hsl(var(--muted-foreground))]'
          }`}
        >
          Quotation Templates ({qTemplates.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('terms')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
            tab === 'terms'
              ? 'bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] font-semibold'
              : 'text-[hsl(var(--muted-foreground))]'
          }`}
        >
          Terms & Conditions Sets ({termsTemplates.length})
        </button>
      </div>

      {loading ? (
        <SkeletonRows rows={4} cols={3} />
      ) : tab === 'quotations' ? (
        qTemplates.length === 0 ? (
          <EmptyState
            title="No quotation templates"
            description="Create a reusable template or save one directly from the Quotation Builder."
            icon={<FileSpreadsheet className="w-5 h-5" />}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {qTemplates.map((tpl) => {
              const approxTotal = tpl.items.reduce((s, it) => s + it.quantity * it.rate, 0);
              return (
                <div
                  key={tpl.id}
                  className="rounded-2xl p-6 bg-white dark:bg-[hsl(var(--surface))] border border-[hsl(var(--border))]/50 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-base font-semibold">{tpl.name}</h2>
                      <span className="text-xs font-mono-num font-bold text-[hsl(var(--primary-text))]">
                        {formatMoney(approxTotal)}
                      </span>
                    </div>
                    <p className="text-xs text-[hsl(var(--muted-foreground))] mt-1">
                      {tpl.projectDescription || 'No description'}
                    </p>
                    <p className="text-[11px] text-[hsl(var(--muted-foreground))] mt-2">
                      {tpl.items.length} item(s) · {tpl.deliveryTimeline}
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-[hsl(var(--border))]/60">
                    <button
                      type="button"
                      onClick={() => onNavigate(`/quotations/new?templateId=${tpl.id}`)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[hsl(var(--primary-text))] hover:underline"
                    >
                      <span>Use in New Quotation</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteInfo({ kind: 'qt', id: tpl.id, name: tpl.name })}
                      aria-label={`Delete ${tpl.name}`}
                      className="p-1.5 text-[hsl(var(--muted-foreground))] hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        <div className="space-y-4">
          {termsTemplates.map((tt) => (
            <div
              key={tt.id}
              className="rounded-2xl p-6 bg-white dark:bg-[hsl(var(--surface))] border border-[hsl(var(--border))]/50 space-y-3"
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold">
                    {tt.name}
                    {tt.isDefault && (
                      <span className="ml-2 text-xs font-medium text-[#16A34A]">· Default</span>
                    )}
                  </h2>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTermsId(tt.id);
                      setTermsName(tt.name);
                      setTermsText(tt.terms.join('\n'));
                      setTermsDefault(tt.isDefault);
                      setTermsModalOpen(true);
                    }}
                    aria-label={`Edit ${tt.name}`}
                    className="p-1.5 text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteInfo({ kind: 'terms', id: tt.id, name: tt.name })}
                    aria-label={`Delete ${tt.name}`}
                    className="p-1.5 text-[hsl(var(--muted-foreground))] hover:text-red-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <ol className="list-decimal list-inside space-y-1 text-xs text-[hsl(var(--muted-foreground))]">
                {tt.terms.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      )}

      {/* Terms Modal */}
      <ModalDialog
        open={termsModalOpen}
        onClose={() => setTermsModalOpen(false)}
        title={editingTermsId ? 'Edit Terms Set' : 'New Terms Set'}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSaveTerms} className="space-y-4">
          <LineInput
            label="Template Name"
            value={termsName}
            onChange={(e) => setTermsName(e.target.value)}
            required
          />
          <LineTextarea
            label="Terms (one clause per line)"
            value={termsText}
            onChange={(e) => setTermsText(e.target.value)}
            rows={8}
            required
          />
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={termsDefault}
              onChange={(e) => setTermsDefault(e.target.checked)}
              className="accent-[hsl(var(--primary))]"
            />
            <span>Set as default terms template</span>
          </label>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setTermsModalOpen(false)}
              className="px-4 py-2 text-xs text-[hsl(var(--muted-foreground))]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] rounded-lg"
            >
              Save Terms Set
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Quotation Template Modal */}
      <ModalDialog
        open={qtModalOpen}
        onClose={() => setQtModalOpen(false)}
        title="New Quotation Template"
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSaveQuotationTemplate} className="space-y-4">
          <LineInput
            label="Template Name"
            value={qtForm.name}
            onChange={(e) => setQtForm({ ...qtForm, name: e.target.value })}
            required
          />
          <LineTextarea
            label="Project Description"
            value={qtForm.projectDescription}
            onChange={(e) => setQtForm({ ...qtForm, projectDescription: e.target.value })}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <LineInput
              label="Payment Terms"
              value={qtForm.paymentTerms}
              onChange={(e) => setQtForm({ ...qtForm, paymentTerms: e.target.value })}
            />
            <LineInput
              label="Delivery Timeline"
              value={qtForm.deliveryTimeline}
              onChange={(e) => setQtForm({ ...qtForm, deliveryTimeline: e.target.value })}
            />
          </div>
          <div className="pt-2 border-t border-[hsl(var(--border))] space-y-3">
            <p className="text-xs font-semibold">Starter Line Item</p>
            <LineInput
              label="Item Name"
              value={qtForm.itemName}
              onChange={(e) => setQtForm({ ...qtForm, itemName: e.target.value })}
              required
            />
            <div className="grid grid-cols-2 gap-4">
              <LineInput
                label="Rate"
                type="number"
                prefixText="₹"
                value={qtForm.itemRate}
                onChange={(e) => setQtForm({ ...qtForm, itemRate: e.target.value })}
                rightAlign
                mono
              />
              <LineInput
                label="GST %"
                type="number"
                value={qtForm.itemTax}
                onChange={(e) => setQtForm({ ...qtForm, itemTax: e.target.value })}
                rightAlign
                mono
              />
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setQtModalOpen(false)}
              className="px-4 py-2 text-xs text-[hsl(var(--muted-foreground))]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] rounded-lg"
            >
              Create Template
            </button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(deleteInfo)}
        onClose={() => setDeleteInfo(null)}
        onConfirm={handleDelete}
        title="Delete Template"
        message={`Delete "${deleteInfo?.name}"?`}
        confirmLabel="Delete"
        destructive
      />
    </div>
  );
};
