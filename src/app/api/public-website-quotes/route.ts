import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeWebsiteQuote } from "@/lib/website-quotes";
import { quoteTokenMatches,privateQuoteReply as reply } from "@/lib/website-quote-auth";
export const dynamic="force-dynamic";
export async function POST(request:Request){
 if(process.env.WEBSITE_INTAKE_ENABLED!=="true"||!quoteTokenMatches(request,process.env.WEBSITE_INTAKE_TOKEN))return reply({error:"Quote intake unavailable"},503);
 if(!request.headers.get("content-type")?.includes("application/json"))return reply({error:"Invalid quote"},400);
 try{
  if(Number(request.headers.get("content-length")||0)>8192)return reply({error:"Quote too large"},413);
  const body=await request.text();if(Buffer.byteLength(body)>8192)return reply({error:"Quote too large"},413);
  let raw:unknown;try{raw=JSON.parse(body)}catch{return reply({error:"Invalid quote"},400)}
  const q=normalizeWebsiteQuote(raw);if(!q)return reply({error:"Check quote details"},400);
  const {data,error}=await createAdminClient().rpc("website_submit_quote",{request_id:q.id,request_payload:q.payload});
  if(error)return reply({error:"Quote intake unavailable"},503);
  if(data==="accepted"||data==="duplicate")return reply({status:"pending",reference:q.id,created:data==="accepted"},202);
  return reply({error:"Quote could not be accepted"},data==="rate_limited"?429:data==="conflict"?409:data==="invalid"?400:503);
 }catch{return reply({error:"Quote intake unavailable"},503)}
}
