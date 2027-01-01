"use client";
import { useEffect,useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
type Quote={id:string;payload:Record<string,string>;status:string;revision:number;created_at:string};
export function WebsiteQuotesPanel(){
 const [quotes,setQuotes]=useState<Quote[]>([]),[total,setTotal]=useState(0),[history,setHistory]=useState(false),[page,setPage]=useState(0),[refresh,setRefresh]=useState(0),[error,setError]=useState(""),[busy,setBusy]=useState(""),[ready,setReady]=useState(false);
 useEffect(()=>{
  const c=new AbortController();
  async function load(){try{
   const res=await fetch("/api/website-quotes?history="+(history?"1":"0")+"&page="+page,{cache:"no-store",signal:c.signal});
   if(!res.ok)throw Error();const v=await res.json();
   if(!c.signal.aborted){setQuotes(v.quotes);setTotal(v.total);setReady(true);setError("");}
  }catch{if(!c.signal.aborted)setError("Quote inbox unavailable. Refresh or check dispatch email.");}}
  void load();const t=window.setInterval(()=>{if(!document.hidden)void load()},15000);
  return()=>{c.abort();window.clearInterval(t)};
 },[history,page,refresh]);
 async function update(q:Quote,status:string){
  setBusy(q.id);try{const r=await fetch("/api/website-quotes",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:q.id,revision:q.revision,status})});if(!r.ok)throw Error();setRefresh(x=>x+1);}catch{setError("Quote status could not be saved. Refresh and retry.");}finally{setBusy("");}
 }
 return <Card><section id="website-quotes" className="space-y-4 p-5">
 <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold text-brand-charcoal">Website quotes {ready&&!history?"("+total+" open)":""}</h2><p className="text-sm text-brand-steel">Incoming quotes are visible in Roll Call as well. No booking, inventory hold or invoice is created.</p></div><Button variant="secondary" onClick={()=>setRefresh(x=>x+1)}>Refresh</Button></div>
 <div className="flex flex-wrap gap-2"><Button variant="secondary" onClick={()=>{setHistory(false);setPage(0)}}>Open quotes</Button><Button variant="secondary" onClick={()=>{setHistory(true);setPage(0)}}>Closed quotes</Button></div>
 {error&&<p role="alert" className="text-red-700">{error}</p>}{!ready&&!error&&<p>Loading quotes…</p>}
 {ready&&!quotes.length&&!error&&<p className="text-sm text-brand-steel">No {history?"closed":"open"} website quotes.</p>}
 {quotes.map(q=><article key={q.id} className="rounded border border-brand-ice p-3 space-y-2">
 <div className="flex flex-wrap justify-between gap-2"><strong>{q.payload.company||q.payload.name}</strong><span className="text-sm font-semibold">{q.status} · {q.payload.formType}</span></div>
 <p className="text-sm">{q.payload.name} · {q.payload.phone}{q.payload.email?" · "+q.payload.email:""}</p>
 <p className="text-sm">{[q.payload.dumpsterSize,q.payload.projectType,q.payload.deliveryDate,q.payload.address].filter(Boolean).join(" · ")}</p>
 {q.payload.details&&<p className="whitespace-pre-wrap break-words text-sm">{q.payload.details}</p>}
 <p className="text-xs text-brand-steel">{new Date(q.created_at).toLocaleString()} · {q.id}</p>
 {q.status!=="closed"&&<div className="flex flex-wrap gap-2">{q.status==="pending"&&<Button variant="secondary" disabled={!!busy} onClick={()=>void update(q,"contacted")}>Mark contacted</Button>}{q.status!=="quoted"&&<Button variant="secondary" disabled={!!busy} onClick={()=>void update(q,"quoted")}>Mark quoted</Button>}<Button variant="secondary" disabled={!!busy} onClick={()=>void update(q,"closed")}>Close quote</Button></div>}
 </article>)}
 <div className="flex gap-2"><Button variant="secondary" disabled={page===0} onClick={()=>setPage(x=>x-1)}>Previous</Button><Button variant="secondary" disabled={(page+1)*50>=total} onClick={()=>setPage(x=>x+1)}>Next</Button></div>
 </section></Card>;
}
