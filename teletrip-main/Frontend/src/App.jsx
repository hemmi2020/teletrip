import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { CartProvider, UserProvider } from './components/CartSystem';
import WhatsAppWidget from './components/WhatsAppWidget';
import AnnouncementBar from './components/AnnouncementBar';
import PushOptInBanner from './components/PushOptInBanner';
import { HelmetProvider } from 'react-helmet-async';
import { CurrencyProvider } from './context/CurrencyContext';
import { SiteSettingsProvider } from './context/SiteSettingsContext';
import { captureFrontendException } from './utils/sentry';

// Core eager pages
import Home from './Home';
import NotFound from './pages/NotFound';
import ErrorPage from './pages/ErrorPage';
import ProtectedAdminRoute from './components/ProtectedAdminRoute';

// Lazy-loaded pages & heavy routes
const Login = lazy(() => import('./Login'));
const Signup = lazy(() => import('./Signup'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const HotelSearchResults = lazy(() => import('./HotelSearchResults'));
const HotelDetails = lazy(() => import('./HotelDetails'));
const ActivitySearchResults = lazy(() => import('./ActivitySearchResults'));
const ActivityDetails = lazy(() => import('./ActivityDetails'));
const TransferSearch = lazy(() => import('./TransferSearch'));
const Checkout = lazy(() => import('./Checkout'));
const AccountDashboard = lazy(() => import('./AccountDashboard'));
const BookingManagement = lazy(() => import('./components/hotels/BookingManagement'));
const BookingDetails = lazy(() => import('./components/hotels/BookingDetails'));
const PaymentSuccess = lazy(() => import('./components/PaymentSuccess'));
const PaymentCancel = lazy(() => import('./components/PaymentCancel'));
const PaymentSuccessOnSite = lazy(() => import('./PaymentSuccessOnSite'));
const Contact = lazy(() => import('./Contact'));
const About = lazy(() => import('./About'));
const FAQs = lazy(() => import('./FAQs'));
const PrivacyPolicy = lazy(() => import('./PrivacyPolicy'));
const Terms = lazy(() => import('./Terms'));
const CancellationPolicy = lazy(() => import('./CancellationPolicy'));
const AdminLogin = lazy(() => import('./components/AdminLogin'));
const AdminDashboard = lazy(() => import('./AdminDashboard'));
const DestinationsListingPage = lazy(() => import('./pages/DestinationsListingPage'));
const DestinationPage = lazy(() => import('./pages/DestinationPage'));
const DynamicCmsPage = lazy(() => import('./pages/DynamicCmsPage'));

// Lazy-loaded Design Lab
const DesignLabHub = lazy(() => import('./design-lab/DesignLabHub'));
const DesignLabPage = lazy(() => import('./design-lab/DesignLabPage'));
const HotelModalLab = lazy(() => import('./design-lab/HotelModalLab'));
const CartCheckoutLab = lazy(() => import('./design-lab/CartCheckoutLab'));
const ReviewsLab = lazy(() => import('./design-lab/ReviewsLab'));
const HeroSearchLab = lazy(() => import('./design-lab/HeroSearchLab'));

// Error Boundary
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    const isChunkLoadError =
      error?.message?.includes('dynamically imported module') ||
      error?.message?.includes('Importing a module script failed') ||
      error?.name === 'ChunkLoadError';

    if (isChunkLoadError) {
      const key = 'chunk_reload_timestamp';
      const last = sessionStorage.getItem(key);
      if (!last || Date.now() - parseInt(last, 10) > 10000) {
        sessionStorage.setItem(key, Date.now().toString());
        window.location.reload();
        return;
      }
    }

    console.error('Error caught by boundary:', error, errorInfo);
    captureFrontendException(error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <ErrorPage
          error={this.state.error}
          resetError={() => this.setState({ hasError: false, error: null })}
        />
      );
    }
    return this.props.children;
  }
}

const AppContent = () => {
  // Design Lab routes only bypass gate in dev or when explicitly enabled
  const allowDesignLabPublic =
    import.meta.env.DEV || import.meta.env.VITE_ENABLE_DESIGN_LAB === 'true';

  return (
    <>
      <div className="pb-14 md:pb-0">
        <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><div className="w-8 h-8 rounded-full border-2 border-blue-600/20 border-t-blue-600 animate-spin" /></div>}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password/:token" element={<ResetPassword />} />
          <Route path="/home" element={<Navigate to="/" replace />} />
          <Route path="/hotel-search-results" element={<HotelSearchResults />} />
          <Route path="/hotels" element={<Navigate to="/hotel-search-results" replace />} />
          <Route path="/hotel-details/:hotelCode" element={<HotelDetails />} />
          <Route path="/activity-search-results" element={<ActivitySearchResults />} />
          <Route path="/activities" element={<Navigate to="/activity-search-results" replace />} />
          <Route path="/activity/:activityCode" element={<ActivityDetails />} />
          <Route path="/transfers" element={<TransferSearch />} />
          <Route path="/account" element={<AccountDashboard />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/about" element={<About />} />
          <Route path="/faqs" element={<FAQs />} />
          <Route path="/privacy-policy" element={<PrivacyPolicy />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/cancellation-policy" element={<CancellationPolicy />} />
          <Route path="/bookings" element={<BookingManagement />} />
          <Route path="/bookings/:bookingId" element={<BookingDetails />} />
          <Route path="/cart" element={<Navigate to="/checkout" replace />} />
          <Route path="/checkout" element={<Checkout />} />
          <Route path="/payment/success" element={<PaymentSuccess />} />
          <Route path="/payment/cancel" element={<PaymentCancel />} />
          <Route path="/payment-success-onsite" element={<PaymentSuccessOnSite />} />
          <Route path="/destinations" element={<DestinationsListingPage />} />
          <Route path="/destinations/:slug" element={<DestinationPage />} />
          <Route path="/admin/login" element={<AdminLogin />} />
          <Route path="/admin/dashboard" element={<ProtectedAdminRoute><AdminDashboard /></ProtectedAdminRoute>} />
          <Route path="/admin" element={<Navigate to="/admin/login" replace />} />
          {/* Design Lab Audit Suite - Gated behind DEV or VITE_ENABLE_DESIGN_LAB */}
          <Route path="/__design_lab" element={allowDesignLabPublic ? <DesignLabHub /> : <NotFound />} />
          <Route path="/design-lab" element={allowDesignLabPublic ? <DesignLabHub /> : <NotFound />} />
          <Route path="/design-lab/search" element={allowDesignLabPublic ? <DesignLabPage /> : <NotFound />} />
          <Route path="/__design_lab/search" element={allowDesignLabPublic ? <DesignLabPage /> : <NotFound />} />
          <Route path="/design-lab/hotel-modal" element={allowDesignLabPublic ? <HotelModalLab /> : <NotFound />} />
          <Route path="/__design_lab/hotel-modal" element={allowDesignLabPublic ? <HotelModalLab /> : <NotFound />} />
          <Route path="/design-lab/cart" element={allowDesignLabPublic ? <CartCheckoutLab /> : <NotFound />} />
          <Route path="/__design_lab/cart" element={allowDesignLabPublic ? <CartCheckoutLab /> : <NotFound />} />
          <Route path="/design-lab/reviews" element={allowDesignLabPublic ? <ReviewsLab /> : <NotFound />} />
          <Route path="/__design_lab/reviews" element={allowDesignLabPublic ? <ReviewsLab /> : <NotFound />} />
          <Route path="/design-lab/hero-search" element={allowDesignLabPublic ? <HeroSearchLab /> : <NotFound />} />
          <Route path="/__design_lab/hero-search" element={allowDesignLabPublic ? <HeroSearchLab /> : <NotFound />} />
          <Route path="/pages/:slug" element={<DynamicCmsPage />} />
          <Route path="/:slug" element={<DynamicCmsPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
      </div>
    </>
  );
};

const GlobalPushPrompt = () => {
  const { pathname } = useLocation();
  if (pathname.startsWith('/admin') || pathname.startsWith('/account')) return null;
  const customerToken =
    typeof window !== 'undefined'
      ? localStorage.getItem('token') || localStorage.getItem('authToken')
      : null;
  return (
    <PushOptInBanner
      token={customerToken}
      role="customer"
      variant="floating"
      allowGuest
    />
  );
};

const ScrollToTop = () => {
  const { pathname, search } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [pathname, search]);
  return null;
};

const App = () => {
  return (
    <ErrorBoundary>
      <HelmetProvider>
        <SiteSettingsProvider>
          <CurrencyProvider>
            <BrowserRouter>
              <ScrollToTop />
              <UserProvider>
                <CartProvider>
                  <AnnouncementBar />
                  <AppContent />
                  <GlobalPushPrompt />
                  <WhatsAppWidget />
                </CartProvider>
              </UserProvider>
            </BrowserRouter>
          </CurrencyProvider>
        </SiteSettingsProvider>
      </HelmetProvider>
    </ErrorBoundary>
  );
};

export default App;
