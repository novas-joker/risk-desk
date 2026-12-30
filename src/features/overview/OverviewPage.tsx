import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../../lib/api-client.ts';
import { formatCompactUsd, formatCurrency, formatUtc, shortId } from '../../lib/format.ts';
import {
  DecisionText,
  ErrorBanner,
  PriorityText,
  RiskScoreBar,
  SectionHeading,
} from '../../components/ui/Primitives.tsx';

export function OverviewPage() {
  const overviewQuery = useQuery({
    queryKey: ['overview'],
    queryFn: api.getOverview,
  });

  const healthQuery = useQuery({
    queryKey: ['health'],
    queryFn: api.getHealth,
  });

  if (overviewQuery.isLoading) {
    return (
      <div className="space-y-8">
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="bg-[#FFFFFF] border border-[#DDDDD8] p-6 h-28 animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-[#FFFFFF] border border-[#DDDDD8] h-80 animate-pulse" />
          <div className="bg-[#FFFFFF] border border-[#DDDDD8] h-80 animate-pulse" />
        </div>
      </div>
    );
  }

  if (overviewQuery.isError || !overviewQuery.data) {
    return (
      <ErrorBanner
        message={(overviewQuery.error as Error)?.message || 'Unable to load overview metrics.'}
        onRetry={() => overviewQuery.refetch()}
      />
    );
  }

  const data = overviewQuery.data;
  const kpis = [
    { label: 'Monitored Transactions', value: String(data.total_transactions), tone: 'text-[#171717]' },
    { label: 'Approved (Allow)', value: String(data.approved_count), tone: 'text-[#17845B]' },
    { label: 'Flagged (Review)', value: String(data.flagged_count), tone: 'text-[#D99A24]' },
    { label: 'Blocked', value: String(data.blocked_count), tone: 'text-[#D94343]' },
    { label: 'Financial Exposure', value: formatCompactUsd(data.financial_exposure_usd), tone: 'text-[#171717]' },
    { label: 'Flagged / Blocked Rate', value: `${data.flagged_or_blocked_rate.toFixed(1)}%`, tone: 'text-[#2447D8]' },
  ];

  const health = healthQuery.data;

  return (
    <div className="space-y-10">
      {/* Equal-column KPI strip */}
      <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-px bg-[#DDDDD8] border border-[#DDDDD8]">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="bg-[#FFFFFF] p-6">
            <p className="text-[10px] uppercase tracking-[0.08em] text-[#707070] font-medium">
              {kpi.label}
            </p>
            <p className={`mt-3 text-[28px] leading-none font-semibold font-mono-data ${kpi.tone}`}>
              {kpi.value}
            </p>
          </div>
        ))}
      </section>

      {/* Editorial chart grid */}
      <section className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-[#FFFFFF] border border-[#DDDDD8] p-6">
          <SectionHeading
            title="Transaction Volume by Decision"
            subtitle="Daily count of monitored transactions split by deterministic engine outcome (UTC)"
          />
          <div className="h-[260px] mt-6">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.daily_series} barGap={2}>
                <CartesianGrid stroke="#EAEAE5" vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 11, fill: '#707070', fontFamily: 'IBM Plex Mono' }}
                  axisLine={{ stroke: '#DDDDD8' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#707070', fontFamily: 'IBM Plex Mono' }}
                  axisLine={false}
                  tickLine={false}
                  width={32}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #DDDDD8',
                    borderRadius: '2px',
                    fontSize: '12px',
                    fontFamily: 'IBM Plex Mono',
                  }}
                />
                <Bar dataKey="allow" name="Allow" stackId="a" fill="#17845B" />
                <Bar dataKey="review" name="Review" stackId="a" fill="#D99A24" />
                <Bar dataKey="block" name="Block" stackId="a" fill="#D94343" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-[#FFFFFF] border border-[#DDDDD8] p-6">
          <SectionHeading
            title="Risk Score Distribution"
            subtitle="Clamped 0–100 score buckets across ingested ledger"
          />
          <div className="h-[260px] mt-6">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.risk_distribution}>
                <CartesianGrid stroke="#EAEAE5" vertical={false} />
                <XAxis
                  dataKey="bucket"
                  tick={{ fontSize: 11, fill: '#707070', fontFamily: 'IBM Plex Mono' }}
                  axisLine={{ stroke: '#DDDDD8' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#707070', fontFamily: 'IBM Plex Mono' }}
                  axisLine={false}
                  tickLine={false}
                  width={28}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #DDDDD8',
                    borderRadius: '2px',
                    fontSize: '12px',
                    fontFamily: 'IBM Plex Mono',
                  }}
                />
                <Bar dataKey="count" name="Transactions">
                  {data.risk_distribution.map((entry) => (
                    <Cell
                      key={entry.bucket}
                      fill={
                        entry.tier === 'BLOCK'
                          ? '#D94343'
                          : entry.tier === 'REVIEW'
                            ? '#D99A24'
                            : '#17845B'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Activity tables */}
      <section className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-[#FFFFFF] border border-[#DDDDD8] p-6 min-w-0">
          <SectionHeading
            title="Recent Suspicious Transactions"
            subtitle="Latest REVIEW and BLOCK outcomes awaiting analyst verification or audit"
            action={
              <Link
                to="/transactions"
                className="text-[12px] font-medium text-[#2447D8] hover:underline whitespace-nowrap"
              >
                View all transactions
              </Link>
            }
          />
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#DDDDD8] text-[10px] uppercase tracking-[0.08em] text-[#707070]">
                  <th className="py-2.5 pr-4 font-medium">Reference</th>
                  <th className="py-2.5 pr-4 font-medium">Customer</th>
                  <th className="py-2.5 pr-4 font-medium">Merchant</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Amount</th>
                  <th className="py-2.5 pr-4 font-medium">Score</th>
                  <th className="py-2.5 font-medium">Decision</th>
                </tr>
              </thead>
              <tbody>
                {data.recent_suspicious.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[13px] text-[#707070]">
                      No flagged or blocked transactions recorded yet.
                    </td>
                  </tr>
                ) : (
                  data.recent_suspicious.map((tx) => (
                    <tr
                      key={tx.id}
                      className="border-b border-[#ECECE7] hover:bg-[#F7F7F4] text-[13px]"
                    >
                      <td className="py-3 pr-4 font-mono-data text-[12px]">
                        <Link
                          to={`/transactions/${tx.id}`}
                          className="text-[#2447D8] hover:underline"
                        >
                          {tx.external_reference || shortId(tx.id)}
                        </Link>
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap">{tx.customer_name}</td>
                      <td className="py-3 pr-4 text-[#707070] whitespace-nowrap">
                        {tx.merchant_name}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono-data whitespace-nowrap">
                        {formatCurrency(tx.amount, tx.currency)}
                      </td>
                      <td className="py-3 pr-4">
                        <RiskScoreBar score={tx.risk_score} />
                      </td>
                      <td className="py-3">
                        <DecisionText decision={tx.decision} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-6">
          <div className="bg-[#FFFFFF] border border-[#DDDDD8] p-6">
            <SectionHeading
              title="Recent Investigations"
              action={
                <Link
                  to="/investigations"
                  className="text-[12px] font-medium text-[#2447D8] hover:underline whitespace-nowrap"
                >
                  Open queue
                </Link>
              }
            />
            <div className="mt-4 divide-y divide-[#ECECE7]">
              {data.recent_investigations.length === 0 ? (
                <p className="py-4 text-[13px] text-[#707070]">No investigations opened yet.</p>
              ) : (
                data.recent_investigations.map((inv) => (
                  <div key={inv.id} className="py-3">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono-data">
                      <span className="text-[#171717] font-semibold">{inv.case_number}</span>
                      <PriorityText priority={inv.priority} />
                    </div>
                    <p className="mt-1 text-[13px] text-[#171717] font-medium truncate">
                      {inv.title}
                    </p>
                    <p className="mt-1 text-[11px] text-[#707070] font-mono-data">
                      {inv.status} · {inv.assigned_to || 'Unassigned'} · {formatUtc(inv.updated_at)}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-[#FFFFFF] border border-[#DDDDD8] p-6">
            <SectionHeading
              title="Runtime Component Status"
              subtitle="Verified runtime adapter states"
            />
            <dl className="mt-4 divide-y divide-[#ECECE7] text-[12px]">
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-[#707070]">API Server</dt>
                <dd className="font-mono-data text-[#17845B] font-medium">
                  {health?.components.api.status || 'CHECKING'}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-[#707070]">Persistence</dt>
                <dd className="font-mono-data text-[#171717]">
                  {health?.components.database.status || 'CHECKING'}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-[#707070]">Velocity Cache</dt>
                <dd className="font-mono-data text-[#171717]">
                  {health?.components.redis.status || 'CHECKING'}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-[#707070]">Event Broker</dt>
                <dd className="font-mono-data text-[#171717]">
                  {health?.components.kafka.status || 'CHECKING'} (DLQ:{' '}
                  {health?.components.kafka.dlq_count ?? 0})
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </section>
    </div>
  );
}
