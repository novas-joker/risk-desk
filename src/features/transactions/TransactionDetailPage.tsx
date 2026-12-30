import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../lib/api-client.ts';
import { formatCurrency, formatUtc } from '../../lib/format.ts';
import {
  DecisionText,
  ErrorBanner,
  RiskLevelText,
  RiskScoreBar,
  SectionHeading,
  primaryBtnClass,
  secondaryBtnClass,
} from '../../components/ui/Primitives.tsx';

export function TransactionDetailPage() {
  const { transactionId } = useParams<{ transactionId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [showRawJson, setShowRawJson] = useState(false);

  const detailQuery = useQuery({
    queryKey: ['transaction', transactionId],
    queryFn: () => api.getTransaction(transactionId!),
    enabled: Boolean(transactionId),
  });

  const reassessMutation = useMutation({
    mutationFn: () => api.reassessTransaction(transactionId!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['transaction', transactionId] });
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: ['overview'] });
    },
  });

  const createCaseMutation = useMutation({
    mutationFn: async () => {
      const data = detailQuery.data!;
      return api.createInvestigation({
        title: `Transaction review — ${data.transaction.external_reference || data.transaction.merchant_name}`,
        summary: data.risk_assessment.explanation,
        priority:
          data.transaction.decision === 'BLOCK'
            ? 'CRITICAL'
            : data.transaction.decision === 'REVIEW'
              ? 'HIGH'
              : 'MEDIUM',
        transaction_ids: [data.transaction.id],
        customer_id: data.customer.id,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['investigations'] });
      navigate('/investigations');
    },
  });

  if (detailQuery.isLoading) {
    return <div className="h-96 bg-[#FFFFFF] border border-[#DDDDD8] animate-pulse" />;
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <ErrorBanner
        message={(detailQuery.error as Error)?.message || 'Transaction not found.'}
        onRetry={() => detailQuery.refetch()}
      />
    );
  }

  const {
    transaction,
    customer,
    device,
    ip_address,
    risk_assessment,
    rule_executions,
    events,
    review_decisions,
    linked_investigations,
  } = detailQuery.data;

  return (
    <div className="space-y-8">
      {/* Header action strip */}
      <div className="flex flex-wrap items-start justify-between gap-4 pb-6 border-b border-[#DDDDD8]">
        <div>
          <Link to="/transactions" className="text-[12px] text-[#707070] hover:text-[#171717]">
            Back to Transactions
          </Link>
          <div className="mt-2 flex flex-wrap items-baseline gap-4">
            <h2 className="text-[24px] font-semibold tracking-[-0.02em] font-mono-data text-[#171717]">
              {transaction.external_reference || transaction.id}
            </h2>
            <DecisionText decision={transaction.decision} />
            <span className="text-[#C5C5BF]" aria-hidden="true">
              ·
            </span>
            <RiskLevelText level={transaction.risk_level} />
          </div>
          <p className="mt-1 font-mono-data text-[11px] text-[#707070]">
            UUID: {transaction.id} · Occurred: {formatUtc(transaction.occurred_at)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowRawJson((v) => !v)}
            className={secondaryBtnClass}
          >
            {showRawJson ? 'Hide JSON' : 'Inspect JSON'}
          </button>
          <button
            type="button"
            disabled={reassessMutation.isPending}
            onClick={() => reassessMutation.mutate()}
            className={secondaryBtnClass}
          >
            {reassessMutation.isPending ? 'Re-scoring…' : 'Re-Assess Risk'}
          </button>
          <button
            type="button"
            disabled={createCaseMutation.isPending}
            onClick={() => createCaseMutation.mutate()}
            className={primaryBtnClass}
          >
            Create Investigation
          </button>
        </div>
      </div>

      {/* Summary KPI Row */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-[#DDDDD8] border border-[#DDDDD8]">
        <div className="bg-[#FFFFFF] p-6">
          <p className="text-[10px] uppercase tracking-[0.08em] text-[#707070]">Amount</p>
          <p className="mt-2 text-[24px] font-semibold font-mono-data">
            {formatCurrency(transaction.amount, transaction.currency)}
          </p>
          <p className="mt-1 text-[11px] text-[#707070]">
            {transaction.transaction_type} · {transaction.channel}
          </p>
        </div>
        <div className="bg-[#FFFFFF] p-6">
          <p className="text-[10px] uppercase tracking-[0.08em] text-[#707070]">Risk Score</p>
          <div className="mt-3">
            <RiskScoreBar score={risk_assessment.score} />
          </div>
          <p className="mt-2 font-mono-data text-[11px] text-[#707070]">
            Raw sum +{risk_assessment.raw_sum} · Threshold {risk_assessment.thresholds_snapshot.low_max}/
            {risk_assessment.thresholds_snapshot.medium_max}
          </p>
        </div>
        <div className="bg-[#FFFFFF] p-6">
          <p className="text-[10px] uppercase tracking-[0.08em] text-[#707070]">Triggered Rules</p>
          <p className="mt-2 text-[24px] font-semibold font-mono-data">
            {risk_assessment.triggered_rules_count}{' '}
            <span className="text-[14px] text-[#707070] font-normal">
              / {risk_assessment.evaluated_rules_count}
            </span>
          </p>
          <p className="mt-1 font-mono-data text-[11px] text-[#707070]">
            {risk_assessment.strategy}
          </p>
        </div>
        <div className="bg-[#FFFFFF] p-6">
          <p className="text-[10px] uppercase tracking-[0.08em] text-[#707070]">Idempotency Key</p>
          <p className="mt-2 font-mono-data text-[12px] text-[#171717] break-all">
            {transaction.idempotency_key || 'Not supplied'}
          </p>
        </div>
      </section>

      {/* Explainability Callout */}
      <section className="bg-[#FFFFFF] border border-[#DDDDD8] p-6">
        <SectionHeading
          title="Decision Explanation"
          subtitle="Deterministic evaluation produced by the active rule policy and weighted correlation-aware scoring strategy"
        />
        <p className="mt-4 text-[14px] leading-relaxed text-[#171717]">
          {risk_assessment.explanation}
        </p>

        {risk_assessment.signals.length > 0 && (
          <div className="mt-6 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#DDDDD8] text-[10px] uppercase tracking-[0.08em] text-[#707070]">
                  <th className="py-2 pr-4 font-medium">Signal / Rule</th>
                  <th className="py-2 pr-4 font-medium">Category</th>
                  <th className="py-2 pr-4 font-medium text-right">Raw</th>
                  <th className="py-2 pr-4 font-medium text-right">Applied</th>
                  <th className="py-2 font-medium">Explanation</th>
                </tr>
              </thead>
              <tbody>
                {risk_assessment.signals.map((sig) => (
                  <tr key={sig.id} className="border-b border-[#ECECE7] text-[13px]">
                    <td className="py-2.5 pr-4 font-medium text-[#171717] whitespace-nowrap">
                      {sig.rule_name}
                    </td>
                    <td className="py-2.5 pr-4 font-mono-data text-[11px] text-[#707070]">
                      {sig.category}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono-data text-[#707070]">
                      +{sig.raw_contribution}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono-data font-semibold text-[#D94343]">
                      +{sig.applied_contribution}
                    </td>
                    <td className="py-2.5 text-[12px] text-[#707070]">
                      {sig.explanation}
                      {sig.deduplication_note && (
                        <div className="text-[#2447D8] font-mono-data text-[11px] mt-0.5">
                          {sig.deduplication_note}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Entity Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
        <div className="bg-[#FFFFFF] border border-[#DDDDD8] p-6">
          <h3 className="text-[11px] uppercase tracking-[0.08em] text-[#707070] font-semibold pb-3 border-b border-[#DDDDD8]">
            Payment Instrument
          </h3>
          <dl className="mt-3 space-y-2 text-[12px]">
            <div className="flex justify-between gap-2">
              <dt className="text-[#707070]">Merchant</dt>
              <dd className="font-medium text-right">{transaction.merchant_name}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#707070]">Category</dt>
              <dd className="text-right">{transaction.merchant_category}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#707070]">Type</dt>
              <dd className="font-mono-data">{transaction.payment_instrument.type}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#707070]">Issuer</dt>
              <dd>{transaction.payment_instrument.network_or_bank}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#707070]">Masked Suffix</dt>
              <dd className="font-mono-data">•••• {transaction.payment_instrument.last4}</dd>
            </div>
          </dl>
        </div>

        <div className="bg-[#FFFFFF] border border-[#DDDDD8] p-6">
          <h3 className="text-[11px] uppercase tracking-[0.08em] text-[#707070] font-semibold pb-3 border-b border-[#DDDDD8]">
            Customer
          </h3>
          <dl className="mt-3 space-y-2 text-[12px]">
            <div className="flex justify-between gap-2">
              <dt className="text-[#707070]">Name</dt>
              <dd className="font-medium text-right">{customer.full_name}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#707070]">External ID</dt>
              <dd className="font-mono-data">{customer.external_id}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#707070]">Tier</dt>
              <dd className="font-mono-data">{customer.account_tier}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#707070]">Country</dt>
              <dd className="font-mono-data">{customer.country_code}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#707070]">Email</dt>
              <dd className="truncate max-w-[160px]">{customer.email}</dd>
            </div>
          </dl>
        </div>

        <div className="bg-[#FFFFFF] border border-[#DDDDD8] p-6">
          <h3 className="text-[11px] uppercase tracking-[0.08em] text-[#707070] font-semibold pb-3 border-b border-[#DDDDD8]">
            Device Fingerprint
          </h3>
          {device ? (
            <dl className="mt-3 space-y-2 text-[12px]">
              <div className="flex justify-between gap-2">
                <dt className="text-[#707070]">Hash</dt>
                <dd className="font-mono-data text-[11px] truncate max-w-[160px]">
                  {device.fingerprint_hash}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#707070]">Type</dt>
                <dd className="font-mono-data">{device.device_type}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#707070]">OS / Browser</dt>
                <dd className="text-right">
                  {device.operating_system} · {device.browser}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#707070]">Reputation</dt>
                <dd
                  className={`font-mono-data font-semibold ${
                    device.is_suspicious ? 'text-[#D94343]' : 'text-[#17845B]'
                  }`}
                >
                  {device.reputation_score}/100
                </dd>
              </div>
            </dl>
          ) : (
            <p className="mt-3 text-[12px] text-[#707070]">No device fingerprint attached.</p>
          )}
        </div>

        <div className="bg-[#FFFFFF] border border-[#DDDDD8] p-6">
          <h3 className="text-[11px] uppercase tracking-[0.08em] text-[#707070] font-semibold pb-3 border-b border-[#DDDDD8]">
            IP & Geolocation
          </h3>
          <dl className="mt-3 space-y-2 text-[12px]">
            <div className="flex justify-between gap-2">
              <dt className="text-[#707070]">Location</dt>
              <dd className="font-mono-data">
                {transaction.location.city}, {transaction.location.country_code}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#707070]">IP Address</dt>
              <dd className="font-mono-data">{ip_address?.ip_address || '—'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#707070]">ISP / ASN</dt>
              <dd className="text-right truncate max-w-[160px]">
                {ip_address?.isp || '—'} {ip_address?.asn ? `(${ip_address.asn})` : ''}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#707070]">Flags</dt>
              <dd className="font-mono-data text-[11px]">
                {[
                  ip_address?.is_proxy && 'PROXY',
                  ip_address?.is_vpn && 'VPN',
                  ip_address?.is_malicious && 'MALICIOUS',
                ]
                  .filter(Boolean)
                  .join(' · ') || 'CLEAN'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#707070]">Reputation</dt>
              <dd className="font-mono-data">{ip_address?.reputation_score ?? '—'}/100</dd>
            </div>
          </dl>
        </div>
      </section>

      {/* Rule Execution + Event Timeline */}
      <section className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="bg-[#FFFFFF] border border-[#DDDDD8] p-6">
          <SectionHeading title="Evaluated Rules" subtitle="All enabled rules executed for this assessment" />
          <div className="mt-4 divide-y divide-[#ECECE7]">
            {rule_executions.map((exec) => (
              <div key={exec.id} className="py-3 flex items-start justify-between gap-4 text-[12px]">
                <div className="min-w-0">
                  <p className="font-medium text-[#171717]">
                    {exec.rule_name}{' '}
                    <span className="font-mono-data text-[10px] text-[#707070]">
                      v{exec.rule_version}
                    </span>
                  </p>
                  <p className="mt-0.5 font-mono-data text-[11px] text-[#707070] break-words">
                    {exec.reason}
                  </p>
                </div>
                <span
                  className={`font-mono-data text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                    exec.matched ? 'text-[#D94343]' : 'text-[#17845B]'
                  }`}
                >
                  {exec.matched ? `HIT (+${exec.applied_contribution})` : 'PASS'}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[#FFFFFF] border border-[#DDDDD8] p-6">
          <SectionHeading title="Event Timeline" subtitle="Append-only ingestion, scoring, and review events (UTC)" />
          <ol className="mt-4 divide-y divide-[#ECECE7]">
            {events.map((ev) => (
              <li key={ev.id} className="py-3">
                <div className="flex items-center justify-between gap-2 font-mono-data text-[11px]">
                  <span className="font-semibold text-[#171717]">{ev.event_type}</span>
                  <span className="text-[#707070]">{formatUtc(ev.created_at)}</span>
                </div>
                <p className="mt-1 text-[12px] text-[#707070]">{ev.description}</p>
                <p className="mt-0.5 font-mono-data text-[10px] text-[#9A9DA6]">Actor: {ev.actor}</p>
              </li>
            ))}
          </ol>

          {(linked_investigations.length > 0 || review_decisions.length > 0) && (
            <div className="mt-6 pt-4 border-t border-[#DDDDD8] space-y-2 text-[12px]">
              {linked_investigations.map((inv) => (
                <div key={inv.id} className="flex justify-between">
                  <Link to="/investigations" className="font-mono-data text-[#2447D8] hover:underline">
                    {inv.case_number} · {inv.title}
                  </Link>
                  <span className="font-mono-data text-[11px] text-[#707070]">{inv.status}</span>
                </div>
              ))}
              {review_decisions.map((rd) => (
                <div key={rd.id} className="text-[#707070] font-mono-data text-[11px]">
                  Review: {rd.action} ({rd.previous_decision} → {rd.resulting_decision}) by {rd.analyst}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {showRawJson && (
        <section className="bg-[#17191D] text-[#F7F7F4] p-6 border border-[#272A31] overflow-x-auto">
          <p className="text-[10px] uppercase tracking-[0.12em] text-[#9A9DA6] mb-3">
            Validated Payload & Feature Snapshot
          </p>
          <pre className="font-mono-data text-[11px] leading-relaxed">
            {JSON.stringify(detailQuery.data, null, 2)}
          </pre>
        </section>
      )}
    </div>
  );
}
