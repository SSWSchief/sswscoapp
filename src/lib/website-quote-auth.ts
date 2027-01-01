import { timingSafeEqual } from "node:crypto";
export function quoteTokenMatches(request:Request, token:string|undefined) {
 if(!token||!/^[a-f0-9]{64}$/.test(token))return false;
 const expected=Buffer.from("Bearer "+token);
 const supplied=Buffer.from(request.headers.get("authorization")??"");
 return supplied.length===expected.length&&timingSafeEqual(supplied,expected);
}
export const privateQuoteReply=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
