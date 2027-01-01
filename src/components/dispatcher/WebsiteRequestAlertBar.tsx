"use client";
import * as React from "react";
import Link from "next/link";
import { websiteRequestId, websiteRequestLink } from "@/lib/push/notification-link";
import { Icon } from "@/components/ui/Icon";

export function WebsiteRequestAlertBar({userId,notificationIds,showWhenEmpty}:{userId:string;notificationIds:string[];showWhenEmpty:boolean}){
  const [total,setTotal]=React.useState<number|null>(null);
  const [sound,setSound]=React.useState(false);
  const audio=React.useRef<AudioContext|null>(null);
  const seen=React.useRef(new Set<string>());
  const key=notificationIds.filter(id=>websiteRequestId(id)).sort().join("|");
  React.useEffect(()=>{
    seen.current=new Set(key.split("|").filter(Boolean));
    setSound(false);
    return()=>{void audio.current?.close().catch(()=>{});audio.current=null;};
    // Reset on account changes; sound must be explicitly enabled on each session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[userId]);
  React.useEffect(()=>{
    const ids=key.split("|").filter(Boolean);
    const fresh=ids.some(id=>!seen.current.has(id));
    ids.forEach(id=>seen.current.add(id));
    if(fresh&&sound&&audio.current?.state==="running"){
      try{
      const ctx=audio.current,osc=ctx.createOscillator(),gain=ctx.createGain();
      osc.frequency.value=740;gain.gain.setValueAtTime(0.1,ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001,ctx.currentTime+0.22);
      osc.connect(gain).connect(ctx.destination);osc.start();osc.stop(ctx.currentTime+0.24);
      }catch{/* Browser audio must never interfere with dispatch. */}
    }
  },[key,sound]);
  React.useEffect(()=>{
    let active=true;let flight:AbortController|null=null;
    const update=async()=>{
      if(flight)return;
      const controller=new AbortController();flight=controller;
      try{
        const res=await fetch("/api/website-requests?summary=1",{cache:"no-store",signal:controller.signal});
        if(!res.ok)throw Error();const data=await res.json();
        if(active)setTotal(typeof data.total==="number"?data.total:null);
      }catch{if(active)setTotal(null);}
      finally{flight=null;}
    };
    void update();
    const timer=window.setInterval(()=>{if(!document.hidden)void update();},30000);
    const focus=()=>void update();window.addEventListener("focus",focus);
    return()=>{active=false;flight?.abort();window.clearInterval(timer);window.removeEventListener("focus",focus);};
  },[userId,key]);
  async function toggleSound(){
    if(sound){setSound(false);return;}
    try{
      const ctx=audio.current??new AudioContext();audio.current=ctx;
      await ctx.resume();setSound(ctx.state==="running");
    }catch{setSound(false);}
  }
  if(!showWhenEmpty&&(!total||total<1))return null;
  return <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-brand-ice bg-brand-mist px-4 py-2 text-sm text-brand-charcoal">
    <Link href={websiteRequestLink()} className="inline-flex items-center gap-2 font-semibold text-brand-blue" aria-label={total===null?"Website request count unavailable; open queue":total+" open website requests"}>
      <Icon name="bell" width={16} height={16}/><span aria-live="polite">{total===null?"Website requests (count unavailable)":total+" open website request"+(total===1?"":"s")}</span>
    </Link>
    <button type="button" onClick={()=>void toggleSound()} aria-pressed={sound} className="rounded border border-brand-ice px-2 py-1 text-xs font-medium">{sound?"Sound on":"Enable alert sound"}</button>
  </div>;
}
