import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api-client.ts';
import { formatCompactUsd, formatCurrency, formatUtc, shortId } from '../../lib/format.ts';
import {
  DecisionText,
  ErrorBanner,
  RiskLevelText,
  RiskScoreBar,
  SectionHeading,
  SlideDrawer,
} from '../../components/ui/Primitives.tsx';

export function CustomersPage() {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const customersQuery = useQuery({ queryKey: ['customers'], queryFn: api.listCustomers });
  const detailQuery = useQuery({
    queryKey: ['customer', selectedId],
    queryFn: () => api.getCustomerDetail(selectedId!),
    enabled: Boolean(selectedId),
  });

  if (customersQuery.isError) {
    return (
      <ErrorBanner
        message={(customersQuery.error as Error).message}
        onRetry={() => customersQuery.refetch()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <p className="text-[13px] text-[#707070]">
        Customer risk profiles aggregated from monitored transactions, linked devices, and IP history.
      </p>

      <div className="bg-[#FFFFFF] border border-[#DDDDD8] overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#DDDDD8] bg-[#FAFAF8] text-[10px] uppercase tracking-[0.08em] text-[#707070]">
              <th className="px-4 py-3 font-medium">Customer</th>
              <th className="px-4 py-3 font-medium">Tier · Country</th>
              <th className="px-4 py-3 font-medium text-right">Tx Count</th>
              <th className="px-4 py-3 font-medium text-right">Volume (USD eq.)</th>
              <th className="px-4 py-3 font-medium">Avg / Max Score</th>
              <th className="px-4 py-3 font-medium">Classification</th>
              <th className="px-4 py-3 font-medium text-right">Devices · IPs</th>
              <th className="px-4 py-3 font-medium">Last Seen (UTC)</th>
            </tr>
          </thead>
          <tbody>
            {customersQuery.isLoading ? (
              <tr>
                <td colSpan={8} className="p-8 text-center text-[13px] text-[#707070]">
                  Loading customers…
                </td>
              </tr>
            ) : (
              customersQuery.data?.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => setSelectedId(c.id)}
                  className="border-b border-[#ECECE7] hover:bg-[#F7F7F4] cursor-pointer text-[13px]"
                >
                  <td className="px-4 py-3">
                    <div className="font-medium text-[#171717]">{c.full_name}</div>
                    <div className="font-mono-data text-[10px] text-[#707070]">
                      {c.external_id} · {c.email}
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono-data text-[11px] text-[#707070]">
                    {c.account_tier} · {c.country_code}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-data">{c.transaction_count}</td>
                  <td className="px-4 py-3 text-right font-mono-data">
                    {formatCompactUsd(c.total_volume_usd)}
                  </td>
                  <td className="px-4 py-3">
                    <RiskScoreBar score={c.max_risk_score} />
                    <div className="text-[10px] font-mono-data text-[#707070]">
                      avg {c.avg_risk_score} · {c.suspicious_count} flagged
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <RiskLevelText level={c.risk_classification} />
                  </td>
                  <td className="px-4 py-3 text-right font-mono-data text-[12px]">
                    {c.linked_device_count} · {c.linked_ip_count}
                  </td>
                  <td className="px-4 py-3 font-mono-data text-[11px] text-[#707070] whitespace-nowrap">
                    {formatUtc(c.last_seen_at)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <SlideDrawer
        open={Boolean(selectedId)}
        title={detailQuery.data?.customer.full_name || 'Customer Profile'}
        subtitle={detailQuery.data?.customer.external_id}
        onClose={() => setSelectedId(null)}
      >
        {detailQuery.isLoading || !detailQuery.data ? (
          <div className="h-40 bg-[#F7F7F4] animate-pulse" />
        ) : (
          <div className="space-y-8">
            <div className="grid grid-cols-2 gap-4 text-[12px] pb-4 border-b border-[#DDDDD8]">
              <div>
                <p className="text-[#707070]">Email</p>
                <p className="font-medium mt-0.5">{detailQuery.data.customer.email}</p>
              </div>
              <div>
                <p className="text-[#707070]">Tier / Country</p>
                <p className="font-mono-data mt-0.5">
                  {detailQuery.data.customer.account_tier} · {detailQuery.data.customer.country_code}
                </p>
              </div>
            </div>

            <div>
              <SectionHeading title="Linked Devices" />
              <div className="mt-3 divide-y divide-[#ECECE7] text-[12px]">
                {detailQuery.data.devices.map((d) => (
                  <div key={d.id} className="py-2.5 flex justify-between gap-4">
                    <div>
                      <p className="font-mono-data font-medium">{d.fingerprint_hash}</p>
                      <p className="text-[#707070]">
                        {d.device_type} · {d.operating_system} · {d.browser}
                      </p>
                    </div>
                    <span
                      className={`font-mono-data font-semibold ${
                        d.is_suspicious ? 'text-[#D94343]' : 'text-[#17845B]'
                      }`}
                    >
                      {d.reputation_score}/100
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <SectionHeading title="Linked IP Addresses" />
              <div className="mt-3 divide-y divide-[#ECECE7] text-[12px]">
                {detailQuery.data.ip_addresses.map((ip) => (
                  <div key={ip.id} className="py-2.5 flex justify-between gap-4">
                    <div>
                      <p className="font-mono-data font-medium">{ip.ip_address}</p>
                      <p className="text-[#707070]">
                        {ip.city}, {ip.country_code}
                      </p>
                    </div>
                    <span className="font-mono-data text-[#707070]">
                      {[ip.is_proxy && 'PROXY', ip.is_vpn && 'VPN', ip.is_malicious && 'MALICIOUS']
                        .filter(Boolean)
                        .join(' · ') || 'CLEAN'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <SectionHeading title="Transaction History" />
              <div className="mt-3 divide-y divide-[#ECECE7] text-[12px]">
                {detailQuery.data.transactions.map((tx) => (
                  <div key={tx.id} className="py-2.5 flex items-center justify-between gap-4">
                    <div>
                      <Link
                        to={`/transactions/${tx.id}`}
                        className="font-mono-data text-[#2447D8] hover:underline"
                      >
                        {tx.external_reference || shortId(tx.id)}
                      </Link>
                      <p className="text-[#707070]">{tx.merchant_name}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono-data">{formatCurrency(tx.amount, tx.currency)}</p>
                      <DecisionText decision={tx.decision} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </SlideDrawer>
    </div>
  );
}
