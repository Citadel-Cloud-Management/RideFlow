import { useState } from 'react';
import toast from 'react-hot-toast';

export function SettingsPage() {
  const [settings, setSettings] = useState({
    companyName: 'RideFlow',
    supportEmail: 'support@rideflow.app',
    supportPhone: '+234 800 123 4567',

    baseFareEconomy: 300,
    baseFareComfort: 500,
    baseFarePremium: 800,
    perKmRate: 100,
    perMinRate: 20,
    minimumFare: 500,

    commissionRate: 20,
    driverMinPayout: 1000,

    maxSurgeMultiplier: 3.0,
    surgeThreshold: 0.8,

    enableNotifications: true,
    enableSMS: true,
    enableEmails: true,
  });

  const handleSave = () => {
    toast.success('Settings saved successfully');
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Settings</h1>
        <p className="text-gray-500 mt-1">Configure platform settings</p>
      </div>

      {/* General Settings */}
      <div className="card p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">General Settings</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Company Name
            </label>
            <input
              type="text"
              value={settings.companyName}
              onChange={(e) => setSettings({ ...settings, companyName: e.target.value })}
              className="input"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Support Email
            </label>
            <input
              type="email"
              value={settings.supportEmail}
              onChange={(e) => setSettings({ ...settings, supportEmail: e.target.value })}
              className="input"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Support Phone
            </label>
            <input
              type="text"
              value={settings.supportPhone}
              onChange={(e) => setSettings({ ...settings, supportPhone: e.target.value })}
              className="input"
            />
          </div>
        </div>
      </div>

      {/* Pricing Settings */}
      <div className="card p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Pricing Settings</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Base Fare - Economy (₦)
            </label>
            <input
              type="number"
              value={settings.baseFareEconomy}
              onChange={(e) => setSettings({ ...settings, baseFareEconomy: Number(e.target.value) })}
              className="input"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Base Fare - Comfort (₦)
            </label>
            <input
              type="number"
              value={settings.baseFareComfort}
              onChange={(e) => setSettings({ ...settings, baseFareComfort: Number(e.target.value) })}
              className="input"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Base Fare - Premium (₦)
            </label>
            <input
              type="number"
              value={settings.baseFarePremium}
              onChange={(e) => setSettings({ ...settings, baseFarePremium: Number(e.target.value) })}
              className="input"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Per Kilometer Rate (₦)
            </label>
            <input
              type="number"
              value={settings.perKmRate}
              onChange={(e) => setSettings({ ...settings, perKmRate: Number(e.target.value) })}
              className="input"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Per Minute Rate (₦)
            </label>
            <input
              type="number"
              value={settings.perMinRate}
              onChange={(e) => setSettings({ ...settings, perMinRate: Number(e.target.value) })}
              className="input"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Minimum Fare (₦)
            </label>
            <input
              type="number"
              value={settings.minimumFare}
              onChange={(e) => setSettings({ ...settings, minimumFare: Number(e.target.value) })}
              className="input"
            />
          </div>
        </div>
      </div>

      {/* Commission Settings */}
      <div className="card p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Commission & Payouts</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Platform Commission (%)
            </label>
            <input
              type="number"
              value={settings.commissionRate}
              onChange={(e) => setSettings({ ...settings, commissionRate: Number(e.target.value) })}
              className="input"
              max={100}
              min={0}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Minimum Driver Payout (₦)
            </label>
            <input
              type="number"
              value={settings.driverMinPayout}
              onChange={(e) => setSettings({ ...settings, driverMinPayout: Number(e.target.value) })}
              className="input"
            />
          </div>
        </div>
      </div>

      {/* Surge Pricing */}
      <div className="card p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Surge Pricing</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Maximum Surge Multiplier
            </label>
            <input
              type="number"
              value={settings.maxSurgeMultiplier}
              onChange={(e) => setSettings({ ...settings, maxSurgeMultiplier: Number(e.target.value) })}
              className="input"
              step={0.1}
              min={1}
              max={5}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Surge Activation Threshold
            </label>
            <input
              type="number"
              value={settings.surgeThreshold}
              onChange={(e) => setSettings({ ...settings, surgeThreshold: Number(e.target.value) })}
              className="input"
              step={0.1}
              min={0}
              max={1}
            />
            <p className="text-xs text-gray-500 mt-1">
              Surge activates when driver availability falls below this ratio
            </p>
          </div>
        </div>
      </div>

      {/* Notification Settings */}
      <div className="card p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Notifications</h2>
        <div className="space-y-4">
          <label className="flex items-center gap-3">
            <input
              type="checkbox"
              checked={settings.enableNotifications}
              onChange={(e) => setSettings({ ...settings, enableNotifications: e.target.checked })}
              className="w-4 h-4 text-primary-600 rounded"
            />
            <span className="text-gray-700">Enable Push Notifications</span>
          </label>
          <label className="flex items-center gap-3">
            <input
              type="checkbox"
              checked={settings.enableSMS}
              onChange={(e) => setSettings({ ...settings, enableSMS: e.target.checked })}
              className="w-4 h-4 text-primary-600 rounded"
            />
            <span className="text-gray-700">Enable SMS Notifications</span>
          </label>
          <label className="flex items-center gap-3">
            <input
              type="checkbox"
              checked={settings.enableEmails}
              onChange={(e) => setSettings({ ...settings, enableEmails: e.target.checked })}
              className="w-4 h-4 text-primary-600 rounded"
            />
            <span className="text-gray-700">Enable Email Notifications</span>
          </label>
        </div>
      </div>

      {/* Save Button */}
      <div className="flex justify-end">
        <button onClick={handleSave} className="btn-primary px-8">
          Save Changes
        </button>
      </div>
    </div>
  );
}
