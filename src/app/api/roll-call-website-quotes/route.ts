import { createAdminClient } from "@/lib/supabase/admin";
import { quoteTokenMatches,privateQuoteReply as reply } from "@/lib/website-quote-auth";
export const dynamic="force-dynamic";
export async function GET(request:Request){
 if(!quoteTokenMatches(request,process.env.ROLL_CALL_QUOTES_TOKEN))return reply({error:"Unauthorized"},401);
 const params=new URL(request.url).searchParams;
 const page=params.get("page")??"0",history=params.get("history")==="1",summary=params.get("summary")==="1";
 if(!/^\d{1,5}$/.test(page))return reply({error:"Invalid page"},400);
 try{
  const start=Number(page)*50;
  const db=createAdminClient();
  const base=db.from("website_quote_requests").select(summary?"id":"id,payload,status,created_at,reviewed_at",{count:"exact",head:summary});
  const query=history?base.eq("status","closed"):base.neq("status","closed");
  const {data,count,error}=await (summary?query:query.order("created_at",{ascending:false}).order("id").range(start,start+49));
  return error||count===null?reply({error:"Quote inbox unavailable"},503):summary?reply({total:count}):reply({quotes:data??[],total:count});
 }catch{return reply({error:"Quote inbox unavailable"},503)}
}
