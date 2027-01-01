import { after } from "next/server";
import { deliverPendingNotifications } from "@/lib/push/deliver";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeWebsiteRequest } from "@/lib/website-intake";
import { validDate, shiftCalendarDate } from "@/lib/website-availability";
import { pacificDate } from "@/lib/time-clock";

export const dynamic = "force-dynamic";
const response = (data:unknown,status=200) => Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
const off = () => response({error:"Website requests are unavailable. Please contact dispatch."},503);
function authorized(request:Request) {
  const token=process.env.WEBSITE_INTAKE_TOKEN;
  if (!token || !/^[a-f0-9]{64}$/.test(token) || process.env.WEBSITE_INTAKE_ENABLED!=="true") return false;
  const supplied=request.headers.get("Authorization") ?? "";
  const expected="Bearer "+token;
  return Buffer.byteLength(supplied)===Buffer.byteLength(expected) && timingSafeEqual(Buffer.from(supplied),Buffer.from(expected));
}
export async function GET(request:Request) {
  if (!authorized(request)) return off();
  const date=new URL(request.url).searchParams.get("date"),today=pacificDate(new Date());
  if (!validDate(date) || date<today || date>shiftCalendarDate(today,365)) return response({error:"Choose a valid date."},400);
  try {
    const {data,error}=await createAdminClient().rpc("website_public_availability",{request_day:date});
    if (error || !data || typeof data!=="object" || Array.isArray(data)) return off();
    const value=data as Record<string,unknown>;
    if (!["delivery20","delivery40","serviceRequests"].every(k=>typeof value[k]==="boolean")) return off();
    return response({delivery20:value.delivery20,delivery40:value.delivery40,serviceRequests:value.serviceRequests});
  } catch {return off();}
}
export async function POST(request:Request) {
  if (!authorized(request)) return off();
  if (!request.headers.get("content-type")?.includes("application/json")) return response({error:"Invalid request."},400);
  try {
    if (Number(request.headers.get("content-length")||0)>8192) return response({error:"Request too large."},413);
    const body=await request.text();
    if (Buffer.byteLength(body)>8192) return response({error:"Request too large."},413);
    let raw:unknown;
    try{raw=JSON.parse(body)}catch{return response({error:"Invalid request."},400)}
    const input=normalizeWebsiteRequest(raw,pacificDate(new Date()));
    if (!input) return response({error:"Check the contact information, service area, date and request details."},400);
    const admin=createAdminClient();
    const {data,error}=await admin.rpc("website_submit_request",{request_id:input.id,request_payload:input.payload});
    if (error) return off();
    switch(data){
      case "accepted":
        // The transaction is committed; push is best-effort and must never undo acceptance.
        // The existing claim mechanism also prevents duplicate pushes on retries.
        after(async()=>{try{await deliverPendingNotifications(admin,input.id);}catch{console.warn("Website request push delivery unavailable");}});
        return response({status:"pending",reference:input.id},202);
      case "unavailable":return response({error:"Online requests are unavailable for this service or date. Please contact dispatch."},409);
      case "conflict":return response({error:"This request identifier has already been used."},409);
      case "rate_limited":return response({error:"Too many requests. Please contact dispatch."},429);
      case "invalid":return response({error:"Invalid request."},400);
      default:return off();
    }
  }catch{return off();}
}
