import React from 'react';
import { Link } from 'react-router-dom';
import { Lock, ArrowLeft, LogIn } from 'lucide-react';
import logoImg from './images/Telitrip-Logo.png';

const Signup = () => {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md px-4">
        <div className="flex justify-center mb-6">
          <Link to="/home" className="inline-flex items-center">
            <img src={logoImg} alt="Telitrip" className="h-9 w-auto" />
          </Link>
        </div>

        <div className="bg-white py-8 px-6 shadow-xl shadow-slate-200/60 border border-slate-200/80 rounded-2xl sm:px-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 border border-amber-200 text-amber-600 mb-4">
            <Lock className="h-5 w-5" />
          </div>

          <h1 className="text-xl font-semibold text-slate-900 tracking-tight mb-2">
            Invite-Only Access
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed mb-6">
            Public account registration is currently disabled while we prepare for launch. Accounts are issued directly by the Telitrip team.
          </p>

          <div className="space-y-3">
            <Link
              to="/login"
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 transition-colors"
            >
              <LogIn className="h-4 w-4" />
              Sign In to Existing Account
            </Link>

            <Link
              to="/home"
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Home
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Signup;
