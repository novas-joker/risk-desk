import React from 'react';

export function DecisionText({ decision }: { decision: string }) {
  const colorClass =
    decision === 'ALLOW'
      ? 'text-[#17845B]'
      : decision === 'REVIEW'
        ? 'text-[#D99A24]'
        : decision === 'BLOCK'
          ? 'text-[#D94343]'
          : 'text-[#707070]';

  return (
    <span className={`font-mono-data text-[11px] font-semibold tracking-[0.06em] uppercase ${colorClass}`}>
      {decision}
    </span>
  );
}

export function RiskLevelText({ level }: { level: string }) {
  const colorClass =
    level === 'HIGH'
      ? 'text-[#D94343]'
      : level === 'MEDIUM'
        ? 'text-[#D99A24]'
        : 'text-[#17845B]';
  return (
    <span className={`font-mono-data text-[11px] font-medium tracking-[0.05em] uppercase ${colorClass}`}>
      {level}
    </span>
  );
}

export function PriorityText({ priority }: { priority: string }) {
  const colorClass =
    priority === 'CRITICAL'
      ? 'text-[#D94343]'
      : priority === 'HIGH'
        ? 'text-[#D99A24]'
        : priority === 'MEDIUM'
          ? 'text-[#2447D8]'
          : 'text-[#707070]';
  return (
    <span className={`font-mono-data text-[11px] font-semibold tracking-[0.05em] uppercase ${colorClass}`}>
      {priority}
    </span>
  );
}

export function RiskScoreBar({ score }: { score: number }) {
  const clamped = Math.max(0, Math.min(100, score));
  const barColor =
    clamped >= 70 ? 'bg-[#D94343]' : clamped >= 30 ? 'bg-[#D99A24]' : 'bg-[#17845B]';
  return (
    <div className="flex items-center gap-2 min-w-[92px]">
      <span className="font-mono-data text-[12px] font-medium text-[#171717] w-7 text-right">
        {clamped}
      </span>
      <div className="flex-1 h-[4px] bg-[#E8E8E3]">
        <div className={`h-full ${barColor}`} style={{ width: `${clamped}%` }} />
      </div>
    </div>
  );
}

export function SectionHeading({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[#DDDDD8]">
      <div>
        <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-[#171717]">{title}</h2>
        {subtitle && <p className="mt-1 text-[13px] text-[#707070]">{subtitle}</p>}
      </div>
      {action && <div className="flex items-center gap-2 shrink-0">{action}</div>}
    </div>
  );
}

export function LoadingRows({ rows = 6, cols = 6 }: { rows?: number; cols?: number }) {
  return (
    <tbody>
      {Array.from({ length: rows }).map((_, rIdx) => (
        <tr key={rIdx} className="border-b border-[#DDDDD8]">
          {Array.from({ length: cols }).map((__, cIdx) => (
            <td key={cIdx} className="px-4 py-3">
              <div className="h-3.5 bg-[#EAEAE5] w-3/4 animate-pulse" />
            </td>
          ))}
        </tr>
      ))}
    </tbody>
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
    <div className="bg-[#FFFFFF] border border-[#DDDDD8] p-10 text-center">
      <p className="text-[15px] font-semibold text-[#171717]">{title}</p>
      <p className="mt-2 text-[13px] text-[#707070] max-w-md mx-auto">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 px-4 h-9 bg-[#2447D8] text-[#FFFFFF] text-[12px] font-medium tracking-[0.02em] rounded-[2px] hover:bg-[#1D3AB5] transition-colors whitespace-nowrap"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="bg-[#FFFFFF] border border-[#D94343] p-4 flex flex-wrap items-center justify-between gap-4">
      <div>
        <p className="text-[11px] font-mono-data uppercase tracking-[0.06em] text-[#D94343] font-semibold">
          Request Error
        </p>
        <p className="mt-1 text-[13px] text-[#171717]">{message}</p>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="px-3 h-8 border border-[#171717] text-[#171717] text-[12px] font-medium rounded-[2px] hover:bg-[#171717] hover:text-[#FFFFFF] transition-colors whitespace-nowrap"
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function SlideDrawer({
  open,
  title,
  subtitle,
  onClose,
  children,
  widthClass = 'max-w-2xl',
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  widthClass?: string;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#17191D]/45">
      <div className="flex-1" onClick={onClose} aria-hidden="true" />
      <aside
        className={`w-full ${widthClass} bg-[#FFFFFF] border-l border-[#DDDDD8] h-full flex flex-col`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="h-[72px] px-6 border-b border-[#DDDDD8] flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 className="text-[16px] font-semibold text-[#171717] truncate">{title}</h2>
            {subtitle && <p className="text-[12px] text-[#707070] truncate">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 h-8 border border-[#DDDDD8] text-[12px] font-medium text-[#171717] rounded-[2px] hover:border-[#171717] transition-colors whitespace-nowrap shrink-0"
          >
            Close
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-6">{children}</div>
      </aside>
    </div>
  );
}

export function FieldLabel({
  htmlFor,
  children,
  required,
}: {
  htmlFor?: string;
  children: React.ReactNode;
  required?: boolean;
}) {
  return (
    <label
      htmlFor={htmlFor}
      className="block text-[11px] font-medium uppercase tracking-[0.06em] text-[#707070] mb-1.5"
    >
      {children}
      {required && <span className="text-[#D94343] ml-1">*</span>}
    </label>
  );
}

export const inputClass =
  'w-full h-9 px-3 bg-[#FFFFFF] border border-[#DDDDD8] text-[13px] text-[#171717] rounded-[2px] focus:outline-none focus:border-[#2447D8] transition-colors';

export const selectClass =
  'w-full h-9 px-3 bg-[#FFFFFF] border border-[#DDDDD8] text-[13px] text-[#171717] rounded-[2px] focus:outline-none focus:border-[#2447D8] transition-colors';

export const primaryBtnClass =
  'h-9 px-4 bg-[#2447D8] text-[#FFFFFF] text-[12px] font-medium tracking-[0.01em] rounded-[2px] hover:bg-[#1D3AB5] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer';

export const secondaryBtnClass =
  'h-9 px-4 bg-[#FFFFFF] border border-[#DDDDD8] text-[#171717] text-[12px] font-medium rounded-[2px] hover:border-[#171717] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer';

export const dangerBtnClass =
  'h-9 px-4 bg-[#D94343] text-[#FFFFFF] text-[12px] font-medium rounded-[2px] hover:bg-[#B83434] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer';
