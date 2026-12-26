import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '@/context/AuthContext';
import { ToastProvider } from '@/context/ToastContext';
import { ProtectedRoute } from '@/components/layout/ProtectedRoute';
import { AppLayout } from '@/components/layout/AppLayout';
import { LoginPage } from '@/pages/auth/LoginPage';
import { DashboardPage } from '@/pages/dashboard/DashboardPage';
import { EmployeesPage } from '@/pages/employees/EmployeesPage';
import { EmployeeDetailPage } from '@/pages/employees/EmployeeDetailPage';
import { BrandsPage } from '@/pages/brands/BrandsPage';
import { BrandDetailPage } from '@/pages/brands/BrandDetailPage';
import { PodsPage } from '@/pages/pods/PodsPage';
import { PodDetailPage } from '@/pages/pods/PodDetailPage';
import { ProcessesPage } from '@/pages/processes/ProcessesPage';
import { ProcessDetailPage } from '@/pages/processes/ProcessDetailPage';
import { AssignmentsPage } from '@/pages/assignments/AssignmentsPage';
import { WorkingRulesPage } from '@/pages/working-rules/WorkingRulesPage';
import { LeavesHolidaysPage } from '@/pages/leaves-holidays/LeavesHolidaysPage';
import { MonthlyRosterPage } from '@/pages/roster/MonthlyRosterPage';
import { ConflictsPage } from '@/pages/conflicts/ConflictsPage';
import { ReportsPage } from '@/pages/reports/ReportsPage';

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />

            <Route
              element={
                <ProtectedRoute>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/employees" element={<EmployeesPage />} />
              <Route path="/employees/:id" element={<EmployeeDetailPage />} />
              <Route path="/brands" element={<BrandsPage />} />
              <Route path="/brands/:id" element={<BrandDetailPage />} />
              <Route path="/pods" element={<PodsPage />} />
              <Route path="/pods/:id" element={<PodDetailPage />} />
              <Route path="/processes" element={<ProcessesPage />} />
              <Route path="/processes/:id" element={<ProcessDetailPage />} />
              <Route path="/assignments" element={<AssignmentsPage />} />
              <Route path="/working-rules" element={<WorkingRulesPage />} />
              <Route path="/leaves-holidays" element={<LeavesHolidaysPage />} />
              <Route path="/roster" element={<MonthlyRosterPage />} />
              <Route path="/conflicts" element={<ConflictsPage />} />
              <Route path="/reports" element={<ReportsPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  );
}
