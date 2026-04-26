import React from 'react';
import { render, fireEvent, waitFor, screen } from '@/test/utils';
import { LoginScreen } from '@/screens/auth/LoginScreen';
import { useAuthStore } from '@/store/authStore';
import { Alert } from 'react-native';

// Mock the auth store
jest.mock('@/store/authStore');

// Mock Alert
jest.spyOn(Alert, 'alert');

describe('LoginScreen', () => {
  const mockNavigation = {
    navigate: jest.fn(),
    goBack: jest.fn(),
  } as any;

  const mockLogin = jest.fn();
  const mockLoginWithPhone = jest.fn();
  const mockClearError = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    (useAuthStore as unknown as jest.Mock).mockReturnValue({
      login: mockLogin,
      loginWithPhone: mockLoginWithPhone,
      clearError: mockClearError,
      isLoading: false,
      error: null,
    });
  });

  describe('Phone Login', () => {
    it('renders phone login form by default', () => {
      render(<LoginScreen />, { withNavigation: false });

      expect(screen.getByPlaceholderText('Phone number')).toBeTruthy();
      expect(screen.getByText('Continue with Phone')).toBeTruthy();
    });

    it('allows switching between phone and email login', () => {
      render(<LoginScreen />, { withNavigation: false });

      const emailToggle = screen.getByText('Email');
      fireEvent.press(emailToggle);

      expect(screen.getByPlaceholderText('Email address')).toBeTruthy();
      expect(screen.getByPlaceholderText('Password')).toBeTruthy();
      expect(screen.getByText('Sign In')).toBeTruthy();
    });

    it('shows error alert when phone number is empty', async () => {
      render(<LoginScreen />, { withNavigation: false });

      const continueButton = screen.getByText('Continue with Phone');
      fireEvent.press(continueButton);

      await waitFor(() => {
        expect(Alert.alert).toHaveBeenCalledWith(
          'Error',
          'Please enter your phone number'
        );
      });
      expect(mockLoginWithPhone).not.toHaveBeenCalled();
    });

    it('formats phone number with country code', async () => {
      render(<LoginScreen />, { withNavigation: false });

      const phoneInput = screen.getByPlaceholderText('Phone number');
      fireEvent.changeText(phoneInput, '08012345678');

      const continueButton = screen.getByText('Continue with Phone');
      fireEvent.press(continueButton);

      await waitFor(() => {
        expect(mockLoginWithPhone).toHaveBeenCalledWith('+2348012345678');
      });
    });

    it('handles phone login success and navigates to OTP screen', async () => {
      const mockNavigate = jest.fn();
      (useAuthStore as unknown as jest.Mock).mockReturnValue({
        login: mockLogin,
        loginWithPhone: mockLoginWithPhone.mockResolvedValue(undefined),
        clearError: mockClearError,
        isLoading: false,
        error: null,
      });

      // Mock useNavigation
      jest.spyOn(require('@react-navigation/native'), 'useNavigation').mockReturnValue({
        navigate: mockNavigate,
      });

      render(<LoginScreen />, { withNavigation: false });

      const phoneInput = screen.getByPlaceholderText('Phone number');
      fireEvent.changeText(phoneInput, '08012345678');

      const continueButton = screen.getByText('Continue with Phone');
      fireEvent.press(continueButton);

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith('OTP', {
          phone: '+2348012345678',
        });
      });
    });

    it('shows error alert when phone login fails', async () => {
      const errorMessage = 'Failed to send verification code';
      (useAuthStore as unknown as jest.Mock).mockReturnValue({
        login: mockLogin,
        loginWithPhone: mockLoginWithPhone.mockRejectedValue(new Error(errorMessage)),
        clearError: mockClearError,
        isLoading: false,
        error: errorMessage,
      });

      render(<LoginScreen />, { withNavigation: false });

      const phoneInput = screen.getByPlaceholderText('Phone number');
      fireEvent.changeText(phoneInput, '08012345678');

      const continueButton = screen.getByText('Continue with Phone');
      fireEvent.press(continueButton);

      await waitFor(() => {
        expect(Alert.alert).toHaveBeenCalledWith(
          'Error',
          expect.stringContaining('Failed to send verification code')
        );
      });
    });

    it('disables button and shows loading text when loading', () => {
      (useAuthStore as unknown as jest.Mock).mockReturnValue({
        login: mockLogin,
        loginWithPhone: mockLoginWithPhone,
        clearError: mockClearError,
        isLoading: true,
        error: null,
      });

      render(<LoginScreen />, { withNavigation: false });

      expect(screen.getByText('Sending code...')).toBeTruthy();
    });
  });

  describe('Email Login', () => {
    beforeEach(() => {
      render(<LoginScreen />, { withNavigation: false });
      const emailToggle = screen.getByText('Email');
      fireEvent.press(emailToggle);
    });

    it('renders email login form', () => {
      expect(screen.getByPlaceholderText('Email address')).toBeTruthy();
      expect(screen.getByPlaceholderText('Password')).toBeTruthy();
      expect(screen.getByText('Sign In')).toBeTruthy();
      expect(screen.getByText('Forgot password?')).toBeTruthy();
    });

    it('shows error alert when fields are empty', async () => {
      const signInButton = screen.getByText('Sign In');
      fireEvent.press(signInButton);

      await waitFor(() => {
        expect(Alert.alert).toHaveBeenCalledWith(
          'Error',
          'Please fill in all fields'
        );
      });
      expect(mockLogin).not.toHaveBeenCalled();
    });

    it('handles email login with valid credentials', async () => {
      const emailInput = screen.getByPlaceholderText('Email address');
      const passwordInput = screen.getByPlaceholderText('Password');

      fireEvent.changeText(emailInput, 'test@example.com');
      fireEvent.changeText(passwordInput, 'password123');

      const signInButton = screen.getByText('Sign In');
      fireEvent.press(signInButton);

      await waitFor(() => {
        expect(mockLogin).toHaveBeenCalledWith('test@example.com', 'password123');
      });
    });

    it('shows error alert when email login fails', async () => {
      const errorMessage = 'Invalid credentials';
      (useAuthStore as unknown as jest.Mock).mockReturnValue({
        login: mockLogin.mockRejectedValue(new Error(errorMessage)),
        loginWithPhone: mockLoginWithPhone,
        clearError: mockClearError,
        isLoading: false,
        error: errorMessage,
      });

      render(<LoginScreen />, { withNavigation: false });
      const emailToggle = screen.getByText('Email');
      fireEvent.press(emailToggle);

      const emailInput = screen.getByPlaceholderText('Email address');
      const passwordInput = screen.getByPlaceholderText('Password');

      fireEvent.changeText(emailInput, 'test@example.com');
      fireEvent.changeText(passwordInput, 'wrongpassword');

      const signInButton = screen.getByText('Sign In');
      fireEvent.press(signInButton);

      await waitFor(() => {
        expect(Alert.alert).toHaveBeenCalledWith(
          'Error',
          expect.stringContaining('Login failed')
        );
      });
    });

    it('shows loading state during login', () => {
      (useAuthStore as unknown as jest.Mock).mockReturnValue({
        login: mockLogin,
        loginWithPhone: mockLoginWithPhone,
        clearError: mockClearError,
        isLoading: true,
        error: null,
      });

      render(<LoginScreen />, { withNavigation: false });
      const emailToggle = screen.getByText('Email');
      fireEvent.press(emailToggle);

      expect(screen.getByText('Signing in...')).toBeTruthy();
    });
  });

  describe('Navigation', () => {
    it('navigates to register screen when sign up link is pressed', () => {
      const mockNavigate = jest.fn();
      jest.spyOn(require('@react-navigation/native'), 'useNavigation').mockReturnValue({
        navigate: mockNavigate,
      });

      render(<LoginScreen />, { withNavigation: false });

      const signUpLink = screen.getByText('Sign up');
      fireEvent.press(signUpLink);

      expect(mockNavigate).toHaveBeenCalledWith('Register');
    });
  });
});
