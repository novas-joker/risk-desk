import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type InvestigationItem } from '../../lib/api-client.ts';
import { formatUtc } from '../../lib/format.ts';
import {
  EmptyState,
  ErrorBanner,
  FieldLabel,
  PriorityText,
  SectionHeading,
  SlideDrawer,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
  selectClass,
} from '../../components/ui/Primitives.tsx';
import type { InvestigationStatus, Priority } from '../../shared/schemas/risk-desk.ts';

const STATUSES: InvestigationStatus[] = ['OPEN', 'IN_PROGRESS', 'ESCALATED', 'RESOLVED', 'CLOSED'];
const ANALYSTS = ['Marcus Vance', 'Priya Nair', 'Henrik Sato', 'Elena Lindqvist'];

export function InvestigationsPage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const [newTitle, setNewTitle] = useState('');
  const [newSummary, setNewSummary] = useState('');
  const [newPriority, setNewPriority] = useState<Priority>('HIGH');
  const [newAssignee, setNewAssignee] = useState('Priya Nair');
  const [newTxIds, setNewTxIds] = useState('');

  const [noteContent, setNoteContent] = useState('');
  const [evLabel, setEvLabel] = useState('');
  const [evType, setEvType] = useState('DOCUMENT');
  const [evSummary, setEvSummary] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ['investigations', statusFilter],
    queryFn: () => api.listInvestigations({ status: statusFilter || undefined }),
  });

  const selected: InvestigationItem | null =
    listQuery.data?.find((i) => i.id === selectedId) ?? listQuery.data?.[0] ?? null;

  const createMutation = useMutation({
    mutationFn: () =>
      api.createInvestigation({
        title: newTitle,
        summary: newSummary,
        priority: newPriority,
        assigned_to: newAssignee || null,
        transaction_ids: newTxIds
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      }),
    onSuccess: (created) => {
      setActionError(null);
      setCreateOpen(false);
      setNewTitle('');
      setNewSummary('');
      setNewTxIds('');
      setSelectedId(created.id);
      queryClient.invalidateQueries({ queryKey: ['investigations'] });
      queryClient.invalidateQueries({ queryKey: ['overview'] });
    },
    onError: (err) => setActionError((err as Error).message),
  });

  const updateMutation = useMutation({
    mutationFn: (payload: { status?: InvestigationStatus; priority?: Priority; assigned_to?: string | null }) =>
      api.updateInvestigation(selected!.id, payload),
    onSuccess: () => {
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ['investigations'] });
      queryClient.invalidateQueries({ queryKey: ['overview'] });
    },
    onError: (err) => setActionError((err as Error).message),
  });

  const noteMutation = useMutation({
    mutationFn: () => api.addInvestigationNote(selected!.id, noteContent),
    onSuccess: () => {
      setNoteContent('');
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ['investigations'] });
    },
    onError: (err) => setActionError((err as Error).message),
  });

  const evidenceMutation = useMutation({
    mutationFn: () =>
      api.addInvestigationEvidence(selected!.id, {
        label: evLabel,
        evidence_type: evType,
        summary: evSummary,
      }),
    onSuccess: () => {
      setEvLabel('');
      setEvSummary('');
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ['investigations'] });
    },
    onError: (err) => setActionError((err as Error).message),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {['', ...STATUSES].map((st) => (
            <button
              key={st || 'ALL'}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`h-8 px-3 text-[11px] font-mono-data uppercase tracking-[0.06em] border rounded-[2px] transition-colors whitespace-nowrap ${
                statusFilter === st
                  ? 'bg-[#17191D] text-[#F7F7F4] border-[#17191D]'
                  : 'bg-[#FFFFFF] text-[#707070] border-[#DDDDD8] hover:border-[#171717]'
              }`}
            >
              {st || 'ALL'}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => setCreateOpen(true)} className={primaryBtnClass}>
          New Investigation
        </button>
      </div>

      {actionError && <ErrorBanner message={actionError} />}

      {listQuery.isError ? (
        <ErrorBanner message={(listQuery.error as Error).message} onRetry={() => listQuery.refetch()} />
      ) : listQuery.isLoading ? (
        <div className="h-96 bg-[#FFFFFF] border border-[#DDDDD8] animate-pulse" />
      ) : !listQuery.data || listQuery.data.length === 0 ? (
        <EmptyState
          title="No investigations found"
          description="Open an investigation case to track high-risk transactions, notes, evidence, and escalations."
          actionLabel="Create Investigation"
          onAction={() => setCreateOpen(true)}
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          {/* Case list */}
          <div className="bg-[#FFFFFF] border border-[#DDDDD8] divide-y divide-[#ECECE7]">
            {listQuery.data.map((inv) => {
              const active = selected?.id === inv.id;
              return (
                <button
                  key={inv.id}
                  type="button"
                  onClick={() => setSelectedId(inv.id)}
                  className={`w-full text-left p-4 transition-colors block ${
                    active ? 'bg-[#F0F2FA]' : 'hover:bg-[#F7F7F4]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-mono-data text-[11px]">
                    <span className="font-semibold text-[#171717]">{inv.case_number}</span>
                    <PriorityText priority={inv.priority} />
                  </div>
                  <p className="mt-1.5 text-[13px] font-medium text-[#171717]">{inv.title}</p>
                  <p className="mt-1 font-mono-data text-[11px] text-[#707070]">
                    {inv.status} · {inv.assigned_to || 'Unassigned'}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Case detail */}
          {selected && (
            <div className="xl:col-span-2 space-y-6">
              <div className="bg-[#FFFFFF] border border-[#DDDDD8] p-6">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#DDDDD8]">
                  <div>
                    <p className="font-mono-data text-[11px] text-[#707070]">
                      {selected.case_number} · Opened {formatUtc(selected.created_at)}
                    </p>
                    <h2 className="mt-1 text-[20px] font-semibold text-[#171717]">
                      {selected.title}
                    </h2>
                  </div>
                  <PriorityText priority={selected.priority} />
                </div>

                <p className="mt-4 text-[13px] leading-relaxed text-[#171717]">{selected.summary}</p>

                <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-[#DDDDD8]">
                  <div>
                    <FieldLabel>Status Transition</FieldLabel>
                    <select
                      value={selected.status}
                      onChange={(e) =>
                        updateMutation.mutate({ status: e.target.value as InvestigationStatus })
                      }
                      className={selectClass}
                    >
                      {STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <FieldLabel>Priority</FieldLabel>
                    <select
                      value={selected.priority}
                      onChange={(e) =>
                        updateMutation.mutate({ priority: e.target.value as Priority })
                      }
                      className={selectClass}
                    >
                      {(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as Priority[]).map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <FieldLabel>Assigned Analyst</FieldLabel>
                    <select
                      value={selected.assigned_to || ''}
                      onChange={(e) =>
                        updateMutation.mutate({ assigned_to: e.target.value || null })
                      }
                      className={selectClass}
                    >
                      <option value="">Unassigned</option>
                      {ANALYSTS.map((a) => (
                        <option key={a} value={a}>
                          {a}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {selected.transaction_ids.length > 0 && (
                  <div className="mt-4 pt-4 border-t border-[#ECECE7]">
                    <p className="text-[11px] uppercase tracking-[0.06em] text-[#707070] mb-1">
                      Associated Transactions
                    </p>
                    <div className="flex flex-wrap gap-3 font-mono-data text-[12px]">
                      {selected.transaction_ids.map((txId) => (
                        <a
                          key={txId}
                          href={`/transactions/${txId}`}
                          className="text-[#2447D8] hover:underline"
                        >
                          {txId}
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Notes */}
                <div className="bg-[#FFFFFF] border border-[#DDDDD8] p-6">
                  <SectionHeading title="Investigation Notes" />
                  <div className="mt-4 space-y-3 max-h-64 overflow-y-auto">
                    {selected.notes.length === 0 ? (
                      <p className="text-[12px] text-[#707070]">No notes recorded yet.</p>
                    ) : (
                      selected.notes.map((n) => (
                        <div key={n.id} className="pb-3 border-b border-[#ECECE7] text-[13px]">
                          <p className="text-[#171717]">{n.content}</p>
                          <p className="mt-1 font-mono-data text-[10px] text-[#707070]">
                            {n.author} · {formatUtc(n.created_at)}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="mt-4 flex gap-2">
                    <input
                      value={noteContent}
                      onChange={(e) => setNoteContent(e.target.value)}
                      placeholder="Add analyst note…"
                      className={inputClass}
                    />
                    <button
                      type="button"
                      disabled={!noteContent.trim() || noteMutation.isPending}
                      onClick={() => noteMutation.mutate()}
                      className={primaryBtnClass}
                    >
                      Add
                    </button>
                  </div>
                </div>

                {/* Evidence */}
                <div className="bg-[#FFFFFF] border border-[#DDDDD8] p-6">
                  <SectionHeading title="Evidence Attachments" />
                  <div className="mt-4 space-y-3 max-h-48 overflow-y-auto">
                    {selected.evidence.length === 0 ? (
                      <p className="text-[12px] text-[#707070]">No evidence attached yet.</p>
                    ) : (
                      selected.evidence.map((ev) => (
                        <div key={ev.id} className="pb-3 border-b border-[#ECECE7] text-[12px]">
                          <p className="font-medium text-[#171717]">
                            {ev.label}{' '}
                            <span className="font-mono-data text-[10px] text-[#707070]">
                              · {ev.evidence_type}
                            </span>
                          </p>
                          <p className="text-[#707070] mt-0.5">{ev.summary}</p>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="mt-4 space-y-2 pt-3 border-t border-[#ECECE7]">
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        value={evLabel}
                        onChange={(e) => setEvLabel(e.target.value)}
                        placeholder="Evidence label"
                        className={inputClass}
                      />
                      <select
                        value={evType}
                        onChange={(e) => setEvType(e.target.value)}
                        className={selectClass}
                      >
                        <option value="DOCUMENT">DOCUMENT</option>
                        <option value="LOG_EXTRACT">LOG_EXTRACT</option>
                        <option value="SCREENSHOT">SCREENSHOT</option>
                        <option value="EXTERNAL_REPORT">EXTERNAL_REPORT</option>
                        <option value="REFERENCE">REFERENCE</option>
                      </select>
                    </div>
                    <input
                      value={evSummary}
                      onChange={(e) => setEvSummary(e.target.value)}
                      placeholder="Short summary of findings"
                      className={inputClass}
                    />
                    <button
                      type="button"
                      disabled={!evLabel.trim() || !evSummary.trim() || evidenceMutation.isPending}
                      onClick={() => evidenceMutation.mutate()}
                      className={secondaryBtnClass}
                    >
                      Attach Evidence
                    </button>
                  </div>
                </div>
              </div>

              {/* Case Timeline */}
              <div className="bg-[#FFFFFF] border border-[#DDDDD8] p-6">
                <SectionHeading title="Case Timeline" />
                <ol className="mt-4 divide-y divide-[#ECECE7] text-[12px]">
                  {selected.timeline.map((t) => (
                    <li key={t.id} className="py-2.5 flex flex-wrap justify-between gap-2">
                      <span className="text-[#171717]">{t.event}</span>
                      <span className="font-mono-data text-[#707070]">
                        {t.actor} · {formatUtc(t.created_at)}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          )}
        </div>
      )}

      <SlideDrawer
        open={createOpen}
        title="New Investigation Case"
        subtitle="Creates a case in OPEN state with immutable audit log entry"
        onClose={() => setCreateOpen(false)}
        widthClass="max-w-lg"
      >
        <div className="space-y-4">
          <div>
            <FieldLabel required>Title</FieldLabel>
            <input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="e.g., Velocity spike investigation"
              className={inputClass}
            />
          </div>
          <div>
            <FieldLabel required>Summary</FieldLabel>
            <textarea
              rows={4}
              value={newSummary}
              onChange={(e) => setNewSummary(e.target.value)}
              className="w-full p-3 border border-[#DDDDD8] text-[13px] rounded-[2px] focus:outline-none focus:border-[#2447D8]"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <FieldLabel>Priority</FieldLabel>
              <select
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value as Priority)}
                className={selectClass}
              >
                <option value="LOW">LOW</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="HIGH">HIGH</option>
                <option value="CRITICAL">CRITICAL</option>
              </select>
            </div>
            <div>
              <FieldLabel>Assign Analyst</FieldLabel>
              <select
                value={newAssignee}
                onChange={(e) => setNewAssignee(e.target.value)}
                className={selectClass}
              >
                <option value="">Unassigned</option>
                {ANALYSTS.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <FieldLabel>Transaction UUIDs (comma-separated, optional)</FieldLabel>
            <input
              value={newTxIds}
              onChange={(e) => setNewTxIds(e.target.value)}
              className={`${inputClass} font-mono-data text-[12px]`}
            />
          </div>
          <div className="pt-4 border-t border-[#DDDDD8] flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button
              type="button"
              disabled={!newTitle.trim() || !newSummary.trim() || createMutation.isPending}
              onClick={() => createMutation.mutate()}
              className={primaryBtnClass}
            >
              Create Case
            </button>
          </div>
        </div>
      </SlideDrawer>
    </div>
  );
}
