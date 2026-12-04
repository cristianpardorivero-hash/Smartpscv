import React, { useEffect } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  HelpCircle,
  Info,
  X,
} from 'lucide-react';

export function Surface({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] ${className}`}
    >
      {children}
    </div>
  );
}

export type SemanticTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export function StatusIndicator({
  tone,
  label,
}: {
  tone: SemanticTone;
  label: string;
}) {
  const styles: Record<SemanticTone, { text: string; icon: React.ReactNode }> = {
    success: {
      text: 'text-indigo-700 dark:text-indigo-400',
      icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
    },
    warning: {
      text: 'text-amber-700 dark:text-amber-400',
      icon: <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
    },
    danger: {
      text: 'text-rose-700 dark:text-rose-400',
      icon: <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
    },
    info: {
      text: 'text-rose-700 dark:text-rose-400',
      icon: <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
    },
    neutral: {
      text: 'text-slate-600 dark:text-slate-400',
      icon: <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
    },
  };

  const s = styles[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${s.text}`}>
      {s.icon}
      <span>{label}</span>
    </span>
  );
}

const TICK_COLORS: Record<SemanticTone, string> = {
  success: 'bg-rose-500 dark:bg-rose-400',
  warning: 'bg-amber-500 dark:bg-amber-400',
  danger: 'bg-rose-500 dark:bg-rose-400',
  info: 'bg-indigo-600 dark:bg-indigo-400',
  neutral: 'bg-slate-400 dark:bg-slate-500',
};

const ICON_BADGE_STYLES: Record<SemanticTone, string> = {
  success: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-400',
  warning: 'bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400',
  danger: 'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400',
  info: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-400',
  neutral: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
};

export function KpiCard({
  title,
  value,
  subValue,
  tone = 'info',
  statusLabel,
  rightMeta,
  deltaLabel,
  positiveDelta,
  progressPct,
  icon,
  onClick,
}: {
  title: string;
  value: string;
  subValue?: string;
  tone?: SemanticTone;
  statusLabel: string;
  rightMeta?: string;
  deltaLabel?: string;
  positiveDelta?: boolean;
  progressPct?: number;
  icon?: React.ReactNode;
  onClick?: () => void;
}) {
  const Tag = onClick ? 'button' : 'div';
  const totalTicks = 24;
  const numericPct =
    progressPct !== undefined
      ? progressPct
      : value.endsWith('%')
      ? Math.max(0, Math.min(100, parseFloat(value)))
      : undefined;
  const activeTicks =
    numericPct !== undefined && !Number.isNaN(numericPct)
      ? Math.max(1, Math.round((numericPct / 100) * totalTicks))
      : 0;

  return (
    <Tag
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      className={`text-left w-full bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all ${
        onClick
          ? 'hover:border-rose-600/50 dark:hover:border-rose-500/50 hover:shadow-sm group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500'
          : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {icon && (
            <span
              className={`w-6 h-6 rounded-lg inline-flex items-center justify-center shrink-0 ${ICON_BADGE_STYLES[tone]}`}
            >
              {icon}
            </span>
          )}
          <span className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">{title}</span>
        </div>
        {onClick && (
          <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-rose-700 dark:group-hover:text-rose-400 shrink-0" />
        )}
      </div>

      <div className="mt-2.5 flex items-baseline gap-2">
        <span className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums font-display">
          {value}
        </span>
        {subValue && (
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
            {subValue}
          </span>
        )}
      </div>

      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        {deltaLabel ? (
          <span className="inline-flex items-center gap-1 truncate">
            {positiveDelta === true && <ArrowUpRight className="w-3 h-3 text-indigo-600 shrink-0" />}
            {positiveDelta === false && <ArrowDownRight className="w-3 h-3 text-rose-600 shrink-0" />}
            <span className="truncate">{deltaLabel}</span>
          </span>
        ) : (
          <StatusIndicator tone={tone} label={statusLabel} />
        )}
        {rightMeta && <span className="tabular-nums shrink-0">{rightMeta}</span>}
      </div>

      {numericPct !== undefined ? (
        <div className="mt-3 flex items-center gap-[3px]" aria-hidden="true">
          {Array.from({ length: totalTicks }).map((_, idx) => (
            <span
              key={idx}
              className={`h-3 flex-1 rounded-[2px] transition-colors ${
                idx < activeTicks
                  ? TICK_COLORS[tone]
                  : 'bg-slate-200/80 dark:bg-slate-800'
              }`}
            />
          ))}
        </div>
      ) : (
        deltaLabel && (
          <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800/70">
            <StatusIndicator tone={tone} label={statusLabel} />
          </div>
        )
      )}
    </Tag>
  );
}

export function ChartTooltip({
  active,
  payload,
  label,
  unit = '',
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number | string; color?: string }>;
  label?: string | number;
  unit?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="bg-white/95 dark:bg-slate-900/95 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs shadow-lg backdrop-blur-xs">
      {label !== undefined && (
        <div className="font-semibold text-slate-700 dark:text-slate-200 mb-1 border-b border-slate-100 dark:border-slate-800 pb-1">
          {label}
        </div>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: entry.color || '#0ea5e9' }}
              />
              {entry.name}:
            </span>
            <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
              {entry.value}
              {unit}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function FilterBar({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Surface className={`p-3 flex flex-wrap items-center gap-2.5 text-xs ${className}`}>
      {children}
    </Surface>
  );
}

export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-2.5 p-4" aria-busy="true" aria-label="Cargando datos">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-9 w-full rounded-xl bg-slate-200/60 dark:bg-slate-800/70 animate-pulse"
        />
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-6 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl bg-white/70 dark:bg-slate-900/40">
      <HelpCircle className="w-8 h-8 text-slate-400 mb-3" />
      <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h4>
      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 px-4 py-2 text-xs font-medium rounded-xl bg-slate-900 text-white dark:bg-rose-600 hover:opacity-90 transition-colors"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function SideDrawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
      <div
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={`relative z-10 h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 flex flex-col shadow-xl ${
          wide ? 'w-full max-w-3xl' : 'w-full max-w-xl'
        }`}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
              {title}
            </h3>
            {subtitle && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

export function ModalDialog({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidthClass = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px]" onClick={onClose} aria-hidden="true" />
      <div
        className={`relative z-10 w-full ${maxWidthClass} bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl flex flex-col max-h-[90vh]`}
      >
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
            {subtitle && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar diálogo"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirmar',
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="fixed inset-0 bg-slate-900/50" onClick={onCancel} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-lg">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
        <p className="text-xs text-slate-600 dark:text-slate-400 mt-2 leading-relaxed">{message}</p>
        <div className="flex items-center justify-end gap-2 mt-5">
          <button
            type="button"
            onClick={onCancel}
            className="px-3.5 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-3.5 py-2 text-xs font-medium rounded-xl bg-rose-700 text-white hover:bg-rose-800"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function SectionHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          {title}
        </h2>
        {description && (
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{description}</p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0 flex-wrap">{actions}</div>}
    </div>
  );
}

export type StatTone = 'rose' | 'amber' | 'sky' | 'emerald' | 'indigo' | 'slate';

const STAT_TONE_CLASSES: Record<
  StatTone,
  { card: string; activeRing: string; iconWrap: string; labelText: string }
> = {
  rose: {
    card: 'bg-rose-50/75 dark:bg-rose-950/30 border-rose-200/80 dark:border-rose-900/60 hover:border-rose-300 dark:hover:border-rose-700',
    activeRing: 'ring-2 ring-rose-500/70 border-rose-400 dark:border-rose-600',
    iconWrap: 'bg-white dark:bg-slate-900 border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400',
    labelText: 'text-rose-700 dark:text-rose-300',
  },
  amber: {
    card: 'bg-amber-50/75 dark:bg-amber-950/30 border-amber-200/80 dark:border-amber-900/60 hover:border-amber-300 dark:hover:border-amber-700',
    activeRing: 'ring-2 ring-amber-500/70 border-amber-400 dark:border-amber-600',
    iconWrap: 'bg-white dark:bg-slate-900 border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400',
    labelText: 'text-amber-700 dark:text-amber-300',
  },
  sky: {
    card: 'bg-sky-50/75 dark:bg-sky-950/30 border-sky-200/80 dark:border-sky-900/60 hover:border-sky-300 dark:hover:border-sky-700',
    activeRing: 'ring-2 ring-sky-500/70 border-sky-400 dark:border-sky-600',
    iconWrap: 'bg-white dark:bg-slate-900 border-sky-200 dark:border-sky-800 text-sky-600 dark:text-sky-400',
    labelText: 'text-sky-700 dark:text-sky-300',
  },
  emerald: {
    card: 'bg-emerald-50/75 dark:bg-emerald-950/30 border-emerald-200/80 dark:border-emerald-900/60 hover:border-emerald-300 dark:hover:border-emerald-700',
    activeRing: 'ring-2 ring-emerald-500/70 border-emerald-400 dark:border-emerald-600',
    iconWrap: 'bg-white dark:bg-slate-900 border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400',
    labelText: 'text-emerald-700 dark:text-emerald-300',
  },
  indigo: {
    card: 'bg-indigo-50/75 dark:bg-indigo-950/30 border-indigo-200/80 dark:border-indigo-900/60 hover:border-indigo-300 dark:hover:border-indigo-700',
    activeRing: 'ring-2 ring-indigo-500/70 border-indigo-400 dark:border-indigo-600',
    iconWrap: 'bg-white dark:bg-slate-900 border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-400',
    labelText: 'text-indigo-700 dark:text-indigo-300',
  },
  slate: {
    card: 'bg-white dark:bg-slate-900 border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700',
    activeRing: 'ring-2 ring-indigo-500/70 border-indigo-400 dark:border-indigo-600',
    iconWrap: 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300',
    labelText: 'text-slate-600 dark:text-slate-400',
  },
};

export function SummaryStatCard({
  label,
  value,
  icon,
  tone = 'slate',
  active = false,
  onClick,
  subtext,
}: {
  label: string;
  value: string | number;
  icon: React.ReactNode;
  tone?: StatTone;
  active?: boolean;
  onClick?: () => void;
  subtext?: string;
}) {
  const palette = STAT_TONE_CLASSES[tone];
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      className={`text-left flex items-center gap-3 px-3.5 py-2.5 rounded-2xl border shadow-2xs transition-all min-w-0 ${palette.card} ${
        active ? palette.activeRing : ''
      } ${onClick ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500' : ''}`}
    >
      <div className={`w-9 h-9 rounded-full border flex items-center justify-center shrink-0 ${palette.iconWrap}`}>
        {icon}
      </div>
      <div className="min-w-0">
        <div className="text-lg font-bold leading-none text-slate-900 dark:text-slate-100 tabular-nums font-display">
          {value}
        </div>
        <div className={`text-[11px] font-medium mt-1 truncate ${palette.labelText}`}>{label}</div>
        {subtext && <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">{subtext}</div>}
      </div>
    </Tag>
  );
}

export function ModuleHeader({
  icon,
  title,
  description,
  actions,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  actions?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/80 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0 shadow-2xs">
            {icon}
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 tracking-tight truncate">
              {title}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{description}</p>
          </div>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
      </div>
      {children}
    </div>
  );
}

export interface SegmentedTabItem<T extends string> {
  id: T;
  label: string;
  count?: number;
  dotColorClass?: string;
}

export function SegmentedTabs<T extends string>({
  items,
  value,
  onChange,
}: {
  items: SegmentedTabItem<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
      {items.map((item) => {
        const isActive = value === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange(item.id)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
              isActive
                ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-700 shadow-2xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 border border-transparent'
            }`}
          >
            {item.dotColorClass && <span className={`w-2 h-2 rounded-full ${item.dotColorClass}`} />}
            <span>{item.label}</span>
            {item.count !== undefined && (
              <span className="tabular-nums opacity-80">({item.count})</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function PaginationBar({
  page,
  totalPages,
  pageSize,
  totalItems,
  itemLabel = 'registros',
  pageSizeOptions = [10, 20, 50],
  onPageChange,
  onPageSizeChange,
}: {
  page: number;
  totalPages: number;
  pageSize: number;
  totalItems: number;
  itemLabel?: string;
  pageSizeOptions?: number[];
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
}) {
  const safeTotalPages = Math.max(1, totalPages);
  const currentPage = Math.min(Math.max(1, page), safeTotalPages);
  const startIdx = totalItems === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const endIdx = Math.min(totalItems, currentPage * pageSize);

  const pageNumbers: (number | 'ellipsis')[] = [];
  if (safeTotalPages <= 6) {
    for (let i = 1; i <= safeTotalPages; i++) pageNumbers.push(i);
  } else {
    pageNumbers.push(1);
    if (currentPage > 3) pageNumbers.push('ellipsis');
    const from = Math.max(2, currentPage - 1);
    const to = Math.min(safeTotalPages - 1, currentPage + 1);
    for (let i = from; i <= to; i++) pageNumbers.push(i);
    if (currentPage < safeTotalPages - 2) pageNumbers.push('ellipsis');
    pageNumbers.push(safeTotalPages);
  }

  return (
    <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400">
      <div className="tabular-nums">
        Mostrando{' '}
        <strong className="text-slate-900 dark:text-slate-100">{startIdx}</strong> –{' '}
        <strong className="text-slate-900 dark:text-slate-100">{endIdx}</strong> de{' '}
        <strong className="text-slate-900 dark:text-slate-100">{totalItems}</strong> {itemLabel}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => onPageChange(Math.max(1, currentPage - 1))}
            aria-label="Página anterior"
            className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          {pageNumbers.map((item, idx) =>
            item === 'ellipsis' ? (
              <span key={`e-${idx}`} className="px-1.5 text-slate-400">
                …
              </span>
            ) : (
              <button
                key={item}
                type="button"
                onClick={() => onPageChange(item)}
                className={`w-8 h-8 rounded-lg text-xs font-semibold tabular-nums transition-colors ${
                  item === currentPage
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {item}
              </button>
            )
          )}

          <button
            type="button"
            disabled={currentPage >= safeTotalPages}
            onClick={() => onPageChange(Math.min(safeTotalPages, currentPage + 1))}
            aria-label="Página siguiente"
            className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {onPageSizeChange && (
          <select
            aria-label="Registros por página"
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200 font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            {pageSizeOptions.map((n) => (
              <option key={n} value={n}>
                {n} por página
              </option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
}
