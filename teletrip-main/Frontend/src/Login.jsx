import React, { useState, useEffect, useRef, useContext } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { UserDataContext } from "./components/CartSystem";
import axios from "axios";
import { getApiBaseUrl } from "./utils/apiConfig";

const Login = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [twoFaTempToken, setTwoFaTempToken] = useState('');
  const [twoFaCode, setTwoFaCode] = useState('');
  const googleBtnRef = useRef(null);
  const googleCallbackRef = useRef(null);

  const Navigate = useNavigate();
  const { setUser } = useContext(UserDataContext);

  googleCallbackRef.current = async (credentialResponse) => {
    try {
      setIsLoading(true);
      setError('');
      const base64Url = credentialResponse.credential.split('.')[1];
      const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
      const payload = JSON.parse(decodeURIComponent(atob(base64).split('').map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join('')));
      const res = await axios.post(`${getApiBaseUrl()}/users/google-auth`, {
        credential: credentialResponse.credential,
        idToken: credentialResponse.credential,
        email: payload.email,
        fullname: { firstname: payload.given_name || payload.name?.split(' ')[0] || 'User', lastname: payload.family_name || '' },
        googleId: payload.sub,
        profilePicture: payload.picture || '',
      });
      const data = res.data?.data || res.data;
      if (data?.requires2FA && data?.tempToken) {
        setTwoFaTempToken(data.tempToken);
        setTwoFaCode('');
        if (data.email) setEmail(data.email);
        return;
      }
      if (data?.token && data?.user) {
        localStorage.setItem('token', data.token);
        localStorage.setItem('userData', JSON.stringify(data.user));
        setUser(data.user);
        Navigate('/home');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to login with Google');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID || '710473926699-mh4slo1rpccvvgo2boi04qqqbdso18ub.apps.googleusercontent.com';
    window.__telitripGsiCallback = (resp) => googleCallbackRef.current?.(resp);
    const renderBtn = () => {
      if (!window.google?.accounts?.id || !googleBtnRef.current) return;
      if (!window.__telitripGsiInit) {
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: (resp) => window.__telitripGsiCallback?.(resp),
        });
        window.__telitripGsiInit = true;
      }
      if (googleBtnRef.current.childElementCount === 0) {
        window.google.accounts.id.renderButton(googleBtnRef.current, { theme: 'outline', size: 'large', width: googleBtnRef.current.offsetWidth || 320, text: 'continue_with' });
      }
    };
    if (window.google?.accounts?.id) { renderBtn(); }
    else {
      let s = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
      if (!s) { s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.defer = true; document.head.appendChild(s); }
      s.addEventListener('load', renderBtn);
      return () => s.removeEventListener('load', renderBtn);
    }
  }, []);
  

  const submitHandler = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');

    const userData = {
      email: email,
      password: password,
    };

    try {
      if (twoFaTempToken) {
        const res = await axios.post(`${getApiBaseUrl()}/users/2fa/verify-login`, {
          tempToken: twoFaTempToken,
          code: twoFaCode.trim(),
        });
        const payload = res.data?.data || res.data;
        if (payload?.token && payload?.user) {
          localStorage.setItem('token', payload.token);
          localStorage.setItem('userData', JSON.stringify(payload.user));
          setUser(payload.user);
          Navigate('/home');
          return;
        }
        setError('Invalid 2FA verification code.');
        return;
      }

      const response = await axios.post(`${getApiBaseUrl()}/users/login`, userData);
      const payload = response.data?.data || response.data;

      if (payload?.requires2FA && payload?.tempToken) {
        setTwoFaTempToken(payload.tempToken);
        setTwoFaCode('');
        return;
      }

      if (payload?.token && payload?.user) {
        localStorage.setItem('token', payload.token);
        localStorage.setItem('userData', JSON.stringify(payload.user));
        setUser(payload.user);
        Navigate('/home');
        return;
      }
      setError('Unexpected login response from server.');
    } catch (error) {
      console.error("Login error:", error);
      setError(error.response?.data?.message || "Failed to login. Please try again.");
    } finally {
      setIsLoading(false);
    }

    if (!twoFaTempToken) {
      setPassword('');
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col justify-center">
      <div className="max-w-md w-full mx-auto">
        <div className="text-center mb-6">
          <h2 className="text-3xl font-extrabold text-gray-900">Welcome back</h2>
          <p className="mt-2 text-sm text-gray-600">
            Sign in to access your account
          </p>
        </div>
        
        <div className="bg-white py-8 px-4 shadow sm:rounded-lg sm:px-10">
          {error && (
            <div className="bg-red-50 border-l-4 border-red-400 p-4 mb-6">
              <div className="flex">
                <div className="ml-3">
                  <p className="text-sm text-red-700">{error}</p>
                </div>
              </div>
            </div>
          )}
          
          <form className="space-y-6" onSubmit={submitHandler}>
            {twoFaTempToken ? (
              <>
                <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 space-y-2">
                  <label htmlFor="twofa-code" className="block text-xs font-bold text-blue-900">
                    Two-Factor Authentication Code (6-digit or backup code)
                  </label>
                  <p className="text-xs text-blue-700">
                    Enter the code from your authenticator app{email ? ` for ${email}` : ''}.
                  </p>
                  <input
                    id="twofa-code"
                    type="text"
                    required
                    autoFocus
                    value={twoFaCode}
                    onChange={(e) => setTwoFaCode(e.target.value)}
                    placeholder="123456"
                    className="w-full px-3 py-2 text-sm border border-blue-300 rounded-lg bg-white tracking-widest font-mono"
                  />
                </div>

                <div className="space-y-3">
                  <button
                    type="submit"
                    disabled={isLoading}
                    className="w-full flex justify-center py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 disabled:opacity-50"
                  >
                    {isLoading ? 'Verifying...' : 'Verify & Sign In'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTwoFaTempToken('');
                      setTwoFaCode('');
                      setError('');
                    }}
                    className="w-full flex justify-center py-2 px-4 border border-gray-300 rounded-md shadow-sm text-sm font-medium text-gray-700 bg-white hover:bg-gray-50"
                  >
                    Back to Sign In
                  </button>
                </div>
              </>
            ) : (
              <>
                <div>
                  <label htmlFor="email" className="block text-sm font-medium text-gray-700">
                    Email address
                  </label>
                  <div className="mt-1">
                    <input
                      id="email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="appearance-none block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm placeholder-gray-400 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="password" className="block text-sm font-medium text-gray-700">
                    Password
                  </label>
                  <div className="mt-1">
                    <input
                      id="password"
                      name="password"
                      type="password"
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="appearance-none block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm placeholder-gray-400 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <div className="flex items-center">
                    <input
                      id="remember-me"
                      name="remember-me"
                      type="checkbox"
                      className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
                    />
                    <label htmlFor="remember-me" className="ml-2 block text-sm text-gray-900">
                      Remember me
                    </label>
                  </div>

                  <div className="text-sm">
                    <Link to="/forgot-password" className="font-medium text-blue-600 hover:text-blue-500">
                      Forgot your password?
                    </Link>
                  </div>
                </div>

                <div>
                  <button
                    type="submit"
                    disabled={isLoading}
                    className="w-full flex justify-center py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 disabled:opacity-50"
                  >
                    {isLoading ? 'Signing in...' : 'Sign in'}
                  </button>
                </div>
              </>
            )}
          </form>

          {!twoFaTempToken && (
            <div className="mt-6">
              <div className="relative">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-gray-300"></div>
                </div>
                <div className="relative flex justify-center text-sm">
                  <span className="px-2 bg-white text-gray-500">Or continue with</span>
                </div>
              </div>

              <div className="mt-6 flex justify-center">
                <div ref={googleBtnRef} className="w-full flex justify-center" style={{ minHeight: 44 }} />
              </div>
            </div>
          )}
          
          <div className="mt-6 text-center">
            <p className="text-xs text-blue-700 bg-blue-50 border border-blue-100 rounded-lg py-2 px-3">
              Invite-only access · New accounts are issued by administrators.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Login;