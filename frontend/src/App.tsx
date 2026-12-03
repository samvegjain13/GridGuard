import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import ProtectedRoute from './components/ProtectedRoute';
import DashboardLayout from './components/DashboardLayout';
import SimulatorToolbar from './components/SimulatorToolbar';
import Login from './pages/Login';

// Dedicated Basic Household Pages
import BasicDashboard from './pages/BasicDashboard';
import BasicUsageHistory from './pages/BasicUsageHistory';
import BasicRecommendations from './pages/BasicRecommendations';
import BillEstimate from './pages/BillEstimate';
import BudgetGuardian from './pages/BudgetGuardian';

// Dedicated Pro Appliance Intelligence Pages
import ProDashboard from './pages/ProDashboard';
import ApplianceMeters from './pages/ApplianceMeters';
import ApplianceHistory from './pages/ApplianceHistory';
import HourlyUsage from './pages/HourlyUsage';
import OccupancyFlowPage from './pages/OccupancyFlow';
import LeakDetectivePage from './pages/LeakDetective';
import SimulatorCalcPage from './pages/SimulatorCalc';
import OptimizePage from './pages/OptimizePage';

// Dedicated Enterprise Organization & Multi-Facility Pages
import EnterpriseDashboard from './pages/EnterpriseDashboard';
import EnterpriseBuildings from './pages/EnterpriseBuildings';
import EnterpriseFloorZones from './pages/EnterpriseFloorZones';
import EnterpriseEquipment from './pages/EnterpriseEquipment';
import EnterpriseForecast from './pages/EnterpriseForecast';
import EnterpriseReports from './pages/EnterpriseReports';
import EnterpriseTeam from './pages/EnterpriseTeam';

// Shared Auxiliary
import AlertsPage from './pages/AlertsPage';
import BenchmarksPage from './pages/BenchmarksPage';
import SubscriptionPage from './pages/SubscriptionPage';
import LandingPage from './pages/LandingPage';
import SeeHowPage from './pages/SeeHowPage';
import EnergyScorePage from './pages/EnergyScorePage';
import { useRealtimeData } from './hooks/useRealtimeData';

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
        <Route path="forecast" element={<EnterpriseForecast />} />
        <Route path="benchmarks" element={<BenchmarksPage />} />
        <Route path="energy-score" element={<EnergyScorePage />} />
        <Route path="reports" element={<EnterpriseReports />} />
        <Route path="team" element={<EnterpriseTeam />} />

        {/* Shared: plan management on every tier */}
        <Route path="subscription" element={<SubscriptionPage />} />

        <Route path="*" element={<Navigate to="/dashboard" replace />} />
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
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  );
}
