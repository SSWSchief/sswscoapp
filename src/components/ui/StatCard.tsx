import { cn } from "@/lib/utils";
import { Card } from "./Card";
import { Icon, type IconName } from "./Icon";

/** The four KPI tiles on the dispatcher dashboard. */
export function StatCard({
  value,
  label,
  sublabel,
  tone = "default",
}: {
  value: React.ReactNode;
  label: string;
  sublabel?: string;
  tone?: "default" | "blue" | "green" | "amber";
}) {
  const valueTone = {
    default: "text-brand-charcoal",
    blue: "text-brand-blue",
    green: "text-status-complete",
    amber: "text-status-pending",
  }[tone];

  const metricIcons: Record<string, IconName> = {
    "En Route": "truck",
    Arrived: "pin",
    Complete: "check",
    Pending: "clock",
    "Completed Lifetime": "clipboard",
    "Arrived Jobs": "truck",
    "Containers in Yard": "dumpster",
    "Active Rentals": "calendar",
  };
  const metricIcon = metricIcons[label] ?? "dashboard";
  return (
    <Card className="ow-metric p-5">
      <span className="ow-metric-icon"><Icon name={metricIcon} width={26} height={26} /></span>
      <div
        className={cn(
          "font-heading text-4xl font-bold leading-none",
          valueTone,
        )}
      >
        {value}
      </div>
      <div className="mt-2 font-heading text-sm font-semibold uppercase tracking-wide text-brand-charcoal">
        {label}
      </div>
      {sublabel && (
        <div className="text-xs text-brand-steel mt-0.5">{sublabel}</div>
      )}
    </Card>
  );
}
