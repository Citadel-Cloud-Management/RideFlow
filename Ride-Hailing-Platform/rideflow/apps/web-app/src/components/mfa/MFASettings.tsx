/**
 * MFA Settings Component
 * Allows users to manage their MFA configuration
 */

import React, { useState, useEffect } from 'react';

interface MFAMethod {
  id: string;
  name: string;
  description: string;
  icon: string;
  enabled: boolean;
  isPrimary: boolean;
}

interface MFASettingsProps {
  onSetupMFA: () => void;
}

export const MFASettings: React.FC<MFASettingsProps> = ({ onSetupMFA }) => {
  const [mfaEnabled, setMfaEnabled] = useState(false);
  const [methods, setMethods] = useState<MFAMethod[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showDisableConfirm, setShowDisableConfirm] = useState(false);
  const [verificationCode, setVerificationCode] = useState('');
  const [disabling, setDisabling] = useState(false);

  useEffect(() => {
    fetchSettings();
  }, []);

  const fetchSettings = async () => {
    try {
      const response = await fetch('/api/v1/mfa/settings', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
      });

      const data = await response.json();

      if (response.ok) {
        setMfaEnabled(data.data.enabled);

        // Map methods to display format
        const methodsMap: Record<string, { name: string; description: string; icon: string }> = {
          totp: {
            name: 'Authenticator App',
            description: 'Google Authenticator, Authy, etc.',
            icon: '📱',
          },
          sms: {
            name: 'SMS',
            description: 'Text message verification',
            icon: '💬',
          },
          email: {
            name: 'Email',
            description: 'Email verification codes',
            icon: '📧',
          },
          webauthn: {
            name: 'Security Key',
            description: 'Hardware security key',
            icon: '🔐',
          },
        };

        const mappedMethods = (data.data.methods || []).map((methodId: string) => ({
          id: methodId,
          ...methodsMap[methodId],
          enabled: true,
          isPrimary: methodId === data.data.primaryMethod,
        }));

        setMethods(mappedMethods);
      } else {
        setError('Failed to load settings');
      }
    } catch (err) {
      setError('Network error');
    } finally {
      setLoading(false);
    }
  };

  const handleDisableMFA = async () => {
    if (!verificationCode) {
      setError('Please enter a verification code');
      return;
    }

    setDisabling(true);
    setError('');

    try {
      const response = await fetch('/api/v1/mfa/disable', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
        body: JSON.stringify({ verificationCode }),
      });

      const data = await response.json();

      if (response.ok && data.success) {
        setMfaEnabled(false);
        setMethods([]);
        setShowDisableConfirm(false);
        setVerificationCode('');
      } else {
        setError(data.message || 'Failed to disable MFA');
      }
    } catch (err) {
      setError('Network error');
    } finally {
      setDisabling(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center p-8">
        <div className="animate-spin h-8 w-8 border-4 border-blue-500 border-t-transparent rounded-full" />
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto p-6">
      <div className="bg-white rounded-lg shadow-lg p-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h2 className="text-2xl font-bold text-gray-900">
              Two-Factor Authentication
            </h2>
            <p className="text-gray-600 mt-1">
              Protect your account with an additional layer of security
            </p>
          </div>
          <div className="flex items-center space-x-2">
            <span className="text-sm text-gray-600">Status:</span>
            <span
              className={`px-3 py-1 rounded-full text-sm font-semibold ${
                mfaEnabled
                  ? 'bg-green-100 text-green-800'
                  : 'bg-gray-100 text-gray-800'
              }`}
            >
              {mfaEnabled ? 'Enabled' : 'Disabled'}
            </span>
          </div>
        </div>

        {error && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg">
            <p className="text-sm text-red-800">{error}</p>
          </div>
        )}

        {/* MFA Not Enabled */}
        {!mfaEnabled && (
          <div className="text-center py-12">
            <div className="text-6xl mb-4">🔒</div>
            <h3 className="text-xl font-semibold text-gray-900 mb-2">
              Two-Factor Authentication is not enabled
            </h3>
            <p className="text-gray-600 mb-8">
              Add an extra layer of security to your account by enabling 2FA
            </p>
            <button
              onClick={onSetupMFA}
              className="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-semibold"
            >
              Enable Two-Factor Authentication
            </button>
          </div>
        )}

        {/* MFA Enabled */}
        {mfaEnabled && (
          <div>
            {/* Active Methods */}
            <div className="mb-8">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">
                Active Authentication Methods
              </h3>
              <div className="space-y-4">
                {methods.map((method) => (
                  <div
                    key={method.id}
                    className="flex items-center justify-between p-4 border-2 border-gray-200 rounded-lg"
                  >
                    <div className="flex items-center space-x-4">
                      <span className="text-3xl">{method.icon}</span>
                      <div>
                        <div className="flex items-center space-x-2">
                          <h4 className="font-semibold text-gray-900">
                            {method.name}
                          </h4>
                          {method.isPrimary && (
                            <span className="px-2 py-1 text-xs bg-blue-100 text-blue-800 rounded">
                              Primary
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-gray-600">
                          {method.description}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center space-x-3">
                      <span className="text-sm text-green-600 font-semibold">
                        Active
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Actions */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
              <button
                onClick={onSetupMFA}
                className="p-4 border-2 border-gray-200 rounded-lg hover:border-blue-500 hover:bg-blue-50 transition text-left"
              >
                <div className="flex items-start space-x-3">
                  <span className="text-2xl">➕</span>
                  <div>
                    <h4 className="font-semibold text-gray-900">
                      Add Authentication Method
                    </h4>
                    <p className="text-sm text-gray-600">
                      Set up an additional verification method
                    </p>
                  </div>
                </div>
              </button>

              <button className="p-4 border-2 border-gray-200 rounded-lg hover:border-blue-500 hover:bg-blue-50 transition text-left">
                <div className="flex items-start space-x-3">
                  <span className="text-2xl">🔑</span>
                  <div>
                    <h4 className="font-semibold text-gray-900">
                      View Backup Codes
                    </h4>
                    <p className="text-sm text-gray-600">
                      Access your recovery codes
                    </p>
                  </div>
                </div>
              </button>
            </div>

            {/* Security Recommendations */}
            <div className="mb-8 p-4 bg-blue-50 border border-blue-200 rounded-lg">
              <h4 className="font-semibold text-blue-900 mb-2">
                Security Recommendations
              </h4>
              <ul className="text-sm text-blue-800 space-y-1">
                <li>• Keep your backup codes in a secure location</li>
                <li>• Use an authenticator app for the most secure option</li>
                <li>• Never share your 2FA codes with anyone</li>
                <li>• Review your trusted devices regularly</li>
              </ul>
            </div>

            {/* Disable MFA */}
            {!showDisableConfirm ? (
              <button
                onClick={() => setShowDisableConfirm(true)}
                className="text-red-600 hover:text-red-800 text-sm font-semibold"
              >
                Disable Two-Factor Authentication
              </button>
            ) : (
              <div className="p-6 border-2 border-red-200 bg-red-50 rounded-lg">
                <h4 className="font-semibold text-red-900 mb-2">
                  Disable Two-Factor Authentication
                </h4>
                <p className="text-sm text-red-800 mb-4">
                  This will make your account less secure. You'll need to verify
                  your identity with a verification code.
                </p>
                <div className="mb-4">
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Verification Code
                  </label>
                  <input
                    type="text"
                    value={verificationCode}
                    onChange={(e) =>
                      setVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                    }
                    placeholder="000000"
                    maxLength={6}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg text-center text-xl font-mono focus:ring-2 focus:ring-red-500 focus:border-transparent"
                  />
                </div>
                <div className="flex space-x-3">
                  <button
                    onClick={handleDisableMFA}
                    disabled={verificationCode.length !== 6 || disabling}
                    className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:bg-gray-400"
                  >
                    {disabling ? 'Disabling...' : 'Confirm Disable'}
                  </button>
                  <button
                    onClick={() => {
                      setShowDisableConfirm(false);
                      setVerificationCode('');
                      setError('');
                    }}
                    className="px-4 py-2 bg-gray-200 text-gray-800 rounded-lg hover:bg-gray-300"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Help Section */}
        <div className="mt-8 pt-6 border-t border-gray-200">
          <h4 className="font-semibold text-gray-900 mb-2">Need Help?</h4>
          <p className="text-sm text-gray-600">
            If you've lost access to your authentication method, contact support
            with your account details and backup codes.
          </p>
        </div>
      </div>
    </div>
  );
};
