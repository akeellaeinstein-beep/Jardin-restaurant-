import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BedDouble,
  Calendar,
  Clock,
  Home,
  MapPin,
  MessageCircle,
  Plus,
  Search,
  ShoppingBag,
  Star,
  UtensilsCrossed,
} from 'lucide-react';
import type { Dish, HotelRoom, PublicOrderView, RestaurantSettings } from './shared/types';
import { loadEstablishment, type AppRuntimeMode } from './client/api';
import { formatXaf, resolveAssetUrl } from './client/format';
import { DishMedia } from './client/components/DishMedia';
import { MenuPage } from './client/components/MenuPage';
import { ReservationPage } from './client/components/ReservationPage';
import { HotelPage } from './client/components/HotelPage';
import { CheckoutPage, type CartItem } from './client/components/CheckoutPage';
import { OrderTrackingView } from './client/components/OrderTrackingView';
import { VerifyReceiptPage } from './client/components/VerifyReceiptPage';
import { AdminPanel } from './client/components/AdminPanel';

export type PageRoute =
  | 'home'
  | 'menu'
  | 'hotel'
  | 'reservation'
  | 'order'
  | 'tracking'
  | 'verify'
  | 'admin';

function parseRouteFromLocation(): {
  page: PageRoute;
  suiviOrder?: string;
  verifyToken?: string;
} {
  const hash = window.location.hash.replace(/^#/, '');
  const search = new URLSearchParams(window.location.search);
  const querySuivi = search.get('suivi')?.toUpperCase();

  if (hash) {
    const [rawPath, rawQuery] = hash.split('?');
    const cleanPath = rawPath.replace(/\/+$/, '') || '/';
    const hashParams = new URLSearchParams(rawQuery || '');
    const commande = hashParams.get('commande')?.toUpperCase() || querySuivi;
    if (cleanPath.startsWith('/verifier/')) {
      return { page: 'verify', verifyToken: cleanPath.slice('/verifier/'.length) };
    }
    if (cleanPath === '/menu') return { page: 'menu' };
    if (cleanPath === '/hotel') return { page: 'hotel' };
    if (cleanPath === '/reservation') return { page: 'reservation' };
    if (cleanPath === '/commander') return { page: 'order' };
    if (cleanPath === '/suivi') return { page: 'tracking', suiviOrder: commande };
    if (cleanPath === '/admin') return { page: 'admin' };
    return { page: querySuivi ? 'tracking' : 'home', suiviOrder: querySuivi };
  }

  const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
  if (pathname.startsWith('/verifier/')) {
    return { page: 'verify', verifyToken: pathname.slice('/verifier/'.length) };
  }
  if (pathname === '/menu') return { page: 'menu' };
  if (pathname === '/hotel') return { page: 'hotel' };
  if (pathname === '/reservation') return { page: 'reservation' };
  if (pathname === '/commander') return { page: 'order' };
  if (pathname === '/suivi') return { page: 'tracking', suiviOrder: querySuivi };
  if (pathname === '/admin') return { page: 'admin' };
  return { page: querySuivi ? 'tracking' : 'home', suiviOrder: querySuivi };
}

function routeToHash(page: PageRoute, token?: string): string {
  switch (page) {
    case 'menu':
      return '#/menu';
    case 'hotel':
      return '#/hotel';
    case 'reservation':
      return '#/reservation';
    case 'order':
      return '#/commander';
    case 'tracking':
      return '#/suivi';
    case 'verify':
      return `#/verifier/${encodeURIComponent(token || '')}`;
    case 'admin':
      return '#/admin';
    case 'home':
    default:
      return '#/';
  }
}

export default function App() {
  const initialRoute = useMemo(() => parseRouteFromLocation(), []);
  const [page, setPage] = useState<PageRoute>(initialRoute.page);
  const [verifyToken, setVerifyToken] = useState<string>(initialRoute.verifyToken || '');
  const [runtimeMode, setRuntimeMode] = useState<AppRuntimeMode>('production');
  const [settings, setSettings] = useState<RestaurantSettings | null>(null);
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [rooms, setRooms] = useState<HotelRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  const [lastOrder, setLastOrder] = useState<{
    orderNumber: string;
    accessCode: string;
  } | null>(() =>
    initialRoute.suiviOrder ? { orderNumber: initialRoute.suiviOrder, accessCode: '' } : null
  );

  const navigate = useCallback((target: PageRoute, token?: string) => {
    setPage(target);
    if (target === 'verify' && token) {
      setVerifyToken(token);
    }
    const nextHash = routeToHash(target, token);
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseRouteFromLocation();
      setPage(parsed.page);
      if (parsed.verifyToken !== undefined) {
        setVerifyToken(parsed.verifyToken);
      }
      if (parsed.suiviOrder) {
        setLastOrder({ orderNumber: parsed.suiviOrder, accessCode: '' });
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const fetchEstablishmentData = useCallback(async () => {
    try {
      const data = await loadEstablishment();
      setRuntimeMode(data.mode);
      setSettings(data.settings);
      setDishes(data.dishes);
      setRooms(data.rooms);
      setLoadError(null);
    } catch {
      setLoadError('Impossible de charger les données de l’établissement.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchEstablishmentData();
  }, [fetchEstablishmentData]);

  const dishOfTheDay = useMemo(() => {
    if (!settings?.dishOfTheDayId) return null;
    return dishes.find((d) => d.id === settings.dishOfTheDayId) || null;
  }, [dishes, settings]);

  const popularDishes = useMemo(
    () => dishes.filter((d) => d.isPopular && d.id !== dishOfTheDay?.id).slice(0, 3),
    [dishes, dishOfTheDay]
  );

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  const addToCart = (dish: Dish) => {
    if (!dish.available) return;
    setCart((prev) => {
      const existing = prev.find((i) => i.dish.id === dish.id);
      if (existing) {
        const nextQty = existing.quantity + 1;
        if (dish.stockQuantity !== null && nextQty > dish.stockQuantity) return prev;
        return prev.map((i) => (i.dish.id === dish.id ? { ...i, quantity: nextQty } : i));
      }
      return [...prev, { dish, quantity: 1 }];
    });
    setJustAddedId(dish.id);
    setTimeout(() => setJustAddedId((curr) => (curr === dish.id ? null : curr)), 1200);
  };

  const updateCartQty = (dishId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.dish.id !== dishId) return item;
          const next = item.quantity + delta;
          if (next <= 0) return null;
          if (item.dish.stockQuantity !== null && next > item.dish.stockQuantity) return item;
          return { ...item, quantity: next };
        })
        .filter((x): x is CartItem => x !== null)
    );
  };

  const removeCartItem = (dishId: string) => {
    setCart((prev) => prev.filter((i) => i.dish.id !== dishId));
  };

  const handleOrderCreated = (order: PublicOrderView, accessCode: string) => {
    setLastOrder({ orderNumber: order.orderNumber, accessCode });
    void fetchEstablishmentData();
  };

  const whatsappHref = useMemo(() => {
    const num = (settings?.whatsappDemoNumber || '+242060000000').replace(/\D/g, '');
    const msg = encodeURIComponent(
      'Bonjour Le Jardin de Brazzaville (Message de démonstration — numéro fictif).'
    );
    return `https://wa.me/${num}?text=${msg}`;
  }, [settings]);

  const heroImageSrc =
    resolveAssetUrl('/src/assets/images/hero_jardin_brazza_1797000166350.jpg') || '';

  const navItems: [PageRoute, string][] = [
    ['home', 'Accueil'],
    ['menu', 'Menu'],
    ...(settings?.hotelEnabled ? ([['hotel', 'Hôtel']] as [PageRoute, string][]) : []),
    ['reservation', 'Tables'],
    ['tracking', 'Suivi'],
    ['admin', 'Admin'],
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF7F2] text-[#1A241E] pb-16 md:pb-0">
      {/* Top Bar: 3 zones (wordmark, single-line nav links, 1 primary CTA) */}
      <header className="sticky top-0 z-30 h-14 sm:h-16 bg-[#FAF7F2]/95 backdrop-blur-md border-b border-[#E5DEC9]">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-6">
          <a
            href="#/"
            onClick={(e) => {
              e.preventDefault();
              navigate('home');
            }}
            className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-[#163829] whitespace-nowrap shrink-0"
          >
            Le Jardin de Brazzaville
          </a>

          <nav className="hidden md:flex items-center gap-5 text-sm font-medium text-[#46524B]">
            {navItems.map(([route, label]) => (
              <button
                key={route}
                type="button"
                onClick={() => navigate(route)}
                className={`hover:text-[#163829] transition-colors whitespace-nowrap shrink-0 ${
                  page === route
                    ? 'text-[#163829] underline underline-offset-8 decoration-[#B68938]'
                    : ''
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => navigate('order')}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-[#163829] hover:bg-[#1E4A36] text-[#FAF7F2] text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>{cartCount > 0 ? `Commander (${cartCount})` : 'Commander'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Transparent Mode Strip in Static Public Demo */}
      {!loading && runtimeMode === 'demo' && (
        <div className="bg-[#FCF7EC] border-b border-[#DEC895] px-4 py-2 text-center text-xs text-[#7A5714]">
          <strong>MODE DÉMO PUBLIC :</strong> Données fictives enregistrées localement dans votre
          navigateur · Paiement par lien & vérification simulés localement.
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1">
        {loading ? (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-20 text-center text-sm text-[#5A665E]">
            Chargement du Jardin de Brazzaville...
          </div>
        ) : loadError || !settings ? (
          <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-3">
            <p className="text-[#8C2B25] font-medium">{loadError}</p>
            <button
              type="button"
              onClick={() => void fetchEstablishmentData()}
              className="min-h-[44px] px-5 py-2 rounded-lg bg-[#163829] text-white text-sm font-semibold"
            >
              Réessayer
            </button>
          </div>
        ) : page === 'menu' ? (
          <MenuPage
            categories={settings.categories}
            dishes={dishes}
            cartCount={cartCount}
            justAddedId={justAddedId}
            onAddToCart={addToCart}
            onGoToCheckout={() => navigate('order')}
          />
        ) : page === 'hotel' ? (
          <HotelPage
            runtimeMode={runtimeMode}
            settings={settings}
            rooms={rooms}
            onOpenVerifyToken={(t) => navigate('verify', t)}
          />
        ) : page === 'reservation' ? (
          <ReservationPage runtimeMode={runtimeMode} />
        ) : page === 'order' ? (
          <CheckoutPage
            runtimeMode={runtimeMode}
            settings={settings}
            items={cart}
            onUpdateQty={updateCartQty}
            onRemoveItem={removeCartItem}
            onClearCart={() => setCart([])}
            onGoToMenu={() => navigate('menu')}
            onGoToTracking={() => navigate('tracking')}
            onOpenVerifyToken={(t) => navigate('verify', t)}
            onOrderCreated={handleOrderCreated}
          />
        ) : page === 'tracking' ? (
          <OrderTrackingView
            runtimeMode={runtimeMode}
            settings={settings}
            initialOrderNumber={lastOrder?.orderNumber}
            initialAccessCode={lastOrder?.accessCode}
            onOpenVerifyToken={(t) => navigate('verify', t)}
          />
        ) : page === 'verify' ? (
          <VerifyReceiptPage token={verifyToken} runtimeMode={runtimeMode} />
        ) : page === 'admin' ? (
          <AdminPanel
            runtimeMode={runtimeMode}
            onRestaurantUpdated={() => void fetchEstablishmentData()}
          />
        ) : (
          /* PAGE ACCUEIL */
          <div>
            {/* Hero Section */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 sm:pt-10 pb-10">
              <div className="relative rounded-2xl overflow-hidden bg-[#143326] text-[#FAF7F2] grid grid-cols-1 lg:grid-cols-12 items-stretch">
                <div className="lg:col-span-6 p-7 sm:p-10 lg:p-12 flex flex-col justify-between space-y-8">
                  <div className="space-y-4">
                    <p className="text-xs tracking-wide text-[#D4B46A] font-medium">
                      Brazzaville · Restaurant{settings.hotelEnabled ? ' & Hôtel' : ''} · Paiement
                      par lien & Reçu QR
                    </p>
                    <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.4rem] font-semibold leading-[1.08] text-balance">
                      Saveurs du Congo & séjour sous la véranda tropicale
                    </h1>
                    <p className="text-sm sm:text-base text-[#DCE5DF] leading-relaxed max-w-xl">
                      {settings.tagline}
                    </p>
                  </div>

                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => navigate('menu')}
                        className="min-h-[48px] px-5 py-3 rounded-lg bg-[#FAF7F2] hover:bg-[#EFE8D8] text-[#163829] text-sm font-semibold whitespace-nowrap transition-colors"
                      >
                        Voir le menu
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('order')}
                        className="min-h-[48px] px-5 py-3 rounded-lg border border-[#D4B46A] hover:bg-[#1E4A36] text-[#FAF7F2] text-sm font-semibold whitespace-nowrap transition-colors"
                      >
                        Commander ({cartCount})
                      </button>
                      {settings.hotelEnabled && (
                        <button
                          type="button"
                          onClick={() => navigate('hotel')}
                          className="min-h-[48px] px-5 py-3 rounded-lg border border-[#3B6B56] hover:bg-[#1E4A36] text-[#DCE5DF] text-sm font-medium whitespace-nowrap transition-colors inline-flex items-center gap-2"
                        >
                          <BedDouble className="w-4 h-4" />
                          <span>Réserver une chambre</span>
                        </button>
                      )}
                    </div>

                    <div className="pt-4 border-t border-[#295441] flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#C7D4CC]">
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#D4B46A]" />
                        {settings.neighborhood} · Brazzaville (adresse fictive)
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[#D4B46A]" />
                        Ouvert · 07h30 – 22h30
                      </span>
                      <a
                        href={whatsappHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-[#F1D58E] hover:underline"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        WhatsApp Démo ({settings.whatsappDemoNumber})
                      </a>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-6 relative min-h-[260px] sm:min-h-[340px] lg:min-h-[460px]">
                  <img
                    src={heroImageSrc}
                    alt="Terrasse verdoyante du restaurant Le Jardin de Brazzaville au coucher du soleil"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#143326]/50 via-transparent to-transparent lg:bg-gradient-to-r lg:from-[#143326]/40 lg:via-transparent lg:to-transparent" />
                </div>
              </div>
            </section>

            {/* Plat du Jour + Plats Populaires */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-10">
              {dishOfTheDay && (
                <div className="bg-white rounded-2xl border border-[#E5DEC9] overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
                  <div className="lg:col-span-5">
                    <DishMedia dish={dishOfTheDay} className="h-full min-h-[240px]" />
                  </div>
                  <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between space-y-5">
                    <div className="space-y-3">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#B68938]">
                        <Star className="w-4 h-4 fill-current" />
                        <span>Plat du jour · Suggestion du chef</span>
                      </div>
                      <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#163829]">
                        {dishOfTheDay.name}
                      </h2>
                      <p className="text-sm sm:text-base text-[#4B5750] leading-relaxed">
                        {dishOfTheDay.description}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-[#E5DEC9]">
                      <div>
                        <p className="font-mono text-2xl font-bold text-[#163829] tabular-nums">
                          {formatXaf(dishOfTheDay.priceXaf)}
                        </p>
                        <p className="text-xs text-[#5A665E]">
                          {dishOfTheDay.category} · {dishOfTheDay.prepMinutes} min ·{' '}
                          {dishOfTheDay.available
                            ? dishOfTheDay.stockQuantity !== null
                              ? `${dishOfTheDay.stockQuantity} portion(s) restantes`
                              : 'Disponible'
                            : 'Indisponible'}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={!dishOfTheDay.available}
                        onClick={() => addToCart(dishOfTheDay)}
                        className="min-h-[48px] px-6 py-3 rounded-lg bg-[#163829] hover:bg-[#1E4A36] disabled:bg-[#C6C2B8] disabled:cursor-not-allowed text-[#FAF7F2] text-sm font-semibold inline-flex items-center gap-2 transition-colors"
                      >
                        <Plus className="w-4 h-4" />
                        <span>
                          {!dishOfTheDay.available
                            ? 'Indisponible'
                            : justAddedId === dishOfTheDay.id
                              ? 'Ajouté au panier'
                              : 'Ajouter au panier'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {popularDishes.length > 0 && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <h2 className="font-display text-3xl font-semibold text-[#163829]">
                        Plats populaires
                      </h2>
                      <p className="text-sm text-[#5A665E]">
                        Un aperçu de notre carte à Brazzaville.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('menu')}
                      className="min-h-[44px] px-4 py-2 rounded-lg border border-[#163829] text-[#163829] hover:bg-[#F3EFE6] text-xs font-semibold"
                    >
                      Voir toute la carte ({dishes.length} plats)
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {popularDishes.map((dish) => (
                      <article
                        key={dish.id}
                        className="group bg-white rounded-xl border border-[#E5DEC9] overflow-hidden flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5"
                      >
                        <div>
                          <DishMedia dish={dish} className="aspect-[4/3]" />
                          <div className="p-5 space-y-2">
                            <p className="text-xs text-[#5A665E]">
                              {dish.category} · {dish.prepMinutes} min
                              {dish.stockQuantity !== null ? ` · ${dish.stockQuantity} restant(s)` : ''}
                            </p>
                            <h3 className="font-display text-2xl font-semibold text-[#163829] leading-snug">
                              {dish.name}
                            </h3>
                            <p className="text-sm text-[#4B5750] line-clamp-2">{dish.description}</p>
                          </div>
                        </div>

                        <div className="px-5 pb-5 pt-3 border-t border-[#F0EAE0] flex items-center justify-between gap-3">
                          <span className="font-mono text-base font-bold text-[#163829] tabular-nums">
                            {formatXaf(dish.priceXaf)}
                          </span>
                          <button
                            type="button"
                            disabled={!dish.available}
                            onClick={() => addToCart(dish)}
                            className="min-h-[44px] px-4 py-2 rounded-lg bg-[#163829] hover:bg-[#1E4A36] disabled:bg-[#C6C2B8] disabled:cursor-not-allowed text-[#FAF7F2] text-xs font-semibold whitespace-nowrap transition-colors"
                          >
                            {!dish.available
                              ? 'Indisponible'
                              : justAddedId === dish.id
                                ? 'Ajouté'
                                : 'Ajouter'}
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              )}

              {/* Hotel Showcase Band when enabled */}
              {settings.hotelEnabled && rooms.length > 0 && (
                <div className="bg-white rounded-2xl border border-[#E5DEC9] p-6 sm:p-8 space-y-5">
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <p className="text-xs font-semibold text-[#B68938]">Hébergement</p>
                      <h2 className="font-display text-3xl font-semibold text-[#163829]">
                        Chambres & Suites au Jardin
                      </h2>
                      <p className="text-sm text-[#5A665E]">
                        Vérifiez les disponibilités par dates sans double réservation.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('hotel')}
                      className="min-h-[44px] px-5 py-2 rounded-lg bg-[#163829] hover:bg-[#1E4A36] text-[#FAF7F2] text-xs font-semibold inline-flex items-center gap-2"
                    >
                      <BedDouble className="w-4 h-4" />
                      <span>Voir les {rooms.length} chambres</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                    {rooms.slice(0, 3).map((room) => (
                      <div
                        key={room.id}
                        className="rounded-xl border border-[#E5DEC9] overflow-hidden bg-[#FAF7F2] flex flex-col justify-between"
                      >
                        <div>
                          {room.imageUrl && (
                            <img
                              src={resolveAssetUrl(room.imageUrl) || ''}
                              alt={room.name}
                              referrerPolicy="no-referrer"
                              className="w-full aspect-[4/3] object-cover"
                            />
                          )}
                          <div className="p-4 space-y-1">
                            <h3 className="font-display text-xl font-semibold text-[#163829]">
                              {room.name}
                            </h3>
                            <p className="text-xs text-[#5A665E] line-clamp-2">
                              {room.description}
                            </p>
                          </div>
                        </div>
                        <div className="px-4 pb-4 flex items-center justify-between text-xs">
                          <span className="font-mono font-bold text-[#163829] tabular-nums">
                            {formatXaf(room.pricePerNightXaf)} / nuit
                          </span>
                          <button
                            type="button"
                            onClick={() => navigate('hotel')}
                            className="font-semibold text-[#163829] hover:underline"
                          >
                            Disponibilités →
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Hours & Info Band */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
              <div className="bg-white rounded-2xl border border-[#E5DEC9] p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
                <div className="lg:col-span-6 space-y-4">
                  <h2 className="font-display text-3xl font-semibold text-[#163829]">
                    Horaires d’ouverture (Africa/Brazzaville)
                  </h2>
                  <div className="divide-y divide-[#EFEAE0]">
                    {settings.openingHours.map((h) => (
                      <div key={h.day} className="py-2.5 flex justify-between text-sm">
                        <span className="font-medium text-[#1A241E]">{h.day}</span>
                        <span className="font-mono text-[#5A665E] tabular-nums">{h.hours}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-6 space-y-4 lg:border-l lg:border-[#E5DEC9] lg:pl-8">
                  <h2 className="font-display text-3xl font-semibold text-[#163829]">
                    Coordonnées & Démonstration
                  </h2>
                  <div className="space-y-2.5 text-sm text-[#4B5750]">
                    <p>
                      <strong className="text-[#1A241E]">Adresse fictive :</strong>{' '}
                      {settings.address}, {settings.city}
                    </p>
                    <p>
                      <strong className="text-[#1A241E]">Frais de livraison :</strong>{' '}
                      <span className="font-mono tabular-nums">
                        {formatXaf(settings.deliveryFeeXaf)}
                      </span>{' '}
                      (retrait sur place gratuit)
                    </p>
                    <p>
                      <strong className="text-[#1A241E]">Email de démonstration :</strong>{' '}
                      <span className="font-mono text-xs">{settings.emailDemo}</span>
                    </p>
                  </div>

                  <div className="pt-2 flex flex-wrap gap-3">
                    <a
                      href={whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[48px] px-5 py-3 rounded-lg bg-[#163829] hover:bg-[#1E4A36] text-[#FAF7F2] text-sm font-semibold inline-flex items-center gap-2.5 transition-colors"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>WhatsApp (Numéro fictif démo)</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => navigate('reservation')}
                      className="min-h-[48px] px-5 py-3 rounded-lg border border-[#163829] text-[#163829] hover:bg-[#F3EFE6] text-sm font-semibold inline-flex items-center gap-2"
                    >
                      <Calendar className="w-4 h-4" />
                      <span>Réserver une table</span>
                    </button>
                  </div>

                  <p className="text-xs text-[#5A665E] leading-relaxed pt-2 border-t border-[#EFEAE0]">
                    {settings.legalNotice}
                  </p>
                </div>
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="bg-[#143326] text-[#DCE5DF] border-t border-[#244D3B] mt-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs">
          <div className="space-y-1">
            <p className="font-display text-lg text-[#FAF7F2]">Le Jardin de Brazzaville</p>
            <p>
              {runtimeMode === 'demo' ? 'Mode DEMO statique' : 'Mode PRODUCTION'} · Devise FCFA
              (XAF) · Paiement par lien & Reçu PDF/QR
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <button type="button" onClick={() => navigate('menu')} className="hover:text-[#F1D58E]">
              Menu
            </button>
            {settings?.hotelEnabled && (
              <button type="button" onClick={() => navigate('hotel')} className="hover:text-[#F1D58E]">
                Hôtel
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('reservation')}
              className="hover:text-[#F1D58E]"
            >
              Tables
            </button>
            <button
              type="button"
              onClick={() => navigate('order')}
              className="hover:text-[#F1D58E]"
            >
              Commander
            </button>
            <button
              type="button"
              onClick={() => navigate('tracking')}
              className="hover:text-[#F1D58E]"
            >
              Suivi
            </button>
            <button
              type="button"
              onClick={() => navigate('admin')}
              className="hover:text-[#F1D58E]"
            >
              Administration
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Thumb-Zone Navigation (56px, <= 15% of viewport) */}
      <nav
        aria-label="Navigation mobile"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 backdrop-blur-md border-t border-[#E5DEC9] grid grid-cols-5"
      >
        <button
          type="button"
          onClick={() => navigate('home')}
          className={`flex flex-col items-center justify-center text-[10px] font-medium ${
            page === 'home' ? 'text-[#163829]' : 'text-[#5A665E]'
          }`}
        >
          <Home className="w-4 h-4" />
          <span>Accueil</span>
        </button>
        <button
          type="button"
          onClick={() => navigate('menu')}
          className={`flex flex-col items-center justify-center text-[10px] font-medium ${
            page === 'menu' ? 'text-[#163829]' : 'text-[#5A665E]'
          }`}
        >
          <UtensilsCrossed className="w-4 h-4" />
          <span>Menu</span>
        </button>
        <button
          type="button"
          onClick={() => navigate(settings?.hotelEnabled ? 'hotel' : 'reservation')}
          className={`flex flex-col items-center justify-center text-[10px] font-medium ${
            page === 'hotel' || page === 'reservation' ? 'text-[#163829]' : 'text-[#5A665E]'
          }`}
        >
          {settings?.hotelEnabled ? <BedDouble className="w-4 h-4" /> : <Calendar className="w-4 h-4" />}
          <span>{settings?.hotelEnabled ? 'Hôtel' : 'Tables'}</span>
        </button>
        <button
          type="button"
          onClick={() => navigate('order')}
          className={`flex flex-col items-center justify-center text-[10px] font-medium ${
            page === 'order' ? 'text-[#163829]' : 'text-[#5A665E]'
          }`}
        >
          <ShoppingBag className="w-4 h-4" />
          <span>Panier ({cartCount})</span>
        </button>
        <button
          type="button"
          onClick={() => navigate('tracking')}
          className={`flex flex-col items-center justify-center text-[10px] font-medium ${
            page === 'tracking' || page === 'verify' ? 'text-[#163829]' : 'text-[#5A665E]'
          }`}
        >
          <Search className="w-4 h-4" />
          <span>Suivi</span>
        </button>
      </nav>
    </div>
  );
}
