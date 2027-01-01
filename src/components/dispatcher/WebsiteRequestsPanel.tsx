"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { useOperations } from "@/components/system/OperationsProvider";
import { Select } from "@/components/ui/Field";
import { Card } from "@/components/ui/Card";
import { websiteRequestId } from "@/lib/push/notification-link";
import type { WebsiteRequestPayload } from "@/lib/website-intake";

type Item={id:string;payload:WebsiteRequestPayload;status:string;revision:number;created_at:string;reviewed_at?:string|null;linked_job_reference?:string|null};
type Event={revision:number;status:string;occurred_at:string;actor_name:string|null;linked_job_reference:string|null};
export function WebsiteRequestsPanel(){
  const {jobs,customers,currentUser,notificationsFor}=useOperations();
  const notificationKey=notificationsFor(currentUser?.id??"").filter(n=>websiteRequestId(n.id)).map(n=>n.id).join("|");
  const [history,setHistory]=useState(false);
  const [page,setPage]=useState(0);
  const [detailId,setDetailId]=useState<string|null>(null);
  const [detail,setDetail]=useState<{request:Item;events:Event[]}|null>(null);
  const [detailError,setDetailError]=useState(false);
  useEffect(()=>{
    const handle=()=>{const id=window.location.hash.match(/^#website-request-([0-9a-f-]{36})$/i)?.[1]??null;if(id)setDetailId(id);};
    handle();window.addEventListener("hashchange",handle);return()=>window.removeEventListener("hashchange",handle);
  },[]);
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
    let loading=false;
    async function load(){
      if(loading)return;loading=true;
      try{
        const response=await fetch(history?"/api/website-requests?history=1&page="+page:"/api/website-requests",{cache:"no-store",signal:controller.signal});
        if(!response.ok)throw Error();
        const data=await response.json();
        if(active){setItems(data.requests);setTotal(data.total);setState("ready");}
      }catch{if(active)setState("error");}finally{loading=false;}
    }
    void load();
    const timer=window.setInterval(()=>{if(!document.hidden)void load();},15000);
    const focus=()=>void load();window.addEventListener("focus",focus);
    return()=>{active=false;controller.abort();window.clearInterval(timer);window.removeEventListener("focus",focus);};
  },[refresh,history,page,notificationKey]);
  useEffect(()=>{
    if(!detailId){setDetail(null);return;}
    const controller=new AbortController();
    setDetail(null);setDetailError(false);
    void (async()=>{try{
      const res=await fetch("/api/website-requests?id="+encodeURIComponent(detailId),{cache:"no-store",signal:controller.signal});
      if(!res.ok)throw Error();const data=await res.json();
      if(!controller.signal.aborted){setDetail(data);requestAnimationFrame(()=>document.getElementById("website-request-detail")?.scrollIntoView?.({block:"start",behavior:"smooth"}));}
    }catch{if(!controller.signal.aborted)setDetailError(true);}})();
    return()=>controller.abort();
  },[detailId,refresh,notificationKey]);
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
  const visible=detail?[items.find(item=>item.id===detail.request.id)??detail.request,...items.filter(item=>item.id!==detail.request.id)]:items;
  return <Card><div id="website-requests" className="space-y-4 p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="font-semibold text-brand-charcoal">Website service requests</h2>
      <p className="text-sm text-brand-steel">Unverified requests only. Confirm customer identity, job location, availability and pricing before scheduling through the normal dispatch workflow.</p></div>
      <Button type="button" variant="secondary" disabled={!!busy} onClick={()=>{setState("loading");setRefresh(n=>n+1);}}>Refresh requests</Button>
    </div>
    <div className="flex gap-2">
      <Button type="button" variant="secondary" onClick={()=>{setState("loading");setHistory(false);setPage(0);setRefresh(n=>n+1);}}>Open requests</Button>
      <Button type="button" variant="secondary" onClick={()=>{setState("loading");setHistory(true);setPage(0);setRefresh(n=>n+1);}}>Request history</Button>
    </div>
    {detailId&&<section id="website-request-detail" className="rounded border border-brand-ice p-3 space-y-2">
      <div className="flex justify-between gap-2"><h3 className="font-semibold">Selected request · review history</h3><button type="button" className="text-brand-blue" onClick={()=>{setDetailId(null);setDetail(null);}}>Close</button></div>
      {detailError?<p role="alert">Request not found or history unavailable.</p>:!detail?<p>Loading request…</p>:<>
        <p>{detail.request.payload.kind} · {detail.request.payload.size||"Existing container"} · {detail.request.status}</p>
        <ul className="space-y-1 text-sm">{detail.events.map(event=><li key={event.revision}>{new Date(event.occurred_at).toLocaleString()} · {event.status==="closed"?"Scheduled / linked":event.status} · {event.actor_name??(event.revision===0?"Website":"Previous reviewer")}{event.linked_job_reference?" · "+event.linked_job_reference:""}</li>)}</ul>
        <a href={"#website-request-"+detail.request.id+"-card"} className="text-brand-blue underline text-sm">View request details</a>
      </>}
    </section>}
    {message&&<p role="status">{message}</p>}
    {state==="loading"?<p>Checking requests…</p>:state==="error"?<p role="alert">Website request queue unavailable. Existing dispatch operations are unchanged.</p>:<>
      <p className="text-sm">{total} {history?"closed or declined":"open"} request{total===1?"":"s"}{!history&&total>100?" · Showing oldest 100":""}</p>
      {visible.length===0?<p>{history?"No completed review history.":"No pending website requests."}</p>:visible.map(item=><article id={"website-request-"+item.id+"-card"} key={item.id} className="space-y-2 rounded border border-brand-ice p-4">
        <h3 className="font-semibold capitalize">{item.payload.kind} · {item.payload.size||"Existing container"} · {item.payload.date}</h3>
        <p>{item.payload.name}{item.payload.company?" · "+item.payload.company:""}</p>
        <p>{item.payload.address}, {item.payload.city}</p>
        <p className="break-words">{item.payload.phone}{item.payload.email?" · "+item.payload.email:""}</p>
        {item.payload.jobReference&&<p>Unverified job reference: {item.payload.jobReference}</p>}
        {item.payload.details&&<p className="whitespace-pre-wrap break-words">{item.payload.details}</p>}
        <p className="text-xs text-brand-steel">Request: {item.id} · {item.status}</p>
        <button type="button" className="text-brand-blue underline text-sm" onClick={()=>setDetailId(item.id)}>Review history</button>
        {["pending","contacted"].includes(item.status)&&<><label className="block text-sm font-medium">Verified dispatch job (schedule through Jobs first)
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
        </div></>}
      </article>)}
      {history&&<div className="flex gap-3"><Button type="button" variant="secondary" disabled={page===0} onClick={()=>setPage(p=>p-1)}>Previous</Button><Button type="button" variant="secondary" disabled={(page+1)*25>=total} onClick={()=>setPage(p=>p+1)}>Next</Button></div>}
    </>}
  </div></Card>;
}
