import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api-client.ts';
import { formatCurrency, formatUtc, shortId } from '../../lib/format.ts';
import {
  DecisionText,
  ErrorBanner,
  SectionHeading,
  inputClass,
  primaryBtnClass,
} from '../../components/ui/Primitives.tsx';

export function IpIntelligencePage() {
  const [lookupInput, setLookupInput] = useState('203.0.113.211');
  const ipsQuery = useQuery({ queryKey: ['ip-intelligence'], queryFn: api.listIpIntelligence });

  const lookupMutation = useMutation({
    mutationFn: (ip: string) => api.lookupIp(ip),
  });

  if (ipsQuery.isError) {
    return (
      <ErrorBanner message={(ipsQuery.error as Error).message} onRetry={() => ipsQuery.refetch()} />
    );
  }

  return (
    <div className="space-y-8">
      {/* IP lookup console */}
      <section className="bg-[#FFFFFF] border border-[#DDDDD8] p-6">
        <SectionHeading
          title="IP Reputation Lookup"
          subtitle="Queries local intelligence registry with graceful fallback when external IPinfo provider is unset"
        />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (lookupInput.trim()) lookupMutation.mutate(lookupInput.trim());
          }}
          className="mt-4 flex flex-wrap gap-3 max-w-xl"
        >
          <input
            value={lookupInput}
            onChange={(e) => setLookupInput(e.target.value)}
            placeholder="Enter IPv4 or IPv6 address…"
            className={`${inputClass} flex-1 font-mono-data`}
          />
          <button type="submit" disabled={lookupMutation.isPending} className={primaryBtnClass}>
            {lookupMutation.isPending ? 'Looking up…' : 'Lookup IP'}
          </button>
        </form>

        {lookupMutation.data && (
          <div className="mt-5 pt-5 border-t border-[#ECECE7]">
            {!lookupMutation.data.found || !lookupMutation.data.record ? (
              <p className="text-[13px] text-[#707070]">{lookupMutation.data.message}</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <dl className="grid grid-cols-2 gap-3 text-[12px]">
                  <div>
                    <dt className="text-[#707070]">Address</dt>
                    <dd className="font-mono-data font-semibold mt-0.5">
                      {lookupMutation.data.record.ip_address}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#707070]">Location</dt>
                    <dd className="font-mono-data mt-0.5">
                      {lookupMutation.data.record.city}, {lookupMutation.data.record.country_code}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#707070]">ASN / ISP</dt>
                    <dd className="mt-0.5">
                      {lookupMutation.data.record.asn || '—'} · {lookupMutation.data.record.isp || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#707070]">Reputation</dt>
                    <dd
                      className={`font-mono-data font-semibold mt-0.5 ${
                        lookupMutation.data.record.reputation_score < 45
                          ? 'text-[#D94343]'
                          : 'text-[#17845B]'
                      }`}
                    >
                      {lookupMutation.data.record.reputation_score}/100
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-[#707070]">Indicators</dt>
                    <dd className="font-mono-data mt-0.5 text-[11px]">
                      Proxy: {lookupMutation.data.record.is_proxy ? 'YES' : 'NO'} · VPN:{' '}
                      {lookupMutation.data.record.is_vpn ? 'YES' : 'NO'} · Malicious:{' '}
                      {lookupMutation.data.record.is_malicious ? 'YES' : 'NO'}
                    </dd>
                  </div>
                </dl>
                <div>
                  <p className="text-[11px] uppercase tracking-[0.06em] text-[#707070] mb-2">
                    Associated Transactions ({lookupMutation.data.transactions.length})
                  </p>
                  <div className="divide-y divide-[#ECECE7] text-[12px]">
                    {lookupMutation.data.transactions.map((tx) => (
                      <div key={tx.id} className="py-2 flex items-center justify-between gap-2">
                        <Link
                          to={`/transactions/${tx.id}`}
                          className="font-mono-data text-[#2447D8] hover:underline"
                        >
                          {tx.external_reference || shortId(tx.id)}
                        </Link>
                        <span className="font-mono-data">
                          {formatCurrency(tx.amount, tx.currency)}
                        </span>
                        <DecisionText decision={tx.decision} />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Registry Table */}
      <div className="bg-[#FFFFFF] border border-[#DDDDD8] overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#DDDDD8] bg-[#FAFAF8] text-[10px] uppercase tracking-[0.08em] text-[#707070]">
              <th className="px-4 py-3 font-medium">IP Address</th>
              <th className="px-4 py-3 font-medium">Geolocation</th>
              <th className="px-4 py-3 font-medium">ASN / ISP</th>
              <th className="px-4 py-3 font-medium">Proxy / VPN / Malicious</th>
              <th className="px-4 py-3 font-medium text-right">Reputation</th>
              <th className="px-4 py-3 font-medium text-right">Tx Count</th>
              <th className="px-4 py-3 font-medium">Source</th>
              <th className="px-4 py-3 font-medium">Last Seen (UTC)</th>
            </tr>
          </thead>
          <tbody>
            {ipsQuery.data?.map((ip) => (
              <tr key={ip.id} className="border-b border-[#ECECE7] text-[12px]">
                <td className="px-4 py-3 font-mono-data font-medium text-[#171717]">
                  <button
                    type="button"
                    onClick={() => {
                      setLookupInput(ip.ip_address);
                      lookupMutation.mutate(ip.ip_address);
                    }}
                    className="text-[#2447D8] hover:underline"
                  >
                    {ip.ip_address}
                  </button>
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  {ip.city}, {ip.country_code}
                </td>
                <td className="px-4 py-3 text-[#707070]">
                  {ip.asn || '—'} · {ip.isp || '—'}
                </td>
                <td className="px-4 py-3 font-mono-data text-[11px]">
                  <span
                    className={
                      ip.is_malicious || ip.is_proxy || ip.is_vpn
                        ? 'text-[#D94343] font-semibold'
                        : 'text-[#17845B]'
                    }
                  >
                    {[ip.is_proxy && 'PROXY', ip.is_vpn && 'VPN', ip.is_malicious && 'MALICIOUS']
                      .filter(Boolean)
                      .join(' · ') || 'CLEAN'}
                  </span>
                </td>
                <td className="px-4 py-3 text-right font-mono-data font-semibold">
                  {ip.reputation_score}/100
                </td>
                <td className="px-4 py-3 text-right font-mono-data">{ip.transaction_count}</td>
                <td className="px-4 py-3 font-mono-data text-[10px] text-[#707070]">
                  {ip.provider_source}
                </td>
                <td className="px-4 py-3 font-mono-data text-[#707070] whitespace-nowrap">
                  {formatUtc(ip.last_seen_at)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
