"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { useOperations } from "@/components/system/OperationsProvider";
import { Select } from "@/components/ui/Field";
import { Card } from "@/components/ui/Card";
import type { WebsiteRequestPayload } from "@/lib/website-intake";

type Item={id:string;payload:WebsiteRequestPayload;status:string;revision:number;created_at:string};
export function WebsiteRequestsPanel(){
  const {jobs,customers}=useOperations();
  const [selected,setSelected]=useState<Record<string,string>>({});
  const [items,setItems]=useState<Item[]>([]);
  const [total,setTotal]=useState(0);
  const [state,setState]=useState<"loading"|"ready"|"error">("loading");
  const [refresh,setRefresh]=useState(0);
  const [busy,setBusy]=useState<string|null>(null);
  const [message,setMessage]=useState("");
  useEffect(()=>{
    const controller=new AbortController();
    let active=true;
    async function load(){
      try{
        const response=await fetch("/api/website-requests",{cache:"no-store",signal:controller.signal});
        if(!response.ok)throw Error();
        const data=await response.json();
        if(active){setItems(data.requests);setTotal(data.total);setState("ready");}
      }catch{if(active)setState("error");}
    }
    void load();
    return()=>{active=false;controller.abort();};
  },[refresh]);
  async function update(item:Item,status:string){
    setBusy(item.id);setMessage("");
    try{
      const response=await fetch("/api/website-requests",{method:"PATCH",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({id:item.id,revision:item.revision,status,...(status==="closed"?{jobId:selected[item.id]}:{})})});
      if(!response.ok)throw Error();
      setMessage(status==="closed"?"Request linked to existing dispatch job. No additional job or invoice was created.":"Request status saved. No job or invoice was created.");
      setRefresh(n=>n+1);
    }catch{setMessage("Unable to save. Refresh before attempting again.");}
    finally{setBusy(null);}
  }
  return <Card><div className="space-y-4 p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="font-semibold text-brand-charcoal">Website service requests</h2>
      <p className="text-sm text-brand-steel">Unverified requests only. Confirm customer identity, job location, availability and pricing before scheduling through the normal dispatch workflow.</p></div>
      <Button type="button" variant="secondary" disabled={!!busy} onClick={()=>{setState("loading");setRefresh(n=>n+1);}}>Refresh requests</Button>
    </div>
    {message&&<p role="status">{message}</p>}
    {state==="loading"?<p>Checking requests…</p>:state==="error"?<p role="alert">Website request queue unavailable. Existing dispatch operations are unchanged.</p>:<>
      <p className="text-sm">{total} open request{total===1?"":"s"}{total>100?" · Showing oldest 100":""}</p>
      {items.length===0?<p>No pending website requests.</p>:items.map(item=><article key={item.id} className="space-y-2 rounded border border-brand-ice p-4">
        <h3 className="font-semibold capitalize">{item.payload.kind} · {item.payload.size||"Existing container"} · {item.payload.date}</h3>
        <p>{item.payload.name}{item.payload.company?" · "+item.payload.company:""}</p>
        <p>{item.payload.address}, {item.payload.city}</p>
        <p className="break-words">{item.payload.phone}{item.payload.email?" · "+item.payload.email:""}</p>
        {item.payload.jobReference&&<p>Unverified job reference: {item.payload.jobReference}</p>}
        {item.payload.details&&<p className="whitespace-pre-wrap break-words">{item.payload.details}</p>}
        <p className="text-xs text-brand-steel">Request: {item.id} · {item.status}</p>
        <label className="block text-sm font-medium">Verified dispatch job (schedule through Jobs first)
          <Select value={selected[item.id]??""} disabled={!!busy} onChange={e=>setSelected(prev=>({...prev,[item.id]:e.target.value}))}>
            <option value="">Select matching job</option>
            {jobs.filter(j=>!j.archivedAt&&!["cancelled","canceled"].includes(j.status)
              && j.serviceType===({delivery:"Delivery",swap:"Swap / Exchange",pickup:"Pick-Up"}[item.payload.kind])
              && (item.payload.kind!=="delivery"||j.dumpsterSize===item.payload.size)
              && (item.payload.kind!=="swap"||!!j.swapRootJobId)).map(j=><option key={j.id} value={j.id}>{j.reference} · {customers.find(c=>c.id===j.customerId)?.name??"Customer"} · {j.address}</option>)}
          </Select>
        </label>
        <div className="flex flex-wrap gap-2">
          {item.status==="pending"&&<Button type="button" variant="secondary" disabled={!!busy} onClick={()=>void update(item,"contacted")}>Contacted</Button>}
          <Button type="button" variant="secondary" disabled={!!busy||!selected[item.id]} onClick={()=>void update(item,"closed")}>Link scheduled job</Button>
          <Button type="button" variant="secondary" disabled={!!busy} onClick={()=>void update(item,"declined")}>Decline</Button>
        </div>
      </article>)}
    </>}
  </div></Card>;
}
