import { Routes, Route, Navigate } from 'react-router-dom';
import { LandingPage } from './pages/LandingPage';

function Placeholder({ title }: { readonly title: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50">
      <div className="text-center">
        <h1 className="text-3xl font-bold text-gray-900">{title}</h1>
        <p className="mt-2 text-gray-600">Coming soon</p>
        <a href="/" className="mt-4 inline-block text-sm text-blue-600 hover:text-blue-800">
          Back to Home
        </a>
      </div>
    </div>
  );
}

function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/signup" element={<Placeholder title="Sign Up" />} />
      <Route path="/login" element={<Placeholder title="Sign In" />} />
      <Route path="/pricing" element={<Placeholder title="Pricing" />} />
      <Route path="/contact" element={<Placeholder title="Contact Sales" />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
