import { createClient } from "@/lib/supabase/server";
import { validRequestId } from "@/lib/website-intake";
import { privateQuoteReply as reply } from "@/lib/website-quote-auth";
export const dynamic="force-dynamic";
async function authorized(){
 const db=await createClient();const {data,error}=await db.auth.getUser();
 if(error||!data.user)return null;
 const permissions=await Promise.all(["jobs","dumpsters"].map(permission_key=>db.rpc("has_permission",{permission_key})));
 return permissions.every(p=>!p.error&&p.data===true)?db:null;
}
export async function GET(request:Request){
 const db=await authorized();if(!db)return reply({error:"Dispatch access required"},403);
 const p=new URL(request.url).searchParams;const history=p.get("history")==="1";const page=p.get("page")??"0";
 if(!/^\d{1,5}$/.test(page))return reply({error:"Invalid page"},400);
 const base=db.from("website_quote_requests").select("*",{count:"exact"});
 const {data,count,error}=await (history?base.eq("status","closed"):base.neq("status","closed")).order("created_at",{ascending:history?false:true}).order("id").range(Number(page)*50,Number(page)*50+49);
 return error||!data||count===null?reply({error:"Quote inbox unavailable"},503):reply({quotes:data,total:count});
}
export async function PATCH(request:Request){
 const db=await authorized();if(!db)return reply({error:"Dispatch access required"},403);
 if(request.headers.get("origin")!==new URL(request.url).origin)return reply({error:"Same origin required"},403);
 let v:Record<string,unknown>;try{v=await request.json()}catch{return reply({error:"Invalid quote"},400)}
 if(!v||!validRequestId(v.id)||typeof v.revision!=="number"||!Number.isInteger(v.revision)||typeof v.status!=="string"||!["contacted","quoted","closed"].includes(v.status))return reply({error:"Invalid quote"},400);
 const {data,error}=await db.from("website_quote_requests").update({status:v.status}).eq("id",v.id).eq("revision",v.revision).select("id,status,revision").maybeSingle();
 return error||!data?reply({error:"Quote changed; refresh before retrying"},409):reply({quote:data});
}
