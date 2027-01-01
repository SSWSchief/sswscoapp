import { createAdminClient } from "@/lib/supabase/admin";
import { quoteTokenMatches,privateQuoteReply as reply } from "@/lib/website-quote-auth";
export const dynamic="force-dynamic";
export async function GET(request:Request){
 if(!quoteTokenMatches(request,process.env.ROLL_CALL_QUOTES_TOKEN))return reply({error:"Unauthorized"},401);
 const page=new URL(request.url).searchParams.get("page")??"0";
 if(!/^\d{1,5}$/.test(page))return reply({error:"Invalid page"},400);
 try{
  const start=Number(page)*50;
  const {data,count,error}=await createAdminClient().from("website_quote_requests").select("id,payload,status,created_at,reviewed_at",{count:"exact"}).order("created_at",{ascending:false}).order("id").range(start,start+49);
  return error||count===null||!data?reply({error:"Quote inbox unavailable"},503):reply({quotes:data,total:count});
 }catch{return reply({error:"Quote inbox unavailable"},503)}
}
