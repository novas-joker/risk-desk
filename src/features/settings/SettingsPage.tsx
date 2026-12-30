import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api-client.ts';
import { formatUtc } from '../../lib/format.ts';
import {
  ErrorBanner,
  FieldLabel,
  SectionHeading,
  inputClass,
  primaryBtnClass,
  selectClass,
} from '../../components/ui/Primitives.tsx';
import { USER_ROLES, type UpdateSettingsInput, type UserRole } from '../../shared/schemas/risk-desk.ts';

export function SettingsPage() {
  const queryClient = useQueryClient();
  const settingsQuery = useQuery({ queryKey: ['settings'], queryFn: api.getSettings });
  const usersQuery = useQuery({ queryKey: ['users'], queryFn: api.listUsers });
  const eventsQuery = useQuery({ queryKey: ['events-status'], queryFn: api.getEventsStatus });

  const [form, setForm] = useState<UpdateSettingsInput | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('RISK_ANALYST');

  useEffect(() => {
    if (settingsQuery.data && !form) {
      const { updated_by: _b, updated_at: _a, ...rest } = settingsQuery.data;
      setForm(rest);
    }
  }, [settingsQuery.data, form]);

  const saveMutation = useMutation({
    mutationFn: () => api.updateSettings(form!),
    onSuccess: () => {
      setSavedMsg('Policy thresholds saved and applied to future risk assessments.');
      setErrorMsg(null);
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
    },
    onError: (err) => setErrorMsg((err as Error).message),
  });

  const createUserMutation = useMutation({
    mutationFn: () =>
      api.createUser({
        full_name: newUserName,
        email: newUserEmail,
        role: newUserRole,
        department: 'Risk Operations',
      }),
    onSuccess: () => {
      setNewUserName('');
      setNewUserEmail('');
      queryClient.invalidateQueries({ queryKey: ['users'] });
      queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
    },
    onError: (err) => setErrorMsg((err as Error).message),
  });

  const updateUserRoleMutation = useMutation({
    mutationFn: ({ id, role }: { id: string; role: UserRole }) => api.updateUser(id, { role }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
    },
  });

  if (settingsQuery.isError) {
    return (
      <ErrorBanner
        message={(settingsQuery.error as Error).message}
        onRetry={() => settingsQuery.refetch()}
      />
    );
  }

  return (
    <div className="space-y-8">
      {errorMsg && <ErrorBanner message={errorMsg} />}
      {savedMsg && (
        <div className="bg-[#F5FBF8] border border-[#17845B] px-4 py-3 text-[13px] text-[#17845B]">
          {savedMsg}
        </div>
      )}

      {/* Risk Thresholds */}
      {form && (
        <section className="bg-[#FFFFFF] border border-[#DDDDD8] p-6">
          <SectionHeading
            title="Risk Thresholds & Review Policy"
            subtitle={`Last updated by ${settingsQuery.data?.updated_by} at ${formatUtc(settingsQuery.data?.updated_at)}`}
          />
          <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            <div>
              <FieldLabel>ALLOW Max Score (0–N)</FieldLabel>
              <input
                type="number"
                value={form.low_threshold_max}
                onChange={(e) => setForm({ ...form, low_threshold_max: Number(e.target.value) })}
                className={`${inputClass} font-mono-data`}
              />
            </div>
            <div>
              <FieldLabel>REVIEW Max Score (Block above)</FieldLabel>
              <input
                type="number"
                value={form.medium_threshold_max}
                onChange={(e) => setForm({ ...form, medium_threshold_max: Number(e.target.value) })}
                className={`${inputClass} font-mono-data`}
              />
            </div>
            <div>
              <FieldLabel>Velocity 10m Threshold</FieldLabel>
              <input
                type="number"
                value={form.velocity_10m_threshold}
                onChange={(e) =>
                  setForm({ ...form, velocity_10m_threshold: Number(e.target.value) })
                }
                className={`${inputClass} font-mono-data`}
              />
            </div>
            <div>
              <FieldLabel>Amount Anomaly Multiplier</FieldLabel>
              <input
                type="number"
                step="0.5"
                value={form.amount_anomaly_multiplier}
                onChange={(e) =>
                  setForm({ ...form, amount_anomaly_multiplier: Number(e.target.value) })
                }
                className={`${inputClass} font-mono-data`}
              />
            </div>
            <div>
              <FieldLabel>Single Transaction Limit (USD)</FieldLabel>
              <input
                type="number"
                value={form.single_transaction_limit}
                onChange={(e) =>
                  setForm({ ...form, single_transaction_limit: Number(e.target.value) })
                }
                className={`${inputClass} font-mono-data`}
              />
            </div>
            <div>
              <FieldLabel>Review SLA (Hours)</FieldLabel>
              <input
                type="number"
                value={form.review_sla_hours}
                onChange={(e) => setForm({ ...form, review_sla_hours: Number(e.target.value) })}
                className={`${inputClass} font-mono-data`}
              />
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-[#ECECE7] flex flex-wrap gap-6 text-[13px]">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.block_requires_policy_approval}
                onChange={(e) =>
                  setForm({ ...form, block_requires_policy_approval: e.target.checked })
                }
              />
              Require policy approval before auto-blocking
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.notify_on_block}
                onChange={(e) => setForm({ ...form, notify_on_block: e.target.checked })}
              />
              Notify on BLOCK
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.notify_on_escalation}
                onChange={(e) => setForm({ ...form, notify_on_escalation: e.target.checked })}
              />
              Notify on Escalation
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.notify_on_sla_breach}
                onChange={(e) => setForm({ ...form, notify_on_sla_breach: e.target.checked })}
              />
              Notify on SLA Breach
            </label>
          </div>

          <div className="mt-6 flex justify-end">
            <button
              type="button"
              disabled={saveMutation.isPending}
              onClick={() => saveMutation.mutate()}
              className={primaryBtnClass}
            >
              {saveMutation.isPending ? 'Saving…' : 'Save Policy Configuration'}
            </button>
          </div>
        </section>
      )}

      {/* User & RBAC Management */}
      <section className="bg-[#FFFFFF] border border-[#DDDDD8] p-6">
        <SectionHeading
          title="Users & Role-Based Access Control"
          subtitle="Manage platform operators across ADMIN, RISK_MANAGER, RISK_ANALYST, AUDITOR, and VIEWER roles"
        />

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#DDDDD8] text-[10px] uppercase tracking-[0.08em] text-[#707070]">
                <th className="py-2.5 pr-4 font-medium">Name</th>
                <th className="py-2.5 pr-4 font-medium">Email</th>
                <th className="py-2.5 pr-4 font-medium">Department</th>
                <th className="py-2.5 pr-4 font-medium">Role</th>
                <th className="py-2.5 font-medium">Last Login (UTC)</th>
              </tr>
            </thead>
            <tbody>
              {usersQuery.data?.map((u) => (
                <tr key={u.id} className="border-b border-[#ECECE7] text-[13px]">
                  <td className="py-3 pr-4 font-medium">{u.full_name}</td>
                  <td className="py-3 pr-4 font-mono-data text-[12px] text-[#707070]">{u.email}</td>
                  <td className="py-3 pr-4 text-[#707070]">{u.department}</td>
                  <td className="py-3 pr-4 min-w-[160px]">
                    <select
                      value={u.role}
                      onChange={(e) =>
                        updateUserRoleMutation.mutate({ id: u.id, role: e.target.value as UserRole })
                      }
                      className={selectClass}
                    >
                      {USER_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-3 font-mono-data text-[11px] text-[#707070]">
                    {formatUtc(u.last_login_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-6 pt-5 border-t border-[#ECECE7] grid grid-cols-1 sm:grid-cols-4 gap-3">
          <input
            value={newUserName}
            onChange={(e) => setNewUserName(e.target.value)}
            placeholder="Full name"
            className={inputClass}
          />
          <input
            value={newUserEmail}
            onChange={(e) => setNewUserEmail(e.target.value)}
            placeholder="operator@riskdesk.internal"
            className={inputClass}
          />
          <select
            value={newUserRole}
            onChange={(e) => setNewUserRole(e.target.value as UserRole)}
            className={selectClass}
          >
            {USER_ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!newUserName.trim() || !newUserEmail.trim()}
            onClick={() => createUserMutation.mutate()}
            className={primaryBtnClass}
          >
            Add Operator
          </button>
        </div>
      </section>

      {/* Event Topics */}
      <section className="bg-[#FFFFFF] border border-[#DDDDD8] p-6">
        <SectionHeading
          title="Event Broker Topics"
          subtitle="Live in-process event bus counters mirroring Kafka topic architecture"
        />
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#DDDDD8] text-[10px] uppercase tracking-[0.08em] text-[#707070]">
                <th className="py-2 pr-4 font-medium">Topic</th>
                <th className="py-2 pr-4 font-medium text-right">Published</th>
                <th className="py-2 pr-4 font-medium text-right">Delivered</th>
                <th className="py-2 pr-4 font-medium text-right">DLQ</th>
                <th className="py-2 pr-4 font-medium text-right">Lag</th>
                <th className="py-2 font-medium">Last Event (UTC)</th>
              </tr>
            </thead>
            <tbody>
              {eventsQuery.data?.topics.map((t) => (
                <tr key={t.topic} className="border-b border-[#ECECE7] font-mono-data text-[12px]">
                  <td className="py-2 pr-4 text-[#171717]">{t.topic}</td>
                  <td className="py-2 pr-4 text-right">{t.published_count}</td>
                  <td className="py-2 pr-4 text-right text-[#17845B]">{t.delivered_count}</td>
                  <td className="py-2 pr-4 text-right text-[#D94343]">{t.dlq_count}</td>
                  <td className="py-2 pr-4 text-right">{t.consumer_lag}</td>
                  <td className="py-2 text-[#707070]">{formatUtc(t.last_event_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
