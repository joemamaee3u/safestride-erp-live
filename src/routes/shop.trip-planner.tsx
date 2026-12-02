import { useMemo, useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  CalendarDays,
  Check,
  CloudRain,
  Flame,
  MapPin,
  Mountain,
  PackageCheck,
  ShoppingCart,
  Sparkles,
  Snowflake,
  Users,
} from "lucide-react";
import { ErrorState, LoadingState, money } from "@/components/erp/data-state";
import { ProductPhoto } from "@/components/shop/product-photo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useStorefrontCatalog } from "@/lib/erp-api";
import { pageMeta } from "@/lib/seo";
import { useStoreCart } from "@/lib/store-cart";
import {
  buildTripPlan,
  type TripPlan,
  type TripProfile,
  type TripRecommendationGroup,
} from "@/lib/trip-planner";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/shop/trip-planner")({
  head: () => ({
    meta: pageMeta(
      "AI Trip Planner — IER",
      "Build a personalized outdoor gear list from your group size, trip length, and destination.",
    ),
  }),
  component: TripPlannerPage,
});

const GROUPS: TripRecommendationGroup[] = ["Essentials", "Camp setup", "Destination extras"];
const EXAMPLE_DESTINATIONS = ["Moab desert", "Rocky Mountain trail", "Olympic forest basecamp"];

function TripPlannerPage() {
  const catalog = useStorefrontCatalog();
  const { setLines } = useStoreCart();
  const [people, setPeople] = useState("2");
  const [days, setDays] = useState("2");
  const [destination, setDestination] = useState("");
  const [submittedProfile, setSubmittedProfile] = useState<TripProfile | null>(null);
  const [formError, setFormError] = useState("");
  const [cartNotice, setCartNotice] = useState("");

  const plan = useMemo<TripPlan | null>(() => {
    if (!submittedProfile || !catalog.data) return null;
    try {
      return buildTripPlan(catalog.data, submittedProfile);
    } catch {
      return null;
    }
  }, [catalog.data, submittedProfile]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError("");
    setCartNotice("");
    const nextProfile = {
      people: Number(people),
      days: Number(days),
      destination: destination.trim(),
    };
    try {
      buildTripPlan(catalog.data ?? [], nextProfile);
      setSubmittedProfile(nextProfile);
    } catch (error) {
      setSubmittedProfile(null);
      setFormError(error instanceof Error ? error.message : "Enter valid trip details.");
    }
  };

  const addPlanToCart = () => {
    if (!plan) return;
    const addable = plan.recommendations.filter(
      (item) => (item.product.category ?? "").toLowerCase() !== "clothing",
    );
    setLines((current) => {
      const next = [...current];
      for (const recommendation of addable) {
        const existingIndex = next.findIndex(
          (line) => line.product_id === recommendation.product.id && line.size === undefined,
        );
        if (existingIndex >= 0) {
          next[existingIndex] = {
            ...next[existingIndex]!,
            quantity: Math.max(next[existingIndex]!.quantity, recommendation.quantity),
          };
        } else {
          next.push({ product_id: recommendation.product.id, quantity: recommendation.quantity });
        }
      }
      return next;
    });
    const clothingCount = plan.recommendations.length - addable.length;
    setCartNotice(
      clothingCount > 0
        ? `Added ${addable.length} recommended products. Choose a size for ${clothingCount} clothing recommendation in the shop.`
        : `Added ${addable.length} recommended products to your cart.`,
    );
  };

  return (
    <div className="pb-16">
      <section className="relative overflow-hidden bg-navy text-navy-foreground">
        <div className="absolute -right-24 -top-32 size-96 rounded-full bg-lime/15 blur-3xl" />
        <div className="absolute -bottom-40 left-1/3 size-80 rounded-full bg-sky-400/10 blur-3xl" />
        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-14 md:px-8 md:py-20 lg:grid-cols-[1fr_460px] lg:items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-sm font-semibold text-lime">
              <Sparkles className="size-4" /> AI Trip Planner
            </div>
            <h1 className="mt-5 max-w-2xl text-4xl font-black leading-tight md:text-6xl">
              Pack smarter for your next adventure.
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-navy-foreground/75">
              Tell us where you’re going, how long you’ll be away, and who’s coming. We’ll turn live
              IER inventory into a personalized gear list with the right quantities.
            </p>
            <div className="mt-7 flex flex-wrap gap-4 text-sm text-navy-foreground/80">
              <span className="flex items-center gap-2">
                <Check className="size-4 text-lime" /> Destination-aware
              </span>
              <span className="flex items-center gap-2">
                <Check className="size-4 text-lime" /> Group quantities
              </span>
              <span className="flex items-center gap-2">
                <Check className="size-4 text-lime" /> Live availability
              </span>
            </div>
          </div>

          <Card className="border-white/15 bg-card shadow-2xl">
            <CardContent className="p-5 sm:p-7">
              <div className="mb-6">
                <p className="text-sm font-semibold uppercase tracking-[.16em] text-lime-foreground">
                  Plan your trip
                </p>
                <h2 className="mt-1 text-2xl font-bold">Tell us the basics</h2>
              </div>
              <form className="space-y-5" onSubmit={handleSubmit}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="trip-people" className="flex items-center gap-2">
                      <Users className="size-4" /> Travelers
                    </Label>
                    <Input
                      id="trip-people"
                      type="number"
                      min="1"
                      max="50"
                      step="1"
                      inputMode="numeric"
                      required
                      value={people}
                      onChange={(event) => setPeople(event.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="trip-days" className="flex items-center gap-2">
                      <CalendarDays className="size-4" /> Days
                    </Label>
                    <Input
                      id="trip-days"
                      type="number"
                      min="1"
                      max="30"
                      step="1"
                      inputMode="numeric"
                      required
                      value={days}
                      onChange={(event) => setDays(event.target.value)}
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="trip-destination" className="flex items-center gap-2">
                    <MapPin className="size-4" /> Destination
                  </Label>
                  <Input
                    id="trip-destination"
                    placeholder="e.g. Moab desert or Olympic forest"
                    autoComplete="off"
                    required
                    value={destination}
                    onChange={(event) => setDestination(event.target.value)}
                  />
                  <div className="flex flex-wrap gap-2 pt-1">
                    {EXAMPLE_DESTINATIONS.map((example) => (
                      <button
                        key={example}
                        type="button"
                        onClick={() => setDestination(example)}
                        className="rounded-full border bg-background px-3 py-1.5 text-xs font-medium transition-colors hover:border-lime hover:bg-lime-soft"
                      >
                        {example}
                      </button>
                    ))}
                  </div>
                </div>
                {formError && (
                  <p role="alert" className="text-sm font-medium text-destructive">
                    {formError}
                  </p>
                )}
                <Button
                  type="submit"
                  variant="lime"
                  size="xl"
                  className="w-full"
                  disabled={catalog.isPending || !!catalog.error}
                >
                  <Sparkles /> Build my gear list
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 pt-10 md:px-8">
        {catalog.isPending ? (
          <LoadingState label="Loading live IER products…" />
        ) : catalog.error ? (
          <ErrorState error={catalog.error} />
        ) : !plan ? (
          <div className="rounded-3xl border border-dashed bg-card p-10 text-center md:p-16">
            <Sparkles className="mx-auto size-10 text-lime" />
            <h2 className="mt-4 text-2xl font-bold">Your personalized list will appear here</h2>
            <p className="mx-auto mt-2 max-w-xl text-muted-foreground">
              We’ll calculate sleeping, shelter, cooking, hydration, lighting, and
              destination-specific gear from the details above.
            </p>
          </div>
        ) : plan.recommendations.length === 0 ? (
          <div className="rounded-3xl border border-dashed p-10 text-center">
            <AlertTriangle className="mx-auto size-9 text-amber-600" />
            <h2 className="mt-4 text-xl font-bold">No matching gear is available</h2>
            <p className="mt-2 text-muted-foreground">
              The product catalog is connected, but the planner could not match the required gear.
              Try again after inventory data loads.
            </p>
          </div>
        ) : (
          <PlanResults plan={plan} cartNotice={cartNotice} onAddToCart={addPlanToCart} />
        )}
      </section>
    </div>
  );
}

function PlanResults({
  plan,
  cartNotice,
  onAddToCart,
}: {
  plan: TripPlan;
  cartNotice: string;
  onAddToCart: () => void;
}) {
  const conditionLabels = [
    plan.conditions.hot && { icon: Flame, label: "Hot or dry" },
    plan.conditions.cold && { icon: Snowflake, label: "Cold weather" },
    plan.conditions.wet && { icon: CloudRain, label: "Rain-ready" },
    plan.conditions.rugged && { icon: Mountain, label: "Rugged terrain" },
    plan.conditions.basecamp && { icon: PackageCheck, label: "Basecamp" },
  ].filter(Boolean) as Array<{ icon: typeof Flame; label: string }>;
  const clothingRecommendations = plan.recommendations.filter(
    (item) => (item.product.category ?? "").toLowerCase() === "clothing",
  );

  return (
    <div>
      <div className="flex flex-col gap-5 rounded-3xl bg-navy p-6 text-navy-foreground shadow-card md:flex-row md:items-center md:justify-between md:p-8">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[.16em] text-lime">
            Your recommended plan
          </p>
          <h2 className="mt-2 text-3xl font-bold">
            {plan.profile.people} {plan.profile.people === 1 ? "traveler" : "travelers"} ·{" "}
            {plan.profile.days} {plan.profile.days === 1 ? "day" : "days"}
          </h2>
          <p className="mt-1 flex items-center gap-2 text-navy-foreground/75">
            <MapPin className="size-4" /> {plan.profile.destination}
          </p>
          {conditionLabels.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {conditionLabels.map(({ icon: Icon, label }) => (
                <span
                  key={label}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold"
                >
                  <Icon className="size-3.5 text-lime" /> {label}
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:min-w-[320px]">
          <div className="rounded-2xl bg-white/10 p-4">
            <p className="text-xs uppercase tracking-wide text-navy-foreground/60">Gear units</p>
            <p className="mt-1 text-2xl font-bold">{plan.totalUnits}</p>
          </div>
          <div className="rounded-2xl bg-white/10 p-4">
            <p className="text-xs uppercase tracking-wide text-navy-foreground/60">
              Estimated total
            </p>
            <p className="mt-1 text-2xl font-bold">{money(plan.estimatedTotal)}</p>
          </div>
        </div>
      </div>

      {GROUPS.map((group) => {
        const items = plan.recommendations.filter((item) => item.group === group);
        if (items.length === 0) return null;
        return (
          <div key={group} className="mt-10">
            <div className="mb-4 flex items-end justify-between gap-4">
              <div>
                <h3 className="text-2xl font-bold">{group}</h3>
                <p className="text-sm text-muted-foreground">
                  {group === "Essentials"
                    ? "Core gear for every traveler."
                    : group === "Camp setup"
                      ? "Shared and personal overnight equipment."
                      : "Extra gear selected for this destination."}
                </p>
              </div>
              <Badge variant="outline">{items.length} products</Badge>
            </div>
            <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              {items.map((item) => {
                const needsSize = (item.product.category ?? "").toLowerCase() === "clothing";
                return (
                  <article
                    key={item.product.id}
                    className="overflow-hidden rounded-2xl border bg-card shadow-card"
                  >
                    <div className="grid grid-cols-[120px_1fr] sm:grid-cols-[150px_1fr]">
                      <ProductPhoto
                        product={item.product}
                        className="h-full min-h-40 w-full bg-[#f3efe8]"
                      />
                      <div className="p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="text-xs font-semibold uppercase tracking-[.12em] text-lime-foreground">
                              {item.product.category}
                            </p>
                            <h4 className="mt-1 font-display text-lg font-bold leading-snug">
                              {item.product.name}
                            </h4>
                            <p className="mt-1 text-xs text-muted-foreground">{item.product.sku}</p>
                          </div>
                          <span className="shrink-0 rounded-xl bg-navy px-3 py-2 text-center text-navy-foreground">
                            <span className="block text-[10px] uppercase tracking-wide opacity-70">
                              Qty
                            </span>
                            <span className="text-xl font-bold">{item.quantity}</span>
                          </span>
                        </div>
                        <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
                          {item.reasons.join(" ")}
                        </p>
                      </div>
                    </div>
                    <div className="border-t p-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="font-semibold">{money(item.estimatedPrice)}</p>
                          <p
                            className={cn(
                              "text-sm font-medium",
                              item.shortage > 0 ? "text-amber-700" : "text-emerald-700",
                            )}
                          >
                            {item.available} available
                            {item.shortage > 0
                              ? ` · ${item.shortage} may be backordered`
                              : " across stores"}
                          </p>
                        </div>
                        {needsSize && (
                          <Button size="sm" variant="outline" asChild>
                            <Link to="/shop">Choose sizes in Shop</Link>
                          </Button>
                        )}
                      </div>
                      <details className="mt-3 text-sm">
                        <summary className="cursor-pointer font-medium text-muted-foreground">
                          Inventory by location
                        </summary>
                        <ul className="mt-2 space-y-1 rounded-xl bg-muted/40 p-3">
                          {item.locations.map((location) => (
                            <li key={location.locationId} className="flex justify-between gap-3">
                              <span>{location.locationName}</span>
                              <span className="font-medium">{location.quantity}</span>
                            </li>
                          ))}
                        </ul>
                      </details>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        );
      })}

      <div className="mt-10 flex flex-col gap-5 rounded-3xl border bg-card p-6 shadow-card md:flex-row md:items-center md:justify-between md:p-8">
        <div>
          <h3 className="text-xl font-bold">Ready to reserve your gear?</h3>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Add the recommended quantities to your cart, then choose a pickup location. Shortages
            can be placed on backorder.
            {clothingRecommendations.length > 0 &&
              " Clothing is left for you to add after choosing a size."}
          </p>
          {cartNotice && (
            <p
              className="mt-3 flex items-center gap-2 text-sm font-semibold text-emerald-800"
              role="status"
            >
              <Check className="size-4" /> {cartNotice}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-3">
          <Button variant="lime" size="xl" onClick={onAddToCart}>
            <ShoppingCart /> Add plan to cart
          </Button>
          <Button variant="outline" size="xl" asChild>
            <Link to="/shop/cart">View cart</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}

