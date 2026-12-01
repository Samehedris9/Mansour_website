import React, { useState } from 'react';
import { X, CheckCircle2, AlertTriangle, Info, Waves, Clock, XCircle, ShieldAlert } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export const ImageWithFallback: React.FC<{
  src?: string | null;
  alt: string;
  className?: string;
}> = ({ src, alt, className = 'w-full h-full object-cover' }) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-[#0B1F3A] via-[#087EA4] to-[#22B8CF] flex flex-col items-center justify-center p-4 text-white/90">
        <Waves className="w-8 h-8 mb-2 opacity-80" />
        <span className="text-xs font-medium text-center line-clamp-2">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};

export const StatusLabel: React.FC<{ status: string }> = ({ status }) => {
  const { t } = useApp();
  const map: Record<string, { label: string; color: string; Icon: React.ElementType }> = {
    present: { label: t.present, color: 'text-emerald-700', Icon: CheckCircle2 },
    approved: { label: t.active, color: 'text-emerald-700', Icon: CheckCircle2 },
    active: { label: t.active, color: 'text-emerald-700', Icon: CheckCircle2 },
    published: { label: t.active, color: 'text-emerald-700', Icon: CheckCircle2 },
    completed: { label: t.completed, color: 'text-[#087EA4]', Icon: CheckCircle2 },
    late: { label: t.late, color: 'text-amber-700', Icon: Clock },
    pending: { label: t.pending_review, color: 'text-amber-700', Icon: Clock },
    pending_review: { label: t.pending_review, color: 'text-amber-700', Icon: Clock },
    early_leave: { label: t.early_leave, color: 'text-amber-700', Icon: AlertTriangle },
    absent: { label: t.absent, color: 'text-red-700', Icon: XCircle },
    rejected: { label: t.rejected, color: 'text-red-700', Icon: ShieldAlert },
    inactive: { label: t.inactive, color: 'text-slate-500', Icon: XCircle },
    archived: { label: t.archived, color: 'text-slate-500', Icon: XCircle },
  };
  const cfg = map[status] || { label: status, color: 'text-slate-700', Icon: Info };
  const Icon = cfg.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${cfg.color}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{cfg.label}</span>
    </span>
  );
};

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  maxWidth?: string;
}> = ({ open, onClose, title, children, maxWidth = 'max-w-2xl' }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B1F3A]/60 backdrop-blur-xs">
      <div className={`bg-white w-full ${maxWidth} rounded-xl border border-slate-200 shadow-2xl max-h-[90vh] flex flex-col overflow-hidden`}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h3 className="text-lg font-bold text-[#0B1F3A]">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-500 hover:text-[#0B1F3A] hover:bg-slate-100 rounded-lg transition-colors"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
};

export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({ open, title, message, onConfirm, onCancel }) => {
  const { t } = useApp();
  if (!open) return null;
  return (
    <Modal open={open} onClose={onCancel} title={title} maxWidth="max-w-md">
      <p className="text-sm text-slate-600 mb-6 leading-relaxed">{message}</p>
      <div className="flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
        >
          {t.cancel}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap"
        >
          {t.delete}
        </button>
      </div>
    </Modal>
  );
};

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useApp();
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-4 end-4 z-[60] flex flex-col gap-2 max-w-sm w-full px-4 sm:px-0">
      {toasts.map((item) => (
        <div
          key={item.id}
          className={`flex items-start gap-3 p-4 rounded-xl border bg-white shadow-lg transition-all ${
            item.type === 'error'
              ? 'border-red-200 text-red-900'
              : item.type === 'success'
              ? 'border-emerald-200 text-emerald-900'
              : 'border-slate-200 text-[#0B1F3A]'
          }`}
        >
          {item.type === 'error' ? (
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          ) : item.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <Info className="w-5 h-5 text-[#087EA4] shrink-0 mt-0.5" />
          )}
          <p className="text-sm font-medium flex-1 leading-snug">{item.message}</p>
          <button
            type="button"
            onClick={() => dismissToast(item.id)}
            className="text-slate-400 hover:text-slate-700 p-0.5"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
};

export const LoadingSkeleton: React.FC<{ rows?: number }> = ({ rows = 4 }) => (
  <div className="space-y-3 animate-pulse">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="h-11 bg-slate-200/70 rounded-lg" />
    ))}
  </div>
);

export const EmptyState: React.FC<{ title: string; action?: React.ReactNode }> = ({ title, action }) => (
  <div className="py-12 px-6 text-center border border-dashed border-slate-200 rounded-xl bg-white">
    <Waves className="w-8 h-8 text-[#087EA4]/50 mx-auto mb-3" />
    <p className="text-sm font-medium text-slate-600 mb-4">{title}</p>
    {action}
  </div>
);
