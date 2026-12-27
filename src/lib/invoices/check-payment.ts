import { pacificDate } from "@/lib/time-clock";

export type CheckPayment = {receivedOn:string; reference:string; amountCents:number};

export function parseCheckPayment(input: unknown): CheckPayment {
  if (!input || typeof input !== "object") throw new Error("Enter check payment details.");
  const {receivedOn,reference,amountCents} = input as Record<string,unknown>;
  if (typeof receivedOn !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(receivedOn) ||
      !Number.isFinite(Date.parse(receivedOn+"T20:00:00Z")) ||
      new Date(receivedOn+"T20:00:00Z").toISOString().slice(0,10) !== receivedOn ||
      receivedOn > pacificDate(new Date()) || receivedOn < "2000-01-01")
    throw new Error("Enter a valid payment received date, not in the future.");
  if (typeof amountCents !== "number" || !Number.isSafeInteger(amountCents) || amountCents <= 0)
    throw new Error("Enter the full positive invoice balance.");
  if (typeof reference !== "string" || !/^[a-zA-Z0-9 -]{0,40}$/.test(reference))
    throw new Error("Enter a check number only, using letters, numbers, spaces or hyphens.");
  return {receivedOn,reference:reference.trim(),amountCents};
}
