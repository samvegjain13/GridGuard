import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import ProtectedRoute from './components/ProtectedRoute';
import DashboardLayout from './components/DashboardLayout';
import SimulatorToolbar from './components/SimulatorToolbar';
import LandingPage from './pages/LandingPage';
import { useRealtimeData } from './hooks/useRealtimeData';

const SeeHowPage = lazy(() => import('./pages/SeeHowPage'));

/* Route-level code splitting — each console page loads on demand. */
const Login = lazy(() => import('./pages/Login'));
const BasicDashboard = lazy(() => import('./pages/BasicDashboard'));
const BasicUsageHistory = lazy(() => import('./pages/BasicUsageHistory'));
const BasicRecommendations = lazy(() => import('./pages/BasicRecommendations'));
const BillEstimate = lazy(() => import('./pages/BillEstimate'));
const BudgetGuardian = lazy(() => import('./pages/BudgetGuardian'));
const ProDashboard = lazy(() => import('./pages/ProDashboard'));
const ApplianceMeters = lazy(() => import('./pages/ApplianceMeters'));
const ApplianceHistory = lazy(() => import('./pages/ApplianceHistory'));
const HourlyUsage = lazy(() => import('./pages/HourlyUsage'));
const OccupancyFlowPage = lazy(() => import('./pages/OccupancyFlow'));
const LeakDetectivePage = lazy(() => import('./pages/LeakDetective'));
const SimulatorCalcPage = lazy(() => import('./pages/SimulatorCalc'));
const OptimizePage = lazy(() => import('./pages/OptimizePage'));
const EnterpriseDashboard = lazy(() => import('./pages/EnterpriseDashboard'));
const EnterpriseBuildings = lazy(() => import('./pages/EnterpriseBuildings'));
const EnterpriseFloorZones = lazy(() => import('./pages/EnterpriseFloorZones'));
const EnterpriseEquipment = lazy(() => import('./pages/EnterpriseEquipment'));
const FacilityAnomaliesPage = lazy(() => import('./pages/FacilityAnomalies'));
const EnterpriseForecast = lazy(() => import('./pages/EnterpriseForecast'));
const EnterpriseReports = lazy(() => import('./pages/EnterpriseReports'));
const EnterpriseTeam = lazy(() => import('./pages/EnterpriseTeam'));
const EnergyScorePage = lazy(() => import('./pages/EnergyScorePage'));
const AlertsPage = lazy(() => import('./pages/AlertsPage'));
const BenchmarksPage = lazy(() => import('./pages/BenchmarksPage'));
const SubscriptionPage = lazy(() => import('./pages/SubscriptionPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));

function RouteFallback() {
  return (
    <div style={{ minHeight: '60vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.8rem' }}>
      <span className="live-dot" />
      <span className="mono-data" style={{ fontSize: '0.625rem', color: 'var(--text-tertiary)', letterSpacing: '0.14em' }}>
        LOADING CONSOLE…
      </span>
    </div>
  );
}

function DashboardRouter() {
  const { user } = useAuth();
  const { readings, connState } = useRealtimeData();
  const tier = user?.effective_tier || 'BASIC';

  const MainDash = () => {
    switch (tier) {
      case 'ENTERPRISE':
        return <EnterpriseDashboard readings={readings} />;
      case 'PRO':
        return <ProDashboard readings={readings} />;
      default:
        return <BasicDashboard readings={readings} />;
    }
  };

  return (
    <DashboardLayout connState={connState}>
      <Routes>
        <Route index element={<MainDash />} />

        {/* Tier-Specific Routes */}
        {/* 1. BASIC HOUSEHOLD ROUTES */}
        <Route path="history" element={<BasicUsageHistory />} />
        <Route path="bill" element={<BillEstimate readings={readings} />} />
        <Route path="budget" element={<BudgetGuardian />} />
        <Route path="alerts" element={<AlertsPage />} />
        <Route path="recommendations" element={<BasicRecommendations />} />

        {/* 2. PRO APPLIANCE INTELLIGENCE ROUTES */}
        <Route path="appliances" element={<ApplianceMeters readings={readings} />} />
        <Route path="appliance-history" element={<ApplianceHistory />} />
        <Route path="hourly" element={<HourlyUsage />} />
        <Route path="occupancy-flow" element={<OccupancyFlowPage />} />
        <Route path="leaks" element={<LeakDetectivePage />} />
        <Route path="simulator-calc" element={<SimulatorCalcPage />} />
        <Route path="optimize" element={<OptimizePage />} />

        {/* 3. ENTERPRISE MULTI-FACILITY & PORTFOLIO ROUTES */}
        <Route path="buildings" element={<EnterpriseBuildings />} />
        <Route path="floormap" element={<EnterpriseFloorZones />} />
        <Route path="equipment" element={<EnterpriseEquipment />} />
        <Route path="anomalies" element={<FacilityAnomaliesPage />} />
        <Route path="forecast" element={<EnterpriseForecast />} />
        <Route path="benchmarks" element={<BenchmarksPage />} />
        <Route path="energy-score" element={<EnergyScorePage />} />
        <Route path="reports" element={<EnterpriseReports />} />
        <Route path="team" element={<EnterpriseTeam />} />

        {/* Shared: plan management on every tier */}
        <Route path="subscription" element={<SubscriptionPage />} />

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      <SimulatorToolbar />
    </DashboardLayout>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <AuthProvider>
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              {/* Public landing page — the first impression */}
              <Route path="/" element={<LandingPage />} />
              <Route path="/see-how-it-works" element={<SeeHowPage />} />
              <Route path="/login" element={<Login />} />
              <Route
                path="/dashboard/*"
                element={
                  <ProtectedRoute>
                    <DashboardRouter />
                  </ProtectedRoute>
                }
              />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  );
}
