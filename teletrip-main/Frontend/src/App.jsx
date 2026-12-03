import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { CartProvider, UserProvider } from './components/CartSystem';
import WhatsAppWidget from './components/WhatsAppWidget';
import AnnouncementBar from './components/AnnouncementBar';
import { HelmetProvider } from 'react-helmet-async';
import { CurrencyProvider } from './context/CurrencyContext';
import { SiteAccessProvider, useSiteAccess } from './context/SiteAccessContext';
import ComingSoonGate from './components/gate/ComingSoonGate';
import StaffPreviewBadge from './components/gate/StaffPreviewBadge';

// Core eager pages
import Home from './Home';
import NotFound from './pages/NotFound';
import ErrorPage from './pages/ErrorPage';
import ProtectedAdminRoute from './components/ProtectedAdminRoute';

// Lazy-loaded pages & heavy routes
const Login = lazy(() => import('./Login'));
const Signup = lazy(() => import('./Signup'));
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
    console.error('Error caught by boundary:', error, errorInfo);
    if (
      error?.message?.includes('dynamically imported module') ||
      error?.name === 'ChunkLoadError'
    ) {
      const key = 'chunk_reload_timestamp';
      const last = sessionStorage.getItem(key);
      if (!last || Date.now() - parseInt(last, 10) > 10000) {
        sessionStorage.setItem(key, Date.now().toString());
        window.location.reload();
      }
    }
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
  const { isUnlocked, isLoading } = useSiteAccess();

  // Design Lab routes only bypass gate in dev or when explicitly enabled
  const allowDesignLabPublic =
    import.meta.env.DEV || import.meta.env.VITE_ENABLE_DESIGN_LAB === 'true';
  const isDesignLabRoute =
    allowDesignLabPublic &&
    typeof window !== 'undefined' &&
    (window.location.pathname.startsWith('/design-lab') ||
      window.location.pathname.startsWith('/__design_lab'));

  if (isLoading && !isDesignLabRoute) {
    return (
      <div className="min-h-screen bg-[#070B14] flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-emerald-500/20 border-t-emerald-500 animate-spin" />
      </div>
    );
  }

  if (!isUnlocked && !isDesignLabRoute) {
    return <ComingSoonGate />;
  }

  return (
    <>
      <StaffPreviewBadge />
      <div className="pb-14 md:pb-0">
        <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><div className="w-8 h-8 rounded-full border-2 border-blue-600/20 border-t-blue-600 animate-spin" /></div>}>
        <Routes>
          <Route path="/" element={<Navigate to="/home" replace />} />
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/home" element={<Home />} />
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
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
      </div>
    </>
  );
};

const App = () => {
  return (
    <ErrorBoundary>
      <HelmetProvider>
        <CurrencyProvider>
          <SiteAccessProvider>
            <BrowserRouter>
              <UserProvider>
                <CartProvider>
                  <AnnouncementBar />
                  <AppContent />
                  <WhatsAppWidget />
                </CartProvider>
              </UserProvider>
            </BrowserRouter>
          </SiteAccessProvider>
        </CurrencyProvider>
      </HelmetProvider>
    </ErrorBoundary>
  );
};

export default App;
