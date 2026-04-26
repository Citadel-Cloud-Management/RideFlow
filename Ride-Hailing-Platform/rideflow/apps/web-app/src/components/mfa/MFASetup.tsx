/**
 * MFA Setup Component
 * Wizard for setting up Multi-Factor Authentication
 */

import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';

interface MFASetupProps {
  onComplete: () => void;
  onCancel: () => void;
}

type MFAMethod = 'totp' | 'sms' | 'email';
type SetupStep = 'select' | 'configure' | 'verify' | 'backup';

interface SetupData {
  qrCode?: string;
  secret?: string;
  backupCodes?: string[];
}

export const MFASetup: React.FC<MFASetupProps> = ({ onComplete, onCancel }) => {
  const [currentStep, setCurrentStep] = useState<SetupStep>('select');
  const [selectedMethod, setSelectedMethod] = useState<MFAMethod>('totp');
  const [setupData, setSetupData] = useState<SetupData>({});
  const [verificationCode, setVerificationCode] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const methods = [
    {
      id: 'totp' as MFAMethod,
      name: 'Authenticator App',
      description: 'Use Google Authenticator, Authy, or similar apps',
      icon: '📱',
      recommended: true,
    },
    {
      id: 'sms' as MFAMethod,
      name: 'SMS',
      description: 'Receive codes via text message',
      icon: '💬',
    },
    {
      id: 'email' as MFAMethod,
      name: 'Email',
      description: 'Receive codes via email',
      icon: '📧',
    },
  ];

  const handleMethodSelect = (method: MFAMethod) => {
    setSelectedMethod(method);
    setCurrentStep('configure');
    setupMethod(method);
  };

  const setupMethod = async (method: MFAMethod) => {
    setLoading(true);
    setError('');

    try {
      let endpoint = '';
      let body = {};

      switch (method) {
        case 'totp':
          endpoint = '/api/v1/mfa/setup/totp';
          body = { email: email || 'user@example.com' };
          break;
        case 'sms':
          endpoint = '/api/v1/mfa/setup/sms';
          body = { phoneNumber };
          break;
        case 'email':
          endpoint = '/api/v1/mfa/setup/email';
          body = { email };
          break;
      }

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
        body: JSON.stringify(body),
      });

      const data = await response.json();

      if (response.ok) {
        setSetupData(data.data);
        setCurrentStep('verify');
      } else {
        setError(data.message || 'Failed to setup MFA');
      }
    } catch (err) {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async () => {
    setLoading(true);
    setError('');

    try {
      const response = await fetch('/api/v1/mfa/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
        body: JSON.stringify({
          method: selectedMethod,
          code: verificationCode,
        }),
      });

      const data = await response.json();

      if (response.ok && data.success) {
        if (setupData.backupCodes && setupData.backupCodes.length > 0) {
          setCurrentStep('backup');
        } else {
          onComplete();
        }
      } else {
        setError(data.message || 'Invalid verification code');
      }
    } catch (err) {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleBackupCodesAcknowledged = () => {
    onComplete();
  };

  const downloadBackupCodes = () => {
    const text = setupData.backupCodes?.join('\n') || '';
    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'rideflow-backup-codes.txt';
    a.click();
  };

  const copyBackupCodes = () => {
    const text = setupData.backupCodes?.join('\n') || '';
    navigator.clipboard.writeText(text);
  };

  return (
    <div className="max-w-2xl mx-auto p-6">
      <div className="bg-white rounded-lg shadow-lg p-8">
        {/* Header */}
        <div className="mb-8">
          <h2 className="text-2xl font-bold text-gray-900 mb-2">
            Set Up Two-Factor Authentication
          </h2>
          <div className="flex items-center space-x-2 text-sm text-gray-600">
            <div className={`h-2 w-2 rounded-full ${currentStep === 'select' ? 'bg-blue-500' : 'bg-gray-300'}`} />
            <div className={`h-2 w-2 rounded-full ${currentStep === 'configure' ? 'bg-blue-500' : 'bg-gray-300'}`} />
            <div className={`h-2 w-2 rounded-full ${currentStep === 'verify' ? 'bg-blue-500' : 'bg-gray-300'}`} />
            <div className={`h-2 w-2 rounded-full ${currentStep === 'backup' ? 'bg-blue-500' : 'bg-gray-300'}`} />
          </div>
        </div>

        {/* Error Message */}
        {error && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg">
            <p className="text-sm text-red-800">{error}</p>
          </div>
        )}

        {/* Step: Select Method */}
        {currentStep === 'select' && (
          <div>
            <p className="text-gray-600 mb-6">
              Choose your preferred two-factor authentication method:
            </p>
            <div className="space-y-4">
              {methods.map((method) => (
                <button
                  key={method.id}
                  onClick={() => handleMethodSelect(method.id)}
                  className="w-full p-4 border-2 border-gray-200 rounded-lg hover:border-blue-500 hover:bg-blue-50 transition text-left"
                >
                  <div className="flex items-start space-x-4">
                    <span className="text-3xl">{method.icon}</span>
                    <div className="flex-1">
                      <div className="flex items-center space-x-2">
                        <h3 className="font-semibold text-gray-900">{method.name}</h3>
                        {method.recommended && (
                          <span className="px-2 py-1 text-xs bg-green-100 text-green-800 rounded">
                            Recommended
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-gray-600 mt-1">{method.description}</p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Step: Configure */}
        {currentStep === 'configure' && (
          <div>
            {selectedMethod === 'totp' && (
              <div className="text-center">
                <div className="inline-block p-4 bg-gray-50 rounded-lg">
                  <div className="animate-spin h-8 w-8 border-4 border-blue-500 border-t-transparent rounded-full mx-auto" />
                  <p className="mt-4 text-gray-600">Setting up authenticator...</p>
                </div>
              </div>
            )}
            {selectedMethod === 'sms' && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Phone Number
                </label>
                <input
                  type="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="+1234567890"
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
                <button
                  onClick={() => setupMethod('sms')}
                  disabled={!phoneNumber || loading}
                  className="mt-4 w-full px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400"
                >
                  {loading ? 'Sending...' : 'Send Verification Code'}
                </button>
              </div>
            )}
            {selectedMethod === 'email' && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Email Address
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
                <button
                  onClick={() => setupMethod('email')}
                  disabled={!email || loading}
                  className="mt-4 w-full px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400"
                >
                  {loading ? 'Sending...' : 'Send Verification Code'}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Step: Verify */}
        {currentStep === 'verify' && (
          <div>
            {selectedMethod === 'totp' && setupData.qrCode && (
              <div className="space-y-6">
                <div className="text-center">
                  <h3 className="font-semibold text-gray-900 mb-4">
                    Scan QR Code
                  </h3>
                  <div className="inline-block p-4 bg-white border-2 border-gray-200 rounded-lg">
                    <QRCodeSVG value={setupData.qrCode} size={200} />
                  </div>
                  <p className="mt-4 text-sm text-gray-600">
                    Scan this QR code with your authenticator app
                  </p>
                  {setupData.secret && (
                    <div className="mt-4 p-3 bg-gray-50 rounded-lg">
                      <p className="text-xs text-gray-600 mb-1">Manual entry code:</p>
                      <code className="text-sm font-mono">{setupData.secret}</code>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Verification Code
                  </label>
                  <input
                    type="text"
                    value={verificationCode}
                    onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    maxLength={6}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg text-center text-2xl font-mono tracking-widest focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                </div>
              </div>
            )}

            {(selectedMethod === 'sms' || selectedMethod === 'email') && (
              <div>
                <p className="text-gray-600 mb-4">
                  A verification code has been sent to your {selectedMethod === 'sms' ? 'phone' : 'email'}.
                </p>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Verification Code
                </label>
                <input
                  type="text"
                  value={verificationCode}
                  onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  maxLength={6}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg text-center text-2xl font-mono tracking-widest focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
              </div>
            )}

            <button
              onClick={handleVerify}
              disabled={verificationCode.length !== 6 || loading}
              className="mt-6 w-full px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400"
            >
              {loading ? 'Verifying...' : 'Verify and Enable'}
            </button>
          </div>
        )}

        {/* Step: Backup Codes */}
        {currentStep === 'backup' && (
          <div>
            <div className="mb-6 p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
              <p className="text-sm text-yellow-800 font-semibold">
                Save these backup codes in a secure location!
              </p>
              <p className="text-sm text-yellow-700 mt-1">
                You can use these codes if you lose access to your primary 2FA method.
                Each code can only be used once.
              </p>
            </div>

            <div className="p-4 bg-gray-50 rounded-lg font-mono text-sm space-y-2">
              {setupData.backupCodes?.map((code, index) => (
                <div key={index} className="flex items-center justify-between">
                  <span>{code}</span>
                </div>
              ))}
            </div>

            <div className="mt-6 flex space-x-4">
              <button
                onClick={downloadBackupCodes}
                className="flex-1 px-4 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-700"
              >
                Download
              </button>
              <button
                onClick={copyBackupCodes}
                className="flex-1 px-4 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-700"
              >
                Copy
              </button>
            </div>

            <button
              onClick={handleBackupCodesAcknowledged}
              className="mt-4 w-full px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
            >
              I've Saved My Backup Codes
            </button>
          </div>
        )}

        {/* Footer */}
        <div className="mt-8 pt-6 border-t border-gray-200">
          <button
            onClick={onCancel}
            className="text-gray-600 hover:text-gray-900"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
