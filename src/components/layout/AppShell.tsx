import React, { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { getActiveActor, setActiveActor, type ActiveActor } from '../../lib/api-client.ts';
import type { UserRole } from '../../shared/schemas/risk-desk.ts';

interface NavGroup {
  name: string;
  items: Array<{ label: string; to: string; code: string }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    name: 'OPERATIONS',
    items: [
      { label: 'Overview', to: '/overview', code: '01' },
      { label: 'Transactions', to: '/transactions', code: '02' },
      { label: 'Investigations', to: '/investigations', code: '03' },
      { label: 'Review Queue', to: '/review-queue', code: '04' },
    ],
  },
  {
    name: 'INTELLIGENCE',
    items: [
      { label: 'Customers', to: '/customers', code: '05' },
      { label: 'Devices', to: '/devices', code: '06' },
      { label: 'IP Intelligence', to: '/ip-intelligence', code: '07' },
    ],
  },
  {
    name: 'CONFIGURATION',
    items: [
      { label: 'Rules Engine', to: '/rules', code: '08' },
      { label: 'Risk Analytics', to: '/analytics', code: '09' },
      { label: 'Audit Logs', to: '/audit-logs', code: '10' },
      { label: 'Settings', to: '/settings', code: '11' },
    ],
  },
];

const ROUTE_TITLES: Record<string, { title: string; section: string }> = {
  '/overview': { title: 'Overview', section: 'Operations' },
  '/transactions': { title: 'Transactions', section: 'Operations' },
  '/investigations': { title: 'Investigations', section: 'Operations' },
  '/review-queue': { title: 'Review Queue', section: 'Operations' },
  '/customers': { title: 'Customers', section: 'Intelligence' },
  '/devices': { title: 'Devices', section: 'Intelligence' },
  '/ip-intelligence': { title: 'IP Intelligence', section: 'Intelligence' },
  '/rules': { title: 'Rules Engine', section: 'Configuration' },
  '/analytics': { title: 'Risk Analytics', section: 'Configuration' },
  '/audit-logs': { title: 'Audit Logs', section: 'Configuration' },
  '/settings': { title: 'Settings', section: 'Configuration' },
};

const OPERATORS: ActiveActor[] = [
  { name: 'Marcus Vance', role: 'RISK_MANAGER' },
  { name: 'Priya Nair', role: 'RISK_ANALYST' },
  { name: 'Henrik Sato', role: 'RISK_ANALYST' },
  { name: 'Elena Lindqvist', role: 'ADMIN' },
  { name: 'Claire Moreau', role: 'AUDITOR' },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [actor, setActorState] = useState<ActiveActor>(() => getActiveActor());

  const routeKey = location.pathname.startsWith('/transactions/')
    ? '/transactions'
    : location.pathname;
  const pageMeta = ROUTE_TITLES[routeKey] ?? { title: 'Risk Desk', section: 'Operations' };

  const handleOperatorChange = (value: string) => {
    const [name, role] = value.split('|');
    const next: ActiveActor = { name, role: role as UserRole };
    setActiveActor(next);
    setActorState(next);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#17191D] text-[#F7F7F4]">
      <div className="h-[72px] px-6 border-b border-[#272A31] flex items-center justify-between shrink-0">
        <NavLink
          to="/overview"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <span className="inline-block w-2.5 h-2.5 bg-[#2447D8]" aria-hidden="true" />
          <span className="text-[15px] font-bold tracking-[0.12em] text-[#F7F7F4]">
            RISK / DESK
          </span>
        </NavLink>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden text-[11px] font-mono-data uppercase tracking-[0.06em] text-[#9A9DA6] hover:text-[#F7F7F4]"
        >
          Close
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto py-6 px-4 space-y-8" aria-label="Main navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.name}>
            <div className="px-2 mb-2 text-[10px] font-medium tracking-[0.14em] text-[#9A9DA6]">
              {group.name}
            </div>
            <ul className="space-y-0.5">
              {group.items.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center justify-between px-2 py-2 text-[13px] rounded-[2px] transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-[#2447D8] text-[#F7F7F4] font-medium'
                          : 'text-[#D3D5DC] hover:bg-[#23262D] hover:text-[#F7F7F4]'
                      }`
                    }
                  >
                    <span>{item.label}</span>
                    <span className="font-mono-data text-[10px] opacity-60">{item.code}</span>
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="p-4 border-t border-[#272A31] shrink-0">
        <label
          htmlFor="operator-select"
          className="block text-[10px] uppercase tracking-[0.12em] text-[#9A9DA6] mb-1.5"
        >
          Active Operator
        </label>
        <select
          id="operator-select"
          value={`${actor.name}|${actor.role}`}
          onChange={(e) => handleOperatorChange(e.target.value)}
          className="w-full h-8 px-2 bg-[#23262D] border border-[#343842] text-[12px] text-[#F7F7F4] rounded-[2px] focus:outline-none focus:border-[#2447D8]"
        >
          {OPERATORS.map((op) => (
            <option key={op.name} value={`${op.name}|${op.role}`}>
              {op.name} ({op.role})
            </option>
          ))}
        </select>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7F7F4] text-[#171717] flex">
      {/* Desktop fixed 240px sidebar */}
      <aside className="hidden lg:block fixed inset-y-0 left-0 w-[240px] z-30">
        {sidebarContent}
      </aside>

      {/* Mobile / tablet drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-[240px] h-full shrink-0">{sidebarContent}</div>
          <div
            className="flex-1 bg-[#17191D]/50"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
        </div>
      )}

      {/* Main viewport */}
      <div className="flex-1 lg:pl-[240px] min-w-0 flex flex-col">
        <header className="h-[72px] bg-[#FFFFFF] border-b border-[#DDDDD8] px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-4 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden h-8 px-3 border border-[#DDDDD8] text-[12px] font-medium text-[#171717] rounded-[2px] whitespace-nowrap shrink-0"
            >
              Menu
            </button>
            <div className="flex items-baseline gap-2 min-w-0">
              <span className="hidden sm:inline text-[12px] text-[#707070] whitespace-nowrap">
                {pageMeta.section}
              </span>
              <span className="hidden sm:inline text-[12px] text-[#B0B0A8]" aria-hidden="true">
                /
              </span>
              <h1 className="text-[18px] font-semibold tracking-[-0.02em] text-[#171717] truncate">
                {location.pathname.startsWith('/transactions/') ? 'Transaction Detail' : pageMeta.title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0 text-[12px] text-[#707070] whitespace-nowrap">
            <span className="hidden md:inline font-mono-data">{actor.name}</span>
            <span className="hidden md:inline text-[#C5C5BF]" aria-hidden="true">
              ·
            </span>
            <span className="font-mono-data text-[11px] uppercase tracking-[0.06em] text-[#171717]">
              {actor.role}
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1600px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
