import { validDate, shiftCalendarDate } from "./website-availability";
export const requestKinds = ["delivery", "swap", "pickup"] as const;
export type WebsiteRequestPayload = {
  kind: typeof requestKinds[number]; name: string; company: string; phone: string;
  email: string; address: string; city: string; date: string; size: string;
  jobReference: string; details: string;
};
export function validRequestId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
export function normalizeWebsiteRequest(input: unknown, today: string): {id:string;payload:WebsiteRequestPayload} | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const v = input as Record<string,unknown>;
  const field = (name:string, max:number, required=false) => {
    if (v[name] === undefined && !required) return "";
    if (typeof v[name] !== "string") return null;
    const value = (v[name] as string).trim();
    if (value.length > max || (required && !value) || /[\u0000-\u001f\u007f]/.test(value)) return null;
    return value;
  };
  const id=v.id; const kind=field("kind",12,true);
  const name=field("name",120,true), company=field("company",120), rawPhone=field("phone",25,true);
  const email=field("email",254), address=field("address",250,true), city=field("city",20,true);
  const date=field("date",10,true), size=field("size",10), jobReference=field("jobReference",80), details=field("details",1200);
  if (!validRequestId(id) || !kind || !requestKinds.includes(kind as WebsiteRequestPayload["kind"]) ||
    [name,company,rawPhone,email,address,city,date,size,jobReference,details].some(x=>x===null) ||
    !["Las Vegas","North Las Vegas","Henderson"].includes(city!) || !validDate(date) || date < today || date > shiftCalendarDate(today,365)) return null;
  if (!/^\+?[0-9 ()-]+$/.test(rawPhone!)) return null;
  const digits=rawPhone!.replace(/\D/g,""); const number=digits.length===11&&digits.startsWith("1")?digits.slice(1):digits;
  if (!/^[0-9]{10}$/.test(number) || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return null;
  if (kind==="delivery" ? !["20 Yard","40 Yard"].includes(size!) : !jobReference) return null;
  if (kind!=="delivery" && size && !["20 Yard","40 Yard"].includes(size)) return null;
  return {id,payload:{kind:kind as WebsiteRequestPayload["kind"],name:name!,company:company!,phone:"+1"+number,email:email!,address:address!,city:city!,date,size:size!,jobReference:kind==="delivery"?"":jobReference!,details:details!}};
}
