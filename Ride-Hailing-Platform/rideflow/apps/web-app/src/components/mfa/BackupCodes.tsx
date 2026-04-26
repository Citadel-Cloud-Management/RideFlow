/**
 * Backup Codes Component
 * Displays and allows regeneration of backup codes
 */

import React, { useState, useEffect } from 'react';

interface BackupCodesProps {
  userId?: string;
}

interface BackupCodesMetadata {
  total: number;
  used: number;
  remaining: number;
  generatedAt: string | null;
}

export const BackupCodes: React.FC<BackupCodesProps> = ({ userId }) => {
  const [codes, setCodes] = useState<string[]>([]);
  const [metadata, setMetadata] = useState<BackupCodesMetadata>({
    total: 0,
    used: 0,
    remaining: 0,
    generatedAt: null,
  });
  const [loading, setLoading] = useState(true);
  const [regenerating, setRegenerating] = useState(false);
  const [error, setError] = useState('');
  const [showConfirmRegenerate, setShowConfirmRegenerate] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetchMetadata();
  }, []);

  const fetchMetadata = async () => {
    try {
      const response = await fetch('/api/v1/mfa/backup-codes/metadata', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
      });

      const data = await response.json();

      if (response.ok) {
        setMetadata(data.data);
      } else {
        setError('Failed to load backup codes metadata');
      }
    } catch (err) {
      setError('Network error');
    } finally {
      setLoading(false);
    }
  };

  const handleRegenerate = async () => {
    setRegenerating(true);
    setError('');

    try {
      const response = await fetch('/api/v1/mfa/backup-codes', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
      });

      const data = await response.json();

      if (response.ok) {
        setCodes(data.data.codes);
        setShowConfirmRegenerate(false);
        await fetchMetadata();
      } else {
        setError(data.message || 'Failed to generate backup codes');
      }
    } catch (err) {
      setError('Network error');
    } finally {
      setRegenerating(false);
    }
  };

  const downloadCodes = () => {
    const text = [
      'RideFlow Backup Codes',
      '======================',
      '',
      'Save these codes in a secure location.',
      'Each code can only be used once.',
      '',
      ...codes,
      '',
      `Generated: ${new Date().toLocaleString()}`,
    ].join('\n');

    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rideflow-backup-codes-${Date.now()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyCodes = () => {
    const text = codes.join('\n');
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const printCodes = () => {
    const printWindow = window.open('', '', 'width=600,height=400');
    if (printWindow) {
      printWindow.document.write(`
        <html>
          <head>
            <title>RideFlow Backup Codes</title>
            <style>
              body {
                font-family: monospace;
                padding: 20px;
              }
              h1 {
                font-size: 18px;
                margin-bottom: 20px;
              }
              .code {
                font-size: 16px;
                margin: 10px 0;
                padding: 8px;
                border: 1px solid #ccc;
              }
            </style>
          </head>
          <body>
            <h1>RideFlow Backup Codes</h1>
            <p>Save these codes in a secure location. Each code can only be used once.</p>
            ${codes.map(code => `<div class="code">${code}</div>`).join('')}
            <p>Generated: ${new Date().toLocaleString()}</p>
          </body>
        </html>
      `);
      printWindow.document.close();
      printWindow.print();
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
    <div className="max-w-3xl mx-auto p-6">
      <div className="bg-white rounded-lg shadow-lg p-8">
        {/* Header */}
        <div className="mb-8">
          <h2 className="text-2xl font-bold text-gray-900 mb-2">
            Backup Codes
          </h2>
          <p className="text-gray-600">
            Use backup codes to access your account if you lose your primary 2FA method
          </p>
        </div>

        {error && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg">
            <p className="text-sm text-red-800">{error}</p>
          </div>
        )}

        {/* Metadata Summary */}
        {metadata.total > 0 && !codes.length && (
          <div className="mb-8 p-6 bg-gray-50 rounded-lg">
            <div className="grid grid-cols-3 gap-4 text-center">
              <div>
                <div className="text-3xl font-bold text-gray-900">
                  {metadata.total}
                </div>
                <div className="text-sm text-gray-600 mt-1">Total Codes</div>
              </div>
              <div>
                <div className="text-3xl font-bold text-green-600">
                  {metadata.remaining}
                </div>
                <div className="text-sm text-gray-600 mt-1">Remaining</div>
              </div>
              <div>
                <div className="text-3xl font-bold text-red-600">
                  {metadata.used}
                </div>
                <div className="text-sm text-gray-600 mt-1">Used</div>
              </div>
            </div>
            {metadata.generatedAt && (
              <p className="text-xs text-gray-500 text-center mt-4">
                Generated on {new Date(metadata.generatedAt).toLocaleString()}
              </p>
            )}
          </div>
        )}

        {/* Warning for low codes */}
        {metadata.remaining <= 3 && metadata.remaining > 0 && !codes.length && (
          <div className="mb-6 p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
            <p className="text-sm text-yellow-800 font-semibold">
              Low on backup codes!
            </p>
            <p className="text-sm text-yellow-700 mt-1">
              You have {metadata.remaining} backup code{metadata.remaining !== 1 ? 's' : ''} remaining.
              Consider regenerating new codes.
            </p>
          </div>
        )}

        {/* Display New Codes */}
        {codes.length > 0 && (
          <div>
            <div className="mb-6 p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
              <p className="text-sm text-yellow-800 font-semibold">
                Save these codes immediately!
              </p>
              <p className="text-sm text-yellow-700 mt-1">
                These codes won't be shown again. Store them in a secure location.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 mb-6 p-4 bg-gray-50 rounded-lg">
              {codes.map((code, index) => (
                <div
                  key={index}
                  className="p-3 bg-white border border-gray-200 rounded font-mono text-center text-lg"
                >
                  {code}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-3 mb-6">
              <button
                onClick={downloadCodes}
                className="flex-1 min-w-[150px] px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center justify-center"
              >
                <span className="mr-2">📥</span>
                Download
              </button>
              <button
                onClick={copyCodes}
                className="flex-1 min-w-[150px] px-4 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-700 flex items-center justify-center"
              >
                <span className="mr-2">{copied ? '✓' : '📋'}</span>
                {copied ? 'Copied!' : 'Copy'}
              </button>
              <button
                onClick={printCodes}
                className="flex-1 min-w-[150px] px-4 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-700 flex items-center justify-center"
              >
                <span className="mr-2">🖨️</span>
                Print
              </button>
            </div>

            <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg">
              <h4 className="font-semibold text-blue-900 mb-2">
                How to store backup codes safely:
              </h4>
              <ul className="text-sm text-blue-800 space-y-1">
                <li>• Save them in a password manager</li>
                <li>• Print and store in a secure physical location</li>
                <li>• Never share them with anyone</li>
                <li>• Don't save them in plain text files on your computer</li>
              </ul>
            </div>
          </div>
        )}

        {/* No Codes Generated */}
        {metadata.total === 0 && !codes.length && (
          <div className="text-center py-12">
            <div className="text-6xl mb-4">🔑</div>
            <h3 className="text-xl font-semibold text-gray-900 mb-2">
              No backup codes generated
            </h3>
            <p className="text-gray-600 mb-8">
              Generate backup codes to ensure you can access your account if you lose
              your primary 2FA method
            </p>
            <button
              onClick={handleRegenerate}
              disabled={regenerating}
              className="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400 font-semibold"
            >
              {regenerating ? 'Generating...' : 'Generate Backup Codes'}
            </button>
          </div>
        )}

        {/* Regenerate Codes */}
        {metadata.total > 0 && !codes.length && (
          <div className="mt-8 pt-6 border-t border-gray-200">
            {!showConfirmRegenerate ? (
              <button
                onClick={() => setShowConfirmRegenerate(true)}
                className="text-blue-600 hover:text-blue-800 text-sm font-semibold"
              >
                Regenerate Backup Codes
              </button>
            ) : (
              <div className="p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
                <h4 className="font-semibold text-yellow-900 mb-2">
                  Regenerate Backup Codes?
                </h4>
                <p className="text-sm text-yellow-800 mb-4">
                  This will invalidate all existing backup codes. Make sure you have
                  access to your primary 2FA method.
                </p>
                <div className="flex space-x-3">
                  <button
                    onClick={handleRegenerate}
                    disabled={regenerating}
                    className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400"
                  >
                    {regenerating ? 'Generating...' : 'Confirm Regenerate'}
                  </button>
                  <button
                    onClick={() => setShowConfirmRegenerate(false)}
                    className="px-4 py-2 bg-gray-200 text-gray-800 rounded-lg hover:bg-gray-300"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Help Text */}
        <div className="mt-8 p-4 bg-gray-50 rounded-lg">
          <h4 className="font-semibold text-gray-900 mb-2">
            When to use backup codes
          </h4>
          <p className="text-sm text-gray-600">
            Use backup codes when you don't have access to your primary 2FA method.
            This could be if you lose your phone, switch devices, or your
            authenticator app is unavailable.
          </p>
        </div>
      </div>
    </div>
  );
};
