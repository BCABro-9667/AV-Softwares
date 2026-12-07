import React, { useState } from 'react';
import { toast } from 'sonner';
import { LineInput } from '../components/form/LineFields';
import { ApiError, apiRequest, setMemoryToken } from '../lib/api';
import { OFFICIAL_LOGO_URL } from '../lib/brand';

interface LoginPageProps {
  setupRequired: boolean;
  onAuthenticated: (userId: string) => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ setupRequired, onAuthenticated }) => {
  const [userId, setUserId] = useState(setupRequired ? 'avdhesh' : '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (setupRequired) {
      if (userId.trim().length < 3) {
        setError('User ID must be at least 3 characters.');
        return;
      }
      if (password.length < 8) {
        setError('Password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      setLoading(true);
      try {
        const res = await apiRequest<{ userId: string; token: string }>('/api/auth/setup', {
          method: 'POST',
          body: JSON.stringify({ userId: userId.trim(), password }),
        });
        setMemoryToken(res.token);
        toast.success('Admin account configured');
        onAuthenticated(res.userId);
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Failed to initialize admin account';
        setError(msg);
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!userId.trim() || !password) {
      setError('Enter both User ID and Password.');
      return;
    }

    setLoading(true);
    try {
      const res = await apiRequest<{ userId: string; token: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ userId: userId.trim(), password, rememberMe: true }),
      });
      setMemoryToken(res.token);
      toast.success('Signed in to AV Softwares');
      onAuthenticated(res.userId);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Invalid credentials';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2 bg-[hsl(var(--background))]">
      {/* Left 50%: Light-Green Waved Brand Panel with Centered Large Official Logo & AV Softwares */}
      <div
        data-testid="login-green-panel"
        className="relative overflow-hidden bg-[#86EFAC] dark:bg-[#14532D] flex flex-col items-center justify-center p-8 sm:p-12 lg:p-16 min-h-[260px] lg:min-h-screen"
      >
        <div className="relative z-10 flex flex-col items-center justify-center text-center">
          <div className="w-28 h-28 sm:w-36 sm:h-36 rounded-3xl bg-white p-5 flex items-center justify-center">
            <img
              src={OFFICIAL_LOGO_URL}
              alt="AV Softwares logo"
              className="w-full h-full object-contain"
            />
          </div>
          <span
            data-testid="login-brand-name"
            className="mt-6 text-2xl sm:text-3xl font-bold tracking-tight text-[#052E16] dark:text-[#ECFDF5] whitespace-nowrap"
          >
            AV Softwares
          </span>
        </div>

        {/* Flat Layered Wave Graphic */}
        <svg
          viewBox="0 0 800 260"
          preserveAspectRatio="none"
          className="pointer-events-none absolute bottom-0 left-0 w-full h-36 opacity-80 dark:opacity-30"
          aria-hidden="true"
        >
          <path
            d="M0,140 C180,220 360,60 560,150 C680,200 750,120 800,135 L800,260 L0,260 Z"
            fill="#4ADE80"
          />
          <path
            d="M0,190 C220,120 440,240 660,170 C730,145 775,180 800,175 L800,260 L0,260 Z"
            fill="#22C55E"
          />
        </svg>
      </div>

      {/* Right 50%: Minimal Flat Login Form (Only User ID + Password + Sign In) */}
      <div className="flex items-center justify-center p-8 sm:p-12 lg:p-16 bg-[hsl(var(--background))]">
        <form onSubmit={handleSubmit} className="w-full max-w-[380px] space-y-6" noValidate>
          <LineInput
            label="User ID"
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            placeholder="Enter user ID"
            autoComplete="username"
            required
          />

          <LineInput
            label="Password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={setupRequired ? 'Minimum 8 characters' : 'Enter password'}
            autoComplete={setupRequired ? 'new-password' : 'current-password'}
            required
          />

          {setupRequired && (
            <LineInput
              label="Confirm Password"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter password"
              autoComplete="new-password"
              required
            />
          )}

          {error && (
            <p className="text-xs text-red-600 dark:text-red-400 font-medium" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 px-5 text-sm font-semibold bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] rounded-xl hover:opacity-90 transition-opacity disabled:opacity-60 cursor-pointer"
          >
            {loading
              ? 'Verifying...'
              : setupRequired
                ? 'Claim Owner Access & Continue'
                : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
};
