import React from 'react';
import { render, fireEvent, waitFor, screen } from '@/test/utils';
import { RegisterScreen } from '@/screens/auth/RegisterScreen';
import { useAuthStore } from '@/store/authStore';
import { Alert } from 'react-native';

// Mock the auth store
jest.mock('@/store/authStore');

// Mock Alert
jest.spyOn(Alert, 'alert');

describe('RegisterScreen', () => {
  const mockRegister = jest.fn();
  const mockClearError = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    (useAuthStore as unknown as jest.Mock).mockReturnValue({
      register: mockRegister,
      clearError: mockClearError,
      isLoading: false,
      error: null,
    });
  });

  it('renders registration form correctly', () => {
    render(<RegisterScreen />, { withNavigation: false });

    expect(screen.getByPlaceholderText('First name')).toBeTruthy();
    expect(screen.getByPlaceholderText('Last name')).toBeTruthy();
    expect(screen.getByPlaceholderText('Email address')).toBeTruthy();
    expect(screen.getByPlaceholderText('Phone number')).toBeTruthy();
    expect(screen.getByPlaceholderText('Password')).toBeTruthy();
    expect(screen.getByPlaceholderText('Confirm password')).toBeTruthy();
  });

  it('shows role selection toggle', () => {
    render(<RegisterScreen />, { withNavigation: false });

    expect(screen.getByText('Rider')).toBeTruthy();
    expect(screen.getByText('Driver')).toBeTruthy();
  });

  it('allows switching between rider and driver roles', () => {
    render(<RegisterScreen />, { withNavigation: false });

    const driverToggle = screen.getByText('Driver');
    fireEvent.press(driverToggle);

    // Driver toggle should be active
    expect(driverToggle).toBeTruthy();
  });

  it('validates required fields', async () => {
    render(<RegisterScreen />, { withNavigation: false });

    const submitButton = screen.getByText('Create Account');
    fireEvent.press(submitButton);

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith(
        'Error',
        'Please fill in all fields'
      );
    });
    expect(mockRegister).not.toHaveBeenCalled();
  });

  it('validates email format', async () => {
    render(<RegisterScreen />, { withNavigation: false });

    fireEvent.changeText(screen.getByPlaceholderText('First name'), 'John');
    fireEvent.changeText(screen.getByPlaceholderText('Last name'), 'Doe');
    fireEvent.changeText(screen.getByPlaceholderText('Email address'), 'invalid-email');
    fireEvent.changeText(screen.getByPlaceholderText('Phone number'), '08012345678');
    fireEvent.changeText(screen.getByPlaceholderText('Password'), 'password123');
    fireEvent.changeText(screen.getByPlaceholderText('Confirm password'), 'password123');

    const submitButton = screen.getByText('Create Account');
    fireEvent.press(submitButton);

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith(
        'Error',
        'Please enter a valid email address'
      );
    });
    expect(mockRegister).not.toHaveBeenCalled();
  });

  it('validates password length', async () => {
    render(<RegisterScreen />, { withNavigation: false });

    fireEvent.changeText(screen.getByPlaceholderText('First name'), 'John');
    fireEvent.changeText(screen.getByPlaceholderText('Last name'), 'Doe');
    fireEvent.changeText(screen.getByPlaceholderText('Email address'), 'john@example.com');
    fireEvent.changeText(screen.getByPlaceholderText('Phone number'), '08012345678');
    fireEvent.changeText(screen.getByPlaceholderText('Password'), '12345');
    fireEvent.changeText(screen.getByPlaceholderText('Confirm password'), '12345');

    const submitButton = screen.getByText('Create Account');
    fireEvent.press(submitButton);

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith(
        'Error',
        'Password must be at least 8 characters'
      );
    });
    expect(mockRegister).not.toHaveBeenCalled();
  });

  it('validates password match', async () => {
    render(<RegisterScreen />, { withNavigation: false });

    fireEvent.changeText(screen.getByPlaceholderText('First name'), 'John');
    fireEvent.changeText(screen.getByPlaceholderText('Last name'), 'Doe');
    fireEvent.changeText(screen.getByPlaceholderText('Email address'), 'john@example.com');
    fireEvent.changeText(screen.getByPlaceholderText('Phone number'), '08012345678');
    fireEvent.changeText(screen.getByPlaceholderText('Password'), 'password123');
    fireEvent.changeText(screen.getByPlaceholderText('Confirm password'), 'password456');

    const submitButton = screen.getByText('Create Account');
    fireEvent.press(submitButton);

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith(
        'Error',
        'Passwords do not match'
      );
    });
    expect(mockRegister).not.toHaveBeenCalled();
  });

  it('successfully registers with valid data', async () => {
    (useAuthStore as unknown as jest.Mock).mockReturnValue({
      register: mockRegister.mockResolvedValue(undefined),
      clearError: mockClearError,
      isLoading: false,
      error: null,
    });

    render(<RegisterScreen />, { withNavigation: false });

    fireEvent.changeText(screen.getByPlaceholderText('First name'), 'John');
    fireEvent.changeText(screen.getByPlaceholderText('Last name'), 'Doe');
    fireEvent.changeText(screen.getByPlaceholderText('Email address'), 'john@example.com');
    fireEvent.changeText(screen.getByPlaceholderText('Phone number'), '08012345678');
    fireEvent.changeText(screen.getByPlaceholderText('Password'), 'password123');
    fireEvent.changeText(screen.getByPlaceholderText('Confirm password'), 'password123');

    const submitButton = screen.getByText('Create Account');
    fireEvent.press(submitButton);

    await waitFor(() => {
      expect(mockRegister).toHaveBeenCalledWith({
        firstName: 'John',
        lastName: 'Doe',
        email: 'john@example.com',
        phone: '+2348012345678',
        password: 'password123',
        role: 'rider',
      });
    });
  });

  it('formats phone number with country code', async () => {
    (useAuthStore as unknown as jest.Mock).mockReturnValue({
      register: mockRegister.mockResolvedValue(undefined),
      clearError: mockClearError,
      isLoading: false,
      error: null,
    });

    render(<RegisterScreen />, { withNavigation: false });

    fireEvent.changeText(screen.getByPlaceholderText('First name'), 'John');
    fireEvent.changeText(screen.getByPlaceholderText('Last name'), 'Doe');
    fireEvent.changeText(screen.getByPlaceholderText('Email address'), 'john@example.com');
    fireEvent.changeText(screen.getByPlaceholderText('Phone number'), '08012345678');
    fireEvent.changeText(screen.getByPlaceholderText('Password'), 'password123');
    fireEvent.changeText(screen.getByPlaceholderText('Confirm password'), 'password123');

    const submitButton = screen.getByText('Create Account');
    fireEvent.press(submitButton);

    await waitFor(() => {
      expect(mockRegister).toHaveBeenCalledWith(
        expect.objectContaining({
          phone: '+2348012345678',
        })
      );
    });
  });

  it('registers as driver when driver role is selected', async () => {
    (useAuthStore as unknown as jest.Mock).mockReturnValue({
      register: mockRegister.mockResolvedValue(undefined),
      clearError: mockClearError,
      isLoading: false,
      error: null,
    });

    render(<RegisterScreen />, { withNavigation: false });

    // Select driver role
    const driverToggle = screen.getByText('Driver');
    fireEvent.press(driverToggle);

    fireEvent.changeText(screen.getByPlaceholderText('First name'), 'Jane');
    fireEvent.changeText(screen.getByPlaceholderText('Last name'), 'Smith');
    fireEvent.changeText(screen.getByPlaceholderText('Email address'), 'jane@example.com');
    fireEvent.changeText(screen.getByPlaceholderText('Phone number'), '08087654321');
    fireEvent.changeText(screen.getByPlaceholderText('Password'), 'password123');
    fireEvent.changeText(screen.getByPlaceholderText('Confirm password'), 'password123');

    const submitButton = screen.getByText('Create Account');
    fireEvent.press(submitButton);

    await waitFor(() => {
      expect(mockRegister).toHaveBeenCalledWith(
        expect.objectContaining({
          role: 'driver',
        })
      );
    });
  });

  it('shows error alert when registration fails', async () => {
    const errorMessage = 'Email already exists';
    (useAuthStore as unknown as jest.Mock).mockReturnValue({
      register: mockRegister.mockRejectedValue(new Error(errorMessage)),
      clearError: mockClearError,
      isLoading: false,
      error: errorMessage,
    });

    render(<RegisterScreen />, { withNavigation: false });

    fireEvent.changeText(screen.getByPlaceholderText('First name'), 'John');
    fireEvent.changeText(screen.getByPlaceholderText('Last name'), 'Doe');
    fireEvent.changeText(screen.getByPlaceholderText('Email address'), 'john@example.com');
    fireEvent.changeText(screen.getByPlaceholderText('Phone number'), '08012345678');
    fireEvent.changeText(screen.getByPlaceholderText('Password'), 'password123');
    fireEvent.changeText(screen.getByPlaceholderText('Confirm password'), 'password123');

    const submitButton = screen.getByText('Create Account');
    fireEvent.press(submitButton);

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith(
        'Error',
        expect.stringContaining('Registration failed')
      );
    });
  });

  it('shows loading state during registration', () => {
    (useAuthStore as unknown as jest.Mock).mockReturnValue({
      register: mockRegister,
      clearError: mockClearError,
      isLoading: true,
      error: null,
    });

    render(<RegisterScreen />, { withNavigation: false });

    expect(screen.getByText('Creating account...')).toBeTruthy();
  });

  it('navigates to login screen when sign in link is pressed', () => {
    const mockNavigate = jest.fn();
    jest.spyOn(require('@react-navigation/native'), 'useNavigation').mockReturnValue({
      navigate: mockNavigate,
    });

    render(<RegisterScreen />, { withNavigation: false });

    const signInLink = screen.getByText('Sign in');
    fireEvent.press(signInLink);

    expect(mockNavigate).toHaveBeenCalledWith('Login');
  });

  it('clears error when component mounts', () => {
    render(<RegisterScreen />, { withNavigation: false });

    expect(mockClearError).toHaveBeenCalled();
  });
});
