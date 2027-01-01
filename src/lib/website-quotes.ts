import { validRequestId } from "./website-intake";
export function normalizeWebsiteQuote(raw:unknown) {
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return null;
 const v=raw as Record<string,unknown>;
 if(!validRequestId(v.id))return null;
 const fields={name:120,company:120,phone:25,email:254,address:250,projectType:100,dumpsterSize:20,deliveryDate:10,details:1200,formType:20};
 const result:Record<string,string>={};
 for(const [key,max] of Object.entries(fields)){
  const value=v[key]??"";
  if(typeof value!=="string"||value.trim().length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value))return null;
  result[key]=value.trim();
 }
 const digits=result.phone.replace(/\D/g,"");
 const number=digits.length===11&&digits.startsWith("1")?digits.slice(1):digits;
 if(!result.name||!/^\+?[0-9 ()-]+$/.test(result.phone)||!/^[0-9]{10}$/.test(number)||
 (result.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email))||
 !["general","commercial","residential"].includes(result.formType)||
 !["","20 Yard","40 Yard","Not Sure"].includes(result.dumpsterSize)||
 (result.deliveryDate&&!/^\d{4}-\d{2}-\d{2}$/.test(result.deliveryDate)))return null;
 return {id:v.id,payload:{...result,phone:"+1"+number}};
}
