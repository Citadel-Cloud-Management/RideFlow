import { GoogleOAuthProvider } from '@react-oauth/google';
import OAuthButtonsInner from './OAuthButtonsInner';

interface OAuthButtonsProps {
  mode?: 'login' | 'register';
}

export default function OAuthButtons(props: OAuthButtonsProps) {
  const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;

  if (!googleClientId) {
    console.warn('Google Client ID not configured. OAuth features will be limited.');
    return <OAuthButtonsInner {...props} />;
  }

  return (
    <GoogleOAuthProvider clientId={googleClientId}>
      <OAuthButtonsInner {...props} />
    </GoogleOAuthProvider>
  );
}
