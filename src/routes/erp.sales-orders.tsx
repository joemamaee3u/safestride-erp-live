import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Check, CheckCircle2, ChevronsUpDown, ClipboardList, PackageCheck, Plus, XCircle } from "lucide-react";
import { PageHeader } from "@/components/erp/page-parts";
import { DataRow, DataTable, EmptyRows, ErrorState, LoadingState, money, shortDate } from "@/components/erp/data-state";
import { useActiveLocation } from "@/components/erp/location-context";
import { useErpAction, useErpModule } from "@/lib/erp-api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { pageMeta } from "@/lib/seo";
import { toast } from "sonner";

export const Route = createFileRoute("/erp/sales-orders")({ head: () => ({ meta: pageMeta("Sales Orders — IER ERP", "Reserve stock, manage backorders, and fulfill customer orders.") }), component: SalesOrdersPage });
type Obj = Record<string, any>;
function SalesOrdersPage() {
  const q = useErpModule<{ orders: Obj[]; customers: Obj[]; products: Obj[]; locations: Obj[] }>("sales_orders");
  const { locationId } = useActiveLocation();
  const [product, setProduct] = useState(""); const [productOpen, setProductOpen] = useState(false); const [qty, setQty] = useState("1"); const [customer, setCustomer] = useState("none"); const [lines,setLines]=useState<{product_id:string;quantity:number}[]>([]); const [fulfillingOrderId,setFulfillingOrderId]=useState<string|null>(null);
  const place = useErpAction("erp_place_sales_order"); const fulfill = useErpAction("erp_fulfill_sales_order"); const cancel = useErpAction("erp_cancel_sales_order"); const close = useErpAction("erp_close_sales_order");
  if (q.isPending) return <LoadingState/>; if (q.error) return <ErrorState error={q.error}/>;
  const d=q.data!; const loc=locationId==="all"?d.locations?.[0]?.id:locationId; const selectedProduct=d.products?.find(p=>p.id===product);
  const addLine=()=>{if(!product||Number(qty)<1)return;setLines(old=>{const found=old.find(x=>x.product_id===product);return found?old.map(x=>x.product_id===product?{...x,quantity:x.quantity+Number(qty)}:x):[...old,{product_id:product,quantity:Number(qty)}]});setProduct("");setQty("1");};
  const create=async()=>{if(!lines.length||!loc)return; await place.mutateAsync({p_location_id:loc,p_customer_id:customer==="none"?null:customer,p_channel:"staff",p_lines:lines});setLines([]);};
  const fulfillOrder=async(orderId:string)=>{
    setFulfillingOrderId(orderId);
    try{
      await fulfill.mutateAsync({p_order_id:orderId});
      try{
        const {data}=await supabase.auth.getSession();
        const token=data.session?.access_token;
        if(!token)throw new Error("Staff session expired. Sign in again.");
        const response=await fetch("/api/send-order-thank-you",{
          method:"POST",
          headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},
          body:JSON.stringify({orderId}),
        });
        const result=await response.json().catch(()=>null) as {error?:string}|null;
        if(!response.ok)throw new Error(result?.error??"Coupon email could not be sent.");
        toast.success("Order fulfilled and thank-you coupon emailed");
      }catch(error){
        toast.warning(`Order fulfilled, but the coupon email was not sent: ${error instanceof Error?error.message:"Unknown email error"}`);
      }
    }catch{
      // useErpAction already shows the fulfillment error toast.
    }finally{
      setFulfillingOrderId(null);
    }
  };
  return <><PageHeader icon={ClipboardList} title="Sales Orders" description="Reserve available items, surface backorders with estimated dates, and fulfill when stock is ready."/>
    <section className="rounded-xl border bg-card p-4"><h2 className="mb-3 font-semibold">Create a sales order</h2><div className="grid gap-3 md:grid-cols-[minmax(240px,2fr)_minmax(180px,1.5fr)_100px_auto_auto]">
      <Popover open={productOpen} onOpenChange={setProductOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" role="combobox" aria-expanded={productOpen} aria-label="Choose a sales order product" className="w-full justify-between font-normal">
            {selectedProduct ? `${selectedProduct.sku} · ${selectedProduct.name}` : "Choose item"}
            <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start" side="bottom" sideOffset={6} avoidCollisions={false}>
          <Command>
            <CommandInput autoFocus placeholder="Search name, SKU, or barcode..." />
            <CommandList className="max-h-[min(18rem,50dvh)]">
              <CommandEmpty>No matching products.</CommandEmpty>
              <CommandGroup>
                {(d.products ?? []).map((p) => (
                  <CommandItem key={p.id} value={`${p.sku} ${p.name} ${p.barcode ?? ""}`} onSelect={() => { setProduct(p.id); setProductOpen(false); }}>
                    <Check className={`mr-2 size-4 ${product === p.id ? "opacity-100" : "opacity-0"}`} />
                    <span>{p.sku} · {p.name}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      <Select value={customer} onValueChange={setCustomer}><SelectTrigger><SelectValue placeholder="Customer (optional)"/></SelectTrigger><SelectContent><SelectItem value="none">Walk-in / no profile</SelectItem>{d.customers?.map(c=><SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select>
      <Input aria-label="Quantity" type="number" min="1" value={qty} onChange={e=>setQty(e.target.value)}/><Button variant="outline" onClick={addLine} disabled={!product}><Plus/>Add item</Button><Button variant="lime" onClick={()=>void create()} disabled={!lines.length||place.isPending}><Plus/>Place order</Button></div>{lines.length>0&&<div className="mt-3 space-y-2">{lines.map(line=>{const p=d.products.find(x=>x.id===line.product_id);return <div key={line.product_id} className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2 text-sm"><span>{p?.sku} · {p?.name} × {line.quantity}</span><Button size="sm" variant="ghost" onClick={()=>setLines(lines.filter(x=>x.product_id!==line.product_id))}>Remove</Button></div>})}</div>}{place.error&&<p className="mt-2 text-sm text-destructive">{place.error.message}</p>}</section>
    <DataTable columns={["Order", "Date", "Customer", "Location", "Status", "Items", "Total", "Backordered", "Actions"]} empty={!d.orders?.length}>
      {d.orders?.map((o) => {
        const orderLines = (o.lines ?? []) as Obj[];
        const backordered = orderLines.reduce((sum: number, line: Obj) => sum + Number(line.quantity_backordered ?? 0), 0);
        const eta = orderLines.find((line: Obj) => line.estimated_available_date)?.estimated_available_date;
        return (
          <DataRow
            key={o.id}
            values={[
              <strong>#{o.order_number}</strong>,
              shortDate(o.placed_at),
              o.customer_name ?? "Walk-in",
              o.location_name,
              <span className="capitalize">{o.status?.replaceAll("_", " ")}</span>,
              orderLines.length > 0 ? (
                <details className="max-w-xs">
                  <summary className="cursor-pointer whitespace-nowrap font-medium text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    {orderLines.length} {orderLines.length === 1 ? "item" : "items"}
                  </summary>
                  <ul className="mt-2 min-w-56 space-y-2 rounded-md border bg-card p-2 text-sm shadow-sm">
                    {orderLines.map((line: Obj, index: number) => (
                      <li key={String(line.id ?? line.product_id ?? index)} className="flex justify-between gap-3">
                        <span className="min-w-0">
                          <strong>{String(line.sku ?? "")}</strong> · {String(line.product_name ?? "")}
                        </span>
                        <span className="shrink-0">× {Number(line.quantity ?? 0)}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : "—",
              money(o.total),
              backordered
                ? `${backordered} units${eta ? ` · ETA ${shortDate(eta)}` : ""}`
                : "—",
              o.status === "order_placed" ? (
                <div className="flex gap-2">
                  <Button size="sm" variant="lime" disabled={fulfillingOrderId!==null} onClick={() => void fulfillOrder(String(o.id))}>
                    <PackageCheck /> {fulfillingOrderId===String(o.id)?"Fulfilling…":"Fulfill"}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => void cancel.mutateAsync({ p_order_id: o.id })}>
                    <XCircle /> Cancel
                  </Button>
                </div>
              ) : o.status === "fulfilled" ? (
                <Button size="sm" variant="outline" onClick={() => void close.mutateAsync({ p_order_id: o.id })}>
                  <CheckCircle2 /> Close
                </Button>
              ) : "—",
            ]}
          />
        );
      })}
    </DataTable>
    {!d.orders?.length&&<EmptyRows>No sales orders yet. New orders reserve sellable stock and mark any shortfall as a backorder.</EmptyRows>}
  </>;
}

