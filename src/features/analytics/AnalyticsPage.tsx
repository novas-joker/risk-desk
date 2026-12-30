import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../../lib/api-client.ts';
import { formatCompactUsd } from '../../lib/format.ts';
import { ErrorBanner, SectionHeading } from '../../components/ui/Primitives.tsx';

function formatPct(val: number | null): string {
  return val === null ? 'N/A' : `${val.toFixed(1)}%`;
}

export function AnalyticsPage() {
  const analyticsQuery = useQuery({
    queryKey: ['analytics'],
    queryFn: api.getFraudAnalytics,
  });

  if (analyticsQuery.isError) {
    return (
      <ErrorBanner
        message={(analyticsQuery.error as Error).message}
        onRetry={() => analyticsQuery.refetch()}
      />
    );
  }
  if (analyticsQuery.isLoading || !analyticsQuery.data) {
    return <div className="h-96 bg-[#FFFFFF] border border-[#DDDDD8] animate-pulse" />;
  }

  const d = analyticsQuery.data;
  const kpis = [
    { label: 'Precision (Confirmed)', value: formatPct(d.precision_pct) },
    { label: 'Recall (Confirmed)', value: formatPct(d.recall_pct) },
    { label: 'F1 Score', value: formatPct(d.f1_score_pct) },
    { label: 'False-Positive Rate', value: formatPct(d.false_positive_rate_pct) },
    { label: 'Approval Rate', value: `${d.overview.approval_rate.toFixed(1)}%` },
    { label: 'Confirmed Fraud Loss', value: formatCompactUsd(d.confirmed_fraud_exposure_usd) },
  ];

  return (
    <div className="space-y-8">
      <div className="bg-[#FFFFFF] border border-[#DDDDD8] px-5 py-3 text-[12px] text-[#707070]">
        Classification metrics are computed strictly from{' '}
        <span className="font-mono-data font-semibold text-[#171717]">
          {d.labeled_sample_count}
        </span>{' '}
        analyst-confirmed outcome label(s) in the Review Queue. Submit additional labeled reviews to expand sample size.
      </div>

      <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-px bg-[#DDDDD8] border border-[#DDDDD8]">
        {kpis.map((k) => (
          <div key={k.label} className="bg-[#FFFFFF] p-6">
            <p className="text-[10px] uppercase tracking-[0.08em] text-[#707070]">{k.label}</p>
            <p className="mt-3 text-[26px] font-semibold font-mono-data text-[#171717]">
              {k.value}
            </p>
          </div>
        ))}
      </section>

      <section className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-[#FFFFFF] border border-[#DDDDD8] p-6">
          <SectionHeading
            title="Rule Effectiveness (Hit Count)"
            subtitle="Observed trigger counts across all evaluated transactions"
          />
          <div className="h-[280px] mt-6">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={d.rule_effectiveness} layout="vertical" margin={{ left: 24 }}>
                <CartesianGrid stroke="#EAEAE5" horizontal={false} />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#707070', fontFamily: 'IBM Plex Mono' }}
                />
                <YAxis
                  dataKey="name"
                  type="category"
                  width={185}
                  tick={{ fontSize: 11, fill: '#171717' }}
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
                <Bar dataKey="trigger_count" name="Hits" fill="#2447D8" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-[#FFFFFF] border border-[#DDDDD8] p-6">
          <SectionHeading title="Confirmed Confusion Matrix" />
          <div className="mt-6 grid grid-cols-2 gap-px bg-[#DDDDD8] border border-[#DDDDD8] font-mono-data">
            <div className="bg-[#F5FBF8] p-5">
              <p className="text-[10px] uppercase text-[#707070]">True Positive</p>
              <p className="text-[28px] font-semibold text-[#17845B] mt-2">{d.confusion_matrix.tp}</p>
            </div>
            <div className="bg-[#FFF8F8] p-5">
              <p className="text-[10px] uppercase text-[#707070]">False Positive</p>
              <p className="text-[28px] font-semibold text-[#D94343] mt-2">{d.confusion_matrix.fp}</p>
            </div>
            <div className="bg-[#FFF8F8] p-5">
              <p className="text-[10px] uppercase text-[#707070]">False Negative</p>
              <p className="text-[28px] font-semibold text-[#D99A24] mt-2">{d.confusion_matrix.fn}</p>
            </div>
            <div className="bg-[#F5FBF8] p-5">
              <p className="text-[10px] uppercase text-[#707070]">True Negative</p>
              <p className="text-[28px] font-semibold text-[#17845B] mt-2">{d.confusion_matrix.tn}</p>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-[#FFFFFF] border border-[#DDDDD8] p-6">
        <SectionHeading title="Analyst Review Performance" />
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#DDDDD8] text-[10px] uppercase tracking-[0.08em] text-[#707070]">
                <th className="py-2.5 pr-4 font-medium">Analyst</th>
                <th className="py-2.5 pr-4 font-medium text-right">Total Reviews</th>
                <th className="py-2.5 pr-4 font-medium text-right">Approved</th>
                <th className="py-2.5 pr-4 font-medium text-right">Rejected</th>
                <th className="py-2.5 font-medium text-right">Verification Requested</th>
              </tr>
            </thead>
            <tbody>
              {d.analyst_performance.map((row) => (
                <tr key={row.analyst} className="border-b border-[#ECECE7] text-[13px]">
                  <td className="py-3 pr-4 font-medium">{row.analyst}</td>
                  <td className="py-3 pr-4 text-right font-mono-data">{row.total_reviews}</td>
                  <td className="py-3 pr-4 text-right font-mono-data text-[#17845B]">{row.approved}</td>
                  <td className="py-3 pr-4 text-right font-mono-data text-[#D94343]">{row.rejected}</td>
                  <td className="py-3 text-right font-mono-data text-[#D99A24]">
                    {row.verification_requested}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
