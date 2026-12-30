import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell.tsx';
import { OverviewPage } from './features/overview/OverviewPage.tsx';
import { TransactionsPage } from './features/transactions/TransactionsPage.tsx';
import { TransactionDetailPage } from './features/transactions/TransactionDetailPage.tsx';
import { InvestigationsPage } from './features/investigations/InvestigationsPage.tsx';
import { ReviewQueuePage } from './features/review-queue/ReviewQueuePage.tsx';
import { CustomersPage } from './features/customers/CustomersPage.tsx';
import { DevicesPage } from './features/devices/DevicesPage.tsx';
import { IpIntelligencePage } from './features/ip-intelligence/IpIntelligencePage.tsx';
import { RulesPage } from './features/rules/RulesPage.tsx';
import { AnalyticsPage } from './features/analytics/AnalyticsPage.tsx';
import { AuditLogsPage } from './features/audit-logs/AuditLogsPage.tsx';
import { SettingsPage } from './features/settings/SettingsPage.tsx';

export function App() {
  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<Navigate to="/overview" replace />} />
        <Route path="/overview" element={<OverviewPage />} />
        <Route path="/transactions" element={<TransactionsPage />} />
        <Route path="/transactions/:transactionId" element={<TransactionDetailPage />} />
        <Route path="/investigations" element={<InvestigationsPage />} />
        <Route path="/review-queue" element={<ReviewQueuePage />} />
        <Route path="/customers" element={<CustomersPage />} />
        <Route path="/devices" element={<DevicesPage />} />
        <Route path="/ip-intelligence" element={<IpIntelligencePage />} />
        <Route path="/rules" element={<RulesPage />} />
        <Route path="/analytics" element={<AnalyticsPage />} />
        <Route path="/audit-logs" element={<AuditLogsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/overview" replace />} />
      </Routes>
    </AppShell>
  );
}
