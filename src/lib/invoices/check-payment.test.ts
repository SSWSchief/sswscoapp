import { describe,it,expect } from "vitest";
import {parseCheckPayment} from "./check-payment";
describe("check payment details",()=>{
  it("accepts a historical received date and check number",()=>expect(parseCheckPayment({receivedOn:"2026-01-13",reference:" 1234 ",amountCents:55125})).toEqual({receivedOn:"2026-01-13",reference:"1234",amountCents:55125}));
  it.each(["2099-01-01","2026-02-30","11/13",""] )("rejects invalid or future dates: %s",receivedOn=>expect(()=>parseCheckPayment({receivedOn,reference:"",amountCents:55125})).toThrow());
  it("rejects zero balances and unexpected reference characters",()=>{
    expect(()=>parseCheckPayment({receivedOn:"2026-01-13",reference:"",amountCents:0})).toThrow();
    expect(()=>parseCheckPayment({receivedOn:"2026-01-13",reference:"1234/567",amountCents:1})).toThrow();
  });
});