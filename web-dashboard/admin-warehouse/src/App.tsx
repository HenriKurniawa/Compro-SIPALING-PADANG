import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { USE_MOCK } from './api';
import { WarehouseProvider, useWarehouse } from './context/WarehouseContext';
import { DashboardLayout } from './components/layout/DashboardLayout';
import {
  LoginPage,
  ActivatePage,
  DashboardPage,
  StockInPage,
  StockInFormPage,
  StockInDetailPage,
  StockOutPage,
  StockOutFormPage,
  StockOutDetailPage,
  ReportsPage,
  RidersPage,
  MenusPage,
  ProfilePage,
} from './pages';

// Protected Route Wrapper
const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loadError } = useWarehouse();
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return (
    <DashboardLayout>
      {loadError && (
        <div role="alert" className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
          Data gudang gagal dimuat: {loadError}. Muat ulang halaman untuk mencoba lagi.
        </div>
      )}
      {children}
    </DashboardLayout>
  );
};

// Auth Route Wrapper (redirects to home if already logged in)
const AuthRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useWarehouse();
  if (user) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
};

export const App: React.FC = () => {
  return (
    <WarehouseProvider>
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <Routes>
          {/* Public Auth Routes */}
          <Route
            path="/login"
            element={
              <AuthRoute>
                <LoginPage />
              </AuthRoute>
            }
          />
          <Route
            path="/activate"
            element={
              <AuthRoute>
                {USE_MOCK ? <ActivatePage /> : <Navigate to="/login" replace />}
              </AuthRoute>
            }
          />

          {/* Protected Dashboard Routes */}
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <DashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/stock-in"
            element={
              <ProtectedRoute>
                <StockInPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/stock-in/new"
            element={
              <ProtectedRoute>
                <StockInFormPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/stock-in/:id"
            element={
              <ProtectedRoute>
                <StockInDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/stock-out"
            element={
              <ProtectedRoute>
                <StockOutPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/stock-out/new"
            element={
              <ProtectedRoute>
                <StockOutFormPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/stock-out/:id"
            element={
              <ProtectedRoute>
                <StockOutDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/reports"
            element={
              <ProtectedRoute>
                <ReportsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/menus"
            element={
              <ProtectedRoute>
                <MenusPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/riders"
            element={
              <ProtectedRoute>
                <RidersPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <ProfilePage />
              </ProtectedRoute>
            }
          />

          {/* Catch-all Fallback */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </WarehouseProvider>
  );
};

export default App;
