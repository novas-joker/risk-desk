import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type RuleItem } from '../../lib/api-client.ts';
import { formatUtc } from '../../lib/format.ts';
import {
  ErrorBanner,
  FieldLabel,
  SectionHeading,
  SlideDrawer,
  dangerBtnClass,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
  selectClass,
} from '../../components/ui/Primitives.tsx';
import {
  RULE_FIELDS,
  RULE_OPERATORS,
  type RuleField,
  type RuleOperator,
} from '../../shared/schemas/risk-desk.ts';

export function RulesPage() {
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedRule, setSelectedRule] = useState<RuleItem | null>(null);
  const [testResult, setTestResult] = useState<{
    matched: boolean;
    risk_contribution: number;
    reason: string;
  } | null>(null);
  const [testAmountRatio, setTestAmountRatio] = useState('6.2');
  const [testTxCount10m, setTestTxCount10m] = useState('5');
  const [testDeviceNew, setTestDeviceNew] = useState(true);
  const [testLocationDev, setTestLocationDev] = useState(false);
  const [testIpRisk, setTestIpRisk] = useState(true);

  // Create rule form state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<RuleItem['category']>('AMOUNT');
  const [priority, setPriority] = useState(80);
  const [contribution, setContribution] = useState(15);
  const [field, setField] = useState<RuleField>('amount');
  const [operator, setOperator] = useState<RuleOperator>('GT');
  const [valueStr, setValueStr] = useState('5000');
  const [formError, setFormError] = useState<string | null>(null);

  const rulesQuery = useQuery({
    queryKey: ['rules'],
    queryFn: () => api.listRules(false),
  });

  const historyQuery = useQuery({
    queryKey: ['rule-history', selectedRule?.id],
    queryFn: () => api.getRuleHistory(selectedRule!.id),
    enabled: Boolean(selectedRule),
  });

  const toggleMutation = useMutation({
    mutationFn: (rule: RuleItem) =>
      api.updateRule(rule.id, {
        enabled: !rule.enabled,
        change_reason: !rule.enabled ? 'Rule enabled via console' : 'Rule disabled via console',
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['rules'] });
      queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
    },
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => api.archiveRule(id),
    onSuccess: () => {
      setSelectedRule(null);
      queryClient.invalidateQueries({ queryKey: ['rules'] });
      queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
    },
  });

  const createMutation = useMutation({
    mutationFn: () => {
      let parsedValue: string | number | boolean = valueStr;
      if (valueStr === 'true') parsedValue = true;
      else if (valueStr === 'false') parsedValue = false;
      else if (valueStr.trim() !== '' && !Number.isNaN(Number(valueStr))) parsedValue = Number(valueStr);

      return api.createRule({
        name,
        description,
        category,
        priority: Number(priority),
        risk_contribution: Number(contribution),
        enabled: true,
        condition_group: {
          logic: 'AND',
          conditions: [{ field, operator, value: parsedValue }],
        },
      });
    },
    onSuccess: () => {
      setCreateOpen(false);
      setName('');
      setDescription('');
      setFormError(null);
      queryClient.invalidateQueries({ queryKey: ['rules'] });
      queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
    },
    onError: (err) => setFormError((err as Error).message),
  });

  const testMutation = useMutation({
    mutationFn: (ruleId: string) =>
      api.testRule(ruleId, {
        features: {
          amount_ratio_to_avg: Number(testAmountRatio),
          transaction_count_10m: Number(testTxCount10m),
          device_is_new: testDeviceNew,
          location_deviation_detected: testLocationDev,
          ip_risk_flag: testIpRisk,
        },
      }),
    onSuccess: (res) => setTestResult(res),
  });

  if (rulesQuery.isError) {
    return (
      <ErrorBanner
        message={(rulesQuery.error as Error).message}
        onRetry={() => rulesQuery.refetch()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-[13px] text-[#707070]">
          Composable Specification-pattern rules with versioned history, live testing, and audit tracking.
        </p>
        <button type="button" onClick={() => setCreateOpen(true)} className={primaryBtnClass}>
          Create Rule
        </button>
      </div>

      <div className="bg-[#FFFFFF] border border-[#DDDDD8] overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#DDDDD8] bg-[#FAFAF8] text-[10px] uppercase tracking-[0.08em] text-[#707070]">
              <th className="px-4 py-3 font-medium">Priority</th>
              <th className="px-4 py-3 font-medium">Rule & Expression</th>
              <th className="px-4 py-3 font-medium">Category</th>
              <th className="px-4 py-3 font-medium text-right">Contribution</th>
              <th className="px-4 py-3 font-medium text-right">Hit Rate</th>
              <th className="px-4 py-3 font-medium">Version</th>
              <th className="px-4 py-3 font-medium">State</th>
              <th className="px-4 py-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rulesQuery.data?.map((rule) => (
              <tr key={rule.id} className="border-b border-[#ECECE7] text-[13px]">
                <td className="px-4 py-3 font-mono-data text-[#707070]">{rule.priority}</td>
                <td className="px-4 py-3">
                  <p className="font-medium text-[#171717]">{rule.name}</p>
                  <p className="font-mono-data text-[11px] text-[#707070] mt-0.5">
                    {rule.condition_group.conditions
                      .map((c) => `${c.field} ${c.operator} ${String(c.value)}`)
                      .join(` ${rule.condition_group.logic} `)}
                  </p>
                </td>
                <td className="px-4 py-3 font-mono-data text-[11px] text-[#707070]">
                  {rule.category}
                </td>
                <td className="px-4 py-3 text-right font-mono-data font-semibold text-[#171717]">
                  +{rule.risk_contribution}
                </td>
                <td className="px-4 py-3 text-right font-mono-data text-[12px]">
                  {rule.hit_rate.toFixed(1)}%
                  <div className="text-[10px] text-[#707070]">
                    {rule.trigger_count}/{rule.execution_count}
                  </div>
                </td>
                <td className="px-4 py-3 font-mono-data text-[11px] text-[#707070]">
                  v{rule.version}
                </td>
                <td className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleMutation.mutate(rule)}
                    className={`font-mono-data text-[11px] font-semibold uppercase tracking-[0.06em] ${
                      rule.enabled ? 'text-[#17845B]' : 'text-[#707070]'
                    } hover:underline`}
                  >
                    {rule.enabled ? 'ENABLED' : 'DISABLED'}
                  </button>
                </td>
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRule(rule);
                      setTestResult(null);
                    }}
                    className={secondaryBtnClass}
                  >
                    Test / History
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Rule Detail / Tester Drawer */}
      <SlideDrawer
        open={Boolean(selectedRule)}
        title={selectedRule?.name || 'Rule'}
        subtitle={selectedRule ? `Version ${selectedRule.version} · ${selectedRule.category}` : ''}
        onClose={() => setSelectedRule(null)}
      >
        {selectedRule && (
          <div className="space-y-8">
            <div>
              <p className="text-[13px] text-[#171717]">{selectedRule.description}</p>
              <div className="mt-4 flex justify-between items-center pt-4 border-t border-[#ECECE7]">
                <span className="font-mono-data text-[11px] text-[#707070]">
                  Risk contribution: +{selectedRule.risk_contribution}
                </span>
                <button
                  type="button"
                  onClick={() => archiveMutation.mutate(selectedRule.id)}
                  className={dangerBtnClass}
                >
                  Archive Rule
                </button>
              </div>
            </div>

            <div className="border-t border-[#DDDDD8] pt-6">
              <SectionHeading
                title="Live Rule Tester"
                subtitle="Evaluate this rule against a synthetic feature vector without altering stored records"
              />
              <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <FieldLabel>Amount Ratio</FieldLabel>
                  <input
                    type="number"
                    step="0.1"
                    value={testAmountRatio}
                    onChange={(e) => setTestAmountRatio(e.target.value)}
                    className={`${inputClass} font-mono-data`}
                  />
                </div>
                <div>
                  <FieldLabel>Tx Count (10m)</FieldLabel>
                  <input
                    type="number"
                    value={testTxCount10m}
                    onChange={(e) => setTestTxCount10m(e.target.value)}
                    className={`${inputClass} font-mono-data`}
                  />
                </div>
                <div className="flex flex-col justify-end gap-1.5 text-[12px]">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={testDeviceNew}
                      onChange={(e) => setTestDeviceNew(e.target.checked)}
                    />
                    device_is_new
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={testLocationDev}
                      onChange={(e) => setTestLocationDev(e.target.checked)}
                    />
                    location_deviation
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={testIpRisk}
                      onChange={(e) => setTestIpRisk(e.target.checked)}
                    />
                    ip_risk_flag
                  </label>
                </div>
              </div>
              <button
                type="button"
                onClick={() => testMutation.mutate(selectedRule.id)}
                className={`${primaryBtnClass} mt-4`}
              >
                Run Rule Evaluation
              </button>

              {testResult && (
                <div
                  className={`mt-4 p-4 border ${
                    testResult.matched ? 'border-[#D94343] bg-[#FFF8F8]' : 'border-[#17845B] bg-[#F5FBF8]'
                  }`}
                >
                  <p
                    className={`font-mono-data text-[11px] font-semibold uppercase ${
                      testResult.matched ? 'text-[#D94343]' : 'text-[#17845B]'
                    }`}
                  >
                    {testResult.matched
                      ? `MATCHED (+${testResult.risk_contribution})`
                      : 'NOT MATCHED (+0)'}
                  </p>
                  <p className="mt-1 font-mono-data text-[11px] text-[#171717]">
                    {testResult.reason}
                  </p>
                </div>
              )}
            </div>

            <div className="border-t border-[#DDDDD8] pt-6">
              <SectionHeading title="Version History" />
              <div className="mt-3 divide-y divide-[#ECECE7] text-[12px]">
                {historyQuery.data?.versions.map((v) => (
                  <div key={v.id} className="py-2.5 flex justify-between gap-4">
                    <div>
                      <p className="font-mono-data font-medium">
                        v{v.version} · {v.enabled ? 'ENABLED' : 'DISABLED'} · +{v.risk_contribution}
                      </p>
                      <p className="text-[#707070]">{v.change_reason}</p>
                    </div>
                    <span className="font-mono-data text-[10px] text-[#707070] whitespace-nowrap">
                      {v.changed_by} · {formatUtc(v.created_at)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </SlideDrawer>

      {/* Create Rule Drawer */}
      <SlideDrawer
        open={createOpen}
        title="Create Detection Rule"
        subtitle="Adds a new versioned Specification rule evaluated on subsequent transactions"
        onClose={() => setCreateOpen(false)}
        widthClass="max-w-lg"
      >
        <div className="space-y-4">
          {formError && <ErrorBanner message={formError} />}
          <div>
            <FieldLabel required>Rule Name</FieldLabel>
            <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
          </div>
          <div>
            <FieldLabel required>Description</FieldLabel>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={inputClass}
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <FieldLabel>Category</FieldLabel>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as RuleItem['category'])}
                className={selectClass}
              >
                <option value="AMOUNT">AMOUNT</option>
                <option value="DEVICE">DEVICE</option>
                <option value="LOCATION">LOCATION</option>
                <option value="VELOCITY">VELOCITY</option>
                <option value="IP">IP</option>
                <option value="BEHAVIOR">BEHAVIOR</option>
              </select>
            </div>
            <div>
              <FieldLabel>Priority</FieldLabel>
              <input
                type="number"
                value={priority}
                onChange={(e) => setPriority(Number(e.target.value))}
                className={`${inputClass} font-mono-data`}
              />
            </div>
            <div>
              <FieldLabel>Risk Points</FieldLabel>
              <input
                type="number"
                value={contribution}
                onChange={(e) => setContribution(Number(e.target.value))}
                className={`${inputClass} font-mono-data`}
              />
            </div>
          </div>

          <div className="pt-4 border-t border-[#ECECE7]">
            <p className="text-[11px] uppercase tracking-[0.06em] font-semibold text-[#171717] mb-3">
              Condition Predicate
            </p>
            <div className="grid grid-cols-3 gap-3">
              <select
                value={field}
                onChange={(e) => setField(e.target.value as RuleField)}
                className={`${selectClass} font-mono-data text-[11px]`}
              >
                {RULE_FIELDS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
              <select
                value={operator}
                onChange={(e) => setOperator(e.target.value as RuleOperator)}
                className={`${selectClass} font-mono-data text-[11px]`}
              >
                {RULE_OPERATORS.map((op) => (
                  <option key={op} value={op}>
                    {op}
                  </option>
                ))}
              </select>
              <input
                value={valueStr}
                onChange={(e) => setValueStr(e.target.value)}
                className={`${inputClass} font-mono-data text-[12px]`}
              />
            </div>
          </div>

          <div className="pt-4 border-t border-[#DDDDD8] flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button
              type="button"
              disabled={!name.trim() || !description.trim() || createMutation.isPending}
              onClick={() => createMutation.mutate()}
              className={primaryBtnClass}
            >
              Save Rule
            </button>
          </div>
        </div>
      </SlideDrawer>
    </div>
  );
}
