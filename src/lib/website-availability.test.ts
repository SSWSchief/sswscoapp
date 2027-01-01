import { describe, expect, it } from "vitest";
import { estimateWebsiteInventory } from "./website-availability";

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
