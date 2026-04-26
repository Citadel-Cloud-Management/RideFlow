import { Routes, Route, Navigate } from 'react-router-dom';
import { SaasAdminDashboard } from './pages/SaasAdminDashboard';

function Placeholder({ title }: { readonly title: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50">
      <div className="text-center">
        <h1 className="text-3xl font-bold text-gray-900">{title}</h1>
        <p className="mt-2 text-gray-600">Coming soon</p>
        <a href="/" className="mt-4 inline-block text-sm text-blue-600 hover:text-blue-800">
          Back to Dashboard
        </a>
      </div>
    </div>
  );
}

function App() {
  return (
    <Routes>
      <Route path="/" element={<SaasAdminDashboard />} />
      <Route path="/tenants" element={<Placeholder title="Tenant Management" />} />
      <Route path="/revenue" element={<Placeholder title="Revenue Analytics" />} />
      <Route path="/health" element={<Placeholder title="System Health" />} />
      <Route path="/flags" element={<Placeholder title="Feature Flags" />} />
      <Route path="/audit" element={<Placeholder title="Audit Log" />} />
      <Route path="/login" element={<Placeholder title="Admin Login" />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
