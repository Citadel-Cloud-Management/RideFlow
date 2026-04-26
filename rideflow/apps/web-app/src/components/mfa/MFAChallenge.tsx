/**
 * MFA Challenge Component
 * Displayed during login to verify MFA code
 */

import React, { useState, useEffect } from 'react';

interface MFAChallengeProps {
  challengeId: string;
  method: 'totp' | 'sms' | 'email' | 'webauthn';
  onSuccess: (token: string) => void;
  onCancel: () => void;
  onUseBackupCode: () => void;
}

export const MFAChallenge: React.FC<MFAChallengeProps> = ({
  challengeId,
  method,
  onSuccess,
  onCancel,
  onUseBackupCode,
}) => {
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [timeRemaining, setTimeRemaining] = useState(30);

  useEffect(() => {
    // Countdown timer for TOTP
    if (method === 'totp') {
      const interval = setInterval(() => {
        const now = Math.floor(Date.now() / 1000);
        const remaining = 30 - (now % 30);
        setTimeRemaining(remaining);
      }, 1000);

      return () => clearInterval(interval);
    }
  }, [method]);

  useEffect(() => {
    // Resend cooldown timer
    if (resendCooldown > 0) {
      const timeout = setTimeout(() => {
        setResendCooldown(resendCooldown - 1);
      }, 1000);

      return () => clearTimeout(timeout);
    }
  }, [resendCooldown]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (code.length !== 6) {
      setError('Please enter a 6-digit code');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const response = await fetch('/api/v1/mfa/validate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          challengeId,
          code,
        }),
      });

      const data = await response.json();

      if (response.ok && data.success) {
        // Assume the response includes an auth token
        onSuccess(data.token || '');
      } else {
        setError(data.message || 'Invalid verification code');
        setCode('');
      }
    } catch (err) {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (resendCooldown > 0 || method === 'totp') {
      return;
    }

    setLoading(true);
    setError('');

    try {
      // Create a new challenge
      const response = await fetch('/api/v1/mfa/challenge', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      if (response.ok) {
        setResendCooldown(60); // 60 seconds cooldown
        setError('');
      } else {
        setError('Failed to resend code');
      }
    } catch (err) {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const getMethodInfo = () => {
    switch (method) {
      case 'totp':
        return {
          title: 'Enter Authenticator Code',
          description: 'Open your authenticator app and enter the 6-digit code',
          icon: '📱',
        };
      case 'sms':
        return {
          title: 'Enter SMS Code',
          description: 'We sent a 6-digit code to your phone',
          icon: '💬',
        };
      case 'email':
        return {
          title: 'Enter Email Code',
          description: 'We sent a 6-digit code to your email',
          icon: '📧',
        };
      case 'webauthn':
        return {
          title: 'Use Security Key',
          description: 'Insert and tap your security key',
          icon: '🔐',
        };
      default:
        return {
          title: 'Verify Your Identity',
          description: 'Enter your verification code',
          icon: '🔒',
        };
    }
  };

  const methodInfo = getMethodInfo();

  return (
    <div className="max-w-md mx-auto p-6">
      <div className="bg-white rounded-lg shadow-lg p-8">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="text-6xl mb-4">{methodInfo.icon}</div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">
            {methodInfo.title}
          </h2>
          <p className="text-gray-600">{methodInfo.description}</p>
        </div>

        {/* Error Message */}
        {error && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg">
            <p className="text-sm text-red-800">{error}</p>
          </div>
        )}

        {/* Code Input Form */}
        <form onSubmit={handleSubmit}>
          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Verification Code
            </label>
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="000000"
              maxLength={6}
              autoFocus
              className="w-full px-4 py-3 border border-gray-300 rounded-lg text-center text-2xl font-mono tracking-widest focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              disabled={loading}
            />
            {method === 'totp' && (
              <div className="mt-2 flex items-center justify-center space-x-2">
                <div className="flex-1 bg-gray-200 rounded-full h-2">
                  <div
                    className="bg-blue-500 h-2 rounded-full transition-all duration-1000"
                    style={{ width: `${(timeRemaining / 30) * 100}%` }}
                  />
                </div>
                <span className="text-sm text-gray-600 w-8">{timeRemaining}s</span>
              </div>
            )}
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={code.length !== 6 || loading}
            className="w-full px-4 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400 font-semibold"
          >
            {loading ? (
              <span className="flex items-center justify-center">
                <svg className="animate-spin h-5 w-5 mr-3" viewBox="0 0 24 24">
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                    fill="none"
                  />
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                  />
                </svg>
                Verifying...
              </span>
            ) : (
              'Verify'
            )}
          </button>
        </form>

        {/* Resend Code */}
        {(method === 'sms' || method === 'email') && (
          <div className="mt-4 text-center">
            <button
              onClick={handleResend}
              disabled={resendCooldown > 0 || loading}
              className="text-sm text-blue-600 hover:text-blue-800 disabled:text-gray-400"
            >
              {resendCooldown > 0
                ? `Resend code in ${resendCooldown}s`
                : 'Resend code'}
            </button>
          </div>
        )}

        {/* Alternative Options */}
        <div className="mt-8 pt-6 border-t border-gray-200 space-y-3">
          <button
            onClick={onUseBackupCode}
            className="w-full text-sm text-gray-600 hover:text-gray-900"
          >
            Use backup code instead
          </button>
          <button
            onClick={onCancel}
            className="w-full text-sm text-gray-600 hover:text-gray-900"
          >
            Cancel and return to login
          </button>
        </div>

        {/* Help Text */}
        <div className="mt-6 p-4 bg-gray-50 rounded-lg">
          <p className="text-xs text-gray-600">
            Having trouble? Contact support or use one of your backup codes.
          </p>
        </div>
      </div>
    </div>
  );
};

/**
 * Backup Code Challenge Component
 */
interface BackupCodeChallengeProps {
  challengeId: string;
  onSuccess: (token: string) => void;
  onCancel: () => void;
}

export const BackupCodeChallenge: React.FC<BackupCodeChallengeProps> = ({
  challengeId,
  onSuccess,
  onCancel,
}) => {
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!code.trim()) {
      setError('Please enter a backup code');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const response = await fetch('/api/v1/mfa/validate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          challengeId,
          code: code.trim().toUpperCase(),
        }),
      });

      const data = await response.json();

      if (response.ok && data.success) {
        onSuccess(data.token || '');
      } else {
        setError(data.message || 'Invalid backup code');
        setCode('');
      }
    } catch (err) {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto p-6">
      <div className="bg-white rounded-lg shadow-lg p-8">
        <div className="text-center mb-8">
          <div className="text-6xl mb-4">🔑</div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">
            Enter Backup Code
          </h2>
          <p className="text-gray-600">
            Use one of your saved backup codes to verify your identity
          </p>
        </div>

        {error && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg">
            <p className="text-sm text-red-800">{error}</p>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Backup Code
            </label>
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="XXXX-XXXX"
              autoFocus
              className="w-full px-4 py-3 border border-gray-300 rounded-lg text-center text-xl font-mono tracking-wider focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              disabled={loading}
            />
            <p className="mt-2 text-xs text-gray-500 text-center">
              Each backup code can only be used once
            </p>
          </div>

          <button
            type="submit"
            disabled={!code.trim() || loading}
            className="w-full px-4 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400 font-semibold"
          >
            {loading ? 'Verifying...' : 'Verify Backup Code'}
          </button>
        </form>

        <div className="mt-8 pt-6 border-t border-gray-200">
          <button
            onClick={onCancel}
            className="w-full text-sm text-gray-600 hover:text-gray-900"
          >
            Cancel and return to login
          </button>
        </div>
      </div>
    </div>
  );
};
