# Routing Updates Required

## Quick Reference: Add These Routes to App.tsx Files

### 1. Rider App
**File**: `C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/apps/web-app/rider/src/App.tsx`

**Step 1 - Add imports** (after existing imports, around line 8):
```tsx
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
```

**Step 2 - Add routes** (after line 31, in the public routes section):
```tsx
<Route path="/forgot-password" element={<ForgotPasswordPage />} />
<Route path="/reset-password" element={<ResetPasswordPage />} />
```

---

### 2. Driver App
**File**: `C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/apps/web-app/driver/src/App.tsx`

**Step 1 - Add imports** (check if OTPVerificationPage exists, add ForgotPasswordPage):
```tsx
import OTPVerificationPage from './pages/OTPVerificationPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
```

**Step 2 - Add routes** (in the public routes section):
```tsx
<Route path="/verify-otp" element={<OTPVerificationPage />} />
<Route path="/forgot-password" element={<ForgotPasswordPage />} />
```

---

### 3. Admin App
**File**: `C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/apps/web-app/admin/src/App.tsx`

**Step 1 - Add import**:
```tsx
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
```

**Step 2 - Add route** (in the public routes section):
```tsx
<Route path="/forgot-password" element={<ForgotPasswordPage />} />
```

---

## Optional: Add OAuth Buttons to Rider Login Page

**File**: `C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/apps/web-app/rider/src/pages/LoginPage.tsx`

**Step 1 - Add import** (after existing imports):
```tsx
import OAuthButtons from '../components/OAuthButtons';
```

**Step 2 - Add component** (before the closing `</div></div>` at the end, around line 247):
```tsx
        {/* OAuth Sign-In Options */}
        <OAuthButtons mode="login" />
      </div>
    </div>
```

---

## Testing After Updates

After adding the routes, test these URLs:

### Rider App (http://localhost:5173)
- `/login` - Should show email/phone login
- `/register` - Should show registration form
- `/verify-otp` - Should show OTP verification
- `/forgot-password` - Should show forgot password form
- `/reset-password?token=test` - Should show reset password form

### Driver App (http://localhost:5174)
- `/login` - Should show email/phone login
- `/register` - Should show registration form
- `/verify-otp` - Should show OTP verification
- `/forgot-password` - Should show forgot password form

### Admin App (http://localhost:5175)
- `/login` - Should show admin login
- `/forgot-password` - Should show forgot password form

---

## Complete Example: Rider App.tsx

Here's what the routes section should look like after updates:

```tsx
<Routes>
  {/* Public Routes */}
  <Route path="/login" element={<LoginPage />} />
  <Route path="/register" element={<RegisterPage />} />
  <Route path="/verify-otp" element={<OTPVerificationPage />} />
  <Route path="/forgot-password" element={<ForgotPasswordPage />} />
  <Route path="/reset-password" element={<ResetPasswordPage />} />

  {/* Protected Routes */}
  <Route
    path="/"
    element={
      <ProtectedRoute>
        <HomePage />
      </ProtectedRoute>
    }
  />
  <Route
    path="/ride/:rideId"
    element={
      <ProtectedRoute>
        <RideTrackingPage />
      </ProtectedRoute>
    }
  />
  <Route
    path="/history"
    element={
      <ProtectedRoute>
        <RideHistoryPage />
      </ProtectedRoute>
    }
  />
  <Route
    path="/payment"
    element={
      <ProtectedRoute>
        <PaymentMethodsPage />
      </ProtectedRoute>
    }
  />

  {/* Fallback */}
  <Route path="*" element={<Navigate to="/" replace />} />
</Routes>
```
