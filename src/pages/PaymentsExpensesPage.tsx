import React, { useEffect, useState } from 'react';
import { CreditCard, ExternalLink, Plus, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { EmptyState, ModalDialog, SkeletonRows } from '../components/common/CommonUI';
import { LineInput, LineSelect } from '../components/form/LineFields';
import {
  apiRequest,
  cachedApiRequest,
  getCachedApiData,
  invalidateApiCache,
  triggerBackgroundSync,
} from '../lib/api';
import { formatMoney } from '../lib/money';
import type { ExpenseRecord, PaymentRecord, QuotationRecord } from '../types/index';

export const PaymentsExpensesPage: React.FC<{ onNavigate: (path: string) => void }> = ({
  onNavigate,
}) => {
  const [tab, setTab] = useState<'payments' | 'expenses'>('payments');
  const [payments, setPayments] = useState<PaymentRecord[]>(
    () => getCachedApiData<PaymentRecord[]>('/api/payments') || [],
  );
  const [expenses, setExpenses] = useState<ExpenseRecord[]>(
    () => getCachedApiData<ExpenseRecord[]>('/api/expenses') || [],
  );
  const [quotations, setQuotations] = useState<QuotationRecord[]>(
    () => getCachedApiData<{ items: QuotationRecord[] }>('/api/quotations?limit=100')?.items || [],
  );
  const [loading, setLoading] = useState<boolean>(
    () =>
      !getCachedApiData('/api/payments') ||
      !getCachedApiData('/api/expenses') ||
      !getCachedApiData('/api/quotations?limit=100'),
  );

  const [payModal, setPayModal] = useState(false);
  const [payForm, setPayForm] = useState({
    quotationId: '',
    amount: '',
    date: new Date().toISOString().slice(0, 10),
    method: 'UPI',
    reference: '',
    note: '',
  });

  const [expModal, setExpModal] = useState(false);
  const [expUploading, setExpUploading] = useState(false);
  const [expForm, setExpForm] = useState({
    title: '',
    category: 'Software & SaaS',
    amount: '',
    date: new Date().toISOString().slice(0, 10),
    quotationId: '',
    vendor: '',
    attachmentUrl: '',
    note: '',
  });

  const loadAll = async (force = false) => {
    const hasCached =
      !force &&
      Boolean(
        getCachedApiData('/api/payments') &&
          getCachedApiData('/api/expenses') &&
          getCachedApiData('/api/quotations?limit=100'),
      );
    if (!hasCached) setLoading(true);
    try {
      await Promise.all([
        cachedApiRequest<PaymentRecord[]>('/api/payments', {
          force,
          onData: (pRes) => setPayments(pRes),
        }),
        cachedApiRequest<ExpenseRecord[]>('/api/expenses', {
          force,
          onData: (eRes) => setExpenses(eRes),
        }),
        cachedApiRequest<{ items: QuotationRecord[] }>('/api/quotations?limit=100', {
          force,
          onData: (qRes) => {
            setQuotations(qRes.items);
            if (!payForm.quotationId && qRes.items[0]) {
              setPayForm((f) => ({ ...f, quotationId: f.quotationId || qRes.items[0].id }));
            }
          },
        }),
      ]);
    } catch (err) {
      if (!hasCached) {
        toast.error(err instanceof Error ? err.message : 'Failed to load financial records');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleCreatePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/payments', {
        method: 'POST',
        body: JSON.stringify({ ...payForm, amount: Number(payForm.amount) }),
      });
      toast.success('Payment recorded');
      setPayModal(false);
      setPayForm((f) => ({ ...f, amount: '', reference: '', note: '' }));
      invalidateApiCache(['/api/payments', '/api/quotations', '/api/clients']);
      void triggerBackgroundSync();
      loadAll(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save payment');
    }
  };

  const handleExpenseAttachment = (file: File | undefined) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      toast.error('Upload a PNG, JPEG, or WebP receipt image');
      return;
    }
    if (file.size > 1.2 * 1024 * 1024) {
      toast.error('Receipt image must be smaller than 1.2 MB');
      return;
    }
    setExpUploading(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await apiRequest<{ url: string }>('/api/upload', {
          method: 'POST',
          body: JSON.stringify({ dataUrl: reader.result, folder: 'expenses' }),
        });
        setExpForm((f) => ({ ...f, attachmentUrl: res.url }));
        toast.success('Receipt attached');
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to upload receipt');
      } finally {
        setExpUploading(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/expenses', {
        method: 'POST',
        body: JSON.stringify({ ...expForm, amount: Number(expForm.amount) }),
      });
      toast.success('Expense recorded');
      setExpModal(false);
      setExpForm((f) => ({ ...f, title: '', amount: '', vendor: '', attachmentUrl: '', note: '' }));
      invalidateApiCache(['/api/expenses']);
      void triggerBackgroundSync();
      loadAll(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save expense');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Payments & Expenses</h1>
          <p className="text-sm text-[hsl(var(--muted-foreground))] mt-1">
            Track quotation collections, outstanding balances, and business expenses.
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setExpModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[hsl(var(--surface))] rounded-xl hover:bg-[hsl(var(--surface-strong))] transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Log Expense</span>
          </button>
          <button
            type="button"
            onClick={() => setPayModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] rounded-xl hover:opacity-90 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Record Payment</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="inline-flex items-center gap-1 p-1 bg-[hsl(var(--surface))] rounded-xl">
        <button
          type="button"
          onClick={() => setTab('payments')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap ${
            tab === 'payments'
              ? 'bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] font-semibold'
              : 'text-[hsl(var(--muted-foreground))]'
          }`}
        >
          Payments ({payments.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('expenses')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap ${
            tab === 'expenses'
              ? 'bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] font-semibold'
              : 'text-[hsl(var(--muted-foreground))]'
          }`}
        >
          Expenses ({expenses.length})
        </button>
      </div>

      <div className="rounded-2xl bg-white dark:bg-[hsl(var(--surface))] border border-[hsl(var(--border))]/60 overflow-hidden">
        {loading ? (
          <div className="p-5">
            <SkeletonRows rows={4} cols={5} />
          </div>
        ) : tab === 'payments' ? (
          payments.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No payments recorded"
                description="Log payments received against your accepted quotations."
                actionLabel="Record Payment"
                onAction={() => setPayModal(true)}
                icon={<CreditCard className="w-5 h-5" />}
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm bg-white dark:bg-[hsl(var(--surface))]">
                <thead>
                  <tr className="bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] text-[11px] font-semibold uppercase tracking-wider">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Quotation & Client</th>
                    <th className="py-3 px-4">Method & Ref</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[hsl(var(--border))]/70 bg-white dark:bg-[hsl(var(--surface))]">
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 px-4 font-mono-num text-xs whitespace-nowrap">{p.date}</td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => onNavigate(`/quotations/${p.quotationId}`)}
                          className="font-mono-num text-xs font-bold text-[hsl(var(--primary-text))] hover:underline"
                        >
                          {p.quotationNumber}
                        </button>
                        <div className="text-xs text-[hsl(var(--muted-foreground))]">{p.clientName}</div>
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <div>{p.method}</div>
                        <div className="font-mono-num text-[hsl(var(--muted-foreground))]">
                          {p.reference || p.note || '—'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-bold text-[#16A34A] whitespace-nowrap">
                        {formatMoney(p.amount, p.currency)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/api/payments/${p.id}`, { method: 'DELETE' });
                            toast.success('Payment removed');
                            invalidateApiCache(['/api/payments', '/api/quotations', '/api/clients']);
                            void triggerBackgroundSync();
                            loadAll(true);
                          }}
                          aria-label="Delete payment"
                          className="p-1.5 text-[hsl(var(--muted-foreground))] hover:text-red-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : expenses.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No expenses recorded"
              description="Track cloud, SaaS, subcontractor, and compliance expenses."
              actionLabel="Log Expense"
              onAction={() => setExpModal(true)}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm bg-white dark:bg-[hsl(var(--surface))]">
              <thead>
                <tr className="bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] text-[11px] font-semibold uppercase tracking-wider">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Title & Vendor</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[hsl(var(--border))]/70 bg-white dark:bg-[hsl(var(--surface))]">
                {expenses.map((ex) => (
                  <tr key={ex.id}>
                    <td className="py-3 px-4 font-mono-num text-xs whitespace-nowrap">{ex.date}</td>
                    <td className="py-3 px-4">
                      <div className="font-semibold flex items-center gap-2">
                        <span>{ex.title}</span>
                        {ex.attachmentUrl && /^https?:\/\//i.test(ex.attachmentUrl) && (
                          <a
                            href={ex.attachmentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[hsl(var(--primary-text))] hover:underline"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>Receipt</span>
                          </a>
                        )}
                      </div>
                      <div className="text-xs text-[hsl(var(--muted-foreground))]">
                        {[ex.vendor, ex.quotationNumber].filter(Boolean).join(' · ') || '—'}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[hsl(var(--muted-foreground))]">
                      {ex.category}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-bold text-red-600 dark:text-red-400 whitespace-nowrap">
                      {formatMoney(ex.amount)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/expenses/${ex.id}`, { method: 'DELETE' });
                          toast.success('Expense removed');
                          invalidateApiCache(['/api/expenses']);
                          void triggerBackgroundSync();
                          loadAll(true);
                        }}
                        aria-label={`Delete ${ex.title}`}
                        className="p-1.5 text-[hsl(var(--muted-foreground))] hover:text-red-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Record Payment Modal */}
      <ModalDialog open={payModal} onClose={() => setPayModal(false)} title="Record Payment">
        <form onSubmit={handleCreatePayment} className="space-y-4">
          <LineSelect
            label="Quotation"
            value={payForm.quotationId}
            onChange={(e) => setPayForm({ ...payForm, quotationId: e.target.value })}
            options={quotations.map((q) => ({
              value: q.id,
              label: `${q.number} — ${q.clientSnapshot.name} (${formatMoney(q.totals.grandTotal, q.currency)})`,
            }))}
            required
          />
          <div className="grid grid-cols-2 gap-4">
            <LineInput
              label="Amount"
              type="number"
              step="0.01"
              prefixText="₹"
              value={payForm.amount}
              onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
              rightAlign
              mono
              required
            />
            <LineInput
              label="Date"
              type="date"
              value={payForm.date}
              onChange={(e) => setPayForm({ ...payForm, date: e.target.value })}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <LineSelect
              label="Method"
              value={payForm.method}
              onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}
              options={[
                { value: 'UPI', label: 'UPI' },
                { value: 'NEFT/RTGS', label: 'NEFT/RTGS' },
                { value: 'IMPS', label: 'IMPS' },
                { value: 'Bank Transfer', label: 'Bank Transfer' },
                { value: 'Card', label: 'Card' },
                { value: 'Cheque', label: 'Cheque' },
                { value: 'Cash', label: 'Cash' },
              ]}
            />
            <LineInput
              label="Reference / UTR"
              value={payForm.reference}
              onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })}
              mono
            />
          </div>
          <LineInput
            label="Note"
            value={payForm.note}
            onChange={(e) => setPayForm({ ...payForm, note: e.target.value })}
          />
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setPayModal(false)}
              className="px-4 py-2 text-xs text-[hsl(var(--muted-foreground))]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] rounded-lg"
            >
              Record Payment
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Log Expense Modal */}
      <ModalDialog open={expModal} onClose={() => setExpModal(false)} title="Log Expense">
        <form onSubmit={handleCreateExpense} className="space-y-4">
          <LineInput
            label="Title"
            value={expForm.title}
            onChange={(e) => setExpForm({ ...expForm, title: e.target.value })}
            placeholder="e.g. AWS Cloud Hosting"
            required
          />
          <div className="grid grid-cols-2 gap-4">
            <LineSelect
              label="Category"
              value={expForm.category}
              onChange={(e) => setExpForm({ ...expForm, category: e.target.value })}
              options={[
                { value: 'Hosting & Cloud', label: 'Hosting & Cloud' },
                { value: 'Software & SaaS', label: 'Software & SaaS' },
                { value: 'Subcontractor', label: 'Subcontractor' },
                { value: 'Hardware', label: 'Hardware' },
                { value: 'Travel', label: 'Travel' },
                { value: 'Office', label: 'Office' },
                { value: 'Tax & Compliance', label: 'Tax & Compliance' },
                { value: 'Other', label: 'Other' },
              ]}
            />
            <LineInput
              label="Amount"
              type="number"
              step="0.01"
              prefixText="₹"
              value={expForm.amount}
              onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })}
              rightAlign
              mono
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <LineInput
              label="Date"
              type="date"
              value={expForm.date}
              onChange={(e) => setExpForm({ ...expForm, date: e.target.value })}
              required
            />
            <LineInput
              label="Vendor"
              value={expForm.vendor}
              onChange={(e) => setExpForm({ ...expForm, vendor: e.target.value })}
            />
          </div>
          <LineSelect
            label="Link to Quotation (Optional)"
            value={expForm.quotationId}
            onChange={(e) => setExpForm({ ...expForm, quotationId: e.target.value })}
            placeholder="None"
            options={quotations.map((q) => ({ value: q.id, label: `${q.number} — ${q.projectName}` }))}
          />
          <LineInput
            label="Note"
            value={expForm.note}
            onChange={(e) => setExpForm({ ...expForm, note: e.target.value })}
          />
          <div className="flex items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[hsl(var(--border))] rounded-lg cursor-pointer hover:bg-[hsl(var(--surface))]">
              <Upload className="w-3.5 h-3.5" />
              <span>{expUploading ? 'Uploading...' : expForm.attachmentUrl ? 'Replace Receipt' : 'Attach Receipt (PNG/JPG)'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                disabled={expUploading}
                onChange={(e) => handleExpenseAttachment(e.target.files?.[0])}
              />
            </label>
            {expForm.attachmentUrl && (
              <button
                type="button"
                onClick={() => setExpForm((f) => ({ ...f, attachmentUrl: '' }))}
                className="text-xs text-red-600 hover:underline"
              >
                Remove
              </button>
            )}
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setExpModal(false)}
              className="px-4 py-2 text-xs text-[hsl(var(--muted-foreground))]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] rounded-lg"
            >
              Save Expense
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};
