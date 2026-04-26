import { useState, useMemo } from 'react';

// Types
interface MetricCard {
  readonly label: string;
  readonly value: string;
  readonly change: string;
  readonly changeType: 'positive' | 'negative' | 'neutral';
}

interface TenantRow {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly plan: 'STARTER' | 'GROWTH' | 'ENTERPRISE';
  readonly status: 'TRIAL' | 'ACTIVE' | 'SUSPENDED' | 'CANCELLED';
  readonly mrr: number;
  readonly ridesThisMonth: number;
  readonly driversCount: number;
  readonly createdAt: string;
}

interface RevenueDataPoint {
  readonly month: string;
  readonly mrr: number;
  readonly newMrr: number;
  readonly churn: number;
}

// Mock data for dashboard layout
const METRICS: readonly MetricCard[] = [
  { label: 'Monthly Recurring Revenue', value: '$24,500', change: '+18.2%', changeType: 'positive' },
  { label: 'Active Tenants', value: '47', change: '+5', changeType: 'positive' },
  { label: 'Total Rides (This Month)', value: '142,350', change: '+12.4%', changeType: 'positive' },
  { label: 'Monthly Churn Rate', value: '2.1%', change: '-0.4%', changeType: 'positive' },
  { label: 'Average Revenue Per Tenant', value: '$521', change: '+$38', changeType: 'positive' },
  { label: 'Trial Conversion Rate', value: '34%', change: '+2.1%', changeType: 'positive' },
] as const;

const MOCK_TENANTS: readonly TenantRow[] = [
  { id: '1', name: 'Metro Rides Lagos', slug: 'metro-lagos', plan: 'GROWTH', status: 'ACTIVE', mrr: 499, ridesThisMonth: 8420, driversCount: 120, createdAt: '2026-01-15' },
  { id: '2', name: 'CityMove Bangkok', slug: 'citymove-bkk', plan: 'ENTERPRISE', status: 'ACTIVE', mrr: 2500, ridesThisMonth: 45200, driversCount: 890, createdAt: '2025-11-03' },
  { id: '3', name: 'QuickCab Nairobi', slug: 'quickcab-nrb', plan: 'STARTER', status: 'TRIAL', mrr: 0, ridesThisMonth: 340, driversCount: 12, createdAt: '2026-04-20' },
  { id: '4', name: 'DriveNow Jakarta', slug: 'drivenow-jkt', plan: 'GROWTH', status: 'ACTIVE', mrr: 499, ridesThisMonth: 6100, driversCount: 85, createdAt: '2026-02-08' },
  { id: '5', name: 'RapidGo Bogota', slug: 'rapidgo-bog', plan: 'STARTER', status: 'ACTIVE', mrr: 99, ridesThisMonth: 780, driversCount: 22, createdAt: '2026-03-12' },
] as const;

// Components
function StatusBadge({ status }: { readonly status: string }) {
  const styles: Record<string, string> = {
    ACTIVE: 'bg-green-100 text-green-700',
    TRIAL: 'bg-blue-100 text-blue-700',
    SUSPENDED: 'bg-yellow-100 text-yellow-700',
    CANCELLED: 'bg-red-100 text-red-700',
  };

  return (
    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${styles[status] || 'bg-gray-100 text-gray-700'}`}>
      {status}
    </span>
  );
}

function PlanBadge({ plan }: { readonly plan: string }) {
  const styles: Record<string, string> = {
    STARTER: 'bg-gray-100 text-gray-700',
    GROWTH: 'bg-purple-100 text-purple-700',
    ENTERPRISE: 'bg-indigo-100 text-indigo-700',
  };

  return (
    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${styles[plan] || 'bg-gray-100 text-gray-700'}`}>
      {plan}
    </span>
  );
}

type TabId = 'overview' | 'tenants' | 'revenue' | 'health' | 'flags';

export function SaasAdminDashboard() {
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [tenantSearch, setTenantSearch] = useState('');

  const filteredTenants = useMemo(() => {
    if (!tenantSearch) return MOCK_TENANTS;
    const q = tenantSearch.toLowerCase();
    return MOCK_TENANTS.filter(
      (t) => t.name.toLowerCase().includes(q) || t.slug.includes(q)
    );
  }, [tenantSearch]);

  const tabs: readonly { id: TabId; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'tenants', label: 'Tenants' },
    { id: 'revenue', label: 'Revenue' },
    { id: 'health', label: 'System Health' },
    { id: 'flags', label: 'Feature Flags' },
  ];

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <div>
            <h1 className="text-xl font-bold text-gray-900">
              RideFlow <span className="text-blue-600">Platform Admin</span>
            </h1>
            <p className="text-sm text-gray-500">Super Admin Dashboard</p>
          </div>
          <div className="flex items-center gap-4">
            <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-medium text-green-700">
              All Systems Operational
            </span>
            <button
              type="button"
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
              aria-label="Admin profile"
            >
              Admin
            </button>
          </div>
        </div>
      </header>

      {/* Tabs */}
      <nav className="border-b border-gray-200 bg-white" aria-label="Dashboard navigation">
        <div className="mx-auto max-w-7xl px-6">
          <div className="flex gap-8">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`border-b-2 py-3 text-sm font-medium transition ${
                  activeTab === tab.id
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-gray-500 hover:text-gray-700'
                }`}
                aria-current={activeTab === tab.id ? 'page' : undefined}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </nav>

      {/* Content */}
      <main className="mx-auto max-w-7xl px-6 py-8">
        {activeTab === 'overview' && (
          <div>
            {/* Metrics Grid */}
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {METRICS.map((metric) => (
                <div key={metric.label} className="rounded-xl border border-gray-200 bg-white p-6">
                  <p className="text-sm text-gray-500">{metric.label}</p>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-2xl font-bold text-gray-900">{metric.value}</span>
                    <span className={`text-sm font-medium ${
                      metric.changeType === 'positive' ? 'text-green-600' : 'text-red-600'
                    }`}>
                      {metric.change}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Recent Tenants */}
            <div className="mt-8">
              <h2 className="mb-4 text-lg font-semibold text-gray-900">Recent Tenants</h2>
              <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th scope="col" className="px-6 py-3 text-left text-xs font-medium uppercase text-gray-500">Tenant</th>
                      <th scope="col" className="px-6 py-3 text-left text-xs font-medium uppercase text-gray-500">Plan</th>
                      <th scope="col" className="px-6 py-3 text-left text-xs font-medium uppercase text-gray-500">Status</th>
                      <th scope="col" className="px-6 py-3 text-right text-xs font-medium uppercase text-gray-500">MRR</th>
                      <th scope="col" className="px-6 py-3 text-right text-xs font-medium uppercase text-gray-500">Rides/mo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {MOCK_TENANTS.map((tenant) => (
                      <tr key={tenant.id} className="hover:bg-gray-50">
                        <td className="px-6 py-4">
                          <div className="font-medium text-gray-900">{tenant.name}</div>
                          <div className="text-sm text-gray-500">{tenant.slug}.rideflow.io</div>
                        </td>
                        <td className="px-6 py-4"><PlanBadge plan={tenant.plan} /></td>
                        <td className="px-6 py-4"><StatusBadge status={tenant.status} /></td>
                        <td className="px-6 py-4 text-right font-medium text-gray-900">${tenant.mrr}</td>
                        <td className="px-6 py-4 text-right text-gray-600">{tenant.ridesThisMonth.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'tenants' && (
          <div>
            <div className="mb-6 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-gray-900">All Tenants</h2>
              <div className="flex gap-3">
                <input
                  type="text"
                  placeholder="Search tenants..."
                  value={tenantSearch}
                  onChange={(e) => setTenantSearch(e.target.value)}
                  aria-label="Search tenants"
                  className="rounded-lg border border-gray-300 px-4 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
                <button
                  type="button"
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                >
                  Add Tenant
                </button>
              </div>
            </div>
            <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th scope="col" className="px-6 py-3 text-left text-xs font-medium uppercase text-gray-500">Tenant</th>
                    <th scope="col" className="px-6 py-3 text-left text-xs font-medium uppercase text-gray-500">Plan</th>
                    <th scope="col" className="px-6 py-3 text-left text-xs font-medium uppercase text-gray-500">Status</th>
                    <th scope="col" className="px-6 py-3 text-right text-xs font-medium uppercase text-gray-500">MRR</th>
                    <th scope="col" className="px-6 py-3 text-right text-xs font-medium uppercase text-gray-500">Rides/mo</th>
                    <th scope="col" className="px-6 py-3 text-right text-xs font-medium uppercase text-gray-500">Drivers</th>
                    <th scope="col" className="px-6 py-3 text-right text-xs font-medium uppercase text-gray-500">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {filteredTenants.map((tenant) => (
                    <tr key={tenant.id} className="hover:bg-gray-50">
                      <td className="px-6 py-4">
                        <div className="font-medium text-gray-900">{tenant.name}</div>
                        <div className="text-sm text-gray-500">{tenant.slug}.rideflow.io</div>
                      </td>
                      <td className="px-6 py-4"><PlanBadge plan={tenant.plan} /></td>
                      <td className="px-6 py-4"><StatusBadge status={tenant.status} /></td>
                      <td className="px-6 py-4 text-right font-medium">${tenant.mrr}</td>
                      <td className="px-6 py-4 text-right">{tenant.ridesThisMonth.toLocaleString()}</td>
                      <td className="px-6 py-4 text-right">{tenant.driversCount}</td>
                      <td className="px-6 py-4 text-right">
                        <button type="button" className="text-sm text-blue-600 hover:text-blue-800">
                          Manage
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'health' && (
          <div>
            <h2 className="mb-6 text-lg font-semibold text-gray-900">System Health</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[
                { name: 'api-gateway', status: 'healthy', latency: '12ms', uptime: '99.99%' },
                { name: 'auth-service', status: 'healthy', latency: '8ms', uptime: '99.99%' },
                { name: 'ride-service', status: 'healthy', latency: '15ms', uptime: '99.98%' },
                { name: 'payment-service', status: 'healthy', latency: '45ms', uptime: '99.99%' },
                { name: 'matching-service', status: 'healthy', latency: '22ms', uptime: '99.97%' },
                { name: 'billing-service', status: 'healthy', latency: '18ms', uptime: '99.99%' },
                { name: 'tenant-service', status: 'healthy', latency: '10ms', uptime: '99.99%' },
                { name: 'notification-service', status: 'degraded', latency: '120ms', uptime: '99.90%' },
                { name: 'analytics-service', status: 'healthy', latency: '55ms', uptime: '99.95%' },
              ].map((svc) => (
                <div key={svc.name} className="rounded-xl border border-gray-200 bg-white p-4">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-gray-900">{svc.name}</span>
                    <span className={`h-2.5 w-2.5 rounded-full ${
                      svc.status === 'healthy' ? 'bg-green-500' : 'bg-yellow-500'
                    }`} />
                  </div>
                  <div className="mt-2 flex gap-4 text-sm text-gray-500">
                    <span>p95: {svc.latency}</span>
                    <span>Uptime: {svc.uptime}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'flags' && (
          <div>
            <h2 className="mb-6 text-lg font-semibold text-gray-900">Global Feature Flags</h2>
            <div className="space-y-3">
              {[
                { flag: 'ride_pooling', description: 'Enable ride sharing / pooling', enabled: false },
                { flag: 'surge_pricing', description: 'Dynamic surge pricing engine', enabled: true },
                { flag: 'ai_matching', description: 'AI-powered driver matching', enabled: true },
                { flag: 'multi_payment_gateway', description: 'Enable PayPal, Paystack, Flutterwave', enabled: true },
                { flag: 'fare_negotiation', description: 'Allow driver-rider fare negotiation', enabled: false },
                { flag: 'advanced_analytics', description: 'ClickHouse analytics dashboards', enabled: true },
                { flag: 'webhook_api', description: 'External webhook notifications', enabled: false },
                { flag: 'sso_login', description: 'SSO via Google/Azure AD/Okta', enabled: false },
              ].map((item) => (
                <div key={item.flag} className="flex items-center justify-between rounded-lg border border-gray-200 bg-white px-6 py-4">
                  <div>
                    <span className="font-mono text-sm font-medium text-gray-900">{item.flag}</span>
                    <p className="text-sm text-gray-500">{item.description}</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={item.enabled}
                    aria-label={`Toggle ${item.flag}`}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition ${
                      item.enabled ? 'bg-blue-600' : 'bg-gray-300'
                    }`}
                  >
                    <span className={`inline-block h-4 w-4 rounded-full bg-white transition ${
                      item.enabled ? 'translate-x-6' : 'translate-x-1'
                    }`} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default SaasAdminDashboard;
