import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Banknote, Building2, Mail, PackageCheck, Plus, Trash2, Truck } from "lucide-react";
import { DataRow, DataTable, EmptyRows, ErrorState, LoadingState, money, shortDate } from "@/components/erp/data-state";
import { PageHeader } from "@/components/erp/page-parts";
import { SupplierEditor } from "@/components/erp/supplier-editor";
import { useActiveLocation } from "@/components/erp/location-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useErpAction, useErpModule } from "@/lib/erp-api";
import { pageMeta } from "@/lib/seo";
export const Route=createFileRoute("/erp/purchasing")({head:()=>({meta:pageMeta("Purchasing & Suppliers — IER ERP","Create purchase orders, receive materials, pay suppliers, and monitor delivery scorecards.")}),component:PurchasingPage});
type Obj=Record<string,any>;
type DraftLine={productId:string;quantity:string};
function PurchasingPage(){
 const q=useErpModule<{suppliers:Obj[];scorecards:Obj[];purchase_orders:Obj[];products:Obj[];locations:Obj[];reorder:Obj[];supplier_products:Obj[]}>("purchasing");
 const {locationId}=useActiveLocation();const [supplier,setSupplier]=useState("");const [product,setProduct]=useState("");const [qty,setQty]=useState("1");const [lines,setLines]=useState<DraftLine[]>([]);const [payment,setPayment]=useState("");const [receivedQuantities,setReceivedQuantities]=useState<Record<string,string>>({});
 const create=useErpAction("erp_create_purchase_order");const receive=useErpAction("erp_receive_purchase_order");const pay=useErpAction("erp_record_supplier_payment");const close=useErpAction("erp_close_purchase_order");
 if(q.isPending)return <LoadingState/>;if(q.error)return <ErrorState error={q.error}/>;const d=q.data!;const location=locationId==="all"?d.locations?.[0]?.id:locationId;const recentPurchaseOrders=[...(d.purchase_orders??[])].sort((a,b)=>Number(b.po_number??0)-Number(a.po_number??0)||String(b.order_date??"").localeCompare(String(a.order_date??"")));
 const approved=d.supplier_products?.filter(x=>x.supplier_id===supplier)??[];const eligible=d.products.filter(p=>approved.some(x=>x.product_id===p.id));const quote=d.supplier_products?.find(x=>x.supplier_id===supplier&&x.product_id===product);const quoteFor=(productId:string)=>d.supplier_products?.find(x=>x.supplier_id===supplier&&x.product_id===productId);const productFor=(productId:string)=>d.products.find(p=>p.id===productId);const addLine=()=>{const quantity=Number(qty);if(!quote||!Number.isInteger(quantity)||quantity<=0)return;setLines(current=>{const existing=current.find(line=>line.productId===product);return existing?current.map(line=>line.productId===product?{...line,quantity:String(Number(line.quantity)+quantity)}:line):[...current,{productId:product,quantity:String(quantity)}]});setProduct("");setQty("1");};const updateLine=(productId:string,quantity:string)=>setLines(current=>current.map(line=>line.productId===productId?{...line,quantity}:line));const removeLine=(productId:string)=>setLines(current=>current.filter(line=>line.productId!==productId));const allLinesValid=lines.length>0&&lines.every(line=>Number.isInteger(Number(line.quantity))&&Number(line.quantity)>0);const poTotal=lines.reduce((total,line)=>total+Number(line.quantity)*Number(quoteFor(line.productId)?.quoted_cost??0),0);const createPO=async()=>{if(!supplier||!allLinesValid||!location)return;await create.mutateAsync({p_supplier_id:supplier,p_location_id:location,p_lines:lines.map(line=>({product_id:line.productId,quantity:Number(line.quantity)}))});setLines([]);setSupplier("");setProduct("");setQty("1");};
 const receiveLine=async(orderId:string,lineId:string)=>{
  const raw=receivedQuantities[lineId]??"0";const quantity=Number(raw);
  if(!Number.isSafeInteger(quantity)||quantity<=0)return;
  await receive.mutateAsync({p_purchase_order_id:orderId,p_lines:[{line_id:lineId,quantity}]});
  setReceivedQuantities(current=>{const next={...current};delete next[lineId];return next;});
 };
 const emailPO=(order:Obj)=>{
  const supplierInfo=d.suppliers?.find((item)=>String(item.id)===String(order.supplier_id));
  const address=String(supplierInfo?.email??"").trim();
  if(!address)return;
  const lines=(Array.isArray(order.lines)?order.lines:[]) as Obj[];
  const body=[
   `Hello ${String(supplierInfo?.contact_name||supplierInfo?.name||"supplier")},`,
   "",
   `Please see purchase order #${order.po_number} for ${order.location_name}.`,
   `Order date: ${shortDate(order.order_date)}`,
   `Expected receipt: ${shortDate(order.expected_receipt_date)}`,
   "",
   "Items:",
   ...lines.map((line)=>`${line.sku} · ${line.product_name} — ${line.quantity_ordered} × ${money(line.unit_cost)} = ${money(Number(line.quantity_ordered)*Number(line.unit_cost))}`),
   "",
   `Total: ${money(order.total)}`,
   `Payment terms: Net ${order.payment_terms_days}`,
   "",
   "Please confirm receipt of this order."
  ].join("\n");
  const subject=`IER Purchase Order #${order.po_number}`;
  window.location.href=`mailto:${encodeURIComponent(address)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
 };
 return <><PageHeader icon={Truck} title="Purchasing & Suppliers" description="Buy against replenishment needs, receive deliveries, track supplier payments, and compare delivery performance."/>
 <section className="mb-5 rounded-xl border bg-card p-4"><h2 className="mb-1 font-semibold">Create purchase order</h2><p className="mb-3 text-sm text-muted-foreground">Choose one supplier, add multiple approved products, then create them together on one PO.</p><div className="grid gap-3 md:grid-cols-[1.2fr_2fr_100px_auto_auto]"><Select value={supplier} onValueChange={v=>{setSupplier(v);setProduct("")}} disabled={lines.length>0}><SelectTrigger><SelectValue placeholder="Supplier"/></SelectTrigger><SelectContent>{d.suppliers?.map(s=><SelectItem key={s.id} value={s.id}>{s.supplier_code} · {s.name}</SelectItem>)}</SelectContent></Select><Select value={product} onValueChange={setProduct} disabled={!supplier}><SelectTrigger><SelectValue placeholder="Approved item"/></SelectTrigger><SelectContent>{eligible.map(p=><SelectItem key={p.id} value={p.id}>{p.sku} · {p.name}</SelectItem>)}</SelectContent></Select><Input aria-label="Quantity to add" type="number" min="1" step="1" value={qty} onChange={e=>setQty(e.target.value)}/><div className="self-center text-sm text-muted-foreground">{quote?money(quote.quoted_cost)+" each · "+quote.lead_time_days+" day lead time":"Choose an approved supplier item"}</div><Button variant="outline" disabled={!quote||!Number.isInteger(Number(qty))||Number(qty)<1} onClick={addLine}><Plus/>Add item</Button></div>{lines.length>0&&<div className="mt-4 space-y-2"><div className="text-sm font-medium">Items on this purchase order</div>{lines.map(line=>{const item=productFor(line.productId);const itemQuote=quoteFor(line.productId);if(!item||!itemQuote)return null;return <div key={line.productId} className="flex flex-wrap items-center gap-3 rounded-lg border p-3"><div className="min-w-48 flex-1"><div className="font-medium">{item.sku} · {item.name}</div><div className="text-sm text-muted-foreground">{money(itemQuote.quoted_cost)} each</div></div><Input aria-label={"Quantity for "+item.name} className="w-24" type="number" min="1" step="1" value={line.quantity} onChange={e=>updateLine(line.productId,e.target.value)}/><div className="w-24 text-right font-medium">{money(Number(line.quantity)*Number(itemQuote.quoted_cost))}</div><Button size="icon" variant="ghost" aria-label={"Remove "+item.name} onClick={()=>removeLine(line.productId)}><Trash2/></Button></div>})}<div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3"><span className="font-semibold">PO total · {lines.length} {lines.length===1?"item":"items"}</span><span className="font-bold">{money(poTotal)}</span></div></div>}<div className="mt-3 flex flex-wrap gap-2">{lines.length>0&&<Button variant="ghost" disabled={create.isPending} onClick={()=>{setLines([]);setSupplier("");setProduct("");setQty("1")}}>Clear order</Button>}<Button variant="lime" disabled={!supplier||!allLinesValid||!location||create.isPending} onClick={()=>void createPO()}><Plus/>Create PO</Button></div>{create.error&&<p className="mt-2 text-sm text-destructive" role="alert">{create.error.message}</p>}</section>
 <h2 className="mb-1 font-semibold">Purchase orders & receiving</h2><p className="mb-3 text-sm text-muted-foreground">Newest purchase orders appear first. Enter the actual quantity delivered for each item. Partial receipts leave the remainder open; extra units are added at the quoted unit cost.</p><div className="space-y-3">{recentPurchaseOrders.map(o=><article key={o.id} className="rounded-xl border bg-card p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><div className="font-semibold">PO #{o.po_number} · {o.supplier_name}</div><div className="mt-1 text-sm text-muted-foreground">To {o.location_name} · Expected {shortDate(o.expected_receipt_date)} · Due {shortDate(o.due_date)} · {o.status}</div></div><div className="text-right"><div className="font-bold">{money(o.total)}</div><div className="text-xs text-muted-foreground">Owed {money(o.amount_owed)}</div></div></div><details className="mt-3 rounded-lg border bg-muted/20">
  <summary className="cursor-pointer px-3 py-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
   Items ({o.lines?.length??0}) · view ordered and received quantities
  </summary>
  <div className="divide-y border-t px-3">
   {o.lines?.map((line:Obj)=>{const remaining=Math.max(0,Number(line.quantity_ordered)-Number(line.quantity_received));const receiveQty=receivedQuantities[String(line.id)]??String(remaining);return <div key={line.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
    <div className="min-w-48 flex-1">
     <div className="font-medium">{line.sku} · {line.product_name}</div>
     <div className="text-muted-foreground">{line.quantity_ordered} ordered · {line.quantity_received} received · {remaining} remaining</div>
    </div>
    <span className="font-medium">{money(Math.max(Number(line.quantity_ordered),Number(line.quantity_received))*Number(line.unit_cost))}</span>
    {o.status==="order_sent"&&<div className="flex flex-wrap items-end gap-2">
     <div className="space-y-1"><label className="text-xs font-medium text-muted-foreground" htmlFor={`receive-${line.id}`}>Actual quantity delivered</label><Input id={`receive-${line.id}`} aria-label={`Actual quantity received for ${line.product_name}`} className="w-28" type="number" min="0" step="1" inputMode="numeric" value={receiveQty} onChange={event=>setReceivedQuantities(current=>({...current,[String(line.id)]:event.target.value}))}/></div>
     <Button size="sm" variant="outline" disabled={receive.isPending||!Number.isSafeInteger(Number(receiveQty))||Number(receiveQty)<=0} onClick={()=>void receiveLine(String(o.id),String(line.id))}><PackageCheck/>Receive quantity</Button>
    </div>}
   </div>})}
   {!o.lines?.length&&<p className="py-3 text-sm text-muted-foreground">No items were recorded on this purchase order.</p>}
  </div>
 </details><div className="mt-3 flex flex-wrap gap-2">{o.status==="order_sent"&&<Button size="sm" variant="outline" disabled={!d.suppliers?.find((item)=>String(item.id)===String(o.supplier_id))?.email} onClick={()=>emailPO(o)}><Mail/>Email PO</Button>}{Number(o.amount_owed)>0&&<div className="flex gap-2"><Input className="w-32" type="number" min="0.01" max={o.amount_owed} step="0.01" placeholder="Payment amount" value={payment} onChange={e=>setPayment(e.target.value)}/><Button size="sm" variant="outline" disabled={!Number(payment)||Number(payment)>Number(o.amount_owed)} onClick={()=>void pay.mutateAsync({p_purchase_order_id:o.id,p_amount:Number(payment)})}><Banknote/>Record payment</Button></div>}{o.status==="received"&&<Button size="sm" variant="outline" onClick={()=>void close.mutateAsync({p_purchase_order_id:o.id})}>Close PO</Button>}</div></article>)}</div>{!d.purchase_orders?.length&&<EmptyRows>No purchase orders yet.</EmptyRows>}
 <SupplierEditor suppliers={d.suppliers??[]} products={d.products??[]} mappings={d.supplier_products??[]}/><section className="mt-6 rounded-xl border bg-card p-4"><h2 className="mb-3 flex items-center gap-2 font-semibold"><Building2 className="size-5 text-lime"/>Supplier scorecards</h2><DataTable columns={["Supplier","POs received","Quoted lead","Avg actual lead","On time","Fill rate","Outstanding","Overdue","Rating"]} empty={!d.scorecards?.length}>{d.scorecards?.map((s:Obj)=><DataRow key={s.supplier_id} values={[s.supplier_name,s.completed_po_count,`${s.quoted_lead_time_days} days`,`${s.average_actual_lead_time_days} days`,`${s.on_time_delivery_rate}%`,`${s.average_fill_rate}%`,money(s.amount_owed),money(s.overdue_amount),s.overall_rating]}/>)}</DataTable></section></>;
}

