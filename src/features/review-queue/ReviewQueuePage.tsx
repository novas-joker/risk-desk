import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api-client.ts';
import { formatCurrency, formatUtc, shortId } from '../../lib/format.ts';
import {
  DecisionText,
  EmptyState,
  ErrorBanner,
  FieldLabel,
  PriorityText,
  RiskScoreBar,
  SlideDrawer,
  dangerBtnClass,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
  selectClass,
} from '../../components/ui/Primitives.tsx';
import type { ConfirmedLabel, ReviewAction } from '../../shared/schemas/risk-desk.ts';

const ANALYSTS = ['Marcus Vance', 'Priya Nair', 'Henrik Sato', 'Elena Lindqvist'];

export function ReviewQueuePage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'PENDING' | 'HISTORY'>('PENDING');
  const [activeTxId, setActiveTxId] = useState<string | null>(null);
  const [action, setAction] = useState<ReviewAction>('APPROVE');
  const [reason, setReason] = useState('');
  const [label, setLabel] = useState<ConfirmedLabel>('LEGITIMATE');
  const [formError, setFormError] = useState<string | null>(null);

  const queueQuery = useQuery({
    queryKey: ['review-queue'],
    queryFn: api.getReviewQueue,
  });

  const assignMutation = useMutation({
    mutationFn: ({ txId, analyst }: { txId: string; analyst: string | null }) =>
      api.assignReviewItem(txId, analyst),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['review-queue'] }),
  });

  const decisionMutation = useMutation({
    mutationFn: () =>
      api.submitReviewDecision(activeTxId!, {
        action,
        reason,
        confirmed_label: label,
      }),
    onSuccess: () => {
      setActiveTxId(null);
      setReason('');
      setFormError(null);
      queryClient.invalidateQueries({ queryKey: ['review-queue'] });
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: ['overview'] });
      queryClient.invalidateQueries({ queryKey: ['analytics'] });
      queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
    },
    onError: (err) => setFormError((err as Error).message),
  });

  if (queueQuery.isError) {
    return (
      <ErrorBanner
        message={(queueQuery.error as Error).message}
        onRetry={() => queueQuery.refetch()}
      />
    );
  }

  const pendingItems = queueQuery.data?.items.filter((i) => i.status === 'PENDING') ?? [];
  const decisions = queueQuery.data?.decisions ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('PENDING')}
            className={`h-9 px-4 text-[12px] font-medium border rounded-[2px] ${
              tab === 'PENDING'
                ? 'bg-[#17191D] text-[#F7F7F4] border-[#17191D]'
                : 'bg-[#FFFFFF] text-[#707070] border-[#DDDDD8]'
            }`}
          >
            Pending Queue ({pendingItems.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('HISTORY')}
            className={`h-9 px-4 text-[12px] font-medium border rounded-[2px] ${
              tab === 'HISTORY'
                ? 'bg-[#17191D] text-[#F7F7F4] border-[#17191D]'
                : 'bg-[#FFFFFF] text-[#707070] border-[#DDDDD8]'
            }`}
          >
            Decision History ({decisions.length})
          </button>
        </div>
      </div>

      {tab === 'PENDING' ? (
        pendingItems.length === 0 ? (
          <EmptyState
            title="Review queue is clear"
            description="All flagged and blocked transactions have been reviewed by an analyst."
          />
        ) : (
          <div className="bg-[#FFFFFF] border border-[#DDDDD8] overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#DDDDD8] bg-[#FAFAF8] text-[10px] uppercase tracking-[0.08em] text-[#707070]">
                  <th className="px-4 py-3 font-medium">Transaction</th>
                  <th className="px-4 py-3 font-medium">Priority</th>
                  <th className="px-4 py-3 font-medium text-right">Amount</th>
                  <th className="px-4 py-3 font-medium">Risk Score</th>
                  <th className="px-4 py-3 font-medium">Decision</th>
                  <th className="px-4 py-3 font-medium">SLA Due (UTC)</th>
                  <th className="px-4 py-3 font-medium">Assigned Analyst</th>
                  <th className="px-4 py-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {pendingItems.map((item) => (
                  <tr key={item.id} className="border-b border-[#ECECE7] text-[13px]">
                    <td className="px-4 py-3">
                      <Link
                        to={`/transactions/${item.transaction_id}`}
                        className="font-mono-data text-[12px] text-[#2447D8] hover:underline font-medium"
                      >
                        {item.transaction.external_reference || shortId(item.transaction_id)}
                      </Link>
                      <div className="text-[11px] text-[#707070]">
                        {item.transaction.customer_name} · {item.transaction.merchant_name}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <PriorityText priority={item.priority} />
                    </td>
                    <td className="px-4 py-3 text-right font-mono-data whitespace-nowrap">
                      {formatCurrency(item.transaction.amount, item.transaction.currency)}
                    </td>
                    <td className="px-4 py-3">
                      <RiskScoreBar score={item.transaction.risk_score} />
                    </td>
                    <td className="px-4 py-3">
                      <DecisionText decision={item.transaction.decision} />
                    </td>
                    <td className="px-4 py-3 font-mono-data text-[11px] whitespace-nowrap">
                      <span className={item.is_sla_breached ? 'text-[#D94343] font-semibold' : 'text-[#707070]'}>
                        {formatUtc(item.sla_due_at)}
                        {item.is_sla_breached ? ' (BREACHED)' : ''}
                      </span>
                    </td>
                    <td className="px-4 py-3 min-w-[160px]">
                      <select
                        value={item.assigned_to || ''}
                        onChange={(e) =>
                          assignMutation.mutate({
                            txId: item.transaction_id,
                            analyst: e.target.value || null,
                          })
                        }
                        className={selectClass}
                      >
                        <option value="">Unassigned</option>
                        {ANALYSTS.map((a) => (
                          <option key={a} value={a}>
                            {a}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTxId(item.transaction_id);
                          setAction('APPROVE');
                          setLabel('LEGITIMATE');
                          setReason('');
                          setFormError(null);
                        }}
                        className={primaryBtnClass}
                      >
                        Review
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : (
        <div className="bg-[#FFFFFF] border border-[#DDDDD8] overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#DDDDD8] bg-[#FAFAF8] text-[10px] uppercase tracking-[0.08em] text-[#707070]">
                <th className="px-4 py-3 font-medium">Transaction</th>
                <th className="px-4 py-3 font-medium">Action</th>
                <th className="px-4 py-3 font-medium">Transition</th>
                <th className="px-4 py-3 font-medium">Confirmed Label</th>
                <th className="px-4 py-3 font-medium">Analyst</th>
                <th className="px-4 py-3 font-medium">Reason</th>
                <th className="px-4 py-3 font-medium">Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {decisions.map((d) => (
                <tr key={d.id} className="border-b border-[#ECECE7] text-[12px]">
                  <td className="px-4 py-3 font-mono-data">
                    <Link to={`/transactions/${d.transaction_id}`} className="text-[#2447D8] hover:underline">
                      {d.external_reference || shortId(d.transaction_id)}
                    </Link>
                  </td>
                  <td className="px-4 py-3 font-mono-data font-semibold">{d.action}</td>
                  <td className="px-4 py-3 font-mono-data text-[#707070]">
                    {d.previous_decision} → {d.resulting_decision}
                  </td>
                  <td
                    className={`px-4 py-3 font-mono-data font-semibold ${
                      d.confirmed_label === 'FRAUD'
                        ? 'text-[#D94343]'
                        : d.confirmed_label === 'LEGITIMATE'
                          ? 'text-[#17845B]'
                          : 'text-[#707070]'
                    }`}
                  >
                    {d.confirmed_label}
                  </td>
                  <td className="px-4 py-3">{d.analyst}</td>
                  <td className="px-4 py-3 text-[#707070] max-w-sm">{d.reason}</td>
                  <td className="px-4 py-3 font-mono-data text-[#707070] whitespace-nowrap">
                    {formatUtc(d.created_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <SlideDrawer
        open={Boolean(activeTxId)}
        title="Submit Manual Review Decision"
        subtitle="Recorded immutably to decision history, transaction timeline, and audit logs"
        onClose={() => setActiveTxId(null)}
        widthClass="max-w-lg"
      >
        <div className="space-y-5">
          {formError && <ErrorBanner message={formError} />}
          <div>
            <FieldLabel required>Review Action</FieldLabel>
            <div className="grid grid-cols-1 gap-2">
              {(['APPROVE', 'REJECT', 'REQUEST_VERIFICATION'] as ReviewAction[]).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => {
                    setAction(opt);
                    if (opt === 'APPROVE') setLabel('LEGITIMATE');
                    if (opt === 'REJECT') setLabel('FRAUD');
                    if (opt === 'REQUEST_VERIFICATION') setLabel('UNKNOWN');
                  }}
                  className={`h-10 px-4 text-left font-mono-data text-[12px] border rounded-[2px] ${
                    action === opt
                      ? 'border-[#2447D8] bg-[#F0F2FA] text-[#2447D8] font-semibold'
                      : 'border-[#DDDDD8] text-[#171717]'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          <div>
            <FieldLabel>Confirmed Outcome Label (Feeds Precision / Recall)</FieldLabel>
            <select
              value={label}
              onChange={(e) => setLabel(e.target.value as ConfirmedLabel)}
              className={selectClass}
            >
              <option value="LEGITIMATE">LEGITIMATE</option>
              <option value="FRAUD">FRAUD</option>
              <option value="UNKNOWN">UNKNOWN</option>
            </select>
          </div>

          <div>
            <FieldLabel required>Analyst Justification</FieldLabel>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Document verification outcome and supporting rationale…"
              className={inputClass}
            />
          </div>

          <div className="pt-4 border-t border-[#DDDDD8] flex justify-end gap-2">
            <button type="button" onClick={() => setActiveTxId(null)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button
              type="button"
              disabled={reason.trim().length < 5 || decisionMutation.isPending}
              onClick={() => decisionMutation.mutate()}
              className={action === 'REJECT' ? dangerBtnClass : primaryBtnClass}
            >
              Submit Decision
            </button>
          </div>
        </div>
      </SlideDrawer>
    </div>
  );
}
