import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, ArrowRight, CheckCircle2, LoaderCircle, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { ErrorState, LoadingState, money } from "@/components/erp/data-state";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { broadcastErpRefresh, erpRpc, useStoreLocations, useStorefrontCatalog } from "@/lib/erp-api";
import { pageMeta } from "@/lib/seo";
import { useStoreCart } from "@/lib/store-cart";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/shop/cart")({
  head: () => ({ meta: pageMeta("Your Cart — IER", "Review gear and clothing sizes in your IER shopping cart.") }),
  component: CartPage,
});

type AuthUser = { id: string; email?: string; user_metadata?: Record<string, unknown> };
type PlacedOrder = { order_id: string; order_number: number; status: string };
type Confirmation = {
  orderNumber: number;
  locationName: string;
  total: number;
  lines: Array<{ name: string; quantity: number; size?: string }>;
};

const cartLineKey = (productId: string, size?: string) => `${productId}:${size ?? "standard"}`;

function CartPage() {
  const queryClient = useQueryClient();
  const catalog = useStorefrontCatalog();
  const locations = useStoreLocations();
  const { lines, setLines, pickupLocationId, setPickupLocationId, pickupLocationReady } = useStoreCart();
  const products = catalog.data ?? [];
  const stores = locations.data ?? [];
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [locationId, setLocationId] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [quantityDrafts, setQuantityDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      const currentUser = data.session?.user as AuthUser | undefined;
      setUser(currentUser ?? null);
      setAuthEmail(currentUser?.email ?? "");
      setName(String(currentUser?.user_metadata?.full_name ?? ""));
      setAuthReady(true);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      const currentUser = session?.user as AuthUser | undefined;
      setUser(currentUser ?? null);
      if (currentUser?.email) setAuthEmail(currentUser.email);
      if (currentUser?.user_metadata?.full_name) setName(String(currentUser.user_metadata.full_name));
      setAuthReady(true);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!pickupLocationReady || locationId || stores.length === 0) return;
    const preferred = stores.find((store) => store.id === pickupLocationId) ?? stores[0]!;
    setLocationId(preferred.id);
  }, [pickupLocationReady, pickupLocationId, locationId, stores]);

  const handlePickupLocationChange = (nextLocationId: string) => {
    setLocationId(nextLocationId);
    setPickupLocationId(nextLocationId);
  };

  const cartLines = lines.flatMap((line) => {
    const product = products.find((item) => item.id === line.product_id);
    return product ? [{ product, quantity: line.quantity, size: line.size }] : [];
  });
  const subtotal = cartLines.reduce((sum, line) => sum + line.product.price * line.quantity, 0);
  const selectedStore = stores.find((store) => store.id === locationId);

  const setQuantity = (productId: string, size: string | undefined, raw: string) => {
    const key = cartLineKey(productId, size);
    setQuantityDrafts((current) => ({ ...current, [key]: raw }));
    const quantity = Number(raw);
    if (!raw.trim() || !Number.isSafeInteger(quantity) || quantity < 1) return;
    setLines((current) => current.map((line) =>
      line.product_id === productId && line.size === size ? { ...line, quantity } : line,
    ));
  };

  const finishQuantityEdit = (productId: string, size: string | undefined) => {
    const key = cartLineKey(productId, size);
    const draft = quantityDrafts[key];
    if (draft !== undefined) {
      const quantity = Number(draft);
      if (draft.trim() && Number.isSafeInteger(quantity) && quantity > 0) {
        setLines((current) => current.map((line) =>
          line.product_id === productId && line.size === size ? { ...line, quantity } : line,
        ));
      } else {
        setQuantityDrafts((current) => {
          const next = { ...current };
          delete next[key];
          return next;
        });
        return;
      }
    }
    setQuantityDrafts((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
  };

  const changeQuantity = (productId: string, change: number, size?: string) => {
    setQuantityDrafts((current) => {
      const next = { ...current };
      delete next[cartLineKey(productId, size)];
      return next;
    });
    setLines((current) => current
      .map((line) => line.product_id === productId && line.size === size
        ? { ...line, quantity: line.quantity + change }
        : line)
      .filter((line) => line.quantity > 0));
  };

  const remove = (productId: string, size?: string) => {
    setQuantityDrafts((current) => {
      const next = { ...current };
      delete next[cartLineKey(productId, size)];
      return next;
    });
    setLines((current) => current.filter((line) => line.product_id !== productId || line.size !== size));
  };

  const authenticate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthBusy(true);
    setError("");
    setNotice("");
    try {
      if (authMode === "signup") {
        const { data, error: authError } = await supabase.auth.signUp({
          email: authEmail.trim(),
          password: authPassword,
          options: {
            data: { full_name: name.trim() },
            emailRedirectTo: `${window.location.origin}/shop/account`,
          },
        });
        if (authError) throw authError;
        if (!data.session) {
          setNotice("Account created. Check your email to confirm it, then return here and sign in. Your cart is saved on this device.");
        } else {
          setUser(data.user as AuthUser);
          setNotice("You’re signed in. Choose a pickup location and place your order below.");
        }
      } else {
        const { data, error: authError } = await supabase.auth.signInWithPassword({
          email: authEmail.trim(),
          password: authPassword,
        });
        if (authError) throw authError;
        setUser(data.user as AuthUser);
        setName(String(data.user.user_metadata?.full_name ?? ""));
        setNotice("You’re signed in. Choose a pickup location and place your order below.");
      }
    } catch (authError) {
      setError(authError instanceof Error ? authError.message : "Could not sign in. Please try again.");
    } finally {
      setAuthBusy(false);
    }
  };

  const placeOrder = async () => {
    if (!user) {
      setError("Sign in or create a customer account before placing your order.");
      return;
    }
    if (!locationId || !name.trim() || cartLines.length === 0) {
      setError("Add an item, enter your name, and choose a pickup location.");
      return;
    }
    setPlacing(true);
    setError("");
    setNotice("");
    try {
      const result = await erpRpc<PlacedOrder>("erp_place_pickup_order", {
        p_location_id: locationId,
        p_lines: cartLines.map(({ product, quantity }) => ({ product_id: product.id, quantity })),
        p_name: name.trim(),
        p_phone: phone.trim() || null,
        p_required_by: null,
      });
      setConfirmation({
        orderNumber: Number(result.order_number),
        locationName: selectedStore?.name ?? "Selected store",
        total: subtotal,
        lines: cartLines.map(({ product, quantity, size }) => ({ name: product.name, quantity, size })),
      });
      setLines([]);
      broadcastErpRefresh();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["erp"] }),
        queryClient.invalidateQueries({ queryKey: ["storefront"] }),
      ]);
    } catch (placeError) {
      setError(placeError instanceof Error ? placeError.message : "Your order could not be placed. Please try again.");
    } finally {
      setPlacing(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 md:px-8">
      <p className="text-sm font-semibold uppercase tracking-[.16em] text-lime-foreground">Your selection</p>
      <h1 className="mt-2 text-3xl font-bold">Shopping cart</h1>
      {confirmation ? (
        <div className="mt-8 max-w-2xl space-y-5">
          <Alert className="border-emerald-300 bg-emerald-50 text-emerald-950">
            <CheckCircle2 className="size-4" />
            <AlertTitle>Order #{confirmation.orderNumber} placed</AlertTitle>
            <AlertDescription>
              Your order for {confirmation.locationName} is now in IER ERP under Sales Orders. Available stock is reserved; any shortfall is recorded as a backorder with an estimated availability date. This demo order does not charge a card online.
            </AlertDescription>
          </Alert>
          <Card><CardContent className="space-y-3 p-5">
            <h2 className="font-semibold">Order summary</h2>
            <ul className="space-y-2 text-sm">
              {confirmation.lines.map((line, index) => (
                <li key={`${line.name}:${line.size ?? "standard"}:${index}`} className="flex justify-between gap-3">
                  <span>{line.quantity} × {line.name}{line.size ? ` · Size ${line.size}` : ""}</span>
                </li>
              ))}
            </ul>
            <div className="flex justify-between border-t pt-3 font-semibold"><span>Order total</span><span>{money(confirmation.total)}</span></div>
            <p className="text-sm text-muted-foreground">The staff team will complete the sale when the order is fulfilled.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="lime" asChild><Link to="/shop">Continue shopping</Link></Button>
              <Button variant="outline" asChild><Link to="/shop/account">View order history</Link></Button>
            </div>
          </CardContent></Card>
        </div>
      ) : catalog.isPending ? (
        <div className="mt-8"><LoadingState label="Loading your cart…" /></div>
      ) : catalog.error ? (
        <div className="mt-8"><ErrorState error={catalog.error} /></div>
      ) : cartLines.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-dashed p-10 text-center">
          <ShoppingBag className="mx-auto mb-3 size-8 text-muted-foreground" />
          <h2 className="font-semibold">Your cart is empty</h2>
          <p className="mt-1 text-sm text-muted-foreground">Browse the IER collection and add gear to your cart.</p>
          <Button className="mt-5" variant="lime" asChild><Link to="/shop">Explore outdoor gear</Link></Button>
        </div>
      ) : (
        <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_380px]">
          <section className="space-y-3" aria-label="Cart items">
            {cartLines.map(({ product, quantity, size }) => {
              const stockAtStore = products
                .filter((item) => item.id === product.id && item.location_id === locationId)
                .reduce((sum, item) => sum + Number(item.quantity_available ?? 0), 0);
              return (
                <article key={product.id + ":" + (size ?? "standard")} className="flex flex-wrap items-center gap-4 rounded-2xl border bg-card p-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{product.category}</p>
                    <h2 className="mt-1 font-semibold">{product.name}</h2>
                    {size && <p className="mt-1 text-sm font-medium">Size: {size}</p>}
                    <p className="mt-1 text-sm text-muted-foreground">
                      {selectedStore ? `${stockAtStore} available at ${selectedStore.name}` : "Choose a pickup store to check availability"}
                      {selectedStore && quantity > stockAtStore ? ` · ${quantity - stockAtStore} may be backordered` : ""}
                    </p>
                  </div>
                  <span className="font-semibold">{money(product.price)}</span>
                  <div className="flex items-center gap-2" aria-label={`Quantity: ${quantity}`}>
                    <Button size="icon" variant="outline" aria-label={`Remove one ${product.name}${size ? ` (${size})` : ""}`} onClick={() => changeQuantity(product.id, -1, size)}><Minus /></Button>
                    <Input
                      className="h-10 w-20 text-center"
                      type="number"
                      min="1"
                      step="1"
                      inputMode="numeric"
                      aria-label={`Quantity for ${product.name}${size ? `, size ${size}` : ""}`}
                      value={quantityDrafts[cartLineKey(product.id, size)] ?? String(quantity)}
                      onChange={(event) => setQuantity(product.id, size, event.target.value)}
                      onBlur={() => finishQuantityEdit(product.id, size)}
                    />
                    <Button size="icon" variant="outline" aria-label={`Add one ${product.name}${size ? ` (${size})` : ""}`} onClick={() => changeQuantity(product.id, 1, size)}><Plus /></Button>
                    <Button size="icon" variant="ghost" aria-label={`Remove ${product.name}${size ? ` (${size})` : ""} from cart`} onClick={() => remove(product.id, size)}><Trash2 /></Button>
                  </div>
                </article>
              );
            })}
            <Button variant="ghost" asChild><Link to="/shop">Continue shopping</Link></Button>
          </section>

          <Card className="h-fit shadow-card lg:sticky lg:top-24">
            <CardContent className="space-y-4 p-6">
              <h2 className="font-display text-lg font-bold">Checkout</h2>
              <div className="flex justify-between text-sm text-muted-foreground"><span>Items ({cartLines.reduce((sum, line) => sum + line.quantity, 0)})</span><span>{money(subtotal)}</span></div>

              {!authReady ? (
                <LoadingState label="Checking customer sign-in…" />
              ) : !user ? (
                <div className="space-y-4 rounded-xl border bg-muted/20 p-4">
                  <div>
                    <h3 className="font-semibold">Sign in to place your order</h3>
                    <p className="mt-1 text-sm text-muted-foreground">Your cart stays saved while you sign in or create a customer account.</p>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Button type="button" variant={authMode === "signin" ? "lime" : "outline"} onClick={() => { setAuthMode("signin"); setError(""); setNotice(""); }}>Sign in</Button>
                    <Button type="button" variant={authMode === "signup" ? "lime" : "outline"} onClick={() => { setAuthMode("signup"); setError(""); setNotice(""); }}>Create account</Button>
                  </div>
                  <form className="space-y-3" onSubmit={(event) => void authenticate(event)}>
                    {authMode === "signup" && <div className="space-y-1.5"><Label htmlFor="checkout-name">Full name</Label><Input id="checkout-name" autoComplete="name" required value={name} onChange={(event) => setName(event.target.value)} /></div>}
                    <div className="space-y-1.5"><Label htmlFor="checkout-email">Email</Label><Input id="checkout-email" type="email" autoComplete="email" required value={authEmail} onChange={(event) => setAuthEmail(event.target.value)} /></div>
                    <div className="space-y-1.5"><Label htmlFor="checkout-password">Password</Label><Input id="checkout-password" type="password" autoComplete={authMode === "signup" ? "new-password" : "current-password"} minLength={authMode === "signup" ? 6 : undefined} required value={authPassword} onChange={(event) => setAuthPassword(event.target.value)} /></div>
                    <Button className="w-full" variant="lime" type="submit" disabled={authBusy}>
                      {authBusy && <LoaderCircle className="animate-spin" />}{authBusy ? "Please wait…" : authMode === "signup" ? "Create customer account" : "Sign in and continue"}
                    </Button>
                  </form>
                  {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                  {notice && <p role="status" className="text-sm text-emerald-800">{notice}</p>}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-lg border bg-muted/20 p-3 text-sm">
                    <p className="font-medium">Signed in as {user.email}</p>
                    <p className="mt-1 text-muted-foreground">Your order will appear in your account and in staff Sales Orders.</p>
                  </div>
                  <div className="space-y-1.5"><Label htmlFor="pickup-name">Name for this order</Label><Input id="pickup-name" autoComplete="name" required value={name} onChange={(event) => setName(event.target.value)} /></div>
                  <div className="space-y-1.5"><Label htmlFor="pickup-phone">Phone (optional)</Label><Input id="pickup-phone" type="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} /></div>
                  <div className="space-y-1.5">
                    <Label htmlFor="pickup-location">Pickup location</Label>
                    {locations.isPending ? <LoadingState label="Loading stores…" /> : locations.error ? <ErrorState error={locations.error} /> : (
                      <Select value={locationId} onValueChange={handlePickupLocationChange}>
                        <SelectTrigger id="pickup-location"><SelectValue placeholder="Choose a pickup store" /></SelectTrigger>
                        <SelectContent>{stores.map((store) => <SelectItem key={store.id} value={store.id}>{store.name}</SelectItem>)}</SelectContent>
                      </Select>
                    )}
                  </div>
                  <div className="rounded-lg border border-dashed bg-muted/20 p-3 text-sm text-muted-foreground">
                    This places a pickup sales order in IER ERP. Available stock is reserved, shortages are backordered, and the sale is recorded when staff fulfill the order. No card payment is collected here.
                  </div>
                  {error && <div className="flex gap-2 text-sm text-destructive" role="alert"><AlertCircle className="mt-0.5 size-4 shrink-0" />{error}</div>}
                  {notice && <p role="status" className="text-sm text-emerald-800">{notice}</p>}
                  <Button variant="lime" size="xl" className="w-full" disabled={placing || locations.isPending || stores.length === 0 || !locationId || !name.trim()} onClick={() => void placeOrder()}>
                    {placing && <LoaderCircle className="animate-spin" />}{placing ? "Placing order…" : "Place order"}<ArrowRight />
                  </Button>
                </div>
              )}
              <div className="flex justify-between border-t pt-3 font-semibold"><span>Order total</span><span>{money(subtotal)}</span></div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}


