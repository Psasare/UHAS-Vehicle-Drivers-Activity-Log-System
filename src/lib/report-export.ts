import fs from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { FleetReportData } from "./reports";

export async function generateExcelReport(report: FleetReportData): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "UHAS Fleet & Driver Activity Tracking System";
  wb.created = new Date();

  const summarySheet = wb.addWorksheet("Summary");
  summarySheet.columns = [
    { header: "Metric", key: "metric", width: 32 },
    { header: "Value", key: "value", width: 24 },
  ];
  summarySheet.addRows([
    { metric: "Period", value: `${report.filters.from} to ${report.filters.to}` },
    { metric: "Role Scope", value: report.filters.scoped_by_role },
    { metric: "Completed Trips", value: report.summary.total_trips },
    { metric: "Official Distance (km)", value: report.summary.total_distance_km },
    { metric: "Approved Fuel Bought (L)", value: report.summary.approved_fuel_litres },
    { metric: "Approved Fuel Cost (GHS)", value: report.summary.approved_fuel_cost },
    { metric: "Average Full-Tank km/L", value: report.summary.avg_km_per_litre ?? "N/A" },
    { metric: "Approved Daily Expenses (GHS)", value: report.summary.approved_daily_expenses_cost },
    { metric: "Approved Workshop Maintenance (GHS)", value: report.summary.approved_workshop_maintenance_cost },
    { metric: "Total Expenses & Maintenance (GHS)", value: report.summary.approved_maintenance_cost },
    { metric: "Open Anomaly Flags", value: report.summary.open_anomalies },
    { metric: "Unread Alerts", value: report.summary.unread_alerts },
  ]);

  const deptSheet = wb.addWorksheet("By Department");
  deptSheet.columns = [
    { header: "Department", key: "department_name", width: 30 },
    { header: "Trips", key: "trips_count", width: 12 },
    { header: "Distance (km)", key: "distance_km", width: 16 },
    { header: "Fuel (L)", key: "fuel_litres", width: 14 },
    { header: "Fuel Cost (GHS)", key: "fuel_cost", width: 18 },
    { header: "Maintenance (GHS)", key: "maintenance_cost", width: 18 },
  ];
  deptSheet.addRows(report.by_department);

  const vehSheet = wb.addWorksheet("By Vehicle");
  vehSheet.columns = [
    { header: "Registration", key: "registration_number", width: 18 },
    { header: "Vehicle", key: "make_model", width: 24 },
    { header: "Trips", key: "trips_count", width: 10 },
    { header: "Distance (km)", key: "distance_km", width: 15 },
    { header: "Fuel (L)", key: "fuel_litres", width: 14 },
    { header: "Fuel Cost (GHS)", key: "fuel_cost", width: 16 },
    { header: "Avg km/L", key: "avg_km_per_litre", width: 12 },
    { header: "Maintenance (GHS)", key: "maintenance_cost", width: 18 },
  ];
  vehSheet.addRows(report.by_vehicle);

  const driverSheet = wb.addWorksheet("By Driver");
  driverSheet.columns = [
    { header: "Driver", key: "driver_name", width: 28 },
    { header: "Trips", key: "trips_count", width: 12 },
    { header: "Distance (km)", key: "distance_km", width: 16 },
    { header: "Approved Fuel Cost (GHS)", key: "fuel_cost", width: 22 },
  ];
  driverSheet.addRows(report.by_driver);

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export async function generatePdfReport(report: FleetReportData): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  let page = pdf.addPage([595.28, 841.89]); // A4
  let y = 795;

  // Embed official UHAS horizontal logo in report header when available
  try {
    const logoPath = path.resolve(process.cwd(), "public", "images", "uhas-logo.png");
    const logoBytes = await fs.readFile(logoPath);
    const logoImg = await pdf.embedPng(logoBytes);
    const logoHeight = 34;
    const logoWidth = (logoImg.width / logoImg.height) * logoHeight;
    page.drawImage(logoImg, { x: 42, y: y - logoHeight + 10, width: logoWidth, height: logoHeight });
    y -= logoHeight + 12;
  } catch {
    // Fallback to text-only header if logo file is unavailable
  }

  const ensureSpace = (needed = 24) => {
    if (y - needed < 50) {
      page = pdf.addPage([595.28, 841.89]);
      y = 795;
    }
  };

  const drawLine = (text: string, options: { size?: number; isBold?: boolean; color?: ReturnType<typeof rgb> } = {}) => {
    const size = options.size ?? 10;
    ensureSpace(size + 8);
    page.drawText(text, {
      x: 42,
      y,
      size,
      font: options.isBold ? bold : font,
      color: options.color ?? rgb(0.06, 0.16, 0.26),
    });
    y -= size + 6;
  };

  drawLine("UHAS Fleet, Fuel & Driver Activity Report", { size: 16, isBold: true, color: rgb(0.04, 0.43, 0.31) });
  drawLine(`Period: ${report.filters.from} to ${report.filters.to}  |  Role Scope: ${report.filters.scoped_by_role}`, {
    size: 9,
    color: rgb(0.3, 0.4, 0.5),
  });
  y -= 8;

  drawLine("Executive Summary", { size: 12, isBold: true });
  drawLine(`Completed Trips: ${report.summary.total_trips}   |   Official Distance: ${report.summary.total_distance_km} km`);
  drawLine(
    `Approved Fuel: ${report.summary.approved_fuel_litres} L   |   Fuel Spend: GHS ${report.summary.approved_fuel_cost.toFixed(2)}   |   Avg km/L: ${report.summary.avg_km_per_litre ?? "N/A"}`
  );
  drawLine(
    `Daily Expenses: GHS ${report.summary.approved_daily_expenses_cost.toFixed(2)}   |   Workshop Maintenance: GHS ${report.summary.approved_workshop_maintenance_cost.toFixed(2)}`
  );
  drawLine(
    `Total Expenses & Maintenance: GHS ${report.summary.approved_maintenance_cost.toFixed(2)}   |   Open Anomalies: ${report.summary.open_anomalies}   |   Unread Alerts: ${report.summary.unread_alerts}`
  );
  y -= 10;

  drawLine("By Department", { size: 12, isBold: true });
  if (report.by_department.length === 0) {
    drawLine("No department data for this range.");
  } else {
    for (const d of report.by_department) {
      drawLine(
        `${d.department_name}: Trips: ${d.trips_count}, Distance: ${d.distance_km} km, Fuel: ${d.fuel_litres} L (GHS ${d.fuel_cost.toFixed(2)}), Maint: GHS ${d.maintenance_cost.toFixed(2)}`,
        { size: 9 }
      );
    }
  }
  y -= 10;

  drawLine("By Vehicle", { size: 12, isBold: true });
  if (report.by_vehicle.length === 0) {
    drawLine("No vehicle data for this range.");
  } else {
    for (const v of report.by_vehicle) {
      drawLine(
        `${v.registration_number} (${v.make_model}): Trips: ${v.trips_count}, Dist: ${v.distance_km} km, Fuel: ${v.fuel_litres} L (GHS ${v.fuel_cost.toFixed(2)}), km/L: ${v.avg_km_per_litre ?? "N/A"}, Maint: GHS ${v.maintenance_cost.toFixed(2)}`,
        { size: 9 }
      );
    }
  }
  y -= 10;

  drawLine("By Driver", { size: 12, isBold: true });
  if (report.by_driver.length === 0) {
    drawLine("No driver data for this range.");
  } else {
    for (const dr of report.by_driver) {
      drawLine(
        `${dr.driver_name}: Trips: ${dr.trips_count}, Dist: ${dr.distance_km} km, Fuel Spend: GHS ${dr.fuel_cost.toFixed(2)}`,
        { size: 9 }
      );
    }
  }

  const bytes = await pdf.save();
  return Buffer.from(bytes);
}
