import { withTransaction } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import { dispatchAlert } from "@/lib/notifications";

export interface DailyAlertsSummary {
  serviceDue: number;
  licenseExpiry: number;
  insuranceExpiry: number;
  roadworthinessExpiry: number;
  unclosedShifts: number;
}

/**
 * Daily scheduled scanner (idempotent via alerts.dedupe_key):
 * - Vehicles due for service within 14 days or <= 500 km
 * - Driver licenses expiring within 30 days
 * - Vehicle insurance & roadworthiness expiring within 30 days
 * - Prior-day shifts left open -> flagged_unclosed + anomaly + alert
 */
export async function runDailyAlerts(
  actor?: { id: string; role: string },
  request?: Request
): Promise<DailyAlertsSummary> {
  const summary: DailyAlertsSummary = {
    serviceDue: 0,
    licenseExpiry: 0,
    insuranceExpiry: 0,
    roadworthinessExpiry: 0,
    unclosedShifts: 0,
  };

  await withTransaction(async (client) => {
    const serviceDueRes = await client.query<{
      id: string;
      registration_number: string;
      assigned_department_id: string | null;
      next_service_due_date: string | null;
      next_service_due_km: string | null;
      current_odometer_km: string;
    }>(
      `SELECT id, registration_number, assigned_department_id,
              next_service_due_date::text, next_service_due_km::text, current_odometer_km::text
       FROM public.vehicles
       WHERE archived_at IS NULL
         AND (
           (next_service_due_date IS NOT NULL AND next_service_due_date <= CURRENT_DATE + 14)
           OR (next_service_due_km IS NOT NULL AND (next_service_due_km - current_odometer_km) <= 500)
         )`
    );

    for (const v of serviceDueRes.rows) {
      const keySuffix = v.next_service_due_date || `km:${v.next_service_due_km}`;
      const res = await dispatchAlert(
        {
          targetRole: "fleet_officer",
          departmentId: v.assigned_department_id,
          alertType: "service_due",
          title: `Service due soon: ${v.registration_number}`,
          message: `Vehicle ${v.registration_number} is due for servicing (date: ${v.next_service_due_date ?? "n/a"}, due km: ${v.next_service_due_km ?? "n/a"}, current: ${v.current_odometer_km} km).`,
          entityType: "vehicle",
          entityId: v.id,
          dueDate: v.next_service_due_date,
          dedupeKey: `service_due:${v.id}:${keySuffix}`,
        },
        client
      );
      if (res.created) summary.serviceDue += 1;
    }

    const licenseRes = await client.query<{
      user_id: string;
      full_name: string;
      department_id: string | null;
      license_number: string;
      license_expiry_date: string;
    }>(
      `SELECT dp.user_id, u.full_name, u.department_id, dp.license_number, dp.license_expiry_date::text
       FROM public.driver_profiles dp
       JOIN public.users u ON u.id = dp.user_id
       WHERE u.archived_at IS NULL
         AND u.is_disabled = FALSE
         AND dp.license_expiry_date <= CURRENT_DATE + 30`
    );

    for (const d of licenseRes.rows) {
      const res = await dispatchAlert(
        {
          targetRole: "fleet_officer",
          departmentId: d.department_id,
          alertType: "license_expiry",
          title: `License expiring: ${d.full_name}`,
          message: `Driver ${d.full_name} (license ${d.license_number}) expires on ${d.license_expiry_date}.`,
          entityType: "driver",
          entityId: d.user_id,
          dueDate: d.license_expiry_date,
          dedupeKey: `license_expiry:${d.user_id}:${d.license_expiry_date}`,
        },
        client
      );
      if (res.created) summary.licenseExpiry += 1;
    }

    const insuranceRes = await client.query<{
      id: string;
      registration_number: string;
      assigned_department_id: string | null;
      insurance_expiry_date: string;
    }>(
      `SELECT id, registration_number, assigned_department_id, insurance_expiry_date::text
       FROM public.vehicles
       WHERE archived_at IS NULL
         AND insurance_expiry_date IS NOT NULL
         AND insurance_expiry_date <= CURRENT_DATE + 30`
    );

    for (const v of insuranceRes.rows) {
      const res = await dispatchAlert(
        {
          targetRole: "fleet_officer",
          departmentId: v.assigned_department_id,
          alertType: "insurance_expiry",
          title: `Insurance expiring: ${v.registration_number}`,
          message: `Insurance for ${v.registration_number} expires on ${v.insurance_expiry_date}.`,
          entityType: "vehicle",
          entityId: v.id,
          dueDate: v.insurance_expiry_date,
          dedupeKey: `insurance_expiry:${v.id}:${v.insurance_expiry_date}`,
        },
        client
      );
      if (res.created) summary.insuranceExpiry += 1;
    }

    const roadworthyRes = await client.query<{
      id: string;
      registration_number: string;
      assigned_department_id: string | null;
      roadworthiness_expiry_date: string;
    }>(
      `SELECT id, registration_number, assigned_department_id, roadworthiness_expiry_date::text
       FROM public.vehicles
       WHERE archived_at IS NULL
         AND roadworthiness_expiry_date IS NOT NULL
         AND roadworthiness_expiry_date <= CURRENT_DATE + 30`
    );

    for (const v of roadworthyRes.rows) {
      const res = await dispatchAlert(
        {
          targetRole: "fleet_officer",
          departmentId: v.assigned_department_id,
          alertType: "roadworthiness_expiry",
          title: `Roadworthiness expiring: ${v.registration_number}`,
          message: `Roadworthiness certificate for ${v.registration_number} expires on ${v.roadworthiness_expiry_date}.`,
          entityType: "vehicle",
          entityId: v.id,
          dueDate: v.roadworthiness_expiry_date,
          dedupeKey: `roadworthiness_expiry:${v.id}:${v.roadworthiness_expiry_date}`,
        },
        client
      );
      if (res.created) summary.roadworthinessExpiry += 1;
    }

    const unclosedRes = await client.query<{
      id: string;
      driver_id: string;
      driver_name: string;
      vehicle_id: string;
      registration_number: string;
      department_id_snapshot: string;
      work_date: string;
    }>(
      `SELECT s.id, s.driver_id, u.full_name AS driver_name, s.vehicle_id,
              v.registration_number, s.department_id_snapshot, s.work_date::text
       FROM public.daily_shifts s
       JOIN public.users u ON u.id = s.driver_id
       JOIN public.vehicles v ON v.id = s.vehicle_id
       WHERE s.status = 'open'
         AND s.archived_at IS NULL
         AND s.work_date < CURRENT_DATE`
    );

    for (const shift of unclosedRes.rows) {
      await client.query(
        `UPDATE public.daily_shifts SET status = 'flagged_unclosed', updated_at = NOW() WHERE id = $1`,
        [shift.id]
      );
      await client.query(
        `INSERT INTO public.anomaly_flags (vehicle_id, driver_id, flag_type, severity, details_json)
         VALUES ($1, $2, 'unclosed_shift', 'medium', $3::jsonb)`,
        [shift.vehicle_id, shift.driver_id, JSON.stringify({ shift_id: shift.id, work_date: shift.work_date })]
      );
      const res = await dispatchAlert(
        {
          targetRole: "fleet_officer",
          departmentId: shift.department_id_snapshot,
          alertType: "unclosed_shift",
          title: `Unclosed shift (${shift.work_date}): ${shift.registration_number}`,
          message: `${shift.driver_name} did not submit a check-out for ${shift.registration_number} on ${shift.work_date}.`,
          entityType: "daily_shift",
          entityId: shift.id,
          dedupeKey: `unclosed_shift:${shift.id}`,
        },
        client
      );
      if (res.created) summary.unclosedShifts += 1;
    }

    await recordAuditLog(
      {
        actorId: actor?.id ?? null,
        actorRole: actor?.role ?? "system",
        action: "JOB_DAILY_ALERTS",
        entityType: "system_job",
        afterData: {
          trigger: actor ? "manual" : "scheduled_cron",
          ...summary,
        },
        request,
      },
      client
    );
  });

  return summary;
}

/**
 * Purges high-frequency raw GPS breadcrumbs older than `retentionMonths` (default 12),
 * preserving summarized trips rows (start/end places, distance, duration) intact.
 */
export async function runRetentionCleanup(
  retentionMonths = 12,
  actor?: { id: string; role: string },
  request?: Request
): Promise<{ retentionMonths: number; deletedBreadcrumbs: number }> {
  const safeMonths = Math.max(1, Math.min(120, Math.trunc(retentionMonths)));

  return withTransaction(async (client) => {
    const delRes = await client.query(
      `DELETE FROM public.trip_breadcrumbs
       WHERE recorded_at < NOW() - make_interval(months => $1)`,
      [safeMonths]
    );
    const deletedBreadcrumbs = delRes.rowCount ?? 0;

    await recordAuditLog(
      {
        actorId: actor?.id ?? null,
        actorRole: actor?.role ?? "system",
        action: "JOB_RETENTION_CLEANUP",
        entityType: "trip_breadcrumbs",
        afterData: {
          trigger: actor ? "manual" : "scheduled_cron",
          retention_months: safeMonths,
          deleted_breadcrumbs: deletedBreadcrumbs,
        },
        request,
      },
      client
    );

    return { retentionMonths: safeMonths, deletedBreadcrumbs };
  });
}
