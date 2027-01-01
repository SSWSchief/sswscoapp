import { pacificDate } from "@/lib/time-clock";
import type {
  AcknowledgementEntry,
  AppNotification,
  CompanySettings,
  ContainerPlacement,
  Customer,
  DisposalTicket,
  Vendor,
  Dumpster,
  InvoiceRecord,
  InvoiceLineItem,
  Job,
  JobActivity,
  JobNote,
  MessageChannel,
  PriceListItem,
  ReadReceiptEntry,
  PretripSubmission,
  PretripTemplate,
  SopDocument,
  TeamMessage,
  TimeEntry,
  TimeEntryCorrection,
  PaidTimeAdjustment,
  TimeRequest,
  Truck,
  User,
} from "@/lib/types";
import type {
  AbsenceRow,
  AcknowledgementRow,
  CompanySettingsRow,
  ContainerPlacementRow,
  CorrectionRow,
  PaidTimeAdjustmentRow,
  DisposalTicketRow,
  PriceListRow,
  ReadReceiptRow,
  CustomerRow,
  VendorRow,
  DumpsterRow,
  InvoiceRow,
  InvoiceLineItemRow,
  JobActivityRow,
  JobEventRow,
  JobNoteRow,
  JobPhotoRow,
  JobRow,
  MessageChannelRow,
  MessageRow,
  NotificationRow,
  PretripSubmissionRow,
  PretripTemplateRow,
  SopDocumentRow,
  TimeEntryRow,
  TimeRequestRow,
  TruckRow,
  UserRow,
} from "./database.types";

export function mapUser(row: UserRow): User {
  return {
    id: row.id,
    employeeId: row.employee_id,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    accessRole: row.access_role,
    permissionOverrides: (row.permission_overrides ??
      {}) as User["permissionOverrides"],
    status: row.status,
    removed: Boolean(row.deleted_at),
    initials: row.initials,
    avatarPath: row.avatar_path ?? null,
    activatedAt: row.activated_at ?? null,
    ptoBalanceHours: row.pto_balance_hours ?? undefined,
    weeklyHours: row.weekly_hours ?? undefined,
  };
}
export function mapCustomer(row: CustomerRow, activeJobs = 0): Customer {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    email: row.email,
    address: row.address,
    billingContactName: row.billing_contact_name ?? row.name,
    billingEmail: row.billing_email ?? row.email,
    billingAddressLine1: row.billing_address_line1 ?? row.address,
    billingAddressLine2: row.billing_address_line2 ?? "",
    billingCity: row.billing_city ?? "",
    billingState: row.billing_state ?? "",
    billingPostalCode: row.billing_postal_code ?? "",
    billingCountry: row.billing_country ?? "US",
    activeJobs,
    group: row.customer_group ?? undefined,
  };
}
export function mapVendor(row: VendorRow): Vendor {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    phone: row.phone,
    email: row.email,
    notes: row.notes,
    isActive: row.is_active,
  };
}
export function mapTruck(row: TruckRow): Truck {
  return {
    id: row.id,
    number: row.number,
    type: row.type,
    status: row.status,
    licensePlate: row.license_plate,
    registrationDueDate: row.registration_due_date ?? "",
    mileage: row.mileage,
    lastPmDate: row.last_pm_date ?? "",
    lastPmMileage: row.last_pm_mileage,
    nextPmDate: row.next_pm_date ?? "",
    nextPmMileage: row.next_pm_mileage,
    make: row.make,
    model: row.model,
    vin: row.vin,
    assignedDriverId: row.assigned_driver_id,
    currentJobId: row.current_job_id,
    notes: row.notes,
    airTagId: row.air_tag_id,
    gpsSource: row.gps_source ?? undefined,
    lastKnownLocation: row.last_known_location ?? undefined,
    lastSeenAt: row.last_seen_at ?? undefined,
  };
}
export function mapDumpster(row: DumpsterRow): Dumpster {
  return {
    id: row.id,
    code: row.code,
    size: row.size,
    status: row.status,
    type: row.type,
    currentCustomerId: row.current_customer_id,
    currentLocation: row.current_location,
    currentJobId: row.current_job_id,
    airTagId: row.air_tag_id,
    notes: row.notes,
  };
}
export function mapJob(
  row: JobRow,
  photos: JobPhotoRow[] = [],
  events: JobEventRow[] = [],
): Job {
  return {
    id: row.id,
    reference: row.reference,
    swapRootJobId: row.swap_root_job_id,
    swapOutgoingPlacementId: row.swap_outgoing_placement_id,
    historicalSwapSourceJobId: row.historical_swap_source_job_id,
    customerId: row.customer_id,
    address: row.address,
    phone: row.phone,
    serviceType: row.service_type as Job["serviceType"],
    dumpsterSize: row.dumpster_size as Job["dumpsterSize"],
    assignedDriverId: row.assigned_driver_id,
    assignedTruckId: row.assigned_truck_id,
    assignedDumpsterId: row.assigned_dumpster_id,
    scheduledFor: row.scheduled_for,
    expectedPickupAt: row.expected_pickup_at,
    status: row.status,
    archivedAt: row.archived_at ?? null,
    archiveReason: row.archive_reason ?? "",
    notes: row.notes,
    trafficInstructions: row.traffic_instructions ?? undefined,
    salesRepId: row.sales_rep_id ?? null,
    photos: photos
      .filter((p) => p.job_id === row.id)
      .map((p) => ({
        id: p.id,
        jobId: p.job_id,
        url: p.url,
        uploadedById: p.uploaded_by_id,
        createdAt: p.created_at,
      })),
    timeline: events
      .filter((e) => e.job_id === row.id)
      .map((e) => ({
        type: e.event_type as Job["timeline"][number]["type"],
        at: e.occurred_at,
      })),
  };
}
export function mapNotification(row: NotificationRow): AppNotification {
  return {
    id: row.id,
    recipientUserId: row.recipient_user_id,
    sourceRole: row.source_role,
    category: row.category as AppNotification["category"],
    title: row.title,
    body: row.body,
    relatedJobId: row.related_job_id,
    createdAt: row.created_at,
    requiresAcknowledgement: row.requires_acknowledgement,
    acknowledgedAt: row.acknowledged_at,
  };
}
export function mapActivity(row: JobActivityRow): JobActivity {
  return {
    id: row.id,
    jobId: row.job_id,
    actorId: row.actor_id,
    actorName: row.actor_name,
    type: row.activity_type as JobActivity["type"],
    body: row.body,
    createdAt: row.created_at,
    dispatchNotified: row.dispatch_notified,
  };
}
export function mapJobNote(row: JobNoteRow, authorName = "Employee"): JobNote {
  return {
    id: row.id,
    jobId: row.job_id,
    authorId: row.author_id,
    authorName,
    body: row.body,
    createdAt: row.created_at,
  };
}
export function mapTimeEntry(row: TimeEntryRow): TimeEntry {
  return {
    id: row.id,
    userId: row.user_id,
    type: row.entry_type,
    at: row.occurred_at,
  };
}
export function mapTimeCorrection(row: CorrectionRow): TimeEntryCorrection {
  return {
    id: row.id,
    requestId: row.request_id,
    originalEntryId: row.original_entry_id,
    userId: row.user_id,
    replacementType: row.replacement_type,
    replacementAt: row.replacement_at,
    supersededAt: row.superseded_at,
  };
}
export function mapPaidTimeAdjustment(row: PaidTimeAdjustmentRow): PaidTimeAdjustment {
  return {
    id: row.id,
    userId: row.user_id,
    workDate: row.work_date,
    paidMinutes: row.paid_minutes,
    reason: row.reason,
    enteredById: row.entered_by_id,
    revisesId: row.revises_id,
    voidedAt: row.voided_at,
    voidReason: row.void_reason,
    createdAt: row.created_at,
  };
}
export function mapTimeRequest(row: TimeRequestRow): TimeRequest {
  return {
    id: row.id,
    userId: row.user_id,
    kind: row.kind,
    status: row.status,
    requestedFor: row.requested_for,
    hours: row.hours,
    reason: row.reason,
    targetEntryId: row.target_entry_id,
    requestedEntryType: row.requested_entry_type,
    requestedAt: row.requested_at,
    submittedById: row.submitted_by_id,
  };
}
export function mapAbsence(row: AbsenceRow) {
  return {
    id: row.id,
    userId: row.user_id,
    date: row.event_date,
    type: row.absence_type,
    status: row.status,
    note: row.note,
  } as const;
}
export const mapInvoice = (
  row: InvoiceRow,
  lineItems: InvoiceRecord["lineItems"] = [],
  jobIds: string[] = row.job_id ? [row.job_id] : [],
): InvoiceRecord => ({
  id: row.id,
  invoiceNumber: row.invoice_number,
  customerId: row.customer_id,
  jobId: row.job_id,
  jobIds,
  lineItems,
  subtotalCents: Number(row.amount_cents),
  taxCents: Number(row.tax_cents ?? 0),
  chargeSalesTax: row.charge_sales_tax ?? false,
  amountCents: Number(row.amount_cents) + Number(row.tax_cents ?? 0),
  status: row.status,
  displayStatus: invoiceDisplayStatus(row),
  billingMode: row.billing_mode ?? "per_job",
  paymentTerms: row.payment_terms ?? "net_30",
  dueDate: row.due_date,
  notes: row.notes,
  poNumber: row.po_number ?? "",
  billingContactName: row.billing_contact_name ?? "",
  billingEmail: row.billing_email ?? "",
  billingAddressLine1: row.billing_address_line1 ?? "",
  billingAddressLine2: row.billing_address_line2 ?? "",
  billingCity: row.billing_city ?? "",
  billingState: row.billing_state ?? "",
  billingPostalCode: row.billing_postal_code ?? "",
  billingCountry: row.billing_country ?? "US",
  stripeInvoiceId: row.stripe_invoice_id ?? null,
  hostedInvoiceUrl: row.hosted_invoice_url ?? null,
  invoicePdfUrl: row.invoice_pdf_url ?? null,
  amountPaidCents: Number(row.amount_paid_cents ?? 0),
  amountRemainingCents: Number(row.amount_remaining_cents ?? 0),
  stripeSyncState: row.stripe_sync_state ?? "not_started",
  stripeSyncError: row.stripe_sync_error ?? null,
  paymentProcessingAt: row.payment_processing_at ?? null,
  paymentFailedAt: row.payment_failed_at ?? null,
  issuedAt: row.issued_at ?? null,
  revisedFromId: row.revised_from_id ?? null,
  latestRevisionId: row.latest_revision_id ?? null,
  sentAt: row.sent_at,
  paidAt: row.paid_at,
  closedAt: row.closed_at,
  createdAt: row.created_at,
});

export const mapInvoiceLineItem = (
  row: InvoiceLineItemRow,
): InvoiceLineItem => ({
  id: row.id,
  invoiceId: row.invoice_id,
  description: row.description,
  amountCents: Number(row.amount_cents),
  position: row.position,
  jobId: row.job_id,
  category: row.category,
});

function invoiceDisplayStatus(row: InvoiceRow): InvoiceRecord["displayStatus"] {
  if (row.status !== "open") return row.status;
  if (row.payment_processing_at) return "processing";
  if (row.payment_failed_at) return "payment_failed";
  if (Number(row.amount_paid_cents) > 0) return "partially_paid";
  // Compare with today's Pacific date: the UTC date rolls over at 4–5 PM in
  // Las Vegas, which showed an invoice as overdue on the evening it was due.
  if (row.due_date && row.due_date < pacificDate(new Date()))
    return "overdue";
  return "open";
}
export const mapDisposalTicket = (row: DisposalTicketRow): DisposalTicket => ({
  id: row.id,
  jobId: row.job_id,
  ticketNumber: row.ticket_number,
  vendorId: row.vendor_id,
  grossWeightLbs: row.gross_weight_lbs === null ? null : Number(row.gross_weight_lbs),
  tareWeightLbs: row.tare_weight_lbs === null ? null : Number(row.tare_weight_lbs),
  netWeightLbs: Number(row.net_weight_lbs),
  weighedAt: row.weighed_at,
  storagePath: row.storage_path,
  notes: row.notes,
  recordedById: row.recorded_by_id,
  disposalFeeCents: row.disposal_fee_cents === null || row.disposal_fee_cents === undefined ? null : Number(row.disposal_fee_cents),
  disposalSiteId: row.disposal_site_id ?? null,
  createdAt: row.created_at,
});
export const mapContainerPlacement = (
  row: ContainerPlacementRow,
): ContainerPlacement => ({
  id: row.id,
  customerId: row.customer_id,
  dumpsterId: row.dumpster_id,
  address: row.address,
  deliveredJobId: row.delivered_job_id,
  retrievedJobId: row.retrieved_job_id,
  deliveredAt: row.delivered_at,
  retrievedAt: row.retrieved_at,
  expectedPickupAt: row.expected_pickup_at,
  pickupStatus: row.pickup_status,
  pickupJobId: row.pickup_job_id,
  notes: row.notes,
});
export const mapPriceListItem = (row: PriceListRow): PriceListItem => ({
  id: row.id,
  serviceType: row.service_type as PriceListItem["serviceType"],
  dumpsterSize: row.dumpster_size as PriceListItem["dumpsterSize"],
  priceCents: Number(row.price_cents),
  notes: row.notes,
  updatedAt: row.updated_at,
});
export const mapAcknowledgement = (
  row: AcknowledgementRow,
): AcknowledgementEntry => ({
  userId: row.user_id,
  fullName: row.full_name,
  acknowledgedAt: row.acknowledged_at,
});
export const mapReadReceipt = (row: ReadReceiptRow): ReadReceiptEntry => ({
  userId: row.user_id,
  fullName: row.full_name,
  readAt: row.read_at,
});
export const mapMessageChannel = (row: MessageChannelRow): MessageChannel => ({
  id: row.id,
  name: row.name,
  kind: row.kind,
  label: row.label ?? "",
  description: row.description ?? "",
  archivedAt: row.archived_at ?? null,
  createdAt: row.created_at,
});
export const mapTeamMessage = (row: MessageRow, read = false): TeamMessage => ({
  id: row.id,
  channelId: row.channel_id,
  senderId: row.sender_id,
  body: row.body,
  createdAt: row.created_at,
  read,
});
export const mapPretripTemplate = (
  row: PretripTemplateRow,
): PretripTemplate => ({
  id: row.id,
  title: row.title,
  version: row.version,
  isPublished: row.is_published,
  items: row.items as unknown as PretripTemplate["items"],
});
export const mapPretripSubmission = (
  row: PretripSubmissionRow,
): PretripSubmission => ({
  id: row.id,
  templateId: row.template_id,
  driverId: row.driver_id,
  truckId: row.truck_id,
  mileage: row.mileage,
  signature: row.signature,
  results: row.results as PretripSubmission["results"],
  hasFailures: row.has_failures,
  submittedAt: row.submitted_at,
  safeToOperate: row.safe_to_operate ?? null,
  defectsFound: row.defects_found ?? "",
  repairsRequired: row.repairs_required ?? "",
  supervisorSignature: row.supervisor_signature ?? "",
  supervisorSignedAt: row.supervisor_signed_at ?? null,
  vinSnapshot: row.vin_snapshot ?? "",
  routeNote: row.route_note ?? "",
});
export const mapSopDocument = (
  row: SopDocumentRow,
  acknowledged = false,
): SopDocument => ({
  id: row.id,
  title: row.title,
  category: row.category,
  version: row.version,
  body: row.body,
  isPublished: row.is_published,
  requiredForDrivers: row.required_for_drivers,
  createdAt: row.created_at,
  acknowledged,
});
export const mapCompanySettings = (
  row: CompanySettingsRow,
): CompanySettings => ({
  companyName: row.company_name,
  address: row.address,
  phone: row.phone,
  email: row.email,
  timeZone: row.time_zone,
  dateFormat: row.date_format,
  messageRetentionDays: row.message_retention_days,
  invoicePrefix: row.invoice_prefix,
  invoiceTerms: row.invoice_terms ?? "",
  defaultPaymentTerms: row.default_payment_terms ?? "net_30",
  taxPolicyStatus: row.tax_policy_status ?? "pending",
  taxPolicyApprovedAt: row.tax_policy_approved_at ?? null,
  taxPolicyNote: row.tax_policy_note ?? "",
  salesTaxRate: Number(row.sales_tax_rate ?? 0),
});
