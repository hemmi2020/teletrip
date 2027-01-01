import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Lock, Mail, Eye, EyeOff, Shield, AlertCircle, Loader2, ArrowLeft } from 'lucide-react';
import axios from 'axios';
import { getApiBaseUrl } from '../utils/apiConfig';
import logo from '../images/Telitrip-Logo.png';

const AdminLogin = () => {
  const navigate = useNavigate();
  const [formData, setFormData] = useState({
    email: '',
    password: ''
  });
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const token = localStorage.getItem('adminToken');
    const adminData = localStorage.getItem('adminData');
    
    if (token && adminData) {
      try {
        const admin = JSON.parse(adminData);
        if (admin.role === 'admin' || admin.role === 'super_admin') {
          navigate('/admin/dashboard');
        }
      } catch {
        localStorage.removeItem('adminToken');
        localStorage.removeItem('adminData');
      }
    }
  }, [navigate]);

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value
    });
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    if (!formData.email || !formData.password) {
      setError('Please enter both email and password');
      setLoading(false);
      return;
    }

    try {
      const API_URL = getApiBaseUrl();
      
      console.log('🔍 Attempting login to:', `${API_URL}/users/login`);
      
      const response = await axios.post(`${API_URL}/users/login`, {
        email: formData.email,
        password: formData.password
      });

      console.log('✅ Login response:', response.data);

      // ✅ FIXED: Check response structure correctly
      const ALLOWED_ADMIN_ROLES = ['admin', 'super_admin', 'content_editor', 'support_agent'];
      if (response.data.success && response.data.data) {
        const data = response.data.data;

        if (data.requires2FA && data.tempToken) {
          const code = window.prompt('Enter your 6-digit Authenticator App code (or backup code):');
          if (!code) {
            setError('2FA code is required to complete admin login.');
            setLoading(false);
            return;
          }
          const verifyRes = await axios.post(`${API_URL}/users/2fa/verify-login`, {
            tempToken: data.tempToken,
            code: code.trim()
          });
          const verifiedData = verifyRes.data?.data;
          if (!verifiedData?.token || !verifiedData?.user) {
            setError('Invalid 2FA verification code.');
            setLoading(false);
            return;
          }
          if (!ALLOWED_ADMIN_ROLES.includes(verifiedData.user.role)) {
            setError('Access denied. Admin team privileges required.');
            setLoading(false);
            return;
          }
          localStorage.setItem('adminToken', verifiedData.token);
          localStorage.setItem('adminData', JSON.stringify(verifiedData.user));
          navigate('/admin/dashboard');
          return;
        }

        const { token, user } = data;
        
        console.log('👤 User data:', user);
        console.log('🔑 User role:', user.role);
        
        if (ALLOWED_ADMIN_ROLES.includes(user.role)) {
          localStorage.setItem('adminToken', token);
          localStorage.setItem('adminData', JSON.stringify(user));

          // Check if mandatory Admin 2FA policy blocks dashboard access before navigating
          if (['admin', 'super_admin'].includes(user.role) && !user.twoFactorEnabled) {
            try {
              await axios.get(`${API_URL}/admin/settings/risk-guard`, {
                headers: { Authorization: `Bearer ${token}` }
              });
            } catch (checkErr) {
              if (checkErr.response?.data?.code === 'ADMIN_2FA_REQUIRED') {
                localStorage.setItem('token', token);
                localStorage.setItem('userData', JSON.stringify(user));
                setError('Mandatory 2FA is enabled for Admin accounts. Please enable Two-Factor Authentication in Account Security (/account) first.');
                setLoading(false);
                return;
              }
            }
          }

          console.log('✅ Admin login successful, navigating to dashboard');
          navigate('/admin/dashboard');
        } else {
          console.log('❌ User is not admin:', user.role);
          setError('Access denied. Admin privileges required.');
          setLoading(false);
        }
      } else {
        console.log('❌ Invalid response structure:', response.data);
        setError('Invalid credentials');
        setLoading(false);
      }
    } catch (error) {
      console.error('💥 Login error:', error);
      console.error('Error response:', error.response?.data);
      
      if (error.response?.status === 401) {
        setError(error.response.data?.message || 'Invalid email or password');
      } else if (error.response?.status === 403) {
        setError('Access denied. Admin privileges required.');
      } else if (error.response?.data?.message) {
        setError(error.response.data.message);
      } else {
        setError('Login failed. Please try again.');
      }
      
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Storefront-matched floating pill top bar */}
      <header className="w-full flex justify-center px-3 sm:px-6 pt-5 sm:pt-7">
        <div className="w-full max-w-5xl rounded-full bg-white border border-slate-200/80 shadow-[0_2px_20px_rgba(0,0,0,0.06)] px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <img src={logo} alt="Telitrip" className="h-7 sm:h-8 w-auto object-contain shrink-0" />
            <span className="h-4 w-px bg-slate-200 hidden sm:inline-block" />
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200/70">
              <Shield className="w-3 h-3 text-blue-600" />
              Admin Suite
            </span>
          </div>
          <Link
            to="/home"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200/80 border border-slate-200/80 transition shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Storefront</span>
          </Link>
        </div>
      </header>

      {/* Main centered Bento sign-in card */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-10 sm:py-14">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200/80 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.06)] p-6 sm:p-8">
          <div className="mb-6">
            <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4">
              <Shield className="w-5 h-5" />
            </div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Admin Sign In</h1>
            <p className="text-sm text-slate-500 mt-1">
              Sign in to manage bookings, inventory, and operations.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 p-3.5 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 text-[#B3453D] mt-0.5 shrink-0" />
              <p className="text-sm text-[#B3453D] font-medium">{error}</p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="admin-email" className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                Admin Email
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4 pointer-events-none" />
                <input
                  id="admin-email"
                  type="email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  placeholder="admin@telitrip.com"
                  autoComplete="email"
                  className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl"
                  disabled={loading}
                />
              </div>
            </div>

            <div>
              <label htmlFor="admin-password" className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4 pointer-events-none" />
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  value={formData.password}
                  onChange={handleChange}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  className="w-full pl-10 pr-11 py-2.5 text-sm rounded-xl"
                  disabled={loading}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                  disabled={loading}
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 bg-[#0f172a] hover:bg-slate-800 text-white py-3 rounded-full text-sm font-semibold transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Signing in...</span>
                </>
              ) : (
                <>
                  <Shield className="w-4 h-4" />
                  <span>Sign In to Dashboard</span>
                </>
              )}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-100 text-center">
            <p className="text-xs text-slate-500 inline-flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-slate-400" />
              <span>Restricted area — authorized administrators only.</span>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
};

export default AdminLogin;