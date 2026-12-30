import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../lib/api-client.ts';
import { downloadCsv, formatCurrency, formatUtc, shortId } from '../../lib/format.ts';
import {
  DecisionText,
  EmptyState,
  ErrorBanner,
  LoadingRows,
  RiskScoreBar,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
  selectClass,
} from '../../components/ui/Primitives.tsx';
import { IngestDrawer } from './IngestDrawer.tsx';

export function TransactionsPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [riskLevel, setRiskLevel] = useState('');
  const [decision, setDecision] = useState('');
  const [channel, setChannel] = useState('');
  const [currency, setCurrency] = useState('');
  const [minAmount, setMinAmount] = useState('');
  const [maxAmount, setMaxAmount] = useState('');
  const [startDate, setStartDate] = useState('');
  const [sortBy, setSortBy] = useState<'occurred_at' | 'amount' | 'status' | 'merchant_name'>('occurred_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [flash, setFlash] = useState<{ id: string; replayed: boolean } | null>(null);

  const txQuery = useQuery({
    queryKey: [
      'transactions',
      search,
      riskLevel,
      decision,
      channel,
      currency,
      minAmount,
      maxAmount,
      startDate,
      sortBy,
      sortDir,
      page,
    ],
    queryFn: () =>
      api.listTransactions({
        search: search || undefined,
        risk_level: riskLevel || undefined,
        decision: decision || undefined,
        channel: channel || undefined,
        currency: currency || undefined,
        min_amount: minAmount ? Number(minAmount) : undefined,
        max_amount: maxAmount ? Number(maxAmount) : undefined,
        start_date: startDate || undefined,
        sort_by: sortBy,
        sort_dir: sortDir,
        page,
        page_size: 12,
      }),
  });

  const toggleSort = (col: typeof sortBy) => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir('desc');
    }
    setPage(1);
  };

  const resetFilters = () => {
    setSearch('');
    setRiskLevel('');
    setDecision('');
    setChannel('');
    setCurrency('');
    setMinAmount('');
    setMaxAmount('');
    setStartDate('');
    setPage(1);
  };

  const handleExportCsv = () => {
    if (!txQuery.data) return;
    downloadCsv(
      'risk-desk-transactions.csv',
      ['ID', 'Reference', 'Customer', 'Merchant', 'Amount', 'Currency', 'Channel', 'Score', 'Decision', 'Occurred UTC'],
      txQuery.data.items.map((r) => [
        r.id,
        r.external_reference,
        r.customer_name,
        r.merchant_name,
        r.amount,
        r.currency,
        r.channel,
        r.risk_score,
        r.decision,
        r.occurred_at,
      ]),
    );
  };

  const sortIndicator = (col: typeof sortBy) =>
    sortBy === col ? (sortDir === 'asc' ? ' ▲' : ' ▼') : '';

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[13px] text-[#707070]">
            Real-time ledger of ingested, validated, and scored transactions with explainable decisions.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={handleExportCsv} className={secondaryBtnClass}>
            Export CSV
          </button>
          <button type="button" onClick={() => setDrawerOpen(true)} className={primaryBtnClass}>
            Ingest Transaction
          </button>
        </div>
      </div>

      {flash && (
        <div className="bg-[#FFFFFF] border border-[#17845B] p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="text-[13px]">
            <span className="font-mono-data text-[11px] font-semibold uppercase tracking-[0.06em] text-[#17845B] mr-3">
              {flash.replayed ? 'Idempotent Replay (200)' : 'Transaction Ingested (201)'}
            </span>
            <span className="text-[#171717]">
              Transaction <span className="font-mono-data">{shortId(flash.id)}</span> processed.
            </span>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate(`/transactions/${flash.id}`)}
              className="text-[12px] font-medium text-[#2447D8] hover:underline"
            >
              Inspect Detail
            </button>
            <button
              type="button"
              onClick={() => setFlash(null)}
              className="text-[12px] text-[#707070] hover:text-[#171717]"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Filter bar */}
      <div className="bg-[#FFFFFF] border border-[#DDDDD8] p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8 gap-3">
          <div className="sm:col-span-2">
            <input
              aria-label="Search transactions"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search ID, reference, customer, merchant…"
              className={inputClass}
            />
          </div>
          <select
            aria-label="Filter by decision"
            value={decision}
            onChange={(e) => {
              setDecision(e.target.value);
              setPage(1);
            }}
            className={selectClass}
          >
            <option value="">All Decisions</option>
            <option value="ALLOW">ALLOW</option>
            <option value="REVIEW">REVIEW</option>
            <option value="BLOCK">BLOCK</option>
          </select>
          <select
            aria-label="Filter by risk level"
            value={riskLevel}
            onChange={(e) => {
              setRiskLevel(e.target.value);
              setPage(1);
            }}
            className={selectClass}
          >
            <option value="">All Risk Levels</option>
            <option value="LOW">LOW (0–29)</option>
            <option value="MEDIUM">MEDIUM (30–69)</option>
            <option value="HIGH">HIGH (70–100)</option>
          </select>
          <select
            aria-label="Filter by channel"
            value={channel}
            onChange={(e) => {
              setChannel(e.target.value);
              setPage(1);
            }}
            className={selectClass}
          >
            <option value="">All Channels</option>
            <option value="WEB">WEB</option>
            <option value="MOBILE">MOBILE</option>
            <option value="POS">POS</option>
            <option value="API">API</option>
            <option value="ATM">ATM</option>
          </select>
          <input
            aria-label="Minimum amount"
            type="number"
            placeholder="Min Amt"
            value={minAmount}
            onChange={(e) => {
              setMinAmount(e.target.value);
              setPage(1);
            }}
            className={`${inputClass} font-mono-data`}
          />
          <input
            aria-label="Maximum amount"
            type="number"
            placeholder="Max Amt"
            value={maxAmount}
            onChange={(e) => {
              setMaxAmount(e.target.value);
              setPage(1);
            }}
            className={`${inputClass} font-mono-data`}
          />
          <button type="button" onClick={resetFilters} className={secondaryBtnClass}>
            Reset
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3 mt-3">
          <select
            aria-label="Filter by currency"
            value={currency}
            onChange={(e) => {
              setCurrency(e.target.value);
              setPage(1);
            }}
            className={selectClass}
          >
            <option value="">All Currencies</option>
            <option value="USD">USD</option>
            <option value="CHF">CHF</option>
            <option value="EUR">EUR</option>
            <option value="GBP">GBP</option>
            <option value="JPY">JPY</option>
          </select>
          <input
            aria-label="Start date"
            type="date"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              setPage(1);
            }}
            className={`${inputClass} font-mono-data`}
          />
        </div>
      </div>

      {/* Table */}
      {txQuery.isError ? (
        <ErrorBanner
          message={(txQuery.error as Error).message}
          onRetry={() => txQuery.refetch()}
        />
      ) : (
        <div className="bg-[#FFFFFF] border border-[#DDDDD8]">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#DDDDD8] bg-[#FAFAF8] text-[10px] uppercase tracking-[0.08em] text-[#707070]">
                  <th className="px-4 py-3 font-medium">Reference / ID</th>
                  <th className="px-4 py-3 font-medium">Customer</th>
                  <th className="px-4 py-3 font-medium">
                    <button
                      type="button"
                      onClick={() => toggleSort('merchant_name')}
                      className="uppercase tracking-[0.08em] hover:text-[#171717]"
                    >
                      Merchant{sortIndicator('merchant_name')}
                    </button>
                  </th>
                  <th className="px-4 py-3 font-medium">Channel · Loc</th>
                  <th className="px-4 py-3 font-medium text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('amount')}
                      className="uppercase tracking-[0.08em] hover:text-[#171717]"
                    >
                      Amount{sortIndicator('amount')}
                    </button>
                  </th>
                  <th className="px-4 py-3 font-medium">
                    <button
                      type="button"
                      onClick={() => toggleSort('status')}
                      className="uppercase tracking-[0.08em] hover:text-[#171717]"
                    >
                      Risk Score{sortIndicator('status')}
                    </button>
                  </th>
                  <th className="px-4 py-3 font-medium">Decision</th>
                  <th className="px-4 py-3 font-medium">
                    <button
                      type="button"
                      onClick={() => toggleSort('occurred_at')}
                      className="uppercase tracking-[0.08em] hover:text-[#171717]"
                    >
                      Occurred (UTC){sortIndicator('occurred_at')}
                    </button>
                  </th>
                </tr>
              </thead>
              {txQuery.isLoading ? (
                <LoadingRows rows={8} cols={8} />
              ) : txQuery.data && txQuery.data.items.length === 0 ? (
                <tbody>
                  <tr>
                    <td colSpan={8} className="p-0">
                      <EmptyState
                        title="No matching transactions"
                        description="Adjust active filters or ingest a new transaction to populate the ledger."
                        actionLabel="Reset Filters"
                        onAction={resetFilters}
                      />
                    </td>
                  </tr>
                </tbody>
              ) : (
                <tbody>
                  {txQuery.data?.items.map((tx) => (
                    <tr
                      key={tx.id}
                      onClick={() => navigate(`/transactions/${tx.id}`)}
                      className="border-b border-[#ECECE7] hover:bg-[#F7F7F4] cursor-pointer text-[13px] transition-colors"
                    >
                      <td className="px-4 py-3 font-mono-data text-[12px] whitespace-nowrap">
                        <Link
                          to={`/transactions/${tx.id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="text-[#2447D8] font-medium hover:underline"
                        >
                          {tx.external_reference || shortId(tx.id)}
                        </Link>
                        <div className="text-[10px] text-[#707070]">{shortId(tx.id)}</div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-medium text-[#171717]">{tx.customer_name}</div>
                        <div className="font-mono-data text-[10px] text-[#707070]">
                          {tx.customer_external_id}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="text-[#171717]">{tx.merchant_name}</div>
                        <div className="text-[11px] text-[#707070]">{tx.merchant_category}</div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap font-mono-data text-[11px] text-[#707070]">
                        {tx.channel} · {tx.country_code} / {tx.city}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-data whitespace-nowrap text-[#171717]">
                        {formatCurrency(tx.amount, tx.currency)}
                        <div className="text-[10px] text-[#707070]">{tx.instrument_label}</div>
                      </td>
                      <td className="px-4 py-3">
                        <RiskScoreBar score={tx.risk_score} />
                        <div className="text-[10px] text-[#707070] mt-0.5 font-mono-data">
                          {tx.triggered_rules_count} rule(s)
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <DecisionText decision={tx.decision} />
                      </td>
                      <td className="px-4 py-3 font-mono-data text-[11px] text-[#707070] whitespace-nowrap">
                        {formatUtc(tx.occurred_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              )}
            </table>
          </div>

          {txQuery.data && (
            <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-4 border-t border-[#DDDDD8] text-[12px] text-[#707070]">
              <span className="font-mono-data">
                Page {txQuery.data.page} of {txQuery.data.total_pages} · {txQuery.data.total} total records
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={txQuery.data.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className={secondaryBtnClass}
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={txQuery.data.page >= txQuery.data.total_pages}
                  onClick={() => setPage((p) => p + 1)}
                  className={secondaryBtnClass}
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <IngestDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onIngested={(id, replayed) => {
          setDrawerOpen(false);
          setFlash({ id, replayed });
        }}
      />
    </div>
  );
}
