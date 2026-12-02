import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Banknote, Barcode, CreditCard, Minus, PackageCheck, Plus, ScanLine, Search, ShoppingBag, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ErrorState, LoadingState, money, shortDate } from "@/components/erp/data-state";
import { PageHeader, SectionCard } from "@/components/erp/page-parts";
import { useActiveLocation } from "@/components/erp/location-context";
import { useErpAction, useErpModule } from "@/lib/erp-api";
import { pageMeta } from "@/lib/seo";
import { CameraBarcodeScanner } from "@/components/erp/camera-barcode-scanner";

export const Route = createFileRoute("/erp/pos")({
  head: () => ({ meta: pageMeta("Point of Sale — IER ERP", "Live in-store register with barcode scan, discounts, taxes, and receipt." ) }),
  component: PosPage,
});

type Obj = Record<string, unknown>;
type PosData = { products: Obj[]; inventory: Obj[]; customers: Obj[]; receipts: Obj[]; bom: Obj[]; tax_rate: number };
type CartLine = { product: Obj; quantity: number };

function PosPage() {
  const query = useErpModule<PosData>("pos");
  const { locationId, setLocationId, locationLabel, locations } = useActiveLocation();
  const [cart, setCart] = useState<Record<string,CartLine>>({});
  const [scan, setScan] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [customerId, setCustomerId] = useState("none");
  const [discount, setDiscount] = useState("0");
  const [lastOrder, setLastOrder] = useState<{ order_number: number; units: number; total: number } | null>(null);
  const sale = useErpAction<{ sale_id: string; receipt_number: number; total: number; units: number }>("erp_complete_pos_sale");
  const placeOrder = useErpAction<{ order_id: string; order_number: number; status: string }>("erp_place_sales_order");
  const isRetailLocation = locations.some(
    (location) => location.id === locationId && location.location_type === "retail",
  );

  useEffect(() => {
    if (isRetailLocation || locations.length === 0) return;
    const defaultRetailLocation = locations.find((location) => location.location_type === "retail");
    if (defaultRetailLocation) setLocationId(defaultRetailLocation.id);
  }, [isRetailLocation, locations, setLocationId]);
  if (query.isPending) return <LoadingState />;
  if (query.error) return <ErrorState error={query.error} />;
  const data = query.data ?? { products:[],inventory:[],customers:[],receipts:[],bom:[],tax_rate:0.0825 };
  const saleProducts=data.products;
  const productId = (p:Obj) => String(p["id"] ?? p["product_id"] ?? "");
  const stockFor = (p:Obj) => data.inventory.filter((r)=>String(r["product_id"])===productId(p));
  const available = (p:Obj) => {
    const rows=stockFor(p).filter((r)=>locationId==="all" || String(r["location_id"])===locationId);
    const finished=rows.reduce((sum,r)=>sum+Number(r["quantity_available"]??0),0);
    const bom=data.bom.filter((r)=>String(r["parent_product_id"])===productId(p));
    if(bom.length===0)return finished;
    const assemble=Math.min(...bom.map((component)=>{
      const stocks=data.inventory.filter((r)=>String(r["product_id"])===String(component["component_product_id"])&&(locationId==="all"||String(r["location_id"])===locationId));
      const onHand=stocks.reduce((sum,r)=>sum+Number(r["quantity_available"]??0),0);
      return Math.floor(onHand/Math.max(1,Number(component["quantity_per"]??1)));
    }));
    return finished+assemble;
  };
  const categories=["All",...new Set(saleProducts.map((p)=>String(p["category"]??"Other")))];
  const visible=saleProducts.filter((p)=>{
    const q=search.trim().toLowerCase();
    const matches=!q || [p["sku"],p["name"],p["barcode"]].some((x)=>String(x??"").toLowerCase().includes(q));
    return matches && (category==="All" || String(p["category"]??"Other")===category);
  });
  const lines=Object.values(cart);
  const validCart=lines.length>0&&lines.every((line)=>Number.isInteger(line.quantity)&&line.quantity>0);
  const subtotal=lines.reduce((sum,line)=>sum+Number(line.product["price"]??0)*line.quantity,0);
  const cartNeedsBackorder=lines.some((line)=>line.quantity>available(line.product));
  const discountAmount=cartNeedsBackorder?0:subtotal*Math.max(0,Math.min(100,Number(discount)||0))/100;
  const tax=cartNeedsBackorder?0:(subtotal-discountAmount)*Number(data.tax_rate??0.0825);
  const total=subtotal-discountAmount+tax;
  const add=(product:Obj,delta=1)=>{
    if(!isRetailLocation)return;
    setCart((current)=>{
      const id=productId(product);const next={...current};const qty=(next[id]?.quantity??0)+delta;
      if(qty<=0)delete next[id];else next[id]={product,quantity:qty};return next;
    });
  };
  const setLineQuantity=(product:Obj,raw:string)=>{
    const id=productId(product);
    const quantity=raw===""?0:Math.max(0,Math.trunc(Number(raw)||0));
    setCart((current)=>current[id]?{...current,[id]:{...current[id],quantity}}:current);
  };
  const scanItem=(raw=scan)=>{
    const code=raw.trim().toLowerCase();if(!code || !isRetailLocation)return;
    const product=saleProducts.find((p)=>[p["barcode"],p["sku"]].some((value)=>String(value??"").toLowerCase()===code));
    if(product){add(product);setScan("");setSearch("");}else setSearch(raw);
  };
  const complete=async()=>{
    if(!isRetailLocation || !validCart)return;
    if(cartNeedsBackorder){
      sale.reset();
      const order=await placeOrder.mutateAsync({p_location_id:locationId,p_customer_id:customerId==="none"?null:customerId,p_channel:"staff",
        p_lines:lines.map((line)=>({product_id:productId(line.product),quantity:line.quantity})),p_required_by:null});
      setLastOrder({order_number:order.order_number,units:lines.reduce((total,line)=>total+line.quantity,0),total:subtotal});
      setCart({});setDiscount("0");setCustomerId("none");
      return;
    }
    placeOrder.reset();
    await sale.mutateAsync({p_location_id:locationId,p_lines:lines.map((l)=>({product_id:productId(l.product),quantity:l.quantity})),
      p_discount_percent:Number(discount)||0,p_tax_rate:null,p_customer_id:customerId==="none"?null:customerId,p_sales_order_id:null});
    setLastOrder(null);setCart({});setDiscount("0");setCustomerId("none");
  };
  const lastReceipt=sale.data;
  return <>
    <PageHeader icon={ScanLine} title="Point of Sale" description={!isRetailLocation?"Choose a retail location in the header to open its register.":`Register · ${locationLabel}`} />
    {lastReceipt && <div className="rounded-xl border border-lime/50 bg-lime-soft p-4 text-sm"><strong>Sale complete · Receipt #{lastReceipt.receipt_number}</strong> · {lastReceipt.units} units · {money(lastReceipt.total)} · Inventory and ledger updated.</div>}
    {lastOrder && <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"><div className="flex flex-wrap items-center justify-between gap-3"><p><strong>Sales order #{lastOrder.order_number} placed from POS.</strong> · {lastOrder.units} units · {money(lastOrder.total)} order subtotal. Available units were reserved and any shortage was backordered. No sale or payment is recorded until fulfillment.</p><Button size="sm" variant="outline" asChild><Link to="/erp/sales-orders"><PackageCheck/>View Sales Orders</Link></Button></div></div>}
    {!isRetailLocation && <div role="status" className="rounded-xl border border-warning/40 bg-warning-soft p-4 text-sm text-warning-foreground">Choose a retail store in the Active location menu before adding items or completing a sale.</div>}
    <div className="grid gap-5 xl:grid-cols-[1fr_390px]">
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-[1fr_1.4fr]">
          <div className="relative"><Barcode className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"/><Input className="h-12 pl-9" placeholder="Scan barcode · press Enter" aria-label="Scan product barcode" value={scan} onChange={(e)=>setScan(e.target.value)} onKeyDown={(e)=>{if(e.key==="Enter"){e.preventDefault();scanItem();}}}/></div>
          <div className="relative"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"/><Input className="h-12 pl-9" placeholder="Search products or SKU" value={search} onChange={(e)=>setSearch(e.target.value)}/></div>
        </div>
        <div className="rounded-xl border bg-card p-4"><CameraBarcodeScanner onDetected={(code)=>scanItem(code)} /></div>
        <div className="flex flex-wrap gap-2">{categories.map((c)=><Button key={c} size="sm" variant={category===c?"default":"outline"} onClick={()=>setCategory(c)}>{c}</Button>)}</div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((p)=><button key={productId(p)} type="button" onClick={()=>add(p)} disabled={!isRetailLocation} className="rounded-xl border bg-card p-4 text-left shadow-card transition hover:border-lime hover:shadow-glow disabled:cursor-not-allowed disabled:opacity-50">
            <div className="flex items-start justify-between gap-2"><div><p className="text-xs font-semibold text-muted-foreground">{String(p["sku"])}</p><p className="mt-1 font-semibold">{String(p["name"])}</p></div><Badge variant="outline" className={available(p)>0?"border-emerald-700 bg-emerald-700 text-white":"border-slate-300 bg-slate-100 text-slate-900"}>{available(p)>0?`${available(p)} in stock`:"0 available · order allowed"}</Badge></div>
            <div className="mt-4 flex items-center justify-between"><span className="font-display text-lg font-bold">{money(p["price"])}</span><span className="text-xs text-muted-foreground">{String(p["category"]??"Gear")}</span></div>
          </button>)}
        </div>
      </div>
      <Card className="h-fit shadow-card xl:sticky xl:top-24">
        <CardHeader className="pb-3"><CardTitle className="flex items-center justify-between font-display text-lg"><span>{cartNeedsBackorder?"Current order":"Current sale"}</span><Badge variant="muted">{lines.reduce((n,l)=>n+l.quantity,0)} units</Badge></CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {lines.length===0?<div className="rounded-xl border border-dashed py-12 text-center text-sm text-muted-foreground"><ShoppingBag className="mx-auto mb-3 size-6"/>Scan or choose a product to begin.</div>:<div className="max-h-72 space-y-3 overflow-y-auto">{lines.map((line)=><div key={productId(line.product)} className="flex items-start gap-3 border-b pb-3"><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{String(line.product["name"])}</p><p className="text-xs text-muted-foreground">{money(line.product["price"])} each</p><div className="mt-2 flex items-center gap-2"><Button size="icon" variant="outline" className="size-7" aria-label={`Remove one ${String(line.product["name"])}`} onClick={()=>add(line.product,-1)}><Minus className="size-3"/></Button><Input className="h-8 w-20 text-center" type="number" min="1" step="1" aria-label={`Quantity for ${String(line.product["name"])}`} value={line.quantity} onChange={(event)=>setLineQuantity(line.product,event.target.value)} onBlur={()=>{if(line.quantity<1)setLineQuantity(line.product,"1");}}/><Button size="icon" variant="outline" className="size-7" aria-label={`Add one ${String(line.product["name"])}`} onClick={()=>add(line.product)}><Plus className="size-3"/></Button><Button size="icon" variant="ghost" className="ml-auto size-7" aria-label={`Remove ${String(line.product["name"])} from cart`} onClick={()=>setCart((current)=>{const next={...current};delete next[productId(line.product)];return next;})}><Trash2 className="size-3.5"/></Button></div></div><span className="text-sm font-semibold">{money(Number(line.product["price"])*line.quantity)}</span></div>)}</div>}
          <div className="space-y-2">
            <Label htmlFor="pos-customer">Customer (optional)</Label>
            <Select value={customerId} onValueChange={setCustomerId}><SelectTrigger id="pos-customer"><SelectValue placeholder="Walk-in customer"/></SelectTrigger><SelectContent><SelectItem value="none">Walk-in customer</SelectItem>{data.customers.map((c)=><SelectItem key={String(c["id"])} value={String(c["id"])}>{String(c["name"])}</SelectItem>)}</SelectContent></Select>
            <Label htmlFor="pos-discount">Discount %</Label><Input id="pos-discount" type="number" min="0" max="100" step="1" value={discount} disabled={cartNeedsBackorder} onChange={(e)=>setDiscount(e.target.value)}/>
          </div>
          <div className="space-y-2 border-t pt-3 text-sm">{cartNeedsBackorder?<><Line label="Sales order subtotal" value={money(subtotal)}/><p className="text-xs text-muted-foreground">No payment or tax is collected now. This sales order uses standard item prices; POS discounts apply to immediate sales only.</p></>:<><Line label="Subtotal" value={money(subtotal)}/><Line label="Discount" value={`−${money(discountAmount)}`}/><Line label={`Tax (${(Number(data.tax_rate??0.0825)*100).toFixed(2)}%)`} value={money(tax)}/><div className="flex justify-between pt-2 font-display text-xl font-bold"><span>Total</span><span>{money(total)}</span></div></>}</div>
          {cartNeedsBackorder&&<p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">This cart needs more stock than is available. Place it as a sales order; available units will be reserved and the remainder backordered. Find it in Sales Orders and fulfill it after replenishment.</p>}
          {cartNeedsBackorder?<Button variant="lime" size="xl" className="w-full" disabled={placeOrder.isPending||!validCart||!isRetailLocation} onClick={()=>void complete()}><PackageCheck/>{placeOrder.isPending?"Placing order…":"Place sales order"}</Button>:<div className="grid grid-cols-2 gap-2"><Button variant="lime" size="xl" disabled={sale.isPending||!validCart||!isRetailLocation} onClick={()=>void complete()}><CreditCard/> Complete sale</Button><Button variant="outline" size="xl" disabled={sale.isPending||!validCart||!isRetailLocation} onClick={()=>void complete()}><Banknote/> Cash</Button></div>}
          {sale.error&&<p role="alert" className="text-sm text-destructive">{sale.error.message}</p>}
          {placeOrder.error&&<p role="alert" className="text-sm text-destructive">{placeOrder.error.message}</p>}
        </CardContent>
      </Card>
    </div>
    <SectionCard title="Recent receipts" description="Open a receipt to review the products sold, discount, tax, and total">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {data.receipts.slice(0, 8).map((r) => {
          const receiptLines = Array.isArray(r["lines"]) ? (r["lines"] as Obj[]) : [];
          return (
            <details key={String(r["id"])} className="rounded-lg border p-3">
              <summary className="cursor-pointer rounded-md text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold">#{String(r["receipt_number"])}</span>
                  <Badge variant="secondary">{String(r["source"])}</Badge>
                </div>
                <p className="mt-2 font-display text-lg font-bold">{money(r["total"])}</p>
                <p className="text-xs text-muted-foreground">{shortDate(r["created_at"])} · View receipt details</p>
              </summary>
              <div className="mt-3 space-y-3 border-t pt-3">
                <dl className="space-y-1.5 text-sm">
                  <Line label="Subtotal" value={money(r["subtotal"])} />
                  <Line label="Discount" value={money(-Number(r["discount"] ?? 0))} />
                  <Line label="Tax" value={money(r["tax"])} />
                  <div className="flex justify-between border-t pt-2 font-semibold">
                    <dt>Total</dt>
                    <dd>{money(r["total"])}</dd>
                  </div>
                </dl>
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Items sold</p>
                  {receiptLines.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No line items were recorded.</p>
                  ) : (
                    <ul className="space-y-2">
                      {receiptLines.map((line, index) => (
                        <li key={String(line["sku"] ?? index)} className="flex items-start justify-between gap-3 text-sm">
                          <div className="min-w-0">
                            <p className="font-medium">{String(line["sku"])} · {String(line["name"])}</p>
                            <p className="text-muted-foreground">{Number(line["quantity"] ?? 0)} × {money(line["unit_price"])}</p>
                          </div>
                          <span className="shrink-0 font-medium">
                            {money(Number(line["quantity"] ?? 0) * Number(line["unit_price"] ?? 0))}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </details>
          );
        })}
      </div>
    </SectionCard>
  </>;
}

function Line({label,value}:{label:string;value:string}){return <div className="flex justify-between text-muted-foreground"><span>{label}</span><span className="text-foreground">{value}</span></div>;}

