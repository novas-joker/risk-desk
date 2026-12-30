import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api-client.ts';
import { formatUtc } from '../../lib/format.ts';
import { ErrorBanner, RiskScoreBar } from '../../components/ui/Primitives.tsx';

export function DevicesPage() {
  const devicesQuery = useQuery({ queryKey: ['devices'], queryFn: api.listDevices });

  if (devicesQuery.isError) {
    return (
      <ErrorBanner
        message={(devicesQuery.error as Error).message}
        onRetry={() => devicesQuery.refetch()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <p className="text-[13px] text-[#707070]">
        Device fingerprint intelligence. Repeat-device signals are combined with behavioral evidence and never treated as standalone proof of fraud.
      </p>

      <div className="bg-[#FFFFFF] border border-[#DDDDD8] overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#DDDDD8] bg-[#FAFAF8] text-[10px] uppercase tracking-[0.08em] text-[#707070]">
              <th className="px-4 py-3 font-medium">Fingerprint Hash</th>
              <th className="px-4 py-3 font-medium">Type · Platform</th>
              <th className="px-4 py-3 font-medium">Linked Accounts</th>
              <th className="px-4 py-3 font-medium text-right">Transactions</th>
              <th className="px-4 py-3 font-medium">Avg Risk</th>
              <th className="px-4 py-3 font-medium text-right">Reputation</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Last Seen (UTC)</th>
            </tr>
          </thead>
          <tbody>
            {devicesQuery.isLoading ? (
              <tr>
                <td colSpan={8} className="p-8 text-center text-[13px] text-[#707070]">
                  Loading device registry…
                </td>
              </tr>
            ) : (
              devicesQuery.data?.map((d) => (
                <tr key={d.id} className="border-b border-[#ECECE7] text-[13px]">
                  <td className="px-4 py-3 font-mono-data text-[12px] text-[#171717]">
                    {d.fingerprint_hash}
                  </td>
                  <td className="px-4 py-3 text-[12px] text-[#707070] whitespace-nowrap">
                    {d.device_type} · {d.operating_system} · {d.browser}
                  </td>
                  <td className="px-4 py-3 text-[12px]">
                    <span className="font-mono-data font-medium">{d.linked_accounts_count}</span>
                    <span className="text-[#707070] ml-2">
                      {d.linked_customers.map((c) => c.external_id).join(', ')}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right font-mono-data">{d.transaction_count}</td>
                  <td className="px-4 py-3">
                    <RiskScoreBar score={d.avg_risk_score} />
                  </td>
                  <td className="px-4 py-3 text-right font-mono-data font-semibold">
                    {d.reputation_score}/100
                  </td>
                  <td className="px-4 py-3 font-mono-data text-[11px] font-semibold">
                    <span className={d.is_suspicious ? 'text-[#D94343]' : 'text-[#17845B]'}>
                      {d.is_suspicious ? 'SHARED / SUSPICIOUS' : 'NOMINAL'}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono-data text-[11px] text-[#707070] whitespace-nowrap">
                    {formatUtc(d.last_seen_at)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
