# OAuth Integration Documentation

## Overview

This document describes the OAuth integration implementation for the RideFlow rider app, supporting both Google Sign-In and Apple Sign-In.

## Implementation Details

### Files Modified/Created

1. **C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/apps/web-app/rider/src/components/OAuthButtons.tsx**
   - Wrapper component that provides GoogleOAuthProvider context
   - Handles OAuth client ID configuration from environment variables
   - Falls back gracefully if Google Client ID is not configured

2. **C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/apps/web-app/rider/src/components/OAuthButtonsInner.tsx**
   - Core implementation of OAuth buttons
   - Google Sign-In using `@react-oauth/google` library with `useGoogleLogin` hook
   - Apple Sign-In using `react-apple-signin-auth` library with custom render props
   - Proper error handling and loading states
   - Toast notifications for success and error feedback

3. **C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/apps/web-app/rider/src/store/authStore.ts**
   - Added `loginWithOAuth` method to handle OAuth authentication
   - Accepts provider ('google' | 'apple') and OAuth token
   - Exchanges OAuth token with backend for app access/refresh tokens
   - Validates user role is 'rider'
   - Stores tokens and user data in localStorage and Zustand store

4. **C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/apps/web-app/rider/.env.example**
   - Environment variable template for OAuth configuration
   - Includes placeholders for Google and Apple OAuth client IDs
   - Documents where to obtain OAuth credentials

### Dependencies Added

```json
{
  "@react-oauth/google": "^latest",
  "react-apple-signin-auth": "^latest"
}
```

## Configuration

### Environment Variables

Create a `.env` file in the rider app root with the following variables:

```bash
# Google OAuth Client ID
VITE_GOOGLE_CLIENT_ID=your-google-client-id-here.apps.googleusercontent.com

# Apple Sign In Client ID
VITE_APPLE_CLIENT_ID=com.rideflow.rider.signin

# API URL (if different from default)
VITE_API_URL=http://localhost:4000/api/v1
```

### Getting OAuth Credentials

#### Google OAuth
1. Go to [Google Cloud Console](https://console.cloud.google.com/apis/credentials)
2. Create a new project or select an existing one
3. Enable Google+ API
4. Create OAuth 2.0 Client ID credentials
5. Add authorized JavaScript origins (e.g., `http://localhost:3000` for development)
6. Copy the Client ID and set it as `VITE_GOOGLE_CLIENT_ID`

#### Apple Sign-In
1. Go to [Apple Developer Console](https://developer.apple.com/account/resources/identifiers/list/serviceId)
2. Create a new Service ID
3. Configure Sign In with Apple
4. Set up return URLs (e.g., `http://localhost:3000/auth/apple/callback`)
5. Copy the Service ID and set it as `VITE_APPLE_CLIENT_ID`

## Backend API Requirements

The implementation expects the following backend endpoints:

### Google OAuth Endpoint
```
POST /auth/oauth/google
Content-Type: application/json

{
  "token": "google-access-token"
}

Response:
{
  "data": {
    "user": {
      "id": "string",
      "email": "string",
      "firstName": "string",
      "lastName": "string",
      "role": "rider",
      "profilePhotoUrl": "string",
      "isEmailVerified": boolean,
      "isPhoneVerified": boolean,
      "phone": "string",
      "rating": number,
      "totalRides": number
    },
    "accessToken": "string",
    "refreshToken": "string"
  }
}
```

### Apple OAuth Endpoint
```
POST /auth/oauth/apple
Content-Type: application/json

{
  "token": "apple-id-token"
}

Response: (Same as Google OAuth endpoint)
```

## How It Works

### Authentication Flow

1. **User clicks OAuth button** (Google or Apple)
2. **OAuth provider authentication**:
   - For Google: Opens OAuth popup/redirect, user authenticates
   - For Apple: Uses Apple Sign-In JS SDK, user authenticates
3. **Receive OAuth token**:
   - Google: Receives access_token
   - Apple: Receives id_token
4. **Exchange token with backend**:
   - Calls `loginWithOAuth(provider, token)` from auth store
   - Sends token to backend endpoint `/auth/oauth/{provider}`
5. **Backend validates and returns app tokens**:
   - Backend verifies OAuth token with provider
   - Creates/retrieves user account
   - Returns app access token and refresh token
6. **Store tokens and user data**:
   - Saves tokens to localStorage
   - Updates Zustand auth store
   - Redirects user to home page

### Error Handling

The implementation includes comprehensive error handling:

- **OAuth Provider Errors**: User cancels, network issues, invalid credentials
- **Backend Errors**: Invalid token, server errors, role validation failures
- **Configuration Errors**: Missing client IDs (graceful degradation)
- **User Feedback**: Toast notifications for all success/error states

### Loading States

- Visual loading spinner during OAuth flow
- Buttons disabled during authentication
- Loading state tracked per provider (Google/Apple)

## Usage Example

The OAuthButtons component can be used in login/register pages:

```tsx
import OAuthButtons from '../components/OAuthButtons';

function LoginPage() {
  return (
    <div>
      {/* Email/password login form */}

      {/* OAuth buttons */}
      <OAuthButtons mode="login" />
    </div>
  );
}
```

## Security Considerations

1. **Token Validation**: All OAuth tokens are validated on the backend
2. **Role Verification**: Users must have 'rider' role to access the app
3. **HTTPS Required**: OAuth should only be used over HTTPS in production
4. **Client ID Security**: Client IDs are public but should be configured per environment
5. **Token Storage**: Access tokens stored in localStorage (consider httpOnly cookies for enhanced security)

## Testing

### Without OAuth Credentials

The app will still work without OAuth credentials:
- Google button will show but not function
- Apple button will be disabled if no client ID
- Console warning will be logged
- Email/password authentication still available

### With OAuth Credentials (Development)

1. Set up `.env` file with client IDs
2. Ensure backend OAuth endpoints are implemented
3. Test Google Sign-In flow
4. Test Apple Sign-In flow
5. Verify token exchange and user creation
6. Test error scenarios (cancelled auth, network errors, etc.)

## Troubleshooting

### Google Sign-In Not Working
- Verify `VITE_GOOGLE_CLIENT_ID` is set correctly
- Check authorized JavaScript origins in Google Console
- Ensure Google+ API is enabled
- Check browser console for errors

### Apple Sign-In Not Working
- Verify `VITE_APPLE_CLIENT_ID` is set correctly
- Check return URLs in Apple Developer Console
- Ensure domain is verified with Apple
- Check browser console for errors

### Backend Integration Issues
- Verify backend endpoints are implemented
- Check API URL configuration
- Verify token format being sent
- Check network tab for request/response details

## Future Enhancements

Potential improvements to consider:

1. **Session Management**: Implement refresh token rotation
2. **Security**: Move to httpOnly cookies for token storage
3. **Analytics**: Track OAuth conversion rates
4. **Social Login Expansion**: Add Facebook, Twitter, etc.
5. **Profile Linking**: Allow linking multiple OAuth providers to one account
6. **Error Recovery**: Automatic retry on transient failures

## References

- [@react-oauth/google Documentation](https://www.npmjs.com/package/@react-oauth/google)
- [react-apple-signin-auth Documentation](https://www.npmjs.com/package/react-apple-signin-auth)
- [Google OAuth 2.0 Documentation](https://developers.google.com/identity/protocols/oauth2)
- [Sign in with Apple Documentation](https://developer.apple.com/sign-in-with-apple/)
