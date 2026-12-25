import React, { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';
import ErrorBoundary from './components/ErrorBoundary';
import DashboardSelector from './pages/DashboardSelector.jsx';
import Login from './pages/Login.jsx';
const AdminDashboard = lazy(() => import('./pages/AdminDashboard.jsx'));
const CustomerDashboard = lazy(() => import('./pages/CustomerDashboard.jsx'));
const MechanicDashboard = lazy(() => import('./pages/MechanicDashboard.jsx'));

function App() {
  return (
    <ErrorBoundary>
      <Suspense fallback={<main className="route-loading" role="status">Opening your workspace…</main>}>
        <Routes>
          <Route path="/" element={<DashboardSelector />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Login key="register" registration />} />
          <Route
            path="/admin"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/customer"
            element={
              <ProtectedRoute allowedRoles={['customer']}>
                <CustomerDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/mechanic"
            element={
              <ProtectedRoute allowedRoles={['mechanic']}>
                <MechanicDashboard />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}

export default App;
