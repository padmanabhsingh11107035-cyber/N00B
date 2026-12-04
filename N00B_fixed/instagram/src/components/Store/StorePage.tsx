import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useResumeState } from '../../utils/useResumeState';
import {
  ChevronLeft,
  ShoppingCart,
  Plus,
  Minus,
  Settings,
  PackageOpen,
  Store as StoreIcon,
  Truck,
  MapPin,
  Loader2,
  ClipboardList,
  UserRound,
  SlidersHorizontal,
  CheckCircle2,
  ChevronRight,
  ShoppingBag,
  Search,
  X,
  Trash2
} from 'lucide-react';
import { User, StoreProduct, AppSettings, StoreOrder, ShopDetails, ShopAddress } from '../../types';
import { fetchStoreProducts, deleteStoreProduct, fetchSettings, updateSettings, getShopDetails, placeStoreOrder, fetchShopAddresses, cancelMyStoreOrder } from '../../services/api';
import { can, isMainAdmin } from '../../adminAccess';
import { ProductEditorModal } from './ProductEditorModal';
import { ProductDetailModal } from './ProductDetailModal';
import { StoreSettingsModal } from './StoreSettingsModal';
import { ShopMap, SHOP_ADDRESS } from './ShopMap';
import { ProductCard } from './ProductCard';
import './shop.css';
import { ShopFilters } from './ShopFilters';
import { AccountDetailsView } from './AccountDetailsView';
import { OrdersView } from './OrdersView';
import { OrdersPausedModal } from './OrdersPausedModal';
import { CLOSED_MESSAGE, isClosedError, ordersAccepted } from './shopOpen';
import { ContactFields, prefillFromProfile, withDefaults, inputClass } from './ContactFields';
import { SORT_LABELS, SortKey, ShopFilterState, activeFilterCount, applyShopFilters, emptyFilters } from './filterLogic';
import { formatPrice } from './formatPrice';
import { availableStock, cartKey, isBuyable, splitCartKey, variantLabel } from './variants';
import { loadCart, saveCart } from './cartStorage';
import { AddressCard } from './AddressCard';
import { AddressEditorModal } from './AddressEditorModal';
import { OrderTrackingScreen } from './OrderTrackingScreen';
import { MAX_ADDRESSES, addressToContact, pickCheckoutAddress } from './addressBook';

interface StorePageProps {
  currentUser: User;
  onClose: () => void;
}

type StoreView = 'grid' | 'cart' | 'checkout' | 'done' | 'orders' | 'account';
type DeliveryMethod = 'pickup' | 'delivery';

// The person's own profile picture (the one they chose when they made their account, the same as on their profile), used as the
// Account tab instead of a word and a generic icon. If they have none, or it does not load, a plain person icon is shown.
const AccountAvatar: React.FC<{ user: User; size: number; active: boolean }> = ({ user, size, active }) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [user.avatar]);
  const ring = active ? 'ring-2 ring-noob' : 'ring-1 ring-white/25';
  if (!user.avatar || failed) {
    return (
      <span className={`rounded-full bg-zinc-800 flex items-center justify-center ${ring}`} style={{ width: size, height: size }}>
        <UserRound className="text-zinc-400" style={{ width: size * 0.55, height: size * 0.55 }} />
      </span>
    );
  }
  return <img src={user.avatar} alt="" draggable={false} onError={() => setFailed(true)} className={`rounded-full object-cover bg-zinc-800 ${ring}`} style={{ width: size, height: size }} />;
};

export const StorePage: React.FC<StorePageProps> = ({ currentUser, onClose }) => {
  // may add, edit and remove products and handle orders: the main admin, or an admin who was given the "manage the shop" permission
  const canManage = can(currentUser, 'manage_store');
  // The shop's on/off switch and delivery charge are stored in the shared settings, which only the main admin may change.
  const mainAdmin = isMainAdmin(currentUser);

  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  // Refreshing / reopening the app brings back the same screen of the shop, the product that was open, and the order options chosen.
  const [savedView, setView] = useResumeState<StoreView>(currentUser.id, 'store', 'view', 'grid');
  const [placedOrder, setPlacedOrder] = useState<StoreOrder | null>(null);
  const view: StoreView = savedView === 'done' && !placedOrder ? 'grid' : savedView;   // the "order placed" screen can not be rebuilt after a refresh
  // what is in the cart: a product, or one version of it (see cartKey) -> how many
  // (remembered on this device for this account, so it is still here when you leave the shop and come back)
  const [cart, setCart] = useState<Record<string, number>>(() => loadCart(currentUser.id));
  const [selectedProduct, setSelectedProduct] = useState<StoreProduct | null>(null);
  const [savedProductId, setSavedProductId] = useResumeState<string | null>(currentUser.id, 'store', 'productId', null);
  const productRestoreTriedRef = useRef(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<StoreProduct | undefined>(undefined);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [notice, setNotice] = useState<{ text: string; bad: boolean } | null>(null);

  // Filters and sorting on the shelf
  const [filters, setFilters] = useState<ShopFilterState>(emptyFilters);
  const [showFilters, setShowFilters] = useState(false);

  // Checkout
  const [deliveryMethod, setDeliveryMethod] = useResumeState<DeliveryMethod>(currentUser.id, 'store', 'deliveryMethod', 'pickup');
  const [contact, setContact] = useState<ShopDetails>(withDefaults());
  const [contactLoaded, setContactLoaded] = useState(false);
  const [saveDetails, setSaveDetails] = useState(true);
  // saved delivery addresses (the address book): loaded every time checkout opens; one is chosen for delivery orders
  const [addresses, setAddresses] = useState<ShopAddress[]>([]);
  const [addressesLoaded, setAddressesLoaded] = useState(false);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [addressEditor, setAddressEditor] = useState<{ address?: ShopAddress } | null>(null);
  const [orderNote, setOrderNote] = useResumeState(currentUser.id, 'store', 'orderNote', '');
  const [placing, setPlacing] = useState(false);

  // "We are not accepting orders for a while": shown when someone presses Checkout while the owner has switched orders off.
  const [showClosed, setShowClosed] = useState(false);
  const [checkingOut, setCheckingOut] = useState(false);
  const [savingSwitch, setSavingSwitch] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [allProducts, s] = await Promise.all([fetchStoreProducts(), fetchSettings()]);
      // Food Stall products live in the same table but have their own dedicated storefront — never
      // show them in the general Shop NOOB catalog.
      const p = allProducts.filter((x) => x.category !== 'food_stall');
      setProducts(p);
      setSettings(s);
      // stock may have changed since the cart was filled: drop what is gone and trim what is now more than is left
      // (an empty product list can just be a failed load: never let that wipe a saved cart)
      if (p.length > 0) setCart((prev) => {
        const next: Record<string, number> = {};
        for (const [key, qty] of Object.entries(prev) as [string, number][]) {
          const { productId, variantKey } = splitCartKey(key);
          const product = p.find((x) => x.id === productId);
          if (!product || !isBuyable(product, variantKey)) continue;
          const limit = availableStock(product, variantKey);
          next[key] = limit === null ? qty : Math.min(qty, limit);
        }
        return next;
      });
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The first time checkout opens: fill in the saved details (or what the profile already knows).
  useEffect(() => {
    if (view !== 'checkout' || contactLoaded) return;
    let alive = true;
    (async () => {
      const res = await getShopDetails();
      if (!alive) return;
      setContact(prefillFromProfile(currentUser, res.success ? res.details : {}));
      setContactLoaded(true);
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, contactLoaded]);

  // Every time checkout opens: fetch the saved addresses again (they may have been changed on the Account page) and keep the
  // choice if that address still exists, else preselect the default one.
  useEffect(() => {
    if (view !== 'checkout') return;
    let alive = true;
    (async () => {
      const res = await fetchShopAddresses();
      if (!alive) return;
      if (res.success) {
        setAddresses(res.addresses);
        setSelectedAddressId((current) => pickCheckoutAddress(res.addresses, current));
      }
      setAddressesLoaded(true);
    })();
    return () => {
      alive = false;
    };
  }, [view]);

  const showNotice = (text: string, bad = false) => {
    setNotice({ text, bad });
    window.setTimeout(() => setNotice((current) => (current && current.text === text ? null : current)), bad ? 6500 : 2500);
  };


  const cartItems = useMemo(
    () =>
      Object.entries(cart)
        .map(([key, qty]) => {
          const { productId, variantKey } = splitCartKey(key);
          return { key, product: products.find((p) => p.id === productId), variantKey, qty };
        })
        .filter((entry): entry is { key: string; product: StoreProduct; variantKey: string | null; qty: number } => !!entry.product),
    [cart, products]
  );

  // only what can actually be shown counts (a remembered item whose product was removed does not)
  const cartCount: number = cartItems.reduce((sum, { qty }) => sum + qty, 0);

  // Remember the cart every time it changes
  useEffect(() => {
    saveCart(currentUser.id, cart);
  }, [cart, currentUser.id]);

  const visibleProducts = useMemo(() => applyShopFilters(products, filters), [products, filters]);
  const filterCount = activeFilterCount(filters);

  const subtotal = cartItems.reduce((sum, { product, qty }) => sum + product.price * qty, 0);
  const deliveryFee = deliveryMethod === 'delivery' ? settings?.storeDeliveryFee || 0 : 0;
  const total = subtotal + deliveryFee;

  const addToCart = (productId: string, variantKey?: string | null) => {
    const product = products.find((p) => p.id === productId);
    if (!product || !isBuyable(product, variantKey)) return;
    const key = cartKey(productId, variantKey);
    const limit = availableStock(product, variantKey);
    if (limit !== null && (cart[key] || 0) >= limit) {
      showNotice(`Only ${limit} available.`, true);
    } else {
      showNotice(`Added "${product.title}" to your cart.`);
      setCart((prev) => ({ ...prev, [key]: (prev[key] || 0) + 1 }));
    }
    setSelectedProduct(null);
  };

  const updateQty = (key: string, delta: number) => {
    const { productId, variantKey } = splitCartKey(key);
    const product = products.find((p) => p.id === productId);
    const limit = product ? availableStock(product, variantKey) : null;
    setCart((prev) => {
      const next = { ...prev };
      let newQty = (next[key] || 0) + delta;
      if (limit !== null && newQty > limit) newQty = limit;
      if (newQty <= 0) {
        delete next[key];
      } else {
        next[key] = newQty;
      }
      return next;
    });
  };

  const handleDeleteProduct = async (product: StoreProduct) => {
    if (!window.confirm(`Remove "${product.title}" from the shop? This cannot be undone.`)) return;
    const res = await deleteStoreProduct(product.id);
    if (res.success) {
      setProducts((prev) => prev.filter((p) => p.id !== product.id));
      setCart((prev) => Object.fromEntries(Object.entries(prev).filter(([key]) => splitCartKey(key).productId !== product.id)));
    } else {
      showNotice(res.error || 'Could not remove the product.', true);
    }
  };

  const openEditor = (product?: StoreProduct) => {
    setSelectedProduct(null);
    setEditingProduct(product);
    setEditorOpen(true);
  };

  // Once the shelf has loaded: reopen the product that was open (or forget it if it is gone), and keep note of the open one.
  useEffect(() => {
    if (productRestoreTriedRef.current || loading) return;
    productRestoreTriedRef.current = true;
    if (!savedProductId || selectedProduct) return;
    const product = products.find((p) => p.id === savedProductId);
    if (product) setSelectedProduct(product); else setSavedProductId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, products]);
  useEffect(() => {
    if (selectedProduct) productRestoreTriedRef.current = true;
    if (!productRestoreTriedRef.current) return;
    setSavedProductId(selectedProduct ? selectedProduct.id : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProduct]);

  const acceptingOrders = ordersAccepted(settings);
  const paused = !acceptingOrders;

  // Pressing "Proceed to Checkout": ask again whether orders are on (the owner may have switched them off since this
  // page was opened). If they are off, say so instead of opening checkout.
  const proceedToCheckout = async () => {
    if (checkingOut) return;
    setCheckingOut(true);
    try {
      const latest = await fetchSettings();
      setSettings(latest);
      if (!ordersAccepted(latest)) {
        setShowClosed(true);
        return;
      }
      setView('checkout');
    } finally {
      setCheckingOut(false);
    }
  };

  // The owner's switch. Turning orders OFF asks first, because it stops every customer at checkout.
  const toggleOrders = async () => {
    if (!settings || savingSwitch) return;
    const next = !acceptingOrders;
    if (!next && !window.confirm(`Stop accepting orders? Customers can still browse and fill their cart, but at checkout they will see "${CLOSED_MESSAGE}"`)) return;
    setSavingSwitch(true);
    try {
      const updated = await updateSettings({ storeEnabled: next });
      setSettings(updated);
      showNotice(next ? 'Orders are ON. Customers can check out again.' : `Orders are OFF. Customers will see "${CLOSED_MESSAGE}" at checkout.`);
    } catch (err) {
      showNotice(err instanceof Error && err.message ? err.message : 'Could not change the setting. Please try again.', true);
    } finally {
      setSavingSwitch(false);
    }
  };

  const chosenAddress = addresses.find((a) => a.id === selectedAddressId) || null;
  // delivery: a saved address is chosen (it carries the name, phone and place); pickup: a name and a phone number
  const contactComplete = deliveryMethod === 'delivery' ? !!chosenAddress : contact.fullName.trim().length >= 2 && !!contact.phone.trim();

  const placeOrder = async () => {
    if (placing || cartItems.length === 0) return;
    setPlacing(true);
    const res = await placeStoreOrder({
      items: cartItems.map(({ product, variantKey, qty }) => ({ productId: product.id, variantKey, quantity: qty })),
      deliveryMethod,
      contact:
        deliveryMethod === 'delivery' && chosenAddress
          ? addressToContact(chosenAddress, contact.email)
          : { fullName: contact.fullName, phone: contact.phone, altPhone: contact.altPhone, email: contact.email },
      note: orderNote,
      saveDetails: deliveryMethod === 'pickup' && saveDetails
    });
    setPlacing(false);
    if (res.success && res.order) {
      setPlacedOrder(res.order);
      setCart({});
      setOrderNote('');
      setView('done');
      loadData();   // stock came off the shelf
    } else {
      if (isClosedError(res.error)) setShowClosed(true);   // the owner switched orders off while this checkout was open
      else showNotice(res.error || 'Could not place your order.', true);
      loadData();   // somebody may have bought the last one (or the shop was closed): show what is really true now
    }
  };

  const goBack = () => {
    if (view === 'grid') onClose();
    else if (view === 'checkout') setView('cart');
    else setView('grid');
  };

  const title = { grid: 'Shop NOOB', cart: 'Your Cart', checkout: 'Checkout', done: 'Order placed', orders: 'Orders', account: 'Account details' }[view];

  const navTab = (id: 'grid' | 'cart' | 'orders' | 'account', label: string, Icon: React.ElementType, badge?: number, picture?: React.ReactNode) => {
    const active = view === id || (id === 'cart' && view === 'checkout');
    return (
      <button
        key={id}
        onClick={() => setView(id)}
        aria-current={active ? 'page' : undefined}
        aria-label={picture ? label : undefined}
        title={picture ? label : undefined}
        className={`relative flex-1 flex items-center justify-center gap-1.5 py-2.5 text-[11px] sm:text-xs font-bold cursor-pointer border-b-2 transition-colors ${
          active ? 'shp-tab-on' : 'shp-tab-off'
        }`}
      >
        {picture ?? <Icon className="w-4 h-4" />}
        {!picture && <span>{label}</span>}
        {!!badge && badge > 0 && (
          <span className="min-w-[16px] h-4 px-1 rounded-full bg-noob text-black text-[9px] font-black flex items-center justify-center">{badge}</span>
        )}
      </button>
    );
  };

  // Phones and tablets: the four sections as an icons-only glass bar at the bottom (same look as the app's own bottom bar).
  // Laptops (xl and up) keep the labelled tabs under the header.
  const bottomNavItem = (id: 'grid' | 'cart' | 'orders' | 'account', label: string, Icon: React.ElementType, badge?: number, picture?: React.ReactNode) => {
    const active = view === id || (id === 'cart' && view === 'checkout');
    return (
      <button
        key={id}
        onClick={() => setView(id)}
        aria-label={label}
        aria-current={active ? 'page' : undefined}
        title={label}
        className="w-full h-full flex items-center justify-center cursor-pointer"
      >
        <div className={`relative flex items-center justify-center w-12 h-12 ${active ? 'shp-nav-on' : 'shp-nav-off'}`}>
          {picture ?? <Icon className="w-[26px] h-[26px]" strokeWidth={active ? 2.6 : 1.8} />}
          {!!badge && badge > 0 && (
            <span className="shp-badge absolute top-1 right-0 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center">{badge}</span>
          )}
        </div>
      </button>
    );
  };

  return (
    <div className="shp-root fixed inset-0 z-[100] bg-black text-white flex flex-col overflow-hidden">

      {/* Header */}
      <div className="shp-col relative z-10 flex items-center gap-2 px-2 pt-2 pb-1 shrink-0" style={{ paddingTop: 'max(0.5rem, env(safe-area-inset-top))' }}>
        <button onClick={goBack} className="shp-icon-btn p-2 rounded-full hover:bg-white/10 transition-colors cursor-pointer" aria-label="Back">
          <ChevronLeft className="w-6 h-6" />
        </button>
        {/* the shop's own name is written like a logo (see .shop-wordmark); the other screens keep the plain title */}
        <h1 className={view === 'grid' ? 'shop-wordmark text-[28px] leading-none flex-1 whitespace-nowrap' : 'text-lg font-black tracking-tight flex-1 whitespace-nowrap'}>{title}</h1>
        {view === 'grid' && mainAdmin && settings && (
          <button
            onClick={toggleOrders}
            disabled={savingSwitch}
            role="switch"
            aria-checked={acceptingOrders}
            aria-label="Accept orders"
            title={acceptingOrders ? 'Orders are ON. Press to stop accepting orders.' : 'Orders are OFF. Press to accept orders again.'}
            className={`flex items-center gap-2 pl-3 pr-2 py-1.5 rounded-full border text-[11px] font-black cursor-pointer disabled:opacity-60 transition-colors ${
              acceptingOrders ? 'border-noob/40 text-noob bg-noob/10' : 'border-red-500/40 text-red-300 bg-red-500/10'
            }`}
          >
            <span className="whitespace-nowrap"><span className="hidden sm:inline">Orders </span>{acceptingOrders ? 'ON' : 'OFF'}</span>
            <span className={`relative inline-block w-8 h-[18px] rounded-full transition-colors ${acceptingOrders ? 'bg-noob' : 'bg-zinc-600'}`}>
              <span className={`absolute top-0.5 w-3.5 h-3.5 rounded-full transition-all ${acceptingOrders ? 'left-4 bg-black' : 'left-0.5 bg-white'}`} />
            </span>
          </button>
        )}
        {view === 'grid' && mainAdmin && (
          <button onClick={() => setShowSettingsModal(true)} className="shp-icon-btn p-2 rounded-full hover:bg-white/10 transition-colors cursor-pointer" aria-label="Shop settings">
            <Settings className="w-5 h-5 text-zinc-300" />
          </button>
        )}
        {view === 'grid' && canManage && (
          <button
            onClick={() => openEditor()}
            className="p-2 rounded-full bg-noob/20 border border-noob/40 hover:bg-noob/30 transition-colors cursor-pointer"
            aria-label="Add product"
          >
            <Plus className="w-5 h-5 text-noob" />
          </button>
        )}
      </div>

      {view === 'grid' && (
        <div className="relative z-10 px-4 sm:px-6 pb-2 shrink-0">
          <label className="shp-search shp-col">
            <Search className="w-[18px] h-[18px] shrink-0" />
            <input
              type="search"
              value={filters.search}
              onChange={(e) => setFilters({ ...filters, search: e.target.value })}
              placeholder="Search Shop NOOB"
              aria-label="Search Shop NOOB"
              enterKeyHint="search"
            />
            {filters.search && (
              <button type="button" onClick={() => setFilters({ ...filters, search: '' })} className="p-1 cursor-pointer" aria-label="Clear search">
                <X className="w-4 h-4" />
              </button>
            )}
          </label>
        </div>
      )}

      {/* Shop · Cart · Orders · Account */}
      <nav className="shp-head shp-col relative z-10 hidden xl:flex shrink-0 px-2" aria-label="Shop sections">
        {navTab('grid', 'Shop', StoreIcon)}
        {navTab('cart', 'Cart', ShoppingCart, cartCount)}
        {navTab('orders', 'Orders', ClipboardList)}
        {navTab('account', 'Account', UserRound, undefined, <AccountAvatar user={currentUser} size={30} active={view === 'account'} />)}
      </nav>

      {/* For the owner: a reminder that orders are switched off (customers see the message when they press Checkout) */}
      {mainAdmin && settings && !acceptingOrders && (
        <div className="relative z-10 px-4 py-2 bg-red-500/10 border-b border-red-500/30 text-xs text-red-200 flex items-center justify-center gap-x-3 gap-y-1 flex-wrap text-center">
          <span>
            <b>Orders are OFF.</b> Customers can browse and fill their cart, but at checkout they see &ldquo;{CLOSED_MESSAGE}&rdquo;
          </span>
          <button onClick={toggleOrders} disabled={savingSwitch} className="underline font-bold cursor-pointer disabled:opacity-60">
            Turn orders on
          </button>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className={`relative z-20 px-4 py-2 border-b text-xs font-semibold text-center ${
            notice.bad ? 'bg-red-500/15 border-red-500/30 text-red-200' : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-200'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Body */}
      <div className={`relative z-10 flex-1 overflow-y-auto px-4 sm:px-6 ${view === 'grid' ? 'pt-1' : 'pt-4 sm:pt-6'} pb-24 xl:pb-6`}>
        {view === 'grid' && (
          <div className="shp-col">
            <div className="min-w-0">
              <div className="flex items-center gap-2 pt-1">
                <button
                  onClick={() => setShowFilters((s) => !s)}
                  aria-expanded={showFilters}
                  className={`shp-chip cursor-pointer ${showFilters || filterCount > 0 ? 'is-on' : ''}`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" /> Filters{filterCount > 0 ? ` (${filterCount})` : ''}
                </button>
                <span className="flex-1" />
                <label className="flex items-center">
                  <select
                    value={filters.sort}
                    onChange={(e) => setFilters({ ...filters, sort: e.target.value as SortKey })}
                    aria-label="Sort products"
                    className="shp-chip outline-none cursor-pointer"
                  >
                    {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => (
                      <option key={k} value={k}>
                        {SORT_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {showFilters && (
                <div className="shp-filters-box mt-3 p-3 rounded-2xl">
                  <ShopFilters products={products} filters={filters} onChange={setFilters} />
                </div>
              )}

              {loading && products.length === 0 ? (
                <div className="flex items-center justify-center py-20">
                  <Loader2 className="w-6 h-6 animate-spin text-zinc-500" />
                </div>
              ) : products.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 text-center gap-3">
                  <PackageOpen className="w-12 h-12 text-zinc-700" />
                  <p className="text-sm font-bold text-zinc-400">No products yet</p>
                  <p className="text-xs text-zinc-600 max-w-xs">
                    {canManage ? 'Tap the + button above to add your first product.' : 'Check back soon — new products are on the way!'}
                  </p>
                </div>
              ) : visibleProducts.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 text-center gap-3">
                  <PackageOpen className="w-12 h-12 text-zinc-700" />
                  <p className="text-sm font-bold text-zinc-400">Nothing matches these filters</p>
                  <button onClick={() => setFilters(emptyFilters)} className="px-4 py-2 rounded-full border border-zinc-700 text-xs font-bold text-zinc-200 hover:border-zinc-500 cursor-pointer">
                    Clear filters
                  </button>
                </div>
              ) : (
                <>
                <div className="shp-section">
                  <h2>{filters.search.trim() ? 'Results' : 'All products'}</h2>
                  <span className="shp-count">{visibleProducts.length} {visibleProducts.length === 1 ? 'item' : 'items'}</span>
                </div>
                <div className="shp-list">
                  {visibleProducts.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      canManage={canManage}
                      onOpen={setSelectedProduct}
                      onAddToCart={(p) => addToCart(p.id)}
                      onEdit={openEditor}
                      onDelete={handleDeleteProduct}
                    />
                  ))}
                </div>
                </>
              )}
            </div>
          </div>
        )}

        {view === 'cart' && (
          <div className="max-w-lg mx-auto">
            {cartItems.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-center gap-3">
                <ShoppingCart className="w-12 h-12 text-zinc-700" />
                <p className="text-sm font-bold text-zinc-400">Your cart is empty</p>
                <button onClick={() => setView('grid')} className="px-4 py-2 rounded-full border border-zinc-700 text-xs font-bold text-zinc-200 hover:border-zinc-500 cursor-pointer">
                  Browse the shop
                </button>
              </div>
            ) : (
              <>
                {/* Amazon-style: the total and the main button first, then one row per item */}
                <div className="shp-cart-top">
                  <p className="shp-cart-sub">
                    Subtotal <span className="shp-price"><span className="shp-cur">{formatPrice(subtotal).match(/^\D*/)?.[0]}</span><span className="shp-amt">{formatPrice(subtotal).replace(/^\D*/, '')}</span></span>
                  </p>
                  <button
                    onClick={proceedToCheckout}
                    disabled={checkingOut}
                    className="w-full py-3 bg-gradient-to-r from-noob to-noob-strong text-black text-sm font-semibold rounded-2xl cursor-pointer hover:opacity-90 transition-opacity disabled:opacity-60 flex items-center justify-center gap-2"
                  >
                    {checkingOut && <Loader2 className="w-4 h-4 animate-spin" />} Proceed to Checkout ({cartCount} {cartCount === 1 ? 'item' : 'items'})
                  </button>
                </div>

                {cartItems.map(({ key, product, variantKey, qty }) => {
                  const limit = availableStock(product, variantKey);
                  const label = variantLabel(product, variantKey);
                  const atLimit = limit !== null && qty >= limit;
                  const price = formatPrice(product.price);
                  const cur = price.match(/^\D*/)?.[0] || '';
                  return (
                    <div key={key} className="shp-cart-row" data-testid="cart-row">
                      <div className="shp-cart-pic">
                        {product.media[0]?.type === 'video' ? (
                          <video src={product.media[0].url} className="w-full h-full object-cover" muted />
                        ) : (
                          <img src={product.media[0]?.url} alt="" className="w-full h-full object-cover" />
                        )}
                      </div>
                      <div className="min-w-0 flex flex-col items-start gap-1">
                        <p className="shp-title">{product.title}</p>
                        {label && <p className="shp-choices">{label}</p>}
                        <span className="shp-price"><span className="shp-cur">{cur}</span><span className="shp-amt shp-amt-sm">{price.slice(cur.length)}</span></span>
                        {atLimit ? <span className="shp-stock shp-stock-low">That&apos;s all we have</span> : <span className="shp-stock shp-stock-in">In stock</span>}
                        <div className="flex items-center gap-2 mt-1.5">
                          <div className="shp-qty">
                            <button onClick={() => updateQty(key, -1)} className="cursor-pointer" aria-label={qty === 1 ? 'Remove' : 'Fewer'}>
                              {qty === 1 ? <Trash2 className="w-4 h-4" /> : <Minus className="w-4 h-4" />}
                            </button>
                            <span>{qty}</span>
                            <button onClick={() => updateQty(key, 1)} disabled={atLimit} className="cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed" aria-label="More">
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                          <button onClick={() => updateQty(key, -qty)} className="shp-chip cursor-pointer">Delete</button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </>
            )}
          </div>
        )}

        {view === 'checkout' && (
          <div className="max-w-lg mx-auto space-y-5">
            {cartItems.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-center gap-3">
                <ShoppingCart className="w-12 h-12 text-zinc-700" />
                <p className="text-sm font-bold text-zinc-400">Your cart is empty</p>
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <span className="text-xs font-bold text-white block">Delivery Method</span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => setDeliveryMethod('pickup')}
                      className={`p-3 rounded-2xl border flex flex-col items-center gap-1.5 cursor-pointer transition-colors ${
                        deliveryMethod === 'pickup' ? 'border-noob bg-noob/10' : 'border-zinc-800 bg-zinc-900/60'
                      }`}
                    >
                      <StoreIcon className={`w-5 h-5 ${deliveryMethod === 'pickup' ? 'text-noob' : 'text-zinc-400'}`} />
                      <span className="text-xs font-bold">Pickup</span>
                    </button>
                    <button
                      onClick={() => setDeliveryMethod('delivery')}
                      className={`p-3 rounded-2xl border flex flex-col items-center gap-1.5 cursor-pointer transition-colors ${
                        deliveryMethod === 'delivery' ? 'border-noob bg-noob/10' : 'border-zinc-800 bg-zinc-900/60'
                      }`}
                    >
                      <Truck className={`w-5 h-5 ${deliveryMethod === 'delivery' ? 'text-noob' : 'text-zinc-400'}`} />
                      <span className="text-xs font-bold">Delivery {settings && settings.storeDeliveryFee > 0 ? `(+${formatPrice(settings.storeDeliveryFee)})` : ''}</span>
                    </button>
                  </div>
                </div>

                {deliveryMethod === 'pickup' && (
                  <div className="space-y-2">
                    <span className="text-xs font-bold text-white flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-noob" /> Pickup Location
                    </span>
                    <ShopMap />
                    <p className="text-[11px] text-zinc-400">{SHOP_ADDRESS}</p>
                  </div>
                )}

                {deliveryMethod === 'delivery' ? (
                  <div className="space-y-2">
                    <span className="text-xs font-bold text-white block">Deliver to</span>
                    {!addressesLoaded ? (
                      <div className="flex items-center justify-center py-6">
                        <Loader2 className="w-5 h-5 animate-spin text-zinc-500" />
                      </div>
                    ) : addresses.length === 0 ? (
                      <p className="text-[11px] text-zinc-500">You have no saved address yet. Add one to have this order delivered.</p>
                    ) : (
                      addresses.map((a) => (
                        <AddressCard key={a.id} address={a} mode="select" selected={a.id === selectedAddressId} onSelect={(x) => setSelectedAddressId(x.id)} onEdit={(x) => setAddressEditor({ address: x })} />
                      ))
                    )}
                    <button
                      type="button"
                      onClick={() => setAddressEditor({})}
                      disabled={addresses.length >= MAX_ADDRESSES || !addressesLoaded}
                      className="w-full flex items-center justify-between px-4 py-3 rounded-2xl border border-dashed border-zinc-700 text-xs font-bold text-zinc-200 hover:border-zinc-500 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <span>Add a new address</span>
                      <ChevronRight className="w-4 h-4 text-zinc-400" />
                    </button>
                  </div>
                ) : !contactLoaded ? (
                  <div className="flex items-center justify-center py-6">
                    <Loader2 className="w-5 h-5 animate-spin text-zinc-500" />
                  </div>
                ) : (
                  <ContactFields value={contact} onChange={setContact} address={false} notes={false} />
                )}

                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-zinc-400">Note for the shop (optional)</span>
                  <input value={orderNote} onChange={(e) => setOrderNote(e.target.value)} maxLength={300} placeholder="Anything we should know about this order" className={inputClass} />
                </label>

                {deliveryMethod === 'pickup' && (
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input type="checkbox" checked={saveDetails} onChange={(e) => setSaveDetails(e.target.checked)} className="w-4 h-4 accent-noob cursor-pointer" />
                    <span className="text-xs text-zinc-300">Save these details for next time</span>
                  </label>
                )}

                <div className="space-y-1.5 pt-2 border-t border-zinc-800">
                  {cartItems.map(({ key, product, variantKey, qty }) => (
                    <div key={key} className="flex items-center justify-between text-xs text-zinc-400 gap-3">
                      <span className="truncate">
                        {qty} × {product.title}
                        {variantLabel(product, variantKey) ? ` (${variantLabel(product, variantKey)})` : ''}
                      </span>
                      <span className="shrink-0">{formatPrice(product.price * qty)}</span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between text-xs text-zinc-400 pt-1">
                    <span>Subtotal</span>
                    <span>{formatPrice(subtotal)}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span>Delivery Charge</span>
                    <span>{deliveryFee > 0 ? formatPrice(deliveryFee) : 'Free'}</span>
                  </div>
                  <div className="flex items-center justify-between text-sm font-black text-white pt-1">
                    <span>Total</span>
                    <span>{formatPrice(total)}</span>
                  </div>
                  <p className="text-[10px] text-zinc-500">Pay {deliveryMethod === 'pickup' ? 'when you pick it up' : 'when it is delivered'}. There is no online payment.</p>
                </div>

                <button
                  onClick={placeOrder}
                  disabled={placing || paused || !contactComplete || (deliveryMethod === 'pickup' ? !contactLoaded : !addressesLoaded)}
                  className="w-full py-3 bg-gradient-to-r from-noob to-noob-strong text-black text-xs font-bold rounded-2xl cursor-pointer hover:opacity-90 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {placing ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShoppingBag className="w-4 h-4" />} {placing ? 'Placing your order…' : 'Place Order'}
                </button>
                {paused && <p className="text-[11px] text-red-300 text-center">{CLOSED_MESSAGE}</p>}
                {!paused && !contactComplete && (deliveryMethod === 'pickup' ? contactLoaded : addressesLoaded) && (
                  <p className="text-[11px] text-zinc-500 text-center">
                    {deliveryMethod === 'delivery' ? 'Choose or add a delivery address to place the order.' : 'Add your name and phone number to place the order.'}
                  </p>
                )}
              </>
            )}
          </div>
        )}

        {view === 'done' && placedOrder && (
          <OrderTrackingScreen
            order={placedOrder}
            onClose={() => setView('orders')}
            onCancel={async (o) => {
              if (!window.confirm(`Cancel order #${o.orderNo}?`)) return;
              const res = await cancelMyStoreOrder(o.id);
              if (res.success && res.order) setPlacedOrder(res.order);
              else showNotice(res.error || 'Could not cancel the order.', true);
            }}
          />
        )}

        {view === 'orders' && <OrdersView canManage={canManage} onOrdersChanged={loadData} storefront="shop" />}

        {view === 'account' && <AccountDetailsView currentUser={currentUser} onOpenOrders={() => setView('orders')} />}
      </div>

      {/* Bottom bar for phones and tablets: icons only */}
      <nav
        className="shp-bottom xl:hidden absolute inset-x-0 bottom-0 z-20 pointer-events-auto"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        aria-label="Shop sections"
      >
        <div className="relative h-[52px] grid grid-cols-4 items-center justify-items-center">
          {bottomNavItem('grid', 'Shop', StoreIcon)}
          {bottomNavItem('cart', 'Cart', ShoppingCart, cartCount)}
          {bottomNavItem('orders', 'Orders', ClipboardList)}
          {bottomNavItem('account', 'Account', UserRound, undefined, <AccountAvatar user={currentUser} size={34} active={view === 'account'} />)}
        </div>
      </nav>

      {addressEditor && (
        <AddressEditorModal
          address={addressEditor.address}
          hasAddresses={addresses.length > 0}
          startWith={{ fullName: contact.fullName, phone: contact.phone, altPhone: contact.altPhone }}
          onClose={() => setAddressEditor(null)}
          onSaved={({ address, addresses: list }) => {
            setAddresses(list);
            if (address) setSelectedAddressId(address.id);   // deliver to the address just added or changed
            setAddressEditor(null);
          }}
        />
      )}

      {showClosed && <OrdersPausedModal onClose={() => setShowClosed(false)} />}

      {selectedProduct && (
        <ProductDetailModal product={selectedProduct} onClose={() => setSelectedProduct(null)} onAddToCart={addToCart} onEdit={canManage ? openEditor : undefined} />
      )}

      {editorOpen && (
        <ProductEditorModal
          product={editingProduct}
          onClose={() => setEditorOpen(false)}
          onSaved={() => {
            setEditorOpen(false);
            loadData();
          }}
        />
      )}

      {showSettingsModal && settings && <StoreSettingsModal settings={settings} onClose={() => setShowSettingsModal(false)} onSaved={(updated) => setSettings(updated)} />}
    </div>
  );
};
