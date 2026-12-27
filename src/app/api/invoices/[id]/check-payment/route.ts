import { authorizedInvoiceApi } from "@/lib/invoices/api";
import { parseCheckPayment } from "@/lib/invoices/check-payment";
import { requireStripeInvoicing } from "@/lib/stripe/client";
import { applyStripeInvoiceSnapshot } from "@/lib/stripe/reconcile";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request,{params}:{params:Promise<{id:string}>}) {
  const api=await authorizedInvoiceApi(request,"/api/invoices/[id]/check-payment","POST");
  if(api.denied)return api.denied;
  if(request.headers.get("origin") !== new URL(request.url).origin) return api.fail("forbidden","Invalid request origin.",403);
  let input;
  try{input=parseCheckPayment(await request.json());}
  catch(error){return api.fail("invalid_check",error instanceof Error?error.message:"Invalid check payment.",400);}
  const {id}=await params;
  const local=await api.access.db.from("invoices").select("*").eq("id",id).maybeSingle();
  if(local.error||!local.data)return api.fail("not_found","Invoice not found.",404);
  const invoice=local.data;
  if(!invoice.stripe_invoice_id||invoice.status!=="open"||invoice.latest_revision_id||invoice.amount_paid_cents!==0||invoice.amount_remaining_cents!==input.amountCents||invoice.payment_processing_at)
    return api.fail("invoice_conflict","Only an open invoice with the full unpaid balance can be recorded by check. Refresh Stripe first.",409);
  if(invoice.issued_at && input.receivedOn < new Date(invoice.issued_at).toLocaleDateString("sv-SE",{timeZone:"America/Los_Angeles"}))
    return api.fail("invalid_date","Payment date cannot be before the invoice was issued.",400);
  try{
    const stripe=await requireStripeInvoicing();
    const remote=await stripe.invoices.retrieve(invoice.stripe_invoice_id);
    if(remote.status!=="open"||remote.currency!=="usd"||remote.amount_paid!==0||remote.amount_remaining!==input.amountCents)
      return api.fail("invoice_conflict","The Stripe invoice balance or status changed. Refresh Stripe before recording a check.",409);
    // paid_out_of_band records money already collected outside Stripe; it never charges a payment method.
    const paid=await stripe.invoices.pay(remote.id,{paid_out_of_band:true},{idempotencyKey:`invoice:${id}:check-payment`});
    if(paid.status!=="paid"||paid.amount_remaining!==0||paid.amount_paid!==input.amountCents)
      return api.fail("check_uncertain","Stripe did not confirm the full check payment. Refresh Stripe before retrying.",409);
    const recorded=await stripe.invoices.update(remote.id,{metadata:{
      ssws_payment_method:"check",ssws_check_received_on:input.receivedOn,ssws_check_reference:input.reference,
      ssws_check_amount_cents:String(input.amountCents),ssws_check_recorded_by:api.access.user.id,
    }});
    const saved=await applyStripeInvoiceSnapshot(createAdminClient(),recorded);
    if(!saved)return api.fail("check_sync_failed","Payment is recorded in Stripe; refresh Stripe to synchronize Overwatch.",503);
    return api.success(saved);
  }catch {
    return api.fail("check_uncertain","Check payment could not be fully verified. Refresh Stripe before attempting again.",502);
  }
}
