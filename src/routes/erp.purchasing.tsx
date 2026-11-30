import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Banknote, Building2, Mail, PackageCheck, Plus, Truck } from "lucide-react";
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
function PurchasingPage(){
 const q=useErpModule<{suppliers:Obj[];scorecards:Obj[];purchase_orders:Obj[];products:Obj[];locations:Obj[];reorder:Obj[];supplier_products:Obj[]}>("purchasing");
 const {locationId}=useActiveLocation();const [supplier,setSupplier]=useState("");const [product,setProduct]=useState("");const [qty,setQty]=useState("50");const [payment,setPayment]=useState("");
 const create=useErpAction("erp_create_purchase_order");const receive=useErpAction("erp_receive_purchase_order");const pay=useErpAction("erp_record_supplier_payment");const close=useErpAction("erp_close_purchase_order");
 if(q.isPending)return <LoadingState/>;if(q.error)return <ErrorState error={q.error}/>;const d=q.data!;const location=locationId==="all"?d.locations?.[0]?.id:locationId;
 const approved=d.supplier_products?.filter(x=>x.supplier_id===supplier)??[];const eligible=d.products.filter(p=>approved.some(x=>x.product_id===p.id));const quote=d.supplier_products?.find(x=>x.supplier_id===supplier&&x.product_id===product);const createPO=async()=>{if(!supplier||!product||!location)return;await create.mutateAsync({p_supplier_id:supplier,p_location_id:location,p_lines:[{product_id:product,quantity:Number(qty)}]});};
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
  ].join("\\n");
  const subject=`IER Purchase Order #${order.po_number}`;
  window.location.href=`mailto:${encodeURIComponent(address)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
 };
 return <><PageHeader icon={Truck} title="Purchasing & Suppliers" description="Buy against replenishment needs, receive deliveries, track supplier payments, and compare delivery performance."/>
 <section className="mb-5 rounded-xl border bg-card p-4"><h2 className="mb-3 font-semibold">Create purchase order</h2><div className="grid gap-3 md:grid-cols-[1.5fr_2fr_110px_1.4fr_auto]"><Select value={supplier} onValueChange={v=>{setSupplier(v);setProduct("")}}><SelectTrigger><SelectValue placeholder="Supplier"/></SelectTrigger><SelectContent>{d.suppliers?.map(s=><SelectItem key={s.id} value={s.id}>{s.supplier_code} · {s.name}</SelectItem>)}</SelectContent></Select><Select value={product} onValueChange={setProduct} disabled={!supplier}><SelectTrigger><SelectValue placeholder="Approved item"/></SelectTrigger><SelectContent>{eligible.map(p=><SelectItem key={p.id} value={p.id}>{p.sku} · {p.name}</SelectItem>)}</SelectContent></Select><Input aria-label="Quantity ordered" type="number" min="1" value={qty} onChange={e=>setQty(e.target.value)}/><div className="self-center text-sm text-muted-foreground">{quote?`${money(quote.quoted_cost)} each · ${quote.lead_time_days} day lead time`:"Choose an approved supplier item"}</div><Button variant="lime" disabled={!quote||!location||Number(qty)<1||create.isPending} onClick={()=>void createPO()}><Plus/>Create PO</Button></div>{create.error&&<p className="mt-2 text-sm text-destructive">{create.error.message}</p>}</section>
 <h2 className="mb-3 font-semibold">Purchase orders & receiving</h2><div className="space-y-3">{d.purchase_orders?.map(o=><article key={o.id} className="rounded-xl border bg-card p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><div className="font-semibold">PO #{o.po_number} · {o.supplier_name}</div><div className="mt-1 text-sm text-muted-foreground">To {o.location_name} · Expected {shortDate(o.expected_receipt_date)} · Due {shortDate(o.due_date)} · {o.status}</div></div><div className="text-right"><div className="font-bold">{money(o.total)}</div><div className="text-xs text-muted-foreground">Owed {money(o.amount_owed)}</div></div></div><div className="mt-3 divide-y">{o.lines?.map((line:Obj)=><div key={line.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"><span>{line.sku} · {line.product_name} — {line.quantity_received}/{line.quantity_ordered} received</span>{o.status==="order_sent"&&line.quantity_received<line.quantity_ordered&&<Button size="sm" variant="outline" onClick={()=>void receive.mutateAsync({p_purchase_order_id:o.id,p_lines:[{line_id:line.id,quantity:line.quantity_ordered-line.quantity_received}]})}><PackageCheck/>Receive balance</Button>}</div>)}</div><div className="mt-3 flex flex-wrap gap-2">{o.status==="order_sent"&&<Button size="sm" variant="outline" disabled={!d.suppliers?.find((item)=>String(item.id)===String(o.supplier_id))?.email} onClick={()=>emailPO(o)}><Mail/>Email PO</Button>}{Number(o.amount_owed)>0&&<div className="flex gap-2"><Input className="w-32" type="number" min="0.01" max={o.amount_owed} step="0.01" placeholder="Payment amount" value={payment} onChange={e=>setPayment(e.target.value)}/><Button size="sm" variant="outline" disabled={!Number(payment)||Number(payment)>Number(o.amount_owed)} onClick={()=>void pay.mutateAsync({p_purchase_order_id:o.id,p_amount:Number(payment)})}><Banknote/>Record payment</Button></div>}{o.status==="received"&&<Button size="sm" variant="outline" onClick={()=>void close.mutateAsync({p_purchase_order_id:o.id})}>Close PO</Button>}</div></article>)}</div>{!d.purchase_orders?.length&&<EmptyRows>No purchase orders yet.</EmptyRows>}
 <SupplierEditor suppliers={d.suppliers??[]} products={d.products??[]} mappings={d.supplier_products??[]}/><section className="mt-6 rounded-xl border bg-card p-4"><h2 className="mb-3 flex items-center gap-2 font-semibold"><Building2 className="size-5 text-lime"/>Supplier scorecards</h2><DataTable columns={["Supplier","POs received","Quoted lead","Avg actual lead","On time","Fill rate","Outstanding","Overdue","Rating"]} empty={!d.scorecards?.length}>{d.scorecards?.map((s:Obj)=><DataRow key={s.supplier_id} values={[s.supplier_name,s.completed_po_count,`${s.quoted_lead_time_days} days`,`${s.average_actual_lead_time_days} days`,`${s.on_time_delivery_rate}%`,`${s.average_fill_rate}%`,money(s.amount_owed),money(s.overdue_amount),s.overall_rating]}/>)}</DataTable></section></>;
}
