import { api } from './api';

export interface OAuthProvider {
  provider: 'google' | 'apple' | 'facebook';
  token: string;
}

export interface PasswordResetRequest {
  email: string;
}

export interface PasswordResetConfirm {
  token: string;
  newPassword: string;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

export class AuthService {
  /**
   * Request password reset
   */
  async requestPasswordReset(email: string): Promise<void> {
    await api.post('/auth/password/reset', { email });
  }

  /**
   * Verify password reset token
   */
  async verifyResetToken(token: string): Promise<boolean> {
    try {
      await api.post('/auth/password/reset/verify', { token });
      return true;
    } catch (error) {
      return false;
    }
  }

  /**
   * Confirm password reset with new password
   */
  async confirmPasswordReset(token: string, newPassword: string): Promise<void> {
    await api.post('/auth/password/reset/confirm', {
      token,
      newPassword,
    });
  }

  /**
   * Change password for authenticated user
   */
  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await api.post('/auth/password/change', {
      currentPassword,
      newPassword,
    });
  }

  /**
   * OAuth sign-in
   */
  async oauthSignIn(provider: 'google' | 'apple' | 'facebook', token: string) {
    const response = await api.post(`/auth/oauth/${provider}`, { token });
    return response.data.data;
  }

  /**
   * Send OTP to phone for verification (authenticated users)
   */
  async sendPhoneOTP(phone: string, channel: 'sms' | 'whatsapp' = 'sms'): Promise<void> {
    await api.post('/auth/phone/send-otp', { phone, channel });
  }

  /**
   * Verify phone number for authenticated user
   */
  async verifyPhone(phone: string, otp: string): Promise<void> {
    await api.post('/auth/phone/verify', { phone, otp });
  }

  /**
   * Logout from current device
   */
  async logout(): Promise<void> {
    await api.post('/auth/logout');
  }

  /**
   * Logout from all devices
   */
  async logoutAll(): Promise<void> {
    await api.post('/auth/logout/all');
  }

  /**
   * Verify if a token is valid
   */
  async verifyToken(token: string): Promise<boolean> {
    try {
      const response = await api.post('/auth/verify-token', { token });
      return response.data.valid;
    } catch (error) {
      return false;
    }
  }

  /**
   * Get current authenticated user
   */
  async getCurrentUser() {
    const response = await api.get('/auth/me');
    return response.data.data;
  }
}

export const authService = new AuthService();
export default authService;
