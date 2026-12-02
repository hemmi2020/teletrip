import React, { useEffect, useState } from "react";
import { useParams, useSearchParams, useNavigate } from "react-router-dom";
import { useCart } from './components/CartSystem';
import { useCurrency } from './context/CurrencyContext';
import { getApiUrl } from './utils/apiConfig';
import Header from "./components/Header";
import Footer from "./components/Footer";
import HotelImageGallery from "./components/HotelImageGallery";
import {
  Loader2,
  Star,
  MapPin,
  Wifi,
  Coffee,
  Car,
  Waves as Pool,
  Dumbbell as Gym,
  Utensils as Restaurant,
  Sparkles as Spa,
  User,
  ImageIcon,
  ArrowLeft,
  Calendar,
  Users,
  Bed,
  CheckCircle,
  XCircle,
  Tag,
  Info,
  CreditCard,
  ChevronDown,
  X,
  ShoppingCart,
  AlertCircle,
} from "lucide-react";

// Cart Notification Component
const CartNotification = ({ message, type, isVisible, onClose }) => {
  useEffect(() => {
    if (isVisible) {
      const timer = setTimeout(() => {
        onClose();
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [isVisible, onClose]);

  if (!isVisible) return null;

  return (
    <div
      className={`fixed top-20 right-4 z-50 p-4 rounded-lg shadow-lg transition-all duration-300 ${
        type === 'success' ? 'bg-green-500 text-white' : 'bg-red-500 text-white'
      }`}
    >
      <div className="flex items-center">
        <span>{message}</span>
        <button onClick={onClose} className="ml-4 hover:opacity-70">
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

// Helper function for cancellation policy
const formatCancellationPolicy = (policies, convertFn = null, fallbackCurrency = 'EUR') => {
  if (!policies || policies.length === 0) return "No cancellation policy";
  const sorted = [...policies].sort((a, b) => new Date(a.from) - new Date(b.from));
  const policy = sorted[0];
  const deadline = new Date(policy.from);
  const isFuture = new Date() < deadline;
  const dateStr = deadline.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
  const isPkrPolicy = policy.amountPkr !== undefined || policy.currency === 'PKR' || fallbackCurrency === 'PKR';
  const rawAmt = parseFloat(policy.amountPkr ?? policy.amount ?? 0);
  const pkrAmt = isPkrPolicy ? rawAmt : (convertFn ? convertFn(rawAmt, policy.currency || fallbackCurrency) : null);
  const feeLabel = pkrAmt ? `PKR ${Math.round(pkrAmt).toLocaleString()}` : `${policy.currency || fallbackCurrency} ${rawAmt.toFixed(2)}`;
  if (isFuture) {
    return `Free cancellation until ${dateStr}. Fee of ${feeLabel} applies thereafter.`;
  }
  return `Non-refundable. Cancellation fee: ${feeLabel}`;
};

// Custom hook for hotel cart integration
const useHotelCartIntegration = () => {
  const { addToCart } = useCart();
  const { convert } = useCurrency();

  const handleAddToCart = (hotel, room, rate, searchParams) => {
    const checkIn = searchParams.get("checkIn");
    const checkOut = searchParams.get("checkOut");
    const adults = parseInt(searchParams.get("adults") || "2");
    const children = parseInt(searchParams.get("children") || "0");
    const rooms = parseInt(searchParams.get("rooms") || "1");

    // Calculate number of nights
    const checkInDate = new Date(checkIn);
    const checkOutDate = new Date(checkOut);
    const nights = Math.ceil((checkOutDate - checkInDate) / (1000 * 60 * 60 * 24));

    // Calculate price per night and total price in PKR
    const rawRate = parseFloat(rate.pricePkr || rate.totalAmountPkr || rate.price || rate.sellingRate || rate.net || 0);
    const isPkr = Boolean(rate.pricePkr || rate.totalAmountPkr || rate.displayCurrency === 'PKR' || hotel.displayCurrency === 'PKR' || hotel.currency === 'PKR');
    const totalFromAPI = isPkr ? rawRate : (convert ? (convert(rawRate, rate.currency || hotel.currency || 'EUR') || rawRate) : rawRate);
    const pricePerNight = nights > 0 ? (totalFromAPI / nights) : totalFromAPI;
    const baseFarePkr = rate.baseFarePkr ?? Math.round(totalFromAPI * 0.78);
    const taxesAndFeesPkr = rate.taxesAndFeesPkr ?? Math.max(0, Math.round(totalFromAPI) - baseFarePkr);

    const cartItem = {
      type: 'hotel',
      id: `${hotel.id}-${room.code}-${rate.rateKey || rate.net}`,
      hotelId: hotel.id,
      hotelName: hotel.name,
      hotelCode: hotel.code,
      roomCode: room.code,
      roomName: room.name,
      rateKey: rate.rateKey,
      price: pricePerNight,
      pricePerNight: pricePerNight,
      currency: 'PKR',
      pricePkr: totalFromAPI,
      totalPrice: totalFromAPI,
      baseFarePkr,
      taxesAndFeesPkr,
      net: totalFromAPI,
      checkIn: checkIn,
      checkOut: checkOut,
      nights: nights,
      guests: adults + children,
      adults: adults,
      children: children,
      rooms: rooms,
      location: `${hotel.zoneName}, ${hotel.destinationName}`,
      boardName: rate.boardName,
      rateClass: rate.rateClass,
      paymentType: rate.paymentType,
      cancellationPolicies: rate.cancellationPolicies || [],
      cancellationPolicy: rate.cancellationPolicies
        ? formatCancellationPolicy(rate.cancellationPolicies, convert, hotel.currency)
        : "No cancellation policy",
        promotions: rate.promotions || [],
      offers: rate.offers || [],
      thumbnail: hotel.thumbnail,
      allotment: rate.allotment,
      rateCommentsId: rate.rateCommentsId,
      packaging: rate.packaging,
      taxes: rate.taxes,
      // Location
      city: hotel.destinationName,
      zone: hotel.zoneName,
      zoneCode: hotel.zoneCode,
      latitude: hotel.latitude,
      longitude: hotel.longitude,
      destinationCode: hotel.destinationCode,
      category: hotel.categoryName,
      categoryCode: hotel.categoryCode,
      categoryName: hotel.categoryName,
      rateType: rate.rateType,
      boardCode: rate.boardCode,
      addedAt: new Date().toISOString(),
      // ✅ Add original price if there was a discount
      originalPrice: rate.originalPrice || null
      // Remove originalPrice and discountPercent if not defined elsewhere
    };

    addToCart(cartItem);
  };

  return { handleAddToCart };
};

const HotelDetails = () => {
  const { hotelCode } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [hotel, setHotel] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [user, setUser] = useState(null);
  const [visibleRoomsCount, setVisibleRoomsCount] = useState(3);
  const [loadingMore, setLoadingMore] = useState(false);
  const [notification, setNotification] = useState({ show: false, message: '', type: 'success' });
  const ROOMS_PER_PAGE = 3;
  const { handleAddToCart } = useHotelCartIntegration();
  const { convert } = useCurrency();
  
  const showNotification = (message, type = 'success') => {
    setNotification({ show: true, message, type });
  };

  const hideNotification = () => {
    setNotification({ show: false, message: '', type: 'success' });
  };

  const handleBookRoom = (room, rate) => {
    try {
      handleAddToCart(hotel, room, rate, searchParams);
      showNotification(`${room.name} added to cart!`, 'success');
      // Dispatch custom event to open cart
      window.dispatchEvent(new CustomEvent('openCart'));
    } catch (error) {
      console.error('Error adding to cart:', error);
      showNotification('Failed to add item to cart', 'error');
    }
  };

  const API_BASE_URL = getApiUrl();

  // Auth helpers
  const getAuthToken = () => {
    return localStorage.getItem("token") || sessionStorage.getItem("token") || null;
  };

  const makeAuthenticatedRequest = async (url, options = {}) => {
    const token = getAuthToken();
    const defaultOptions = {
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(token && { Authorization: `Bearer ${token}` }),
        ...options.headers,
      },
    };
    return fetch(url, { ...defaultOptions, ...options });
  };

  // Amenity icon mapping
  const getAmenityIcon = (amenity) => {
    const amenityMap = {
      WIFI: { icon: Wifi, color: "text-blue-600", name: "WiFi" },
      BREAKFAST: { icon: Coffee, color: "text-orange-600", name: "Breakfast" },
      PARKING: { icon: Car, color: "text-gray-600", name: "Parking" },
      POOL: { icon: Pool, color: "text-blue-500", name: "Pool" },
      GYM: { icon: Gym, color: "text-red-600", name: "Gym" },
      SPA: { icon: Spa, color: "text-purple-600", name: "Spa" },
      RESTAURANT: { icon: Restaurant, color: "text-green-600", name: "Restaurant" },
    };
    return amenityMap[amenity] || null;
  };

  // Rate class badge
  const getRateClassBadge = (rateClass) => {
    switch (rateClass) {
      case "NRF":
        return (
          <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-red-100 text-red-800">
            <XCircle className="w-3 h-3 mr-1" />
            Non-Refundable
          </span>
        );
      case "NOR":
        return (
          <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-green-100 text-green-800">
            <CheckCircle className="w-3 h-3 mr-1" />
            Refundable
          </span>
        );
      default:
        return null;
    }
  };

  // Pagination helpers
  const handleLoadMore = () => {
    setLoadingMore(true);
    setTimeout(() => {
      setVisibleRoomsCount((prev) => prev + ROOMS_PER_PAGE);
      setLoadingMore(false);
    }, 500);
  };

  const getVisibleRooms = () => {
    if (!hotel || !hotel.rooms) return [];
    return hotel.rooms.slice(0, visibleRoomsCount);
  };

  const hasMoreRooms = () => {
    if (!hotel || !hotel.rooms) return false;
    return visibleRoomsCount < hotel.rooms.length;
  };

  // Fetch hotel details
  useEffect(() => {
    const fetchHotelDetails = async () => {
      try {
        setLoading(true);
        setError(null);

        const checkIn = searchParams.get("checkIn");
        const checkOut = searchParams.get("checkOut");
        const rooms = parseInt(searchParams.get("rooms") || "1");
        const adults = parseInt(searchParams.get("adults") || "2");
        const children = parseInt(searchParams.get("children") || "0");
        const childAgesParam = searchParams.get("childAges"); // NEW
        const childAges = childAgesParam ? childAgesParam.split(',').map(age => parseInt(age)) : []; // NEW
        const country = searchParams.get("country");
        const city = searchParams.get("city");

        if (!checkIn || !checkOut || !city || !country) {
          throw new Error("Missing required search parameters");
        }

        // Build occupancy with mandatory child paxes
        const occupancy = {
          rooms: rooms,
          adults: adults,
          children: children > 0 ? children : 0,
        };

        if (children > 0) {
          if (childAges.length > 0) {
            occupancy.paxes = childAges.map(age => ({ type: 'CH', age }));
          } else {
            // Hotelbeds requires child age when children > 0
            occupancy.paxes = Array.from({ length: children }, (_, i) => ({ type: 'CH', age: 5 + (i * 2) }));
          }
        }

        let searchEndpoint = `${API_BASE_URL}/hotels/search`;
        let requestBody;

        if (hotelCode) {
          // Direct hotel code availability search is significantly faster and more accurate
          searchEndpoint = `${API_BASE_URL}/hotels/search-by-hotels`;
          requestBody = {
            stay: { checkIn, checkOut },
            occupancies: [occupancy],
            hotels: [parseInt(hotelCode)]
          };
        } else {
          // Fallback to coordinates
          let lat = null, lon = null;
          try {
            const geoResponse = await fetch(
              `${API_BASE_URL}/geocode?q=${encodeURIComponent(city + ", " + country)}`
            );
            if (geoResponse.ok) {
              const geoResult = await geoResponse.json();
              if (geoResult?.data?.[0]) {
                lat = geoResult.data[0].lat;
                lon = geoResult.data[0].lon;
              }
            }
          } catch (e) {
            console.warn('Geocoding error in HotelDetails:', e.message);
          }

          requestBody = {
            stay: { checkIn, checkOut },
            occupancies: [occupancy],
            ...(lat && lon ? {
              geolocation: {
                latitude: parseFloat(lat),
                longitude: parseFloat(lon),
                radius: 30,
                unit: "km",
              }
            } : {})
          };
        }

        let hotelResponse;
        let isAuthenticated = false;
        const authToken = getAuthToken();

        if (authToken && !hotelCode) {
          try {
            hotelResponse = await makeAuthenticatedRequest(
              `${API_BASE_URL}/hotels/search-auth`,
              {
                method: "POST",
                body: JSON.stringify(requestBody),
              }
            );

            if (hotelResponse.ok) {
              isAuthenticated = true;
            } else {
              hotelResponse = await fetch(searchEndpoint, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(requestBody),
              });
            }
          } catch  {
            hotelResponse = await fetch(searchEndpoint, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(requestBody),
            });
          }
        } else {
          hotelResponse = await fetch(searchEndpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(requestBody),
          });
        }

        if (!hotelResponse.ok) {
          throw new Error("Failed to fetch hotel details");
        }

        const hotelResult = await hotelResponse.json();
        if (!hotelResult.success) {
          throw new Error("Failed to fetch hotel details");
        }

        if (isAuthenticated && hotelResult.user) {
          setUser(hotelResult.user);
        }

        // Find specific hotel
        const hotels = hotelResult.data.hotels?.hotels || hotelResult.data.hotels || [];
        const foundHotel = hotels.find((h) => h.code.toString() === hotelCode);

        if (!foundHotel) {
          throw new Error("Hotel not found");
        }

        // Transform hotel data
        const transformedHotel = {
          id: foundHotel.code,
          code: foundHotel.code,
          name: foundHotel.name,
          category: foundHotel.categoryName || foundHotel.categoryCode || "N/A",
          categoryName: foundHotel.categoryName,
          address: `${foundHotel.destinationName}, ${foundHotel.zoneName}`,
          destinationName: foundHotel.destinationName,
          zoneName: foundHotel.zoneName,
          thumbnail: foundHotel.thumbnail,
          minRate: foundHotel.minRatePkr || foundHotel.minRate,
          minRatePkr: foundHotel.minRatePkr || foundHotel.minRate,
          maxRate: foundHotel.maxRatePkr || foundHotel.maxRate,
          currency: foundHotel.displayCurrency || foundHotel.currency || "PKR",
          displayCurrency: foundHotel.displayCurrency || (foundHotel.minRatePkr ? "PKR" : foundHotel.currency || "PKR"),
          coordinates: {
            lat: parseFloat(foundHotel.latitude),
            lng: parseFloat(foundHotel.longitude),
          },
          latitude: foundHotel.latitude,
          longitude: foundHotel.longitude,
          amenities: foundHotel.amenities || [],
          images: foundHotel.images || [],
          facilities: foundHotel.facilities || [],
          rooms: foundHotel.rooms || [],
          destinationCode: foundHotel.destinationCode,
          zoneCode: foundHotel.zoneCode,
        };

        setHotel(transformedHotel);

        // Fetch hotel description and detailed content from Content API (Hotelbeds Certification)
        try {
          const contentRes = await fetch(`${API_BASE_URL}/hotels/content/${foundHotel.code}`);
          if (contentRes.ok) {
            const contentData = await contentRes.json();
            if (contentData.success && contentData.data) {
              const contentRooms = contentData.data.rooms || [];
              const allContentRoomFacilities = contentRooms.flatMap(cr => cr.facilities || []);

              setHotel(prev => {
                if (!prev) return prev;
                // Merge content room facilities into available rooms
                const updatedRooms = (prev.rooms || []).map(r => {
                  // Find matching room in content data
                  const matched = contentRooms.find(cr =>
                    (r.code && cr.roomCode && (cr.roomCode === r.code || r.code.includes(cr.roomCode) || cr.roomCode.includes(r.code))) ||
                    (r.name && cr.roomName && (r.name.toLowerCase().includes(cr.roomName.toLowerCase()) || cr.roomName.toLowerCase().includes(r.name.toLowerCase())))
                  ) || contentRooms[0]; // fallback to first room type if single type

                  const roomFacilities = matched?.facilities || (r.facilities && r.facilities.length > 0 ? r.facilities : allContentRoomFacilities);
                  return {
                    ...r,
                    facilities: roomFacilities,
                    paidFacilities: roomFacilities.filter(f => f.indFee === true),
                    freeFacilities: roomFacilities.filter(f => f.indFee !== true)
                  };
                });

                return {
                  ...prev,
                  description: contentData.data.description || prev.description,
                  hotelFacilities: contentData.data.facilities || prev.facilities || [],
                  paidFacilities: contentData.data.paidFacilities || (contentData.data.facilities || []).filter(f => f.indFee === true),
                  freeFacilities: (contentData.data.facilities || []).filter(f => f.indFee !== true),
                  roomPaidFacilities: contentData.data.roomPaidFacilities || [],
                  rooms: updatedRooms,
                  images: (contentData.data.images && contentData.data.images.length > 0)
                    ? contentData.data.images
                    : (prev.images || []),
                  thumbnail: prev.thumbnail || (contentData.data.images?.[0]?.path
                    ? `https://photos.hotelbeds.com/giata/bigger/${contentData.data.images[0].path}`
                    : prev.thumbnail)
                };
              });
            }
          }
        } catch (contentErr) {
          console.warn('Could not fetch hotel content:', contentErr.message);
        }
      } catch (err) {
        setError(err.message || "An error occurred while fetching hotel details");
      } finally {
        setLoading(false);
      }
    };

    fetchHotelDetails();
  }, [hotelCode, searchParams, API_BASE_URL]);

  const handleBackToResults = () => {
    try {
      const currentParams = searchParams.toString();
      if (currentParams) {
        navigate(`/hotel-search-results?${currentParams}`);
      } else if (window.history.length > 1) {
        navigate(-1);
      } else {
        navigate("/home");
      }
    } catch {
      navigate("/home");
    }
  };

  if (loading) {
    return (
      <>
        <Header />
        <div className="flex items-center justify-center min-h-screen">
          <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
          <span className="ml-2 text-lg">Loading hotel details...</span>
        </div>
        <Footer />
      </>
    );
  }

  if (error) {
    return (
      <>
        <Header />
        <div className="text-center py-12">
          <p className="text-red-600 text-lg mb-4">{error}</p>
          <button
            onClick={handleBackToResults}
            className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700"
          >
            Go Back
          </button>
        </div>
        <Footer />
      </>
    );
  }

  if (!hotel) {
    return (
      <>
        <Header />
        <div className="text-center py-12">
          <p className="text-gray-600 text-lg">Hotel not found</p>
          <button
            onClick={handleBackToResults}
            className="mt-4 bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700"
          >
            Go Back
          </button>
        </div>
        <Footer />
      </>
    );
  }

  const visibleRooms = getVisibleRooms();

  return (
    <>
      <Header />
      <div className="container mx-auto px-4 py-8">
        {/* Back Button */}
        <button
          onClick={handleBackToResults}
          className="flex items-center text-blue-600 hover:text-blue-800 mb-6"
        >
          <ArrowLeft className="w-5 h-5 mr-2" />
          Back to Search Results
        </button>

        {/* User Welcome */}
        {user && (
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6">
            <div className="flex items-center">
              <User className="w-5 h-5 text-blue-600 mr-2" />
              <span className="text-blue-800">Welcome back, {user.name}!</span>
            </div>
          </div>
        )}

        {/* Hotel Header */}
        {/* Image Gallery */}
  <HotelImageGallery hotel={hotel} />

  {/* Hotel Info Card */}
  <div className="bg-white rounded-lg shadow-lg overflow-hidden mb-8">
    <div className="p-6">
      <div className="flex justify-between items-start mb-4">
        <div>
          <h1 className="text-3xl font-bold mb-2">{hotel.name}</h1>
          <div className="flex items-center mb-2">
            <Star className="w-5 h-5 text-yellow-400 fill-current mr-1" />
            <span className="text-lg font-medium">{hotel.category}</span>
          </div>
          <div className="flex items-center text-gray-600">
            <MapPin className="w-4 h-4 mr-1" />
            <span>{hotel.address}</span>
          </div>
        </div>
        <div className="text-right">
          <div className="text-sm text-gray-600">From</div>
          <div className="text-3xl font-bold text-blue-600">
            {(() => {
              const rawMin = parseFloat(hotel.minRatePkr || hotel.minRate || 0);
              const pkrMin = hotel.minRatePkr || hotel.displayCurrency === 'PKR' || hotel.currency === 'PKR'
                ? rawMin
                : (convert ? (convert(rawMin, hotel.currency) || rawMin) : rawMin);
              return `PKR ${Math.round(pkrMin).toLocaleString()}`;
            })()}
          </div>
          <div className="text-sm text-gray-600">/night</div>
        </div>
      </div>
      {/* Hotel Description - Hotelbeds Certification Recommended */}
      {hotel.description && (
        <div className="mt-4 text-sm text-gray-600 leading-relaxed">
          <h4 className="font-semibold text-gray-800 mb-1">About this hotel</h4>
          <p>{hotel.description}</p>
        </div>
      )}
      {/* Hotel Facilities - Mandatory Hotelbeds Certification: separate paid (indFee=true) vs Free (indFee=false) */}
      {hotel.hotelFacilities && hotel.hotelFacilities.length > 0 && (
        <div className="mt-4 space-y-3">
          {/* Paid Hotel Facilities */}
          {hotel.hotelFacilities.filter(f => f.indFee === true).length > 0 && (
            <div className="p-3 bg-orange-50 border border-orange-200 rounded-lg">
              <h4 className="text-sm font-semibold text-orange-800 mb-1.5 flex items-center">
                <AlertCircle className="w-4 h-4 mr-1 text-orange-600 flex-shrink-0" />
                Hotel Facilities with Additional Charges (payable on-site):
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {hotel.hotelFacilities.filter(f => f.indFee === true).map((f, i) => (
                  <span key={`paid-${i}`} className="text-xs px-2.5 py-1 bg-orange-100 text-orange-800 border border-orange-200 rounded-full font-medium">
                    {f.description || `Facility ${f.code}`}
                    <span className="ml-1 text-[10px] text-orange-700 font-bold uppercase">(Extra Fee)</span>
                  </span>
                ))}
              </div>
              <p className="text-xs text-orange-700 mt-1.5">These facilities require additional payment directly at the property.</p>
            </div>
          )}
          {/* Complimentary Hotel Facilities */}
          {hotel.hotelFacilities.filter(f => f.indFee !== true).length > 0 && (
            <div>
              <h4 className="text-sm font-semibold text-gray-800 mb-1.5 flex items-center">
                <CheckCircle className="w-4 h-4 mr-1 text-green-600 flex-shrink-0" />
                Complimentary Hotel Facilities:
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {hotel.hotelFacilities.filter(f => f.indFee !== true).map((f, i) => (
                  <span key={`free-${i}`} className="text-xs px-2.5 py-1 bg-gray-100 text-gray-700 rounded-full border border-gray-200">
                    {f.description || `Facility ${f.code}`}
                  </span>
                ))}
              </div>
            </div>
          )}
          {/* Room-level Paid Facilities Notice */}
          {hotel.roomPaidFacilities && hotel.roomPaidFacilities.length > 0 && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg">
              <h4 className="text-sm font-semibold text-amber-900 mb-1.5 flex items-center">
                <AlertCircle className="w-4 h-4 mr-1 text-amber-600 flex-shrink-0" />
                Room Amenities with Additional Charges (payable on-site):
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {hotel.roomPaidFacilities.map((f, i) => (
                  <span key={`rpaid-${i}`} className="text-xs px-2.5 py-1 bg-amber-100 text-amber-900 border-0 rounded-full font-medium">
                    {f.description}{f.roomName ? ` (${f.roomName})` : ''}
                    <span className="ml-1 text-[10px] text-amber-700 font-bold uppercase">(Extra Fee)</span>
                  </span>
                ))}
              </div>
              <p className="text-xs text-amber-800 mt-1.5">Applicable depending on selected room type. Payable directly at the property.</p>
            </div>
          )}
        </div>
      )}

      {/* Amenities */}
      {hotel.amenities && hotel.amenities.length > 0 && (
        <div className="flex gap-3 flex-wrap">
          {[...new Set(hotel.amenities)].map((amenity, index) => {
            const amenityData = getAmenityIcon(amenity);
            if (!amenityData) return null;
            const IconComponent = amenityData.icon;
            return (
              <div
                key={index}
                className="flex items-center bg-gray-100 px-3 py-1 rounded-full"
              >
                <IconComponent className={`w-4 h-4 ${amenityData.color}`} />
                <span className="ml-2 text-sm">{amenityData.name}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  </div>


        {/* Search Summary */}
        <div className="bg-gray-50 rounded-lg p-4 mb-8">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 text-sm text-gray-600">
            <div className="flex items-center">
              <Calendar className="w-4 h-4 mr-2 flex-shrink-0" />
              <span className="text-xs md:text-sm">
                {searchParams.get("checkIn")} - {searchParams.get("checkOut")}
              </span>
            </div>
            <div className="flex items-center">
              <Users className="w-4 h-4 mr-2 flex-shrink-0" />
              <span className="text-xs md:text-sm">
                {searchParams.get("rooms")} Room(s), {searchParams.get("adults")} Adult(s)
                {searchParams.get("children") &&
                  searchParams.get("children") !== "0" &&
                  `, ${searchParams.get("children")} Child(ren)`}
              </span>
            </div>
          </div>
        </div>

        {/* Rooms Section */}
        <div className="space-y-6">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2">
            <h2 className="text-xl md:text-2xl font-bold">Available Rooms</h2>
            {hotel.rooms && hotel.rooms.length > 0 && (
              <div className="text-xs md:text-sm text-gray-600">
                Showing {Math.min(visibleRoomsCount, hotel.rooms.length)} of{" "}
                {hotel.rooms.length} rooms
              </div>
            )}
          </div>
          {visibleRooms.map((room) => (
            <div
              key={room.code}
              className="bg-white rounded-lg shadow-lg overflow-hidden"
            >
              <div className="p-4 md:p-6">
                <div className="flex flex-col md:flex-row md:items-start md:justify-between mb-4">
                  <div>
                    <h3 className="text-lg md:text-xl font-semibold mb-2">{room.name}</h3>
                    <div className="flex items-center text-gray-600 mb-2">
                      <Bed className="w-4 h-4 mr-2" />
                      <span className="text-sm">Room Code: {room.code}</span>
                    </div>
                    {/* Room Facilities - Mandatory Hotelbeds Certification: Clearly separate paid (indFee=true) vs Free (indFee=false) */}
                    {room.facilities && room.facilities.length > 0 && (
                      <div className="mb-3 space-y-2">
                        {/* Paid Room Facilities */}
                        {room.facilities.filter(f => f.indFee === true).length > 0 && (
                          <div className="p-2.5 bg-orange-50 border border-orange-200 rounded-lg">
                            <div className="text-xs font-semibold text-orange-800 flex items-center mb-1.5">
                              <AlertCircle className="w-3.5 h-3.5 mr-1 text-orange-600 flex-shrink-0" />
                              Room Facilities with Additional Charges (payable on-site):
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {room.facilities.filter(f => f.indFee === true).map((f, i) => (
                                <span key={`room-paid-${i}`} className="text-xs px-2 py-0.5 bg-orange-100 text-orange-800 border border-orange-200 rounded font-medium flex items-center">
                                  {f.description?.content || f.description || `Facility ${f.facilityCode || f.code}`}
                                  <span className="ml-1 text-[10px] text-orange-700 font-bold uppercase">(Extra Fee)</span>
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                        {/* Free / Complimentary Room Facilities */}
                        {room.facilities.filter(f => f.indFee !== true).length > 0 && (
                          <div>
                            <div className="text-xs font-medium text-gray-700 flex items-center mb-1">
                              <CheckCircle className="w-3.5 h-3.5 mr-1 text-green-600 flex-shrink-0" />
                              Complimentary Room Amenities:
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {room.facilities.filter(f => f.indFee !== true).map((f, i) => (
                                <span key={`room-free-${i}`} className="text-xs px-2 py-0.5 bg-gray-100 text-gray-700 rounded border border-gray-200">
                                  {f.description?.content || f.description || `Facility ${f.facilityCode || f.code}`}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
                {/* Room Rates */}
                <div className="space-y-4">
                  <h4 className="font-medium text-gray-800 text-sm md:text-base">Available Rates:</h4>
                  {room.rates?.map((rate, index) => (
                    <div
                      key={index}
                      className="border rounded-lg p-3 md:p-4 hover:bg-gray-50 transition-colors"
                    >
                      <div className="flex flex-col md:flex-row md:justify-between md:items-start mb-3 gap-4">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-2">
                            {getRateClassBadge(rate.rateClass)}
                            {rate.packaging && (
                              <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                                <Tag className="w-3 h-3 mr-1" />
                                Package Deal
                              </span>
                            )}
                          </div>
                          <div className="text-sm text-gray-600 mb-2">
                            <strong>Board:</strong> {rate.boardName}
                          </div>
                          <div className="text-sm text-gray-600 mb-2">
                            <strong>Payment:</strong>{" "}
                            {rate.paymentType === "AT_WEB" ? "Pay Online" : rate.paymentType}
                          </div>
                          {rate.cancellationPolicies && (
                            <div className="text-sm text-gray-600 mb-2">
                              <strong>Cancellation:</strong>{" "}
                              {formatCancellationPolicy(rate.cancellationPolicies, convert, hotel.currency)}
                            </div>
                          )}
                          {rate.offers && rate.offers.length > 0 && (
                            <div className="mt-2">
                              {rate.offers.map((offer, offerIndex) => {
                                const rawOffer = Math.abs(parseFloat(offer.amount || 0));
                                const offerPkr = rate.displayCurrency === 'PKR' || hotel.displayCurrency === 'PKR'
                                  ? rawOffer
                                  : (convert ? (convert(rawOffer, rate.currency || hotel.currency) || rawOffer) : rawOffer);
                                return (
                                  <div
                                    key={offerIndex}
                                    className="inline-flex items-center px-2 py-1 bg-green-100 text-green-800 rounded text-xs mr-2"
                                  >
                                    <Tag className="w-3 h-3 mr-1" />
                                    {offer.name}: PKR {Math.round(offerPkr).toLocaleString()} OFF
                                  </div>
                                );
                              })}
                            </div>
                          )}
                          {(() => {
                            const excluded = (rate.taxes?.taxes || []).filter(t => t.included === false);
                            if (!rate.taxes || rate.taxes.allIncluded || excluded.length === 0) return null;
                            return (
                              <div className="text-xs text-orange-600 mt-2">
                                <Info className="w-3 h-3 inline mr-1" />
                                + {excluded[0]?.currency || hotel.currency || 'EUR'} {excluded[0]?.amount} taxes payable at property
                              </div>
                            );
                          })()}
                        </div>
                        <div className="md:text-right md:ml-4 flex-shrink-0">
    {(() => {
      const checkIn = searchParams.get("checkIn");
      const checkOut = searchParams.get("checkOut");
      const checkInDate = new Date(checkIn);
      const checkOutDate = new Date(checkOut);
      const nights = Math.max(1, Math.ceil((checkOutDate - checkInDate) / (1000 * 60 * 60 * 24)) || 1);

      const rawPrice = parseFloat(rate.pricePkr || rate.totalAmountPkr || rate.price || rate.net || 0);
      const isPkrRate = Boolean(rate.pricePkr || rate.totalAmountPkr || rate.displayCurrency === 'PKR' || hotel.displayCurrency === 'PKR' || hotel.currency === 'PKR');
      const totalPrice = isPkrRate ? rawPrice : (convert ? (convert(rawPrice, rate.currency || hotel.currency || 'EUR') || rawPrice) : rawPrice);
      const pricePerNight = nights > 0 ? (totalPrice / nights) : totalPrice;

      if (isNaN(totalPrice) || totalPrice <= 0 || isNaN(pricePerNight)) {
        return (
          <div className="text-sm text-red-600">
            Price unavailable
          </div>
        );
      }

      return (
        <>
          {/* Per night price */}
          <div className="text-xs md:text-sm text-gray-600 mb-1">
            PKR {Math.round(pricePerNight).toLocaleString()} per night
          </div>

          {/* Total price - LARGE */}
          <div className="text-xl md:text-2xl font-bold text-blue-600">
            PKR {Math.round(totalPrice).toLocaleString()}
          </div>

          {/* Clear label */}
          <div className="text-xs md:text-sm font-semibold text-gray-700">
            Total for {nights} {nights === 1 ? 'night' : 'nights'}
          </div>
        </>
      );
    })()}
    
    <div className="text-xs text-gray-500 mt-2 mb-3">
      {rate.allotment} room(s) left
    </div>
    
    <button
      onClick={() => handleBookRoom(room, rate)}
      className="w-full md:w-auto px-4 md:px-6 py-2 flex items-center justify-center bg-blue-600 text-white rounded-lg hover:bg-blue-900 transition-colors font-semibold text-sm md:text-base"
    ><ShoppingCart className="w-4 h-4 mr-2 flex-shrink-0" />  
      Add to Cart
    </button>
  </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
          {/* Load More Button */}
          {hasMoreRooms() && (
            <div className="flex justify-center py-8">
              <button
                onClick={handleLoadMore}
                disabled={loadingMore}
                className="bg-blue-600 text-white px-8 py-3 rounded-lg hover:bg-blue-700 transition duration-300 flex items-center disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loadingMore ? (
                  <>
                    <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                    Loading more rooms...
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-5 h-5 mr-2" />
                    Load More Rooms (
                    {Math.min(ROOMS_PER_PAGE, hotel.rooms.length - visibleRoomsCount)} more)
                  </>
                )}
              </button>
            </div>
          )}
          {/* Show completion message when all rooms are loaded */}
          {!hasMoreRooms() && hotel.rooms.length > 3 && (
            <div className="text-center py-4 text-gray-600">
              <p>All {hotel.rooms.length} rooms are now displayed</p>
            </div>
          )}
        </div>
      </div>
      <CartNotification
        message={notification.message}
        type={notification.type}
        isVisible={notification.show}
        onClose={hideNotification}
      />
      <Footer />
    </>
  );
};

export default HotelDetails;