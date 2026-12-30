import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  CHANNEL_OPTIONS,
  TYPE_OPTIONS,
  buildPayload,
  defaultIngestForm,
  ingestFormSchema,
  type IngestFormValues,
} from './ingest-form.ts';
import { api, ApiClientError } from '../../lib/api-client.ts';
import {
  FieldLabel,
  SlideDrawer,
  dangerBtnClass,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
  selectClass,
} from '../../components/ui/Primitives.tsx';

export function IngestDrawer({
  open,
  onClose,
  onIngested,
}: {
  open: boolean;
  onClose: () => void;
  onIngested: (txId: string, replayed: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [serverError, setServerError] = useState<{
    code: string;
    message: string;
    details?: Array<{ path: string; message: string }>;
  } | null>(null);
  const [testRawPanMode, setTestRawPanMode] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm<IngestFormValues>({
    resolver: zodResolver(ingestFormSchema),
    defaultValues: defaultIngestForm(),
  });

  const currentIdemKey = watch('idempotency_key');

  const mutation = useMutation({
    mutationFn: async (values: IngestFormValues) => {
      const payload = buildPayload(values);
      if (testRawPanMode) {
        (payload as Record<string, unknown>).card_number = '4111-1111-1111-1111';
      }
      return api.ingestTransaction(payload, values.idempotency_key?.trim() || undefined);
    },
    onSuccess: (res) => {
      setServerError(null);
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: ['overview'] });
      queryClient.invalidateQueries({ queryKey: ['review-queue'] });
      queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['devices'] });
      onIngested(res.data.transaction.id, res.replayed);
    },
    onError: (err) => {
      if (err instanceof ApiClientError) {
        setServerError({ code: err.code, message: err.message, details: err.details });
      } else {
        setServerError({ code: 'REQUEST_ERROR', message: (err as Error).message });
      }
    },
  });

  const applyHighRiskPreset = () => {
    setValue('external_reference', `TEST-HR-${Date.now().toString().slice(-4)}`);
    setValue('amount', 18500);
    setValue('currency', 'USD');
    setValue('transaction_type', 'WIRE_TRANSFER');
    setValue('channel', 'API');
    setValue('merchant_name', 'Offshore Digital Assets');
    setValue('merchant_category', 'Digital Assets');
    setValue('customer_external_id', 'CUST-10042');
    setValue('customer_name', 'Helvetia Advisory AG');
    setValue('customer_email', 'treasury@helvetia-advisory.example');
    setValue('customer_tier', 'ENTERPRISE');
    setValue('customer_country', 'CH');
    setValue('device_fingerprint', 'fp_shared_emu_99x00z');
    setValue('ip_address', '203.0.113.211');
    setValue('location_country', 'SG');
    setValue('location_city', 'Singapore');
    setValue('idempotency_key', `idem-${crypto.randomUUID().slice(0, 12)}`);
    setServerError(null);
  };

  return (
    <SlideDrawer
      open={open}
      title="Ingest Transaction"
      subtitle="Submit a transaction through validation, idempotency, feature extraction, and deterministic risk scoring"
      onClose={onClose}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-6 border-b border-[#DDDDD8]">
        <div className="flex items-center gap-2">
          <button type="button" onClick={applyHighRiskPreset} className={secondaryBtnClass}>
            Load High-Risk Sample
          </button>
          <button
            type="button"
            onClick={() => {
              setValue('idempotency_key', `idem-${crypto.randomUUID().slice(0, 12)}`);
              setServerError(null);
            }}
            className={secondaryBtnClass}
          >
            New Idempotency Key
          </button>
        </div>
        <button
          type="button"
          onClick={() => setTestRawPanMode((v) => !v)}
          className={testRawPanMode ? dangerBtnClass : secondaryBtnClass}
        >
          {testRawPanMode ? 'PAN Test Active (Will 422)' : 'Simulate Raw PAN'}
        </button>
      </div>

      {serverError && (
        <div className="mb-6 border border-[#D94343] bg-[#FFF8F8] p-4">
          <p className="font-mono-data text-[11px] font-semibold uppercase tracking-[0.06em] text-[#D94343]">
            {serverError.code}
          </p>
          <p className="mt-1 text-[13px] text-[#171717]">{serverError.message}</p>
          {serverError.details && serverError.details.length > 0 && (
            <ul className="mt-2 space-y-1 font-mono-data text-[11px] text-[#707070]">
              {serverError.details.map((d, idx) => (
                <li key={idx}>
                  {d.path}: {d.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <form
        onSubmit={handleSubmit((vals) => mutation.mutate(vals))}
        className="space-y-6"
        noValidate
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <FieldLabel htmlFor="ing-idem">Idempotency Key (Header)</FieldLabel>
            <input
              id="ing-idem"
              className={`${inputClass} font-mono-data text-[12px]`}
              placeholder="idem-unique-request-id"
              {...register('idempotency_key')}
            />
            <p className="mt-1 text-[11px] text-[#707070]">
              Re-submitting {currentIdemKey ? 'the same key' : 'a duplicate key'} replays the stored decision.
            </p>
          </div>
          <div>
            <FieldLabel htmlFor="ing-ref">External Reference</FieldLabel>
            <input
              id="ing-ref"
              className={`${inputClass} font-mono-data text-[12px]`}
              {...register('external_reference')}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <FieldLabel htmlFor="ing-amount" required>
              Amount
            </FieldLabel>
            <input
              id="ing-amount"
              type="number"
              step="0.01"
              className={`${inputClass} font-mono-data`}
              {...register('amount', { valueAsNumber: true })}
            />
            {errors.amount && (
              <p className="mt-1 text-[11px] text-[#D94343]">{errors.amount.message}</p>
            )}
          </div>
          <div>
            <FieldLabel htmlFor="ing-currency" required>
              Currency (ISO)
            </FieldLabel>
            <input
              id="ing-currency"
              maxLength={3}
              className={`${inputClass} font-mono-data uppercase`}
              {...register('currency')}
            />
          </div>
          <div>
            <FieldLabel htmlFor="ing-channel" required>
              Channel
            </FieldLabel>
            <select id="ing-channel" className={selectClass} {...register('channel')}>
              {CHANNEL_OPTIONS.map((ch) => (
                <option key={ch} value={ch}>
                  {ch}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <FieldLabel htmlFor="ing-type" required>
              Transaction Type
            </FieldLabel>
            <select id="ing-type" className={selectClass} {...register('transaction_type')}>
              {TYPE_OPTIONS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div>
            <FieldLabel htmlFor="ing-merchant" required>
              Merchant Name
            </FieldLabel>
            <input id="ing-merchant" className={inputClass} {...register('merchant_name')} />
            {errors.merchant_name && (
              <p className="mt-1 text-[11px] text-[#D94343]">{errors.merchant_name.message}</p>
            )}
          </div>
          <div>
            <FieldLabel htmlFor="ing-cat" required>
              Merchant Category
            </FieldLabel>
            <input id="ing-cat" className={inputClass} {...register('merchant_category')} />
          </div>
        </div>

        <div className="pt-4 border-t border-[#DDDDD8]">
          <p className="text-[11px] uppercase tracking-[0.08em] text-[#171717] font-semibold mb-4">
            Payment Instrument (Masked Only — No Raw PAN/CVV)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <FieldLabel htmlFor="ing-inst-type">Type</FieldLabel>
              <select id="ing-inst-type" className={selectClass} {...register('instrument_type')}>
                <option value="CARD">CARD</option>
                <option value="BANK_ACCOUNT">BANK_ACCOUNT</option>
                <option value="DIGITAL_WALLET">DIGITAL_WALLET</option>
              </select>
            </div>
            <div>
              <FieldLabel htmlFor="ing-inst-bank" required>
                Issuer / Network
              </FieldLabel>
              <input id="ing-inst-bank" className={inputClass} {...register('network_or_bank')} />
            </div>
            <div>
              <FieldLabel htmlFor="ing-last4" required>
                Last 4 Digits
              </FieldLabel>
              <input
                id="ing-last4"
                maxLength={4}
                className={`${inputClass} font-mono-data`}
                {...register('last4')}
              />
              {errors.last4 && (
                <p className="mt-1 text-[11px] text-[#D94343]">{errors.last4.message}</p>
              )}
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-[#DDDDD8]">
          <p className="text-[11px] uppercase tracking-[0.08em] text-[#171717] font-semibold mb-4">
            Customer & Entity Intelligence
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel htmlFor="ing-cust-id" required>
                Customer External ID
              </FieldLabel>
              <input
                id="ing-cust-id"
                className={`${inputClass} font-mono-data`}
                {...register('customer_external_id')}
              />
            </div>
            <div>
              <FieldLabel htmlFor="ing-cust-name" required>
                Customer Name
              </FieldLabel>
              <input id="ing-cust-name" className={inputClass} {...register('customer_name')} />
            </div>
            <div>
              <FieldLabel htmlFor="ing-cust-email" required>
                Email
              </FieldLabel>
              <input id="ing-cust-email" className={inputClass} {...register('customer_email')} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <FieldLabel htmlFor="ing-tier">Tier</FieldLabel>
                <select id="ing-tier" className={selectClass} {...register('customer_tier')}>
                  <option value="STANDARD">STANDARD</option>
                  <option value="PREMIUM">PREMIUM</option>
                  <option value="ENTERPRISE">ENTERPRISE</option>
                </select>
              </div>
              <div>
                <FieldLabel htmlFor="ing-cust-cc">Country</FieldLabel>
                <input
                  id="ing-cust-cc"
                  maxLength={2}
                  className={`${inputClass} font-mono-data uppercase`}
                  {...register('customer_country')}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
            <div>
              <FieldLabel htmlFor="ing-dev-fp">Device Fingerprint</FieldLabel>
              <input
                id="ing-dev-fp"
                className={`${inputClass} font-mono-data text-[12px]`}
                {...register('device_fingerprint')}
              />
            </div>
            <div>
              <FieldLabel htmlFor="ing-ip">IP Address (v4/v6)</FieldLabel>
              <input
                id="ing-ip"
                className={`${inputClass} font-mono-data text-[12px]`}
                {...register('ip_address')}
              />
            </div>
            <div>
              <FieldLabel htmlFor="ing-loc-city" required>
                Transaction City
              </FieldLabel>
              <input id="ing-loc-city" className={inputClass} {...register('location_city')} />
            </div>
            <div>
              <FieldLabel htmlFor="ing-loc-cc" required>
                Transaction Country (ISO-2)
              </FieldLabel>
              <input
                id="ing-loc-cc"
                maxLength={2}
                className={`${inputClass} font-mono-data uppercase`}
                {...register('location_country')}
              />
            </div>
          </div>
        </div>

        <div className="pt-6 border-t border-[#DDDDD8] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              reset(defaultIngestForm());
              setServerError(null);
              setTestRawPanMode(false);
            }}
            className={secondaryBtnClass}
          >
            Reset Form
          </button>
          <button type="submit" disabled={mutation.isPending} className={primaryBtnClass}>
            {mutation.isPending ? 'Ingesting…' : 'Submit & Score Transaction'}
          </button>
        </div>
      </form>
    </SlideDrawer>
  );
}
