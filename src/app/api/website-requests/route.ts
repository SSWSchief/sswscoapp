import { createClient } from "@/lib/supabase/server";
import { validRequestId } from "@/lib/website-intake";
export const dynamic = "force-dynamic";
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
async function authorize(){
  const db=await createClient();
  const auth=await db.auth.getUser();
  if(auth.error||!auth.data.user)return {db,denied:reply({error:"Unauthorized"},401)};
  const permissions=await Promise.all(["jobs","dumpsters"].map(permission_key=>db.rpc("has_permission",{permission_key})));
  if(permissions.some(p=>p.error||p.data!==true))return {db,denied:reply({error:"Dispatch access required"},403)};
  return {db,denied:null};
}
export async function GET(request:Request){
  const {db,denied}=await authorize(); if(denied)return denied;
  const params=new URL(request.url).searchParams;
  const id=params.get("id");
  if(id!==null){
    if(!validRequestId(id))return reply({error:"Invalid request ID"},400);
    const [item,history]=await Promise.all([
      db.from("website_service_requests").select("*").eq("id",id).maybeSingle(),
      db.from("website_request_events").select("*").eq("request_id",id).order("revision")
    ]);
    if(item.error||history.error)return reply({error:"Request history unavailable"},503);
    if(!item.data)return reply({error:"Request not found"},404);
    return reply({request:item.data,events:history.data??[]});
  }
  if(params.get("summary")==="1"){
    const {count,error}=await db.from("website_service_requests").select("id",{count:"exact",head:true}).in("status",["pending","contacted"]);
    return error||count===null?reply({error:"Request count unavailable"},503):reply({total:count});
  }
  if(params.get("history")==="1"){
    const rawPage=params.get("page")??"0";
    if(!/^\d{1,5}$/.test(rawPage))return reply({error:"Invalid history page"},400);
    const page=Number(rawPage);
    const {data,error,count}=await db.from("website_service_requests").select("*",{count:"exact"}).in("status",["closed","declined"])
      .order("reviewed_at",{ascending:false}).order("id").range(page*25,page*25+24);
    return error||!data||count===null?reply({error:"Request history unavailable"},503):reply({requests:data,total:count});
  }
  const {data,error,count}=await db.from("website_service_requests").select("*",{count:"exact"})
    .in("status",["pending","contacted"]).order("created_at",{ascending:true}).limit(100);
  if(error||!data||count===null)return reply({error:"Request queue unavailable"},503);
  return reply({requests:data,total:count});
}
export async function PATCH(request:Request){
  const {db,denied}=await authorize();if(denied)return denied;
  if(request.headers.get("origin")!==new URL(request.url).origin)return reply({error:"Same-origin request required"},403);
  let input:unknown;try{input=await request.json()}catch{return reply({error:"Invalid request"},400)}
  if(!input||typeof input!=="object")return reply({error:"Invalid request"},400);
  const v=input as Record<string,unknown>;
  if(!validRequestId(v.id)||typeof v.revision!=="number"||!Number.isInteger(v.revision)||v.revision<0||
      typeof v.status!=="string"||!["contacted","closed","declined"].includes(v.status))return reply({error:"Invalid request"},400);
  if(v.status==="closed"&&(typeof v.jobId!=="string"||v.jobId.length<1||v.jobId.length>120))return reply({error:"Choose the matching dispatch job"},400);
  if(v.status!=="closed"&&v.jobId!==undefined)return reply({error:"Only scheduled requests can be linked"},400);
  const {data,error}=await db.from("website_service_requests").update({status:v.status,linked_job_id:v.status==="closed"?v.jobId as string:null})
    .eq("id",v.id).eq("revision",v.revision).select("id,status,revision,linked_job_reference").maybeSingle();
  if(error||!data)return reply({error:"Request changed or cannot be updated. Refresh the queue."},409);
  return reply({request:data});
}
