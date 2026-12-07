import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  FileEdit,
  Send,
  X,
  XCircle,
} from 'lucide-react';
import type { QuotationStatus } from '../../schemas/index';

const STATUS_META: Record<
  QuotationStatus,
  { label: string; colorClass: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  draft: {
    label: 'Draft',
    colorClass: 'text-slate-600 dark:text-slate-400',
    Icon: FileEdit,
  },
  sent: {
    label: 'Sent',
    colorClass: 'text-blue-700 dark:text-blue-400',
    Icon: Send,
  },
  viewed: {
    label: 'Viewed',
    colorClass: 'text-amber-700 dark:text-amber-400',
    Icon: Eye,
  },
  accepted: {
    label: 'Accepted',
    colorClass: 'text-emerald-700 dark:text-emerald-400',
    Icon: CheckCircle2,
  },
  rejected: {
    label: 'Rejected',
    colorClass: 'text-red-700 dark:text-red-400',
    Icon: XCircle,
  },
  expired: {
    label: 'Expired',
    colorClass: 'text-slate-500 dark:text-slate-500',
    Icon: Clock,
  },
};

export const StatusIndicator: React.FC<{ status: QuotationStatus }> = ({ status }) => {
  const meta = STATUS_META[status] ?? STATUS_META.draft;
  const Icon = meta.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${meta.colorClass}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
};

export const ModalDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  children: React.ReactNode;
}> = ({ open, onClose, title, subtitle, maxWidth = 'max-w-lg', children }) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`w-full ${maxWidth} bg-[hsl(var(--background))] border border-[hsl(var(--border))] rounded-2xl max-h-[90vh] flex flex-col`}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[hsl(var(--border))]/60">
          <div>
            <h2 className="text-base font-semibold text-[hsl(var(--foreground))]">{title}</h2>
            {subtitle && (
              <p className="text-xs text-[hsl(var(--muted-foreground))] mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 rounded-full text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] hover:bg-[hsl(var(--surface))] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
};

export const ConfirmDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
  loading?: boolean;
}> = ({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirm',
  destructive = false,
  loading = false,
}) => {
  return (
    <ModalDialog open={open} onClose={onClose} title={title} maxWidth="max-w-md">
      <div className="flex items-start gap-3">
        {destructive && (
          <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
        )}
        <p className="text-sm text-[hsl(var(--muted-foreground))] leading-relaxed">{message}</p>
      </div>
      <div className="flex items-center justify-end gap-3 mt-6">
        <button
          type="button"
          onClick={onClose}
          disabled={loading}
          className="px-4 py-2 text-xs font-medium text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] transition-colors whitespace-nowrap"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={loading}
          className={`px-4 py-2 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap ${
            destructive
              ? 'bg-red-600 text-white hover:bg-red-700'
              : 'bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] hover:opacity-90'
          } disabled:opacity-50`}
        >
          {loading ? 'Processing...' : confirmLabel}
        </button>
      </div>
    </ModalDialog>
  );
};

export const EmptyState: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: React.ReactNode;
}> = ({ title, description, actionLabel, onAction, icon }) => {
  return (
    <div className="rounded-2xl py-12 px-6 text-center bg-white dark:bg-[hsl(var(--surface))] border border-[hsl(var(--border))]/50">
      <div className="mx-auto w-12 h-12 rounded-2xl bg-[hsl(var(--surface))] flex items-center justify-center text-[hsl(var(--primary-text))] mb-4">
        {icon || (
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <line x1="8" y1="13" x2="16" y2="13" />
            <line x1="8" y1="17" x2="13" y2="17" />
          </svg>
        )}
      </div>
      <h3 className="text-sm font-semibold text-[hsl(var(--foreground))]">{title}</h3>
      <p className="text-xs text-[hsl(var(--muted-foreground))] max-w-sm mx-auto mt-1.5 leading-relaxed">
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 px-4 py-2 text-xs font-semibold bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] rounded-xl hover:opacity-90 transition-opacity whitespace-nowrap"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
};

export const SkeletonRows: React.FC<{ rows?: number; cols?: number }> = ({ rows = 5, cols = 5 }) => {
  return (
    <div className="space-y-3 py-2" aria-busy="true" aria-label="Loading data">
      {Array.from({ length: rows }).map((_, r) => (
        <div
          key={r}
          className="grid gap-4 py-2.5 border-b border-[hsl(var(--border))]/60 animate-pulse"
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: cols }).map((__, c) => (
            <div
              key={c}
              className="h-4 bg-[hsl(var(--border))]/70 rounded"
              style={{ width: c === 0 ? '80%' : '65%' }}
            />
          ))}
        </div>
      ))}
    </div>
  );
};
