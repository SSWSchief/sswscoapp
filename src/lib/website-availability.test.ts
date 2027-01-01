import { describe, expect, it } from "vitest";
import { estimateWebsiteInventory, defaultWebsitePolicy, previewWebsitePolicy, validateWebsitePolicy, validDate } from "./website-availability";

const cans = [
  { id: "a", size: "40 Yard", status: "in_yard" },
  { id: "b", size: "40 Yard", status: "in_yard" },
  { id: "c", size: "40 Yard", status: "in_shop" },
  { id: "d", size: "20 Yard", status: "out" },
  { id: "e", size: "20 Yard", status: "in_yard" },
];
const delivery = (assigned_dumpster_id: string | null) => ({ assigned_dumpster_id, dumpster_size: "40 Yard", service_type: "Delivery" });
describe("website inventory estimate", () => {
  it("does not count shop, out, or open placements as available", () => {
    const rows = estimateWebsiteInventory(cans, [], [{ dumpster_id: "a" }]);
    expect(rows.map(r => r.candidates)).toEqual([1, 1]);
  });
  it("deducts assigned and unassigned commitments", () => {
    const rows = estimateWebsiteInventory(cans, [delivery("a"), delivery(null)], []);
    expect(rows[1]).toMatchObject({ committed: 1, unallocatedDemand: 1, candidates: 0 });
  });
  it("never counts two outstanding deliveries against one can as one commitment", () => {
    expect(estimateWebsiteInventory(cans, [delivery("a"), delivery("a")], [])[1].candidates).toBe(0);
  });
  it("counts linked swap demand and floors at zero", () => {
    const swap = { ...delivery(null), service_type: "Swap / Exchange" };
    expect(estimateWebsiteInventory(cans, [swap, swap, swap], [])[1].candidates).toBe(0);
  });
  it("does not treat an unassigned pickup as new container demand", () => {
    expect(estimateWebsiteInventory(cans, [{ ...delivery(null), service_type: "Pick-Up" }], [])[1].candidates).toBe(2);
  });
});

describe("persistent dispatch controls", () => {
  const inventory = estimateWebsiteInventory(cans, [], []);
  const open = {...defaultWebsitePolicy, requests_paused:false, daily_capacity:3};
  const preview = (patch: Partial<typeof open>, date = "2027-01-02", stops = 0) =>
    previewWebsitePolicy({...open,...patch}, "2027-01-01", date, stops, inventory);
  it("defaults to paused", () => {
    expect(previewWebsitePolicy(defaultWebsitePolicy,"2027-01-01","2027-01-02",0,inventory).inventory.every(i => i.candidates===0)).toBe(true);
  });
  it("blocks dates and same-day requests inside lead time", () => {
    expect(preview({blocked_dates:["2027-01-02"]}).reason).toBe("Date blocked by dispatch");
    expect(preview({},"2027-01-01").reason).toBe("Inside required lead time");
  });
  it("enforces per-size pause and swap reserve", () => {
    expect(preview({allow_20:false,reserve_40:1}).inventory.map(i=>i.candidates)).toEqual([0,1]);
  });
  it("caps candidate offers by the shared daily capacity", () => {
    expect(preview({}, "2027-01-02", 2).inventory.map(i=>i.candidates)).toEqual([1,1]);
    expect(preview({}, "2027-01-02", 3).reason).toBe("Daily capacity reached");
  });
  it("rejects negative, fractional, invalid dates and invalid revisions", () => {
    const body = {...open,revision:0};
    expect(validateWebsitePolicy(body)).not.toBeNull();
    expect(validateWebsitePolicy({...body,reserve_20:-1})).toBeNull();
    expect(validateWebsitePolicy({...body,daily_capacity:1.5})).toBeNull();
    expect(validateWebsitePolicy({...body,blocked_dates:["2027-02-30"]})).toBeNull();
    expect(validateWebsitePolicy({...body,revision:"0"})).toBeNull();
    expect(validDate("2028-02-29")).toBe(true);
    expect(validDate("0000-01-01")).toBe(false);
  });
  it("deduplicates dates and allows reserves larger than the current fleet without offering negative counts", () => {
    expect(validateWebsitePolicy({...open,revision:1,blocked_dates:["2027-01-02","2027-01-02"]})?.policy.blocked_dates).toEqual(["2027-01-02"]);
    expect(preview({reserve_40:999}).inventory[1].candidates).toBe(0);
  });
});
