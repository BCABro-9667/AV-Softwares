import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  GripVertical,
  Plus,
  Save,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { toast } from 'sonner';
import { ModalDialog, SkeletonRows } from '../components/common/CommonUI';
import { LineInput, LineSearch, LineSelect, LineTextarea } from '../components/form/LineFields';
import {
  ApiError,
  apiRequest,
  cachedApiRequest,
  getCachedApiData,
  invalidateApiCache,
  setCachedApiData,
  triggerBackgroundSync,
} from '../lib/api';
import { calculateQuotationTotals, deriveTaxMode, type DiscountType } from '../lib/calc';
import { INDIAN_STATES } from '../lib/indian-states';
import { formatMoney } from '../lib/money';
import type { PdfTemplate, QuotationStatus } from '../schemas/index';
import type {
  CatalogueItemRecord,
  ClientRecord,
  QuotationRecord,
  QuotationTemplateRecord,
  SettingsData,
  TermsTemplateRecord,
} from '../types/index';

interface BuilderItem {
  id: string;
  name: string;
  description: string;
  quantity: string;
  unit: string;
  rate: string;
  discountType: DiscountType;
  discount: string;
  taxPercent: string;
}

interface QuotationBuilderPageProps {
  quotationId?: string;
  initialClientId?: string;
  initialTemplateId?: string;
  onNavigate: (path: string) => void;
}

const UNIT_OPTIONS = [
  { value: 'nos', label: 'nos' },
  { value: 'hrs', label: 'hrs' },
  { value: 'days', label: 'days' },
  { value: 'months', label: 'months' },
  { value: 'pcs', label: 'pcs' },
  { value: 'lot', label: 'lot' },
];

const TAX_OPTIONS = [
  { value: '0', label: '0%' },
  { value: '5', label: '5%' },
  { value: '12', label: '12%' },
  { value: '18', label: '18%' },
  { value: '28', label: '28%' },
];

function makeEmptyItem(defaultTax = 18): BuilderItem {
  return {
    id: `item-${crypto.randomUUID().slice(0, 8)}`,
    name: '',
    description: '',
    quantity: '1',
    unit: 'lot',
    rate: '0',
    discountType: 'percent',
    discount: '0',
    taxPercent: String(defaultTax),
  };
}

export const QuotationBuilderPage: React.FC<QuotationBuilderPageProps> = ({
  quotationId,
  initialClientId,
  initialTemplateId,
  onNavigate,
}) => {
  const isEdit = Boolean(quotationId);

  const [loading, setLoading] = useState<boolean>(
    () =>
      !getCachedApiData('/api/clients?limit=100') ||
      !getCachedApiData('/api/catalogue?active=1') ||
      !getCachedApiData('/api/templates') ||
      !getCachedApiData('/api/terms') ||
      !getCachedApiData('/api/settings') ||
      (Boolean(quotationId) && !getCachedApiData(`/api/quotations/${quotationId}`)),
  );
  const [saving, setSaving] = useState(false);
  const [clients, setClients] = useState<ClientRecord[]>(
    () => getCachedApiData<{ items: ClientRecord[] }>('/api/clients?limit=100')?.items || [],
  );
  const [catalogue, setCatalogue] = useState<CatalogueItemRecord[]>(
    () => getCachedApiData<CatalogueItemRecord[]>('/api/catalogue?active=1') || [],
  );
  const [qTemplates, setQTemplates] = useState<QuotationTemplateRecord[]>(
    () => getCachedApiData<QuotationTemplateRecord[]>('/api/templates') || [],
  );
  const [termsTemplates, setTermsTemplates] = useState<TermsTemplateRecord[]>(
    () => getCachedApiData<TermsTemplateRecord[]>('/api/terms') || [],
  );
  const [settings, setSettings] = useState<SettingsData | null>(
    () => getCachedApiData<SettingsData>('/api/settings'),
  );

  // Form state
  const [quoteNumber, setQuoteNumber] = useState('Auto-assigned on save');
  const [status, setStatus] = useState<QuotationStatus>('draft');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [validUntil, setValidUntil] = useState('');
  const [clientId, setClientId] = useState(initialClientId || '');
  const [projectName, setProjectName] = useState('');
  const [projectDescription, setProjectDescription] = useState('');
  const [paymentTerms, setPaymentTerms] = useState('50% advance, 50% on delivery');
  const [deliveryTimeline, setDeliveryTimeline] = useState('4 weeks from kickoff');
  const [currency, setCurrency] = useState('INR');
  const [template, setTemplate] = useState<PdfTemplate>('modern');
  const [items, setItems] = useState<BuilderItem[]>([makeEmptyItem(18)]);
  const [addDiscType, setAddDiscType] = useState<DiscountType>('amount');
  const [addDiscVal, setAddDiscVal] = useState('0');
  const [shipping, setShipping] = useState('0');
  const [taxModeOverride, setTaxModeOverride] = useState<'auto' | 'intra' | 'inter' | 'none'>('auto');
  const [enableRoundOff, setEnableRoundOff] = useState(false);
  const [includePaymentInfo, setIncludePaymentInfo] = useState(true);
  const [terms, setTerms] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);

  // Modals
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [catSearch, setCatSearch] = useState('');
  const [newClientModal, setNewClientModal] = useState(false);
  const [newClientForm, setNewClientForm] = useState({
    name: '',
    contactPerson: '',
    email: '',
    mobile: '',
    address: '',
    gstin: '',
    state: 'Haryana',
  });
  const [savingClient, setSavingClient] = useState(false);
  const [saveTplModal, setSaveTplModal] = useState(false);
  const [tplName, setTplName] = useState('');
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      cachedApiRequest<{ items: ClientRecord[] }>('/api/clients?limit=100'),
      cachedApiRequest<CatalogueItemRecord[]>('/api/catalogue?active=1'),
      cachedApiRequest<QuotationTemplateRecord[]>('/api/templates'),
      cachedApiRequest<TermsTemplateRecord[]>('/api/terms'),
      cachedApiRequest<SettingsData>('/api/settings'),
      quotationId
        ? cachedApiRequest<QuotationRecord>(`/api/quotations/${quotationId}`)
        : Promise.resolve(null),
    ])
      .then(([cliRes, catRes, tplRes, termsRes, setRes, existingQuote]) => {
        if (!active) return;
        setClients(cliRes.items);
        setCatalogue(catRes);
        setQTemplates(tplRes);
        setTermsTemplates(termsRes);
        setSettings(setRes);

        if (existingQuote) {
          setQuoteNumber(existingQuote.number);
          setStatus(existingQuote.status);
          setDate(existingQuote.date);
          setValidUntil(existingQuote.validUntil);
          setClientId(existingQuote.clientId);
          setProjectName(existingQuote.projectName);
          setProjectDescription(existingQuote.projectDescription);
          setPaymentTerms(existingQuote.paymentTerms);
          setDeliveryTimeline(existingQuote.deliveryTimeline);
          setCurrency(existingQuote.currency);
          setTemplate(existingQuote.template);
          setItems(
            existingQuote.items.map((it) => ({
              id: it.id,
              name: it.name,
              description: it.description || '',
              quantity: String(it.quantityNum),
              unit: it.unit,
              rate: String(it.rateNum),
              discountType: it.discountType,
              discount: String(it.discountNum),
              taxPercent: String(it.taxPercentNum),
            })),
          );
          setAddDiscType(existingQuote.additionalDiscount.type);
          setAddDiscVal(String(existingQuote.additionalDiscount.value));
          setShipping(String(existingQuote.shipping));
          setTaxModeOverride(existingQuote.taxModeOverride || 'auto');
          setEnableRoundOff(existingQuote.enableRoundOff);
          setIncludePaymentInfo(existingQuote.includePaymentInfo);
          setTerms(existingQuote.terms);
          setNotes(existingQuote.notes);
        } else {
          const validD = new Date(Date.now() + setRes.defaultValidityDays * 86400_000)
            .toISOString()
            .slice(0, 10);
          setValidUntil(validD);
          setCurrency(setRes.defaultCurrency);
          setTemplate('modern');
          setEnableRoundOff(setRes.enableRoundOff);
          setTerms(setRes.defaultTerms);
          setItems([makeEmptyItem(setRes.gst.defaultRate)]);

          if (initialClientId) setClientId(initialClientId);
          else if (cliRes.items[0]) setClientId(cliRes.items[0].id);

          if (initialTemplateId) {
            const matchedTpl = tplRes.find((t) => t.id === initialTemplateId);
            if (matchedTpl) {
              setProjectName(matchedTpl.name);
              setProjectDescription(matchedTpl.projectDescription);
              setPaymentTerms(matchedTpl.paymentTerms);
              setDeliveryTimeline(matchedTpl.deliveryTimeline);
              setTemplate('modern');
              setTerms(matchedTpl.terms);
              setItems(
                matchedTpl.items.map((it) => ({
                  id: `item-${crypto.randomUUID().slice(0, 8)}`,
                  name: it.name,
                  description: it.description || '',
                  quantity: String(it.quantity),
                  unit: it.unit,
                  rate: String(it.rate),
                  discountType: it.discountType,
                  discount: String(it.discount),
                  taxPercent: String(it.taxPercent),
                })),
              );
            }
          }
        }
      })
      .catch((err) => toast.error(err.message || 'Failed to initialize builder'))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [quotationId, initialClientId, initialTemplateId]);

  // Warn on unsaved changes before browser unload
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (dirty && !saving) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty, saving]);

  const selectedClient = useMemo(
    () => clients.find((c) => c.id === clientId) || null,
    [clients, clientId],
  );

  const effectiveTaxMode = useMemo(() => {
    if (taxModeOverride !== 'auto') return taxModeOverride;
    return deriveTaxMode(
      settings?.profile.state || 'Haryana',
      selectedClient?.state || '',
      settings?.gst.enabled ?? true,
    );
  }, [taxModeOverride, settings, selectedClient]);

  const liveCalc = useMemo(() => {
    return calculateQuotationTotals({
      items: items.map((it, idx) => ({
        id: it.id,
        name: it.name || 'Item',
        description: it.description,
        quantity: Number(it.quantity) || 0,
        unit: it.unit,
        rate: Number(it.rate) || 0,
        discountType: it.discountType,
        discount: Number(it.discount) || 0,
        taxPercent: Number(it.taxPercent) || 0,
        order: idx,
      })),
      additionalDiscount: {
        type: addDiscType,
        value: Number(addDiscVal) || 0,
      },
      shipping: Number(shipping) || 0,
      taxMode: effectiveTaxMode,
      enableRoundOff,
      currency,
    });
  }, [items, addDiscType, addDiscVal, shipping, effectiveTaxMode, enableRoundOff, currency]);

  const updateItem = (idx: number, patch: Partial<BuilderItem>) => {
    setDirty(true);
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const moveItem = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return;
    setDirty(true);
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };

  const removeItem = (idx: number) => {
    if (items.length <= 1) {
      toast.error('At least one line item is required');
      return;
    }
    setDirty(true);
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const addFromCatalogue = (cat: CatalogueItemRecord) => {
    setDirty(true);
    setItems((prev) => [
      ...prev,
      {
        id: `item-${crypto.randomUUID().slice(0, 8)}`,
        name: cat.name,
        description: cat.description,
        quantity: '1',
        unit: cat.unit,
        rate: String(cat.rate),
        discountType: 'percent',
        discount: '0',
        taxPercent: String(cat.taxPercent),
      },
    ]);
    setCatModalOpen(false);
    toast.success(`Added "${cat.name}"`);
  };

  const handleLoadQuotationTemplate = (tplId: string) => {
    const tpl = qTemplates.find((t) => t.id === tplId);
    if (!tpl) return;
    setDirty(true);
    if (!projectName.trim()) setProjectName(tpl.name);
    setProjectDescription(tpl.projectDescription);
    setPaymentTerms(tpl.paymentTerms);
    setDeliveryTimeline(tpl.deliveryTimeline);
    setTemplate('modern');
    if (tpl.terms.length) setTerms(tpl.terms);
    setItems(
      tpl.items.map((it) => ({
        id: `item-${crypto.randomUUID().slice(0, 8)}`,
        name: it.name,
        description: it.description || '',
        quantity: String(it.quantity),
        unit: it.unit,
        rate: String(it.rate),
        discountType: it.discountType,
        discount: String(it.discount),
        taxPercent: String(it.taxPercent),
      })),
    );
    toast.success(`Loaded template "${tpl.name}"`);
  };

  const handleSaveAsTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplName.trim()) return;
    try {
      const created = await apiRequest<QuotationTemplateRecord>('/api/templates', {
        method: 'POST',
        body: JSON.stringify({
          name: tplName.trim(),
          projectDescription,
          items: items.map((it, idx) => ({
            id: it.id,
            name: it.name || 'Service Item',
            description: it.description,
            quantity: Number(it.quantity) || 1,
            unit: it.unit,
            rate: Number(it.rate) || 0,
            discountType: it.discountType,
            discount: Number(it.discount) || 0,
            taxPercent: Number(it.taxPercent) || 0,
            order: idx,
          })),
          terms: terms.filter((t) => t.trim()),
          paymentTerms,
          deliveryTimeline,
          pdfTemplate: template,
        }),
      });
      setQTemplates((prev) => [created, ...prev]);
      invalidateApiCache(['/api/templates']);
      void triggerBackgroundSync();
      setSaveTplModal(false);
      setTplName('');
      toast.success('Saved as reusable quotation template');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save template');
    }
  };

  const handleCreateInlineClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClientForm.name.trim()) {
      toast.error('Client name is required');
      return;
    }
    setSavingClient(true);
    try {
      const created = await apiRequest<ClientRecord>('/api/clients', {
        method: 'POST',
        body: JSON.stringify(newClientForm),
      });
      setClients((prev) => [created, ...prev]);
      setClientId(created.id);
      invalidateApiCache(['/api/clients']);
      void triggerBackgroundSync();
      setDirty(true);
      setNewClientModal(false);
      setNewClientForm({
        name: '',
        contactPerson: '',
        email: '',
        mobile: '',
        address: '',
        gstin: '',
        state: 'Haryana',
      });
      toast.success(`Client "${created.name}" created and selected`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to add client');
    } finally {
      setSavingClient(false);
    }
  };

  const handleSubmit = async (targetAction: 'draft' | 'save' | 'preview') => {
    const newErrors: Record<string, string> = {};
    if (!clientId) newErrors.clientId = 'Select a client';
    if (!projectName.trim()) newErrors.projectName = 'Project name is required';
    if (!date) newErrors.date = 'Issue date is required';
    if (!validUntil) newErrors.validUntil = 'Valid until date is required';
    items.forEach((it, idx) => {
      if (!it.name.trim()) newErrors[`item_${idx}_name`] = 'Item name required';
      if ((Number(it.quantity) || 0) <= 0) newErrors[`item_${idx}_qty`] = 'Qty > 0';
    });

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      toast.error('Please fix the highlighted fields');
      return;
    }
    setErrors({});
    setSaving(true);

    const nextStatus =
      targetAction === 'draft'
        ? 'draft'
        : isEdit
          ? status
          : 'draft';

    const payload = {
      status: nextStatus,
      date,
      validUntil,
      clientId,
      projectName: projectName.trim(),
      projectDescription: projectDescription.trim(),
      paymentTerms: paymentTerms.trim(),
      deliveryTimeline: deliveryTimeline.trim(),
      currency,
      template,
      items: items.map((it, idx) => ({
        id: it.id,
        name: it.name.trim(),
        description: it.description.trim(),
        quantity: Number(it.quantity) || 1,
        unit: it.unit,
        rate: Number(it.rate) || 0,
        discountType: it.discountType,
        discount: Number(it.discount) || 0,
        taxPercent: Number(it.taxPercent) || 0,
        order: idx,
      })),
      additionalDiscount: {
        type: addDiscType,
        value: Number(addDiscVal) || 0,
      },
      shipping: Number(shipping) || 0,
      taxModeOverride,
      enableRoundOff,
      includePaymentInfo,
      terms: terms.map((t) => t.trim()).filter(Boolean),
      notes: notes.trim(),
    };

    try {
      const saved = isEdit
        ? await apiRequest<QuotationRecord>(`/api/quotations/${quotationId}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
          })
        : await apiRequest<QuotationRecord>('/api/quotations', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
      setDirty(false);
      setCachedApiData(`/api/quotations/${saved.id}`, saved);
      invalidateApiCache(['/api/quotations', '/api/dashboard/stats', '/api/clients']);
      void triggerBackgroundSync([`/api/quotations/${saved.id}`]);
      toast.success(isEdit ? `Updated ${saved.number}` : `Created ${saved.number}`);
      if (targetAction === 'preview') {
        onNavigate(`/quotations/${saved.id}/preview`);
      } else {
        onNavigate(`/quotations/${saved.id}`);
      }
    } catch (err) {
      if (err instanceof ApiError && err.fields) setErrors(err.fields);
      toast.error(err instanceof Error ? err.message : 'Failed to save quotation');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <SkeletonRows rows={8} cols={4} />;

  const filteredCatalogue = catalogue.filter(
    (c) =>
      !catSearch.trim() ||
      c.name.toLowerCase().includes(catSearch.toLowerCase()) ||
      c.description.toLowerCase().includes(catSearch.toLowerCase()),
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={() => onNavigate(isEdit ? `/quotations/${quotationId}` : '/quotations')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] mb-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{isEdit ? `Back to ${quoteNumber}` : 'Back to Quotations'}</span>
          </button>
          <h1 className="text-2xl font-bold tracking-tight">
            {isEdit ? `Edit ${quoteNumber}` : 'New Quotation'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setSaveTplModal(true)}
            className="px-3.5 py-2 text-xs font-medium bg-[hsl(var(--surface))] rounded-xl hover:bg-[hsl(var(--surface-strong))] transition-colors whitespace-nowrap"
          >
            Save as Template
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSubmit('draft')}
            className="px-3.5 py-2 text-xs font-medium bg-[hsl(var(--surface))] rounded-xl hover:bg-[hsl(var(--surface-strong))] transition-colors whitespace-nowrap disabled:opacity-50"
          >
            Save Draft
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSubmit('preview')}
            className="px-3.5 py-2 text-xs font-medium bg-[hsl(var(--surface))] rounded-xl hover:bg-[hsl(var(--surface-strong))] transition-colors whitespace-nowrap disabled:opacity-50"
          >
            Save & Preview
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSubmit('save')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] rounded-xl hover:opacity-90 whitespace-nowrap disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : isEdit ? 'Update Quotation' : 'Save Quotation'}</span>
          </button>
        </div>
      </div>

      {/* Borderless Single-Column Builder Form */}
      <div className="max-w-5xl space-y-6">
        {/* 1. Details & Template Loader */}
        <section className="rounded-2xl p-6 bg-white dark:bg-[hsl(var(--surface))] border border-[hsl(var(--border))]/50 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[hsl(var(--border))]/60">
            <h2 className="text-sm font-semibold">Quotation Details</h2>
            {qTemplates.length > 0 && (
              <div className="w-full sm:w-64">
                <LineSelect
                  value=""
                  onChange={(e) => {
                    if (e.target.value) handleLoadQuotationTemplate(e.target.value);
                  }}
                  placeholder="Load from template..."
                  options={qTemplates.map((t) => ({ value: t.id, label: t.name }))}
                />
              </div>
            )}
          </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <LineInput label="Quotation Number" value={quoteNumber} disabled mono />
              <LineInput
                label="Issue Date"
                type="date"
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  setDirty(true);
                }}
                error={errors.date}
                required
              />
              <LineInput
                label="Valid Until"
                type="date"
                value={validUntil}
                onChange={(e) => {
                  setValidUntil(e.target.value);
                  setDirty(true);
                }}
                error={errors.validUntil}
                required
              />
              <LineSelect
                label="Currency"
                value={currency}
                onChange={(e) => {
                  setCurrency(e.target.value);
                  setDirty(true);
                }}
                options={[
                  { value: 'INR', label: 'INR (₹)' },
                  { value: 'USD', label: 'USD ($)' },
                  { value: 'EUR', label: 'EUR (€)' },
                ]}
              />
            </div>

            <LineInput
              label="Project Name"
              value={projectName}
              onChange={(e) => {
                setProjectName(e.target.value);
                setDirty(true);
              }}
              placeholder="e.g. Custom Enterprise Web Platform"
              error={errors.projectName}
              required
            />

            <LineTextarea
              label="Project Scope / Description"
              value={projectDescription}
              onChange={(e) => {
                setProjectDescription(e.target.value);
                setDirty(true);
              }}
              placeholder="Brief overview of deliverables, architecture, or milestones..."
              rows={2}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <LineInput
                label="Payment Terms"
                value={paymentTerms}
                onChange={(e) => {
                  setPaymentTerms(e.target.value);
                  setDirty(true);
                }}
                placeholder="e.g. 50% advance, 50% on delivery"
              />
              <LineInput
                label="Delivery Timeline"
                value={deliveryTimeline}
                onChange={(e) => {
                  setDeliveryTimeline(e.target.value);
                  setDirty(true);
                }}
                placeholder="e.g. 6 weeks from approval"
              />
            </div>
          </section>

          {/* 2. Client Picker */}
          <section className="rounded-2xl p-6 bg-white dark:bg-[hsl(var(--surface))] border border-[hsl(var(--border))]/50 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Client</h2>
              <button
                type="button"
                onClick={() => setNewClientModal(true)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[hsl(var(--primary-text))] hover:underline whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Add New Client</span>
              </button>
            </div>

            <LineSelect
              label="Select Client"
              value={clientId}
              onChange={(e) => {
                setClientId(e.target.value);
                setDirty(true);
              }}
              placeholder="Choose a client..."
              options={clients.map((c) => ({
                value: c.id,
                label: `${c.name}${c.state ? ` (${c.state})` : ''}`,
              }))}
              error={errors.clientId}
              required
            />

            {selectedClient && (
              <div className="text-xs text-[hsl(var(--muted-foreground))] pt-1 flex flex-wrap gap-x-4 gap-y-1">
                {selectedClient.contactPerson && <span>Attn: {selectedClient.contactPerson}</span>}
                {selectedClient.email && <span>{selectedClient.email}</span>}
                {selectedClient.state && <span>State: {selectedClient.state}</span>}
                {selectedClient.gstin && (
                  <span className="font-mono-num">GSTIN: {selectedClient.gstin}</span>
                )}
              </div>
            )}
          </section>

          {/* 3. Line Items */}
          <section className="rounded-2xl p-6 bg-white dark:bg-[hsl(var(--surface))] border border-[hsl(var(--border))]/50 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold">Products & Services</h2>
                <p className="text-xs text-[hsl(var(--muted-foreground))]">
                  Drag handle or use arrows to reorder line items.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCatModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[hsl(var(--background))] rounded-xl hover:bg-[hsl(var(--surface-strong))] transition-colors whitespace-nowrap"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Add from Catalogue</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDirty(true);
                    setItems((prev) => [
                      ...prev,
                      makeEmptyItem(settings?.gst.defaultRate ?? 18),
                    ]);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] rounded-xl hover:opacity-90 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Row</span>
                </button>
              </div>
            </div>

            <div className="space-y-4 divide-y divide-[hsl(var(--border))]">
              {items.map((item, idx) => {
                const calcItem = liveCalc.items[idx];
                return (
                  <div
                    key={item.id}
                    draggable
                    onDragStart={() => setDragIdx(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragIdx !== null) moveItem(dragIdx, idx);
                      setDragIdx(null);
                    }}
                    className={`pt-4 first:pt-0 space-y-3 ${
                      dragIdx === idx ? 'opacity-60' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="cursor-grab text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
                          title="Drag to reorder"
                        >
                          <GripVertical className="w-4 h-4" />
                        </span>
                        <span className="text-xs font-mono-num font-semibold text-[hsl(var(--muted-foreground))]">
                          Item #{idx + 1}
                        </span>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveItem(idx, idx - 1)}
                          disabled={idx === 0}
                          aria-label={`Move item ${idx + 1} up`}
                          className="p-1 text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] disabled:opacity-30"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveItem(idx, idx + 1)}
                          disabled={idx === items.length - 1}
                          aria-label={`Move item ${idx + 1} down`}
                          className="p-1 text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] disabled:opacity-30"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeItem(idx)}
                          aria-label={`Remove item ${idx + 1}`}
                          className="p-1 text-[hsl(var(--muted-foreground))] hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <LineInput
                        label="Item / Service Name"
                        value={item.name}
                        onChange={(e) => updateItem(idx, { name: e.target.value })}
                        placeholder="e.g. Full-Stack Web Architecture"
                        error={errors[`item_${idx}_name`]}
                        required
                      />
                      <LineInput
                        label="Description"
                        value={item.description}
                        onChange={(e) => updateItem(idx, { description: e.target.value })}
                        placeholder="Scope details or deliverables"
                      />
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 items-end">
                      <LineInput
                        label="Qty"
                        type="number"
                        step="any"
                        min="0.01"
                        value={item.quantity}
                        onChange={(e) => updateItem(idx, { quantity: e.target.value })}
                        rightAlign
                        mono
                        error={errors[`item_${idx}_qty`]}
                      />
                      <LineSelect
                        label="Unit"
                        value={item.unit}
                        onChange={(e) => updateItem(idx, { unit: e.target.value })}
                        options={UNIT_OPTIONS}
                      />
                      <LineInput
                        label="Rate"
                        type="number"
                        step="0.01"
                        min="0"
                        prefixText={currency === 'INR' ? '₹' : currency}
                        value={item.rate}
                        onChange={(e) => updateItem(idx, { rate: e.target.value })}
                        rightAlign
                        mono
                      />
                      <div className="flex items-end gap-1.5">
                        <LineInput
                          label="Discount"
                          type="number"
                          step="0.01"
                          min="0"
                          value={item.discount}
                          onChange={(e) => updateItem(idx, { discount: e.target.value })}
                          rightAlign
                          mono
                        />
                        <LineSelect
                          value={item.discountType}
                          onChange={(e) =>
                            updateItem(idx, { discountType: e.target.value as DiscountType })
                          }
                          options={[
                            { value: 'percent', label: '%' },
                            { value: 'amount', label: '₹' },
                          ]}
                          className="w-16 shrink-0"
                        />
                      </div>
                      <LineSelect
                        label="GST %"
                        value={item.taxPercent}
                        onChange={(e) => updateItem(idx, { taxPercent: e.target.value })}
                        options={TAX_OPTIONS}
                        disabled={effectiveTaxMode === 'none'}
                      />
                      <div className="text-right pb-2">
                        <span className="block text-[11px] text-[hsl(var(--muted-foreground))]">
                          Net Amount
                        </span>
                        <span className="text-sm font-bold font-mono-num">
                          {formatMoney(calcItem?.net ?? 0, currency)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 4. Charges, Tax & Payment Options */}
          <section className="rounded-2xl p-6 bg-white dark:bg-[hsl(var(--surface))] border border-[hsl(var(--border))]/50 space-y-4">
            <h2 className="text-sm font-semibold">Discounts, Taxes & Charges</h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
              <div className="flex items-end gap-2">
                <LineInput
                  label="Additional Discount"
                  type="number"
                  step="0.01"
                  min="0"
                  value={addDiscVal}
                  onChange={(e) => {
                    setAddDiscVal(e.target.value);
                    setDirty(true);
                  }}
                  rightAlign
                  mono
                />
                <LineSelect
                  value={addDiscType}
                  onChange={(e) => {
                    setAddDiscType(e.target.value as DiscountType);
                    setDirty(true);
                  }}
                  options={[
                    { value: 'amount', label: '₹' },
                    { value: 'percent', label: '%' },
                  ]}
                  className="w-20 shrink-0"
                />
              </div>

              <LineInput
                label="Shipping / Extra Charges"
                type="number"
                step="0.01"
                min="0"
                prefixText={currency === 'INR' ? '₹' : currency}
                value={shipping}
                onChange={(e) => {
                  setShipping(e.target.value);
                  setDirty(true);
                }}
                rightAlign
                mono
              />

              <LineSelect
                label="GST Tax Regime"
                value={taxModeOverride}
                onChange={(e) => {
                  setTaxModeOverride(e.target.value as 'auto' | 'intra' | 'inter' | 'none');
                  setDirty(true);
                }}
                options={[
                  {
                    value: 'auto',
                    label: `Auto (${
                      deriveTaxMode(
                        settings?.profile.state || 'Haryana',
                        selectedClient?.state || '',
                        settings?.gst.enabled ?? true,
                      ) === 'intra'
                        ? 'Intra: CGST+SGST'
                        : deriveTaxMode(
                              settings?.profile.state || 'Haryana',
                              selectedClient?.state || '',
                              settings?.gst.enabled ?? true,
                            ) === 'inter'
                          ? 'Inter: IGST'
                          : 'No GST'
                    })`,
                  },
                  { value: 'intra', label: 'Intra-State (CGST + SGST)' },
                  { value: 'inter', label: 'Inter-State (IGST)' },
                  { value: 'none', label: 'No GST / Zero Rated' },
                ]}
              />
            </div>

            <div className="flex flex-wrap gap-6 pt-2 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableRoundOff}
                  onChange={(e) => {
                    setEnableRoundOff(e.target.checked);
                    setDirty(true);
                  }}
                  className="accent-[hsl(var(--primary))]"
                />
                <span>Round off Grand Total to nearest rupee</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includePaymentInfo}
                  onChange={(e) => {
                    setIncludePaymentInfo(e.target.checked);
                    setDirty(true);
                  }}
                  className="accent-[hsl(var(--primary))]"
                />
                <span>Include Bank & UPI QR details on quotation</span>
              </label>
            </div>
          </section>

          {/* 5. Terms & Notes */}
          <section className="rounded-2xl p-6 bg-white dark:bg-[hsl(var(--surface))] border border-[hsl(var(--border))]/50 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-sm font-semibold">Terms & Conditions</h2>
              <div className="flex items-center gap-3">
                {termsTemplates.length > 0 && (
                  <LineSelect
                    value=""
                    onChange={(e) => {
                      const found = termsTemplates.find((t) => t.id === e.target.value);
                      if (found) {
                        setTerms(found.terms);
                        setDirty(true);
                        toast.success(`Loaded "${found.name}"`);
                      }
                    }}
                    placeholder="Load terms set..."
                    options={termsTemplates.map((t) => ({ value: t.id, label: t.name }))}
                    className="w-48"
                  />
                )}
                <button
                  type="button"
                  onClick={() => {
                    setTerms((prev) => [...prev, '']);
                    setDirty(true);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[hsl(var(--primary-text))] hover:underline whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Term</span>
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {terms.map((term, idx) => (
                <div key={idx} className="flex items-end gap-2">
                  <span className="text-xs font-mono-num text-[hsl(var(--muted-foreground))] pb-2 w-6">
                    {idx + 1}.
                  </span>
                  <LineInput
                    value={term}
                    onChange={(e) => {
                      const next = [...terms];
                      next[idx] = e.target.value;
                      setTerms(next);
                      setDirty(true);
                    }}
                    placeholder="Enter term or condition"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setTerms((prev) => prev.filter((_, i) => i !== idx));
                      setDirty(true);
                    }}
                    aria-label={`Remove term ${idx + 1}`}
                    className="p-2 text-[hsl(var(--muted-foreground))] hover:text-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <LineTextarea
              label="Internal Notes (private — not shown on public link)"
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value);
                setDirty(true);
              }}
              placeholder="Private margin notes, negotiation context, or reminders"
              rows={2}
            />
          </section>

        <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSubmit('draft')}
            className="px-4 py-2 text-xs font-medium bg-[hsl(var(--surface))] rounded-xl hover:bg-[hsl(var(--surface-strong))] transition-colors whitespace-nowrap disabled:opacity-50"
          >
            Save Draft
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSubmit('preview')}
            className="px-4 py-2 text-xs font-medium bg-[hsl(var(--surface))] rounded-xl hover:bg-[hsl(var(--surface-strong))] transition-colors whitespace-nowrap disabled:opacity-50"
          >
            Save & Open Preview
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSubmit('save')}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] rounded-xl hover:opacity-90 whitespace-nowrap disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : isEdit ? 'Update Quotation' : 'Save Quotation'}</span>
          </button>
        </div>
      </div>

      {/* Add from Catalogue Modal */}
      <ModalDialog
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title="Insert from Catalogue"
        subtitle="Select a product or service to add to this quotation"
        maxWidth="max-w-xl"
      >
        <div className="space-y-4">
          <LineSearch
            value={catSearch}
            onChange={setCatSearch}
            placeholder="Filter catalogue items..."
            ariaLabel="Filter catalogue items"
          />
          <div className="divide-y divide-[hsl(var(--border))] max-h-80 overflow-y-auto">
            {filteredCatalogue.length === 0 ? (
              <p className="text-xs text-[hsl(var(--muted-foreground))] py-8 text-center">
                No active catalogue items match your search.
              </p>
            ) : (
              filteredCatalogue.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => addFromCatalogue(c)}
                  className="w-full py-3 px-2 text-left hover:bg-[hsl(var(--surface))] flex items-start justify-between gap-4 rounded"
                >
                  <div>
                    <div className="text-sm font-semibold">{c.name}</div>
                    <div className="text-xs text-[hsl(var(--muted-foreground))] mt-0.5">
                      {c.description}
                    </div>
                    <div className="text-[11px] text-[hsl(var(--muted-foreground))] mt-1 font-mono-num">
                      {c.type} · {c.unit} · GST {c.taxPercent}% {c.hsnSac ? `· SAC ${c.hsnSac}` : ''}
                    </div>
                  </div>
                  <div className="text-sm font-mono-num font-bold shrink-0">
                    {formatMoney(c.rate)}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </ModalDialog>

      {/* Inline Add Client Modal */}
      <ModalDialog
        open={newClientModal}
        onClose={() => setNewClientModal(false)}
        title="Add New Client"
        subtitle="Quickly create and assign a client without leaving this quotation"
      >
        <form onSubmit={handleCreateInlineClient} className="space-y-4">
          <LineInput
            label="Client / Company Name"
            value={newClientForm.name}
            onChange={(e) => setNewClientForm({ ...newClientForm, name: e.target.value })}
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <LineInput
              label="Contact Person"
              value={newClientForm.contactPerson}
              onChange={(e) => setNewClientForm({ ...newClientForm, contactPerson: e.target.value })}
            />
            <LineInput
              label="Mobile"
              value={newClientForm.mobile}
              onChange={(e) => setNewClientForm({ ...newClientForm, mobile: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <LineInput
              label="Email"
              type="email"
              value={newClientForm.email}
              onChange={(e) => setNewClientForm({ ...newClientForm, email: e.target.value })}
            />
            <LineSelect
              label="State"
              value={newClientForm.state}
              onChange={(e) => setNewClientForm({ ...newClientForm, state: e.target.value })}
              options={INDIAN_STATES.map((s) => ({ value: s.name, label: `${s.name} (${s.code})` }))}
            />
          </div>
          <LineInput
            label="GSTIN (Optional)"
            value={newClientForm.gstin}
            onChange={(e) =>
              setNewClientForm({ ...newClientForm, gstin: e.target.value.toUpperCase() })
            }
            mono
          />
          <LineTextarea
            label="Address"
            value={newClientForm.address}
            onChange={(e) => setNewClientForm({ ...newClientForm, address: e.target.value })}
          />
          <div className="flex justify-end gap-3 pt-3">
            <button
              type="button"
              onClick={() => setNewClientModal(false)}
              className="px-4 py-2 text-xs font-medium text-[hsl(var(--muted-foreground))]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingClient}
              className="px-4 py-2 text-xs font-semibold bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] rounded-lg"
            >
              {savingClient ? 'Creating...' : 'Create & Select Client'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Save as Template Modal */}
      <ModalDialog
        open={saveTplModal}
        onClose={() => setSaveTplModal(false)}
        title="Save as Quotation Template"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveAsTemplate} className="space-y-4">
          <LineInput
            label="Template Name"
            value={tplName}
            onChange={(e) => setTplName(e.target.value)}
            placeholder="e.g. Enterprise E-Commerce Suite"
            required
          />
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setSaveTplModal(false)}
              className="px-4 py-2 text-xs text-[hsl(var(--muted-foreground))]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] rounded-lg"
            >
              Save Template
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};
