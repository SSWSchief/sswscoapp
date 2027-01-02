/** Typed from the deployed public schema. Regenerate with `supabase gen types`
 * when project-level CLI access is available. */
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type AccessRole = "admin" | "dispatcher" | "driver";
export type UserRole = "dispatcher" | "driver" | "office" | "management";
export type EmployeeStatus = "active" | "inactive";
export type JobStatus =
  "pending" | "en_route" | "arrived" | "complete" | "cancelled";
export type TimeEntryType =
  "clock_in" | "break_start" | "break_end" | "clock_out";

type Table<Row extends Record<string, unknown>> = {
  Row: Row;
  Insert: Partial<Row>;
  Update: Partial<Row>;
  Relationships: [];
};

export interface UserRow extends Record<string, unknown> {
  business_development?: boolean;
  management_clock_enabled?: boolean;
  id: string;
  auth_user_id: string | null;
  employee_id: string;
  full_name: string;
  email: string;
  phone: string;
  role: UserRole;
  access_role: AccessRole;
  permission_overrides: Json;
  status: EmployeeStatus;
  initials: string;
  /** Object key in the private `employee-photos` bucket, or null for none. */
  avatar_path: string | null;
  /** First successful sign-in; null while the account has never been used. */
  activated_at: string | null;
  pto_balance_hours: number | null;
  weekly_hours: number | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}
export interface CustomerRow extends Record<string, unknown> {
  id: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  billing_contact_name: string;
  billing_email: string;
  billing_address_line1: string;
  billing_address_line2: string;
  billing_city: string;
  billing_state: string;
  billing_postal_code: string;
  billing_country: "US";
  stripe_customer_id: string | null;
  customer_group: "Commercial" | "Residential" | "One-off" | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}
export interface VendorRow extends Record<string, unknown> {
  id: string;
  name: string;
  category: string;
  phone: string;
  email: string;
  notes: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}
export interface TruckRow extends Record<string, unknown> {
  id: string;
  number: string;
  type: string;
  status: "in_use" | "down" | "in_shop";
  license_plate: string;
  registration_due_date: string | null;
  mileage: number;
  last_pm_date: string | null;
  last_pm_mileage: number;
  next_pm_date: string | null;
  next_pm_mileage: number;
  make: string;
  model: string;
  vin: string;
  assigned_driver_id: string | null;
  current_job_id: string | null;
  notes: string;
  air_tag_id: string | null;
  gps_source: "manual" | "airtag" | "gps_placeholder" | null;
  last_known_location: string | null;
  last_seen_at: string | null;
  /** Miles per gallon, for fuel costing; null until management sets it. */
  mpg?: number | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}
export interface DumpsterRow extends Record<string, unknown> {
  id: string;
  code: string;
  size: "10 Yard" | "20 Yard" | "30 Yard" | "40 Yard";
  status: "out" | "in_yard" | "in_shop";
  type: string;
  current_customer_id: string | null;
  current_location: string;
  current_job_id: string | null;
  air_tag_id: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}
export interface JobRow extends Record<string, unknown> {
  id: string;
  reference: string;
  customer_id: string;
  address: string;
  phone: string;
  service_type: string;
  dumpster_size: string;
  assigned_driver_id: string | null;
  assigned_truck_id: string | null;
  assigned_dumpster_id: string | null;
  scheduled_for: string;
  expected_pickup_at?: string | null;
  swap_root_job_id?: string | null;
  swap_outgoing_placement_id?: string | null;
  historical_swap_source_job_id?: string | null;
  status: JobStatus;
  notes: string;
  traffic_instructions: string | null;
  sales_rep_id: string | null;
  created_by_id: string | null;
  cancellation_reason: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  archived_at?: string | null;
  archived_by_id?: string | null;
  archive_reason?: string;
}
export interface JobEventRow extends Record<string, unknown> {
  job_id: string;
  event_type: string;
  occurred_at: string | null;
}
export interface JobPhotoRow extends Record<string, unknown> {
  id: string;
  job_id: string;
  storage_path: string | null;
  url: string | null;
  uploaded_by_id: string;
  created_at: string;
}
export interface JobNoteRow extends Record<string, unknown> {
  id: string;
  job_id: string;
  author_id: string;
  body: string;
  created_at: string;
}
export interface JobActivityRow extends Record<string, unknown> {
  id: string;
  job_id: string;
  actor_id: string;
  actor_name: string;
  activity_type: string;
  body: string;
  dispatch_notified: boolean;
  created_at: string;
}
export interface NotificationRow extends Record<string, unknown> {
  id: string;
  recipient_user_id: string;
  source_role: AccessRole;
  category: string;
  title: string;
  body: string;
  related_job_id: string | null;
  requires_acknowledgement: boolean;
  acknowledged_at: string | null;
  /** When this notification was handed to Web Push; null while still pending. */
  pushed_at: string | null;
  created_at: string;
}
export interface TimeEntryRow extends Record<string, unknown> {
  id: string;
  user_id: string;
  entry_type: TimeEntryType;
  occurred_at: string;
  created_at: string;
}
export interface TimeRequestRow extends Record<string, unknown> {
  id: string;
  user_id: string;
  kind: "edit_time" | "pto";
  status: "pending" | "approved" | "denied";
  requested_for: string;
  hours: number;
  reason: string;
  target_entry_id: string | null;
  requested_entry_type: TimeEntryType | null;
  requested_at: string | null;
  reviewed_by_id: string | null;
  reviewed_at: string | null;
  submitted_by_id: string | null;
  created_at: string;
  updated_at: string;
}
export interface AbsenceRow extends Record<string, unknown> {
  id: string;
  user_id: string;
  event_date: string;
  absence_type: "pto" | "sick" | "unavailable";
  status: "pending" | "approved";
  note: string;
  created_at: string;
}
export interface InvoiceRow extends Record<string, unknown> {
  id: string;
  invoice_number: string;
  customer_id: string;
  job_id: string | null;
  amount_cents: number;
  tax_cents: number;
  /** Percentage the invoice was sent with; null before fixed-rate tax. */
  sales_tax_rate?: number | null;
  charge_sales_tax?: boolean;
  status: "draft" | "open" | "paid" | "uncollectible" | "void";
  billing_mode: "per_job" | "statement" | "one_off";
  payment_terms: "due_on_receipt" | "net_15" | "net_30";
  due_date: string | null;
  notes: string;
  po_number: string;
  billing_contact_name: string;
  billing_email: string;
  billing_address_line1: string;
  billing_address_line2: string;
  billing_city: string;
  billing_state: string;
  billing_postal_code: string;
  billing_country: "US";
  stripe_invoice_id: string | null;
  stripe_customer_id_snapshot: string | null;
  hosted_invoice_url: string | null;
  invoice_pdf_url: string | null;
  amount_paid_cents: number;
  amount_remaining_cents: number;
  stripe_sync_state: "not_started" | "processing" | "synced" | "failed";
  stripe_sync_error: string | null;
  payment_processing_at: string | null;
  payment_failed_at: string | null;
  last_stripe_event_created: number | null;
  issued_at: string | null;
  revised_from_id: string | null;
  latest_revision_id: string | null;
  sent_at: string | null;
  paid_at: string | null;
  closed_at: string | null;
  created_by_id: string | null;
  created_at: string;
  updated_at: string;
}
export interface JobConfirmationRow extends Record<string, unknown> {
  id: string;
  job_id: string;
  token_hash: string;
  recipient_email: string;
  scheduled_for: string;
  sent_at: string | null;
  send_error: string | null;
  provider_message_id: string | null;
  response: "confirmed" | "change_requested" | null;
  response_note: string;
  responded_at: string | null;
  superseded_at: string | null;
  requested_by_id: string | null;
  created_at: string;
}
export interface InvoicePaymentRow extends Record<string, unknown> {
  id: string;
  invoice_id: string;
  amount_cents: number;
  received_at: string;
  created_at: string;
}
export interface SalesTaxResultRow extends Record<string, unknown> {
  payment_id: string;
  received_at: string;
  invoice_id: string;
  invoice_number: string;
  customer_name: string;
  billing_mode: string;
  invoice_status: string;
  tax_rate: number | null;
  received_cents: number;
  sale_cents: number;
  tax_cents: number;
  untaxed_cents: number;
}
export interface InvoiceLineItemRow extends Record<string, unknown> {
  id: string;
  invoice_id: string;
  description: string;
  amount_cents: number;
  position: number;
  job_id: string | null;
  category: "service" | "rental" | "tonnage" | "fee" | "surcharge" | "adjustment";
  created_at: string;
  updated_at: string;
}
export interface InvoiceJobRow extends Record<string, unknown> {
  invoice_id: string;
  job_id: string;
  active: boolean;
  created_at: string;
}
export interface InvoiceNumberCounterRow extends Record<string, unknown> {
  prefix: string;
  next_value: number;
  updated_at: string;
}
export interface StripeWebhookEventRow extends Record<string, unknown> {
  event_id: string;
  event_type: string;
  object_id: string;
  livemode: boolean;
  event_created: number;
  status: "pending" | "processing" | "processed" | "ignored";
  attempts: number;
  last_error: string | null;
  received_at: string;
  processing_started_at: string | null;
  processed_at: string | null;
}
export interface MessageChannelRow extends Record<string, unknown> {
  id: string;
  name: string;
  kind: "channel" | "direct" | "announcement";
  label?: string;
  description?: string;
  archived_at?: string | null;
  archived_by_id?: string | null;
  created_by_id: string | null;
  created_at: string;
}
export interface MessageRow extends Record<string, unknown> {
  id: string;
  channel_id: string;
  sender_id: string;
  body: string;
  created_at: string;
}
export interface MessageReadRow extends Record<string, unknown> {
  message_id: string;
  user_id: string;
  read_at: string;
}
export interface PushSubscriptionRow extends Record<string, unknown> {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string;
  created_at: string;
  last_seen_at: string;
}
export interface PretripTemplateRow extends Record<string, unknown> {
  id: string;
  title: string;
  version: number;
  is_published: boolean;
  items: Json;
  created_by_id: string | null;
  created_at: string;
}
export interface PretripSubmissionRow extends Record<string, unknown> {
  id: string;
  template_id: string;
  driver_id: string;
  truck_id: string;
  mileage: number;
  signature: string;
  results: Json;
  has_failures: boolean;
  submitted_at: string;
  // Optional because a deployment can briefly run ahead of its migration, and
  // a select against the older table returns rows without these columns. The
  // mapper defaults them rather than surfacing undefined to the UI.
  safe_to_operate?: boolean | null;
  defects_found?: string;
  repairs_required?: string;
  supervisor_signature?: string;
  supervisor_signed_at?: string | null;
  vin_snapshot?: string;
  route_note?: string;
}
export interface SopDocumentRow extends Record<string, unknown> {
  id: string;
  title: string;
  category: string;
  version: number;
  body: string;
  is_published: boolean;
  required_for_drivers: boolean;
  created_by_id: string | null;
  created_at: string;
}
export interface SopAcknowledgementRow extends Record<string, unknown> {
  sop_id: string;
  user_id: string;
  acknowledged_at: string;
}
export interface CompanySettingsRow extends Record<string, unknown> {
  id: boolean;
  company_name: string;
  address: string;
  phone: string;
  email: string;
  time_zone: string;
  date_format: string;
  message_retention_days: number;
  invoice_prefix: string;
  invoice_terms: string;
  default_payment_terms: "due_on_receipt" | "net_15" | "net_30";
  tax_policy_status: "pending" | "fixed_rate_approved" | "non_taxable_approved" | "follow_up_required";
  tax_policy_approved_at: string | null;
  tax_policy_note: string;
  sales_tax_rate?: number;
  stripe_sales_tax_rate_id?: string | null;
  updated_at: string;
}
export interface PriceListRow extends Record<string, unknown> {
  id: string;
  service_type: string;
  dumpster_size: string;
  price_cents: number;
  notes: string;
  updated_by_id: string | null;
  created_at: string;
  updated_at: string;
}
export interface DisposalTicketRow extends Record<string, unknown> {
  id: string;
  job_id: string;
  ticket_number: string;
  vendor_id: string | null;
  gross_weight_lbs: number | null;
  tare_weight_lbs: number | null;
  net_weight_lbs: number;
  weighed_at: string;
  storage_path: string | null;
  notes: string;
  recorded_by_id: string | null;
  /** The charge printed on the landfill ticket. */
  disposal_fee_cents?: number | null;
  disposal_site_id?: string | null;
  created_at: string;
  updated_at: string;
}
export interface DisposalSiteRow extends Record<string, unknown> {
  id: string;
  vendor_id: string | null;
  name: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  operating_hours: string;
  material_rules: Json;
  truck_restrictions: string;
  estimated_wait_minutes: number;
  notes: string;
  is_active: boolean;
  /** Fallback dump fee when a ticket carries no charge. */
  rate_per_ton_cents?: number | null;
  created_at: string;
  updated_at: string;
}
export type CostSource = "estimated" | "actual";
/** The single row of management's fuel inputs. */
export interface OperatingCostsRow extends Record<string, unknown> {
  id: boolean;
  /** Where every route starts and ends; null means the company address. */
  yard_address: string | null;
  diesel_cents_per_gallon: number | null;
  updated_by_id: string | null;
  created_at: string;
  updated_at: string;
}
export interface CostDefaultRow extends Record<string, unknown> {
  id: string;
  dumpster_size: "10 Yard" | "20 Yard" | "30 Yard" | "40 Yard";
  labor_cents: number | null;
  dump_fee_cents: number | null;
  updated_by_id: string | null;
  created_at: string;
  updated_at: string;
}
/** One per completed job; inputs are copied in at completion. */
export interface JobCostRow extends Record<string, unknown> {
  id: string;
  job_id: string;
  route_miles: number | null;
  mpg: number | null;
  diesel_cents_per_gallon: number | null;
  fuel_override_cents: number | null;
  labor_cents: number | null;
  labor_source: CostSource | null;
  default_dump_fee_cents: number | null;
  dump_fee_override_cents: number | null;
  other_cents: number;
  notes: string;
  updated_by_id: string | null;
  created_at: string;
  updated_at: string;
}
/** A row of `profitability_rows()`; amounts in cents. */
export interface ProfitabilityResultRow extends Record<string, unknown> {
  job_id: string;
  reference: string;
  completed_at: string;
  invoiced_at: string | null;
  customer_id: string;
  customer_name: string;
  dumpster_size: string;
  service_type: string;
  dumpster_code: string | null;
  revenue_cents: number;
  received_cents: number;
  invoiced: boolean;
  dump_fee_cents: number | null;
  dump_source: CostSource | null;
  route_miles: number | null;
  fuel_cents: number | null;
  fuel_source: CostSource | null;
  labor_cents: number | null;
  labor_source: CostSource | null;
  other_cents: number;
}
export interface ContainerPlacementRow extends Record<string, unknown> {
  id: string;
  customer_id: string;
  dumpster_id: string;
  address: string;
  delivered_job_id: string | null;
  retrieved_job_id: string | null;
  delivered_at: string;
  retrieved_at: string | null;
  expected_pickup_at?: string | null;
  pickup_status?: "not_scheduled" | "needed" | "scheduled" | "retrieved";
  pickup_job_id?: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
}
/** Shared shape of the acknowledgement/read-receipt reporting functions. */
export interface AcknowledgementRow extends Record<string, unknown> {
  user_id: string;
  full_name: string;
  acknowledged_at: string | null;
}
export interface ReadReceiptRow extends Record<string, unknown> {
  user_id: string;
  full_name: string;
  read_at: string;
}
export interface ProtectedAdministratorRow extends Record<string, unknown> {
  user_id: string;
  reason: string;
  expires_at: string | null;
  created_at: string;
}
export interface TrainingDatasetRow extends Record<string, unknown> {
  dataset_key: "training-v1";
  status: "active" | "removed";
  record_ids: Json;
  created_by_id: string | null;
  created_at: string;
  removed_by_id: string | null;
  removed_at: string | null;
  updated_at: string;
}
export interface CorrectionRow extends Record<string, unknown> {
  id: string;
  request_id: string;
  original_entry_id: string | null;
  user_id: string;
  replacement_type: TimeEntryType;
  replacement_at: string;
  reason: string;
  approved_by_id: string;
  created_at: string;
  superseded_at: string | null;
  superseded_by_id: string | null;
}
export interface PaidTimeAdjustmentRow extends Record<string, unknown> {
  id: string;
  user_id: string;
  work_date: string;
  paid_minutes: number;
  reason: string;
  entered_by_id: string;
  revises_id: string | null;
  voided_at: string | null;
  voided_by_id: string | null;
  void_reason: string | null;
  created_at: string;
}
export interface PtoBalanceAdjustmentRow extends Record<string, unknown> {
  id: string;
  user_id: string;
  delta_hours: number;
  balance_after_hours: number;
  reason: string;
  adjusted_by_id: string;
  created_at: string;
}
export interface AuditRow extends Record<string, unknown> {
  id: number;
  actor_id: string | null;
  entity_table: string;
  entity_id: string;
  action: string;
  old_values: Json | null;
  new_values: Json | null;
  reason: string | null;
  created_at: string;
}
export interface VehicleInspectionRow extends Record<string, unknown> {
  id: string;
  inspection_type: "pre_trip" | "post_trip";
  template_id: string;
  driver_id: string;
  truck_id: string;
  mileage: number;
  signature: string;
  results: Json;
  has_failures: boolean;
  safe_to_operate: boolean;
  defects_found: string;
  repairs_required: string;
  supervisor_signature: string;
  supervisor_signed_at: string | null;
  submitted_at: string;
  created_at: string;
}
export interface VehicleInspectionPhotoRow extends Record<string, unknown> {
  id: string;
  inspection_id: string;
  storage_path: string;
  url: string | null;
  uploaded_by_id: string;
  created_at: string;
}

export interface WebsiteAvailabilitySettingsRow extends Record<string, unknown> {
  id: boolean;
  requests_paused: boolean;
  allow_20: boolean;
  allow_40: boolean;
  reserve_20: number;
  reserve_40: number;
  daily_capacity: number;
  lead_days: number;
  blocked_dates: string[];
  revision: number;
  updated_at: string;
  updated_by_id: string | null;
}

export interface WebsiteServiceRequestRow extends Record<string, unknown> {
  id: string;
  payload: Json;
  status: string;
  revision: number;
  created_at: string;
  reviewed_at: string | null;
  reviewed_by_id: string | null;
  linked_job_id: string | null;
  linked_job_reference: string | null;
}

interface WebsiteRequestEventRow extends Record<string, unknown> {
  request_id: string;
  revision: number;
  status: string;
  occurred_at: string;
  actor_id: string | null;
  actor_name: string | null;
  linked_job_reference: string | null;
}
export interface Database {
  public: {
    Tables: {
      users: Table<UserRow>;
      customers: Table<CustomerRow>;
      vendors: Table<VendorRow>;
      trucks: Table<TruckRow>;
      dumpsters: Table<DumpsterRow>;
      jobs: Table<JobRow>;
      job_events: Table<JobEventRow>;
      job_photos: Table<JobPhotoRow>;
      job_notes: Table<JobNoteRow>;
      job_activities: Table<JobActivityRow>;
      notifications: Table<NotificationRow>;
      time_entries: Table<TimeEntryRow>;
      time_requests: Table<TimeRequestRow>;
      absence_events: Table<AbsenceRow>;
      time_entry_corrections: Table<CorrectionRow>;
      paid_time_adjustments: Table<PaidTimeAdjustmentRow>;
      pto_balance_adjustments: Table<PtoBalanceAdjustmentRow>;
      audit_log: Table<AuditRow>;
      invoices: Table<InvoiceRow>;
      invoice_line_items: Table<InvoiceLineItemRow>;
      invoice_payments: Table<InvoicePaymentRow>;
      invoice_jobs: Table<InvoiceJobRow>;
      invoice_number_counters: Table<InvoiceNumberCounterRow>;
      stripe_webhook_events: Table<StripeWebhookEventRow>;
      message_channels: Table<MessageChannelRow>;
      message_channel_members: Table<
        Record<string, unknown> & { channel_id: string; user_id: string }
      >;
      messages: Table<MessageRow>;
      message_reads: Table<MessageReadRow>;
      push_subscriptions: Table<PushSubscriptionRow>;
      pretrip_templates: Table<PretripTemplateRow>;
      pretrip_submissions: Table<PretripSubmissionRow>;
      sop_documents: Table<SopDocumentRow>;
      sop_acknowledgements: Table<SopAcknowledgementRow>;
      company_settings: Table<CompanySettingsRow>;
      website_availability_settings: Table<WebsiteAvailabilitySettingsRow>;
      website_service_requests: Table<WebsiteServiceRequestRow>;
      website_quote_requests: Table<{id:string;payload:Json;status:string;revision:number;created_at:string;reviewed_at:string|null;reviewed_by_id:string|null}>;
      website_request_events: Table<WebsiteRequestEventRow>;
      export_audit: Table<Record<string, unknown>>;
      import_runs: Table<Record<string, unknown>>;
      unassigned_job_alerts: Table<
        Record<string, unknown> & { job_id: string; alerted_at: string }
      >;
      api_rate_limits: Table<
        Record<string, unknown> & {
          subject: string;
          bucket: string;
          window_started_at: string;
          attempts: number;
        }
      >;
      protected_administrators: Table<ProtectedAdministratorRow>;
      training_datasets: Table<TrainingDatasetRow>;
      price_list: Table<PriceListRow>;
      disposal_tickets: Table<DisposalTicketRow>;
      disposal_sites: Table<DisposalSiteRow>;
      container_placements: Table<ContainerPlacementRow>;
      vehicle_inspections: Table<VehicleInspectionRow>;
      vehicle_inspection_photos: Table<VehicleInspectionPhotoRow>;
      operating_costs: Table<OperatingCostsRow>;
      cost_defaults: Table<CostDefaultRow>;
      job_costs: Table<JobCostRow>;
      job_confirmations: Table<JobConfirmationRow>;
    };
    Views: Record<string, never>;
    Functions: {
      website_public_availability: { Args: { request_day: string }; Returns: Json };
      website_submit_request: { Args: { request_id: string; request_payload: Json }; Returns: string };
      website_submit_quote: { Args: {request_id:string;request_payload:Json}; Returns:string };
      admin_mfa_verified: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      assert_active_user: {
        Args: { target_user_id: string; required_role?: AccessRole };
        Returns: undefined;
      };
      record_disposal_ticket: {
        Args: {
          target_job_id: string;
          net_lbs: number;
          ticket_no?: string;
          disposal_vendor_id?: string | null;
          gross_lbs?: number | null;
          tare_lbs?: number | null;
          weighed?: string | null;
          ticket_storage_path?: string | null;
          ticket_notes?: string;
          fee_cents?: number | null;
          site_id?: string | null;
        };
        Returns: DisposalTicketRow;
      };
      resolve_customer: {
        Args: { customer_id: string | null; customer_name: string | null };
        Returns: string;
      };
      overwatch_connector_authorize: {
        Args: { code_digest: string; pkce: string; requested_scopes: string };
        Returns: boolean;
      };
      overwatch_connector_revoke: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      overwatch_connector_exchange: {
        Args: { grant_kind: string; presented: string; verifier: string | null; new_access: string; new_refresh: string };
        Returns: string | null;
      };
      overwatch_connector_read: {
        Args: { token_digest: string; dataset: string; term?: string; row_limit?: number; row_offset?: number };
        Returns: Json;
      };
      roll_call_momentum: {
        Args: { access_token: string };
        Returns: Json;
      };
      completed_job_history: {
        Args: { from_at?: string | null; through_at?: string | null };
        Returns: { job_id: string; job: Json; completed_at: string; estimated_date: boolean }[];
      };
      record_historical_swap: {
        Args: { source_job_id: string; replacement_id: string; completed_on: string; correction_reason: string };
        Returns: JobRow;
      };
      create_container_swap: {
        Args: {
          source_job_id: string;
          replacement_id: string;
          schedule_at: string;
          driver_id?: string | null;
          truck_id?: string | null;
          pickup_at?: string | null;
          job_notes?: string;
        };
        Returns: JobRow;
      };
      create_job: {
        Args: {
          customer_id: string;
          job_address: string;
          job_phone: string;
          service: string;
          container_size: string;
          driver_id: string | null;
          truck_id: string | null;
          dumpster_id: string | null;
          schedule_at: string;
          job_notes?: string;
          traffic?: string;
          customer_name?: string | null;
          rep_id?: string | null;
        };
        Returns: JobRow;
      };
      edit_job: {
        Args: {
          target_job_id: string;
          customer_id: string;
          job_address: string;
          job_phone: string;
          service: string;
          container_size: string;
          driver_id: string | null;
          truck_id: string | null;
          dumpster_id: string | null;
          schedule_at: string;
          job_notes?: string;
          traffic?: string;
          customer_name?: string | null;
          rep_id?: string | null;
        };
        Returns: JobRow;
      };
      assign_job: {
        Args: { target_job_id: string; driver_id: string };
        Returns: JobRow;
      };
      cancel_job: {
        Args: { target_job_id: string; cancel_reason: string };
        Returns: JobRow;
      };
      update_assigned_job_status: {
        Args: { target_job_id: string; next_status: JobStatus };
        Returns: undefined;
      };
      complete_job_as_dispatch: {
        Args: { target_job_id: string; override_reason?: string | null };
        Returns: JobRow;
      };
      advance_job_as_dispatch: {
        Args: { target_job_id: string; next_status: JobStatus; advance_reason?: string };
        Returns: JobRow;
      };
      record_pickup: {
        Args: { target_placement_id: string; picked_up_on: string };
        Returns: ContainerPlacementRow;
      };
      correct_completed_job: {
        Args: { target_job_id: string; corrected_dumpster_id: string; correction_reason: string; corrected_pickup_at?: string | null };
        Returns: JobRow;
      };
      archive_cancelled_job: {
        Args: { target_job_id: string; archive_note: string };
        Returns: JobRow;
      };
      set_job_pickup_plan: {
        Args: { target_job_id: string; pickup_at?: string | null };
        Returns: JobRow;
      };
      profitability_rows: {
        Args: { from_date: string; through_date: string };
        Returns: ProfitabilityResultRow[];
      };
      sales_tax_rows: {
        Args: { from_date: string; through_date: string };
        Returns: SalesTaxResultRow[];
      };
      create_team_message_channel: {
        Args: { channel_name: string; channel_label: string; channel_description: string; member_ids: string[] };
        Returns: MessageChannelRow;
      };
      log_assigned_job_dry_run: {
        Args: { target_job_id: string; dry_run_reason: string };
        Returns: JobRow;
      };
      roll_call_time_clock: {
        Args: { roll_call_user: string; punch: TimeEntryType | null; expected_entry: string | null };
        Returns: Json;
      };
      record_time_event: {
        Args: { next_type: TimeEntryType };
        Returns: TimeEntryRow;
      };
      review_time_request: {
        Args: { request_id: string; decision: string };
        Returns: TimeRequestRow;
      };
      manage_time_correction: {
        Args: { target_user_id: string; punch_type: TimeEntryType; punch_at: string; correction_reason: string; original_entry_id?: string | null; replaces_correction_id?: string | null };
        Returns: CorrectionRow;
      };
      save_paid_time_adjustment: {
        Args: { target_user_id: string; target_date: string; minutes: number; adjustment_reason: string; previous_id?: string | null };
        Returns: PaidTimeAdjustmentRow;
      };
      void_paid_time_adjustment: {
        Args: { target_id: string; reversal_reason: string };
        Returns: PaidTimeAdjustmentRow;
      };
      adjust_pto_balance: {
        Args: { target_user_id: string; delta_hours: number; adjustment_reason: string };
        Returns: UserRow;
      };
      audit_admin_action: {
        Args: { target_user_id: string; admin_action: string };
        Returns: undefined;
      };
      permanently_delete_employee: {
        Args: { target_user_id: string; confirmation_email: string };
        Returns: Json;
      };
      has_permission: { Args: { permission_key: string }; Returns: boolean };
      current_app_user_id: {
        Args: Record<PropertyKey, never>;
        Returns: string | null;
      };
      current_access_role: {
        Args: Record<PropertyKey, never>;
        Returns: AccessRole | null;
      };
      is_staff: { Args: Record<PropertyKey, never>; Returns: boolean };
      apply_operations_import: {
        Args: { payload: Json; source_name: string; source_hash: string };
        Returns: Json;
      };
      run_scheduled_maintenance: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      run_scheduled_maintenance_safe: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      release_job_assets: {
        Args: { previous_job: JobRow };
        Returns: undefined;
      };
      reserve_job_assets: {
        Args: { next_job: JobRow; office_override?: boolean };
        Returns: undefined;
      };
      consume_api_rate_limit: {
        Args: {
          rate_bucket: string;
          maximum_attempts: number;
          window_seconds: number;
        };
        Returns: boolean;
      };
      customer_active_job_counts: {
        Args: Record<PropertyKey, never>;
        Returns: Array<{ customer_id: string; active_jobs: number }>;
      };
      list_protected_administrator_ids: {
        Args: Record<PropertyKey, never>;
        Returns: Array<{ user_id: string }>;
      };
      get_training_dataset_status: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      provision_training_dataset: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      remove_training_dataset: {
        Args: { requested_dataset_key: string };
        Returns: Json;
      };
      save_company_settings: {
        Args: {
          company_name: string;
          company_address: string;
          company_phone: string;
          company_email: string;
          company_time_zone: string;
          company_date_format: string;
          retention_days: number;
          invoice_prefix: string;
          invoice_terms?: string;
          default_payment_terms?: "due_on_receipt" | "net_15" | "net_30";
        };
        Returns: CompanySettingsRow;
      };
      create_invoice_draft: {
        Args: { payload: Json };
        Returns: InvoiceRow;
      };
      // Internal helpers of create/update_invoice_draft; not executable by the
      // API roles, listed so the committed contract matches the schema.
      resolve_invoice_customer: {
        Args: { payload: Json };
        Returns: CustomerRow;
      };
      invoice_billing_snapshot: {
        Args: { payload: Json; customer: CustomerRow };
        Returns: Json;
      };
      save_invoice_billing_to_customer: {
        Args: { customer: CustomerRow; billing: Json };
        Returns: undefined;
      };
      next_invoice_number: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      claim_stripe_webhook_event: {
        Args: {
          stripe_event_id: string;
          stripe_event_type: string;
          stripe_object_id: string;
          stripe_livemode: boolean;
          stripe_event_created: number;
        };
        Returns: "claimed" | "processing" | "processed" | "ignored" | "missing";
      };
      update_invoice_draft: {
        Args: { target_invoice_id: string; payload: Json };
        Returns: InvoiceRow;
      };
      delete_invoice_draft: {
        Args: { target_invoice_id: string };
        Returns: string;
      };
      publish_sop_document: {
        Args: {
          sop_title: string;
          sop_category: string;
          sop_body: string;
          required_for_drivers?: boolean;
        };
        Returns: SopDocumentRow;
      };
      publish_pretrip_template: {
        Args: {
          template_title: string;
          item_labels: string[];
          item_sections?: string[];
        };
        Returns: PretripTemplateRow;
      };
      countersign_pretrip_submission: {
        Args: { submission_id: string; supervisor_name: string };
        Returns: PretripSubmissionRow;
      };
      list_message_recipients: {
        Args: Record<PropertyKey, never>;
        Returns: { id: string; full_name: string }[];
      };
      list_message_channels: {
        Args: Record<PropertyKey, never>;
        Returns: {
          id: string;
          name: string;
          kind: "channel" | "direct" | "announcement";
          created_at: string;
        }[];
      };
      create_direct_message_channel: {
        Args: { other_user_id: string };
        Returns: string;
      };
      job_acknowledgement_status: {
        Args: { target_job_id: string };
        Returns: AcknowledgementRow[];
      };
      leave_message_channel: {
        Args: { target_channel_id: string };
        Returns: void;
      };
      message_read_receipts: {
        Args: { target_message_id: string };
        Returns: ReadReceiptRow[];
      };
      sop_acknowledgement_coverage: {
        Args: { target_sop_id: string };
        Returns: AcknowledgementRow[];
      };
      write_audit: {
        Args: {
          audit_action: string;
          audit_reason?: string;
          previous_values?: Json;
          resulting_values?: Json;
          target_id: string;
          target_table: string;
        };
        Returns: undefined;
      };
    };
    Enums: {
      access_role: AccessRole;
      user_role: UserRole;
      employee_status: EmployeeStatus;
      job_status: JobStatus;
      time_entry_type: TimeEntryType;
      invoice_lifecycle_status: InvoiceRow["status"];
      invoice_billing_mode: InvoiceRow["billing_mode"];
      invoice_payment_terms: InvoiceRow["payment_terms"];
      cost_source: CostSource;
    };
    CompositeTypes: Record<string, never>;
  };
}
