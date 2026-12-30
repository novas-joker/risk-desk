import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api-client.ts';
import { formatUtc, shortId } from '../../lib/format.ts';
import { ErrorBanner, inputClass, selectClass } from '../../components/ui/Primitives.tsx';

export function AuditLogsPage() {
  const [resourceType, setResourceType] = useState('');
  const [actor, setActor] = useState('');
  const [action, setAction] = useState('');

  const auditQuery = useQuery({
    queryKey: ['audit-logs', resourceType, actor, action],
    queryFn: () =>
      api.listAuditLogs({
        resource_type: resourceType || undefined,
        actor: actor || undefined,
        action: action || undefined,
      }),
  });

  if (auditQuery.isError) {
    return (
      <ErrorBanner
        message={(auditQuery.error as Error).message}
        onRetry={() => auditQuery.refetch()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-[#FFFFFF] border border-[#DDDDD8] p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <input
          value={action}
          onChange={(e) => setAction(e.target.value)}
          placeholder="Filter by action (e.g., RULE_UPDATED)…"
          className={inputClass}
        />
        <input
          value={actor}
          onChange={(e) => setActor(e.target.value)}
          placeholder="Filter by actor…"
          className={inputClass}
        />
        <select
          value={resourceType}
          onChange={(e) => setResourceType(e.target.value)}
          className={selectClass}
        >
          <option value="">All Resource Types</option>
          <option value="transaction">transaction</option>
          <option value="rule">rule</option>
          <option value="investigation">investigation</option>
          <option value="review_queue">review_queue</option>
          <option value="settings">settings</option>
          <option value="user">user</option>
        </select>
      </div>

      <div className="bg-[#FFFFFF] border border-[#DDDDD8] overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#DDDDD8] bg-[#FAFAF8] text-[10px] uppercase tracking-[0.08em] text-[#707070]">
              <th className="px-4 py-3 font-medium">Timestamp (UTC)</th>
              <th className="px-4 py-3 font-medium">Actor · Role</th>
              <th className="px-4 py-3 font-medium">Action</th>
              <th className="px-4 py-3 font-medium">Resource</th>
              <th className="px-4 py-3 font-medium">Previous Value</th>
              <th className="px-4 py-3 font-medium">New Value</th>
            </tr>
          </thead>
          <tbody>
            {auditQuery.data?.map((entry) => (
              <tr key={entry.id} className="border-b border-[#ECECE7] text-[12px] align-top">
                <td className="px-4 py-3 font-mono-data text-[11px] text-[#707070] whitespace-nowrap">
                  {formatUtc(entry.created_at)}
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  <div className="font-medium text-[#171717]">{entry.actor}</div>
                  <div className="font-mono-data text-[10px] text-[#707070]">
                    {entry.actor_role}
                  </div>
                </td>
                <td className="px-4 py-3 font-mono-data text-[11px] font-semibold text-[#171717] whitespace-nowrap">
                  {entry.action}
                </td>
                <td className="px-4 py-3 font-mono-data text-[11px] text-[#707070] whitespace-nowrap">
                  {entry.resource_type} · {shortId(entry.resource_id)}
                </td>
                <td className="px-4 py-3 font-mono-data text-[10px] text-[#707070] max-w-xs break-all">
                  {entry.previous_value ? JSON.stringify(entry.previous_value) : '—'}
                </td>
                <td className="px-4 py-3 font-mono-data text-[10px] text-[#171717] max-w-xs break-all">
                  {entry.new_value ? JSON.stringify(entry.new_value) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
