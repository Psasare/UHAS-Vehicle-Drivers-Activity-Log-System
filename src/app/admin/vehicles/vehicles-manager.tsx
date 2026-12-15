"use client";

import { Fragment, useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, Pencil, X } from "lucide-react";
import { DropdownMenu } from "@/components/ui/dropdown-menu";
import { SelectMenu } from "@/components/ui/select-menu";
import { DatePicker } from "@/components/ui/date-picker";

export interface VehicleItem {
  id: string;
  registration_number: string;
  chassis_number: string;
  vehicle_type: string;
  make: string;
  model: string;
  model_year: number;
  fuel_type: string;
  tank_capacity_litres: string;
  expected_km_per_litre_min: string | null;
  expected_km_per_litre_max: string | null;
  current_odometer_km: string;
  odometer_status: string;
  assigned_driver_id: string | null;
  assigned_driver_name: string | null;
  assigned_department_id: string | null;
  assigned_department_name: string | null;
  next_service_due_date: string | null;
  next_service_due_km: string | null;
}

interface OptionItem {
  id: string;
  full_name?: string;
  name?: string;
}

export function VehiclesManager({
  initialVehicles,
  drivers,
  departments,
  canManage,
}: {
  initialVehicles: VehicleItem[];
  drivers: OptionItem[];
  departments: OptionItem[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [vehicles, setVehicles] = useState(initialVehicles);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [registrationNumber, setRegistrationNumber] = useState("");
  const [chassisNumber, setChassisNumber] = useState("");
  const [vehicleType, setVehicleType] = useState("pickup_truck");
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [modelYear, setModelYear] = useState("");
  const [fuelType, setFuelType] = useState("diesel");
  const [tankCapacity, setTankCapacity] = useState("");
  const [kmMin, setKmMin] = useState("");
  const [kmMax, setKmMax] = useState("");
  const [odometerKm, setOdometerKm] = useState("0");
  const [odometerStatus, setOdometerStatus] = useState("working");
  const [assignedDriverId, setAssignedDriverId] = useState("");
  const [assignedDeptId, setAssignedDeptId] = useState("");
  const [nextServiceDate, setNextServiceDate] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editReg, setEditReg] = useState("");
  const [editMake, setEditMake] = useState("");
  const [editModel, setEditModel] = useState("");
  const [editYear, setEditYear] = useState("");
  const [editFuel, setEditFuel] = useState("diesel");
  const [editTank, setEditTank] = useState("");
  const [editKmMin, setEditKmMin] = useState("");
  const [editKmMax, setEditKmMax] = useState("");
  const [editOdo, setEditOdo] = useState("");
  const [editOdoStatus, setEditOdoStatus] = useState("working");
  const [editDriverId, setEditDriverId] = useState("");
  const [editDeptId, setEditDeptId] = useState("");
  const [editServiceDate, setEditServiceDate] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  async function refreshVehicles() {
    const res = await fetch("/api/v1/vehicles");
    if (res.ok) {
      const data = await res.json();
      setVehicles(data.vehicles);
    }
    router.refresh();
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const res = await fetch("/api/v1/vehicles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          registration_number: registrationNumber,
          chassis_number: chassisNumber,
          vehicle_type: vehicleType,
          make,
          model,
          model_year: Number(modelYear),
          fuel_type: fuelType,
          tank_capacity_litres: Number(tankCapacity),
          expected_km_per_litre_min: kmMin ? Number(kmMin) : null,
          expected_km_per_litre_max: kmMax ? Number(kmMax) : null,
          current_odometer_km: Number(odometerKm),
          odometer_status: odometerStatus,
          assigned_driver_id: assignedDriverId || null,
          assigned_department_id: assignedDeptId || null,
          next_service_due_date: nextServiceDate || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not create vehicle.");
        return;
      }
      setRegistrationNumber("");
      setChassisNumber("");
      setMake("");
      setModel("");
      setNotice("Vehicle registered.");
      await refreshVehicles();
    } finally {
      setSaving(false);
    }
  }

  function startEdit(v: VehicleItem) {
    setError(null);
    setNotice(null);
    setEditingId(v.id);
    setEditReg(v.registration_number);
    setEditMake(v.make);
    setEditModel(v.model);
    setEditYear(String(v.model_year));
    setEditFuel(v.fuel_type);
    setEditTank(v.tank_capacity_litres);
    setEditKmMin(v.expected_km_per_litre_min || "");
    setEditKmMax(v.expected_km_per_litre_max || "");
    setEditOdo(v.current_odometer_km);
    setEditOdoStatus(v.odometer_status);
    setEditDriverId(v.assigned_driver_id || "");
    setEditDeptId(v.assigned_department_id || "");
    setEditServiceDate(v.next_service_due_date || "");
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingId) return;
    setError(null);
    setNotice(null);
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/v1/vehicles/${editingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          registration_number: editReg.trim(),
          make: editMake.trim(),
          model: editModel.trim(),
          model_year: Number(editYear),
          fuel_type: editFuel,
          tank_capacity_litres: Number(editTank),
          expected_km_per_litre_min: editKmMin ? Number(editKmMin) : null,
          expected_km_per_litre_max: editKmMax ? Number(editKmMax) : null,
          current_odometer_km: Number(editOdo),
          odometer_status: editOdoStatus,
          assigned_driver_id: editDriverId || null,
          assigned_department_id: editDeptId || null,
          next_service_due_date: editServiceDate || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not update vehicle.");
        return;
      }
      setEditingId(null);
      setNotice("Vehicle details updated.");
      await refreshVehicles();
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleArchive(id: string, reg: string) {
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/v1/vehicles/${id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || `Could not archive ${reg}.`);
      return;
    }
    if (editingId === id) setEditingId(null);
    await refreshVehicles();
  }

  return (
    <>
      {canManage && (
        <details className="disclosure">
          <summary>
            <span>Register new vehicle</span>
            <span className="badge">Add</span>
          </summary>
          <div className="disclosure-body">
            <form onSubmit={handleCreate}>
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="v-reg">Registration No.</label>
                  <input
                    id="v-reg"
                    required
                    value={registrationNumber}
                    onChange={(e) => setRegistrationNumber(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="v-vin">Chassis / VIN</label>
                  <input
                    id="v-vin"
                    required
                    value={chassisNumber}
                    onChange={(e) => setChassisNumber(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="v-type">Vehicle Type</label>
                  <SelectMenu
                    id="v-type"
                    value={vehicleType}
                    onChange={setVehicleType}
                    options={[
                      { value: "pickup_truck", label: "Pickup Truck" },
                      { value: "suv", label: "SUV" },
                      { value: "saloon_car", label: "Saloon Car" },
                      { value: "bus", label: "Bus" },
                      { value: "van", label: "Van" },
                      { value: "other", label: "Other" },
                    ]}
                  />
                </div>
                <div className="field">
                  <label htmlFor="v-make">Make</label>
                  <input id="v-make" required value={make} onChange={(e) => setMake(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="v-model">Model</label>
                  <input id="v-model" required value={model} onChange={(e) => setModel(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="v-year">Year</label>
                  <input
                    id="v-year"
                    type="number"
                    required
                    min={1980}
                    max={2100}
                    value={modelYear}
                    onChange={(e) => setModelYear(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="v-fuel">Fuel Type</label>
                  <SelectMenu
                    id="v-fuel"
                    value={fuelType}
                    onChange={setFuelType}
                    options={[
                      { value: "diesel", label: "Diesel" },
                      { value: "petrol", label: "Petrol" },
                    ]}
                  />
                </div>
                <div className="field">
                  <label htmlFor="v-tank">Tank Size (L)</label>
                  <input
                    id="v-tank"
                    type="number"
                    step="0.1"
                    required
                    value={tankCapacity}
                    onChange={(e) => setTankCapacity(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="v-km-min">Expected km/L Min</label>
                  <input id="v-km-min" type="number" step="0.1" value={kmMin} onChange={(e) => setKmMin(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="v-km-max">Expected km/L Max</label>
                  <input id="v-km-max" type="number" step="0.1" value={kmMax} onChange={(e) => setKmMax(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="v-odo">Current Odometer (km)</label>
                  <input
                    id="v-odo"
                    type="number"
                    step="0.1"
                    required
                    value={odometerKm}
                    onChange={(e) => setOdometerKm(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="v-odo-status">Odometer Status</label>
                  <SelectMenu
                    id="v-odo-status"
                    value={odometerStatus}
                    onChange={setOdometerStatus}
                    options={[
                      { value: "working", label: "Working" },
                      { value: "faulty", label: "Faulty" },
                    ]}
                  />
                </div>
                <div className="field">
                  <label htmlFor="v-driver">Assigned Driver</label>
                  <SelectMenu
                    id="v-driver"
                    value={assignedDriverId}
                    onChange={setAssignedDriverId}
                    options={[
                      { value: "", label: "Unassigned" },
                      ...drivers.map((d) => ({ value: d.id, label: d.full_name || "" })),
                    ]}
                  />
                </div>
                <div className="field">
                  <label htmlFor="v-dept">Assigned Department</label>
                  <SelectMenu
                    id="v-dept"
                    value={assignedDeptId}
                    onChange={setAssignedDeptId}
                    options={[
                      { value: "", label: "Unassigned" },
                      ...departments.map((d) => ({ value: d.id, label: d.name || "" })),
                    ]}
                  />
                </div>
                <div className="field">
                  <label htmlFor="v-service">Next Service Date</label>
                  <DatePicker
                    id="v-service"
                    value={nextServiceDate}
                    onChange={setNextServiceDate}
                    placeholder="Select service date"
                  />
                </div>
              </div>

              {error && <p className="error">{error}</p>}
              <button className="btn" type="submit" disabled={saving}>
                {saving ? "Saving..." : "Save vehicle"}
              </button>
            </form>
          </div>
        </details>
      )}

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Fleet Vehicles ({vehicles.length})</h2>
        {error && <p className="error">{error}</p>}
        {notice && <p style={{ color: "var(--uhas-emerald-600)", fontWeight: 600 }}>{notice}</p>}
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Reg. No.</th>
                <th>Vehicle</th>
                <th>Fuel / Tank</th>
                <th>Odometer</th>
                <th>Assigned To</th>
                <th>Next Service</th>
                {canManage && <th>Action</th>}
              </tr>
            </thead>
            <tbody>
              {vehicles.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 7 : 6} className="muted">
                    No vehicles registered yet.
                  </td>
                </tr>
              ) : (
                vehicles.map((v) => (
                  <Fragment key={v.id}>
                    <tr>
                      <td>
                        <strong>{v.registration_number}</strong>
                        <div className="muted" style={{ fontSize: "0.78rem" }}>
                          {v.chassis_number}
                        </div>
                      </td>
                      <td>
                        {v.make} {v.model} ({v.model_year})
                        <div className="muted" style={{ fontSize: "0.78rem" }}>
                          {v.vehicle_type.replaceAll("_", " ")}
                        </div>
                      </td>
                      <td>
                        {v.fuel_type} &middot; {v.tank_capacity_litres} L
                        {v.expected_km_per_litre_min && (
                          <div className="muted" style={{ fontSize: "0.78rem" }}>
                            {v.expected_km_per_litre_min}-{v.expected_km_per_litre_max ?? "?"} km/L
                          </div>
                        )}
                      </td>
                      <td>
                        {v.current_odometer_km} km{" "}
                        <span className={v.odometer_status === "faulty" ? "badge badge-warn" : "badge"}>
                          {v.odometer_status}
                        </span>
                      </td>
                      <td>
                        {v.assigned_driver_name || <span className="muted">No driver</span>}
                        <div className="muted" style={{ fontSize: "0.78rem" }}>
                          {v.assigned_department_name || "No department"}
                        </div>
                      </td>
                      <td>{v.next_service_due_date || <span className="muted">Not set</span>}</td>
                      {canManage && (
                        <td>
                          <DropdownMenu
                            ariaLabel={`Actions for ${v.registration_number}`}
                            options={[
                              {
                                label: editingId === v.id ? "Close editor" : "Edit vehicle",
                                Icon: editingId === v.id ? <X size={15} /> : <Pencil size={15} />,
                                onClick: () => (editingId === v.id ? setEditingId(null) : startEdit(v)),
                              },
                              {
                                label: "Archive vehicle",
                                Icon: <Archive size={15} />,
                                tone: "danger",
                                onClick: () => {
                                  void handleArchive(v.id, v.registration_number);
                                },
                              },
                            ]}
                          >
                            Actions
                          </DropdownMenu>
                        </td>
                      )}
                    </tr>
                    {editingId === v.id && (
                      <tr>
                        <td colSpan={7} style={{ background: "#f7faf8", padding: "14px 16px" }}>
                          <form onSubmit={handleSaveEdit}>
                            <div className="form-grid" style={{ marginBottom: 10 }}>
                              <div className="field" style={{ marginBottom: 0 }}>
                                <label htmlFor={`ev-reg-${v.id}`}>Registration No.</label>
                                <input id={`ev-reg-${v.id}`} required value={editReg} onChange={(e) => setEditReg(e.target.value)} />
                              </div>
                              <div className="field" style={{ marginBottom: 0 }}>
                                <label htmlFor={`ev-make-${v.id}`}>Make</label>
                                <input id={`ev-make-${v.id}`} required value={editMake} onChange={(e) => setEditMake(e.target.value)} />
                              </div>
                              <div className="field" style={{ marginBottom: 0 }}>
                                <label htmlFor={`ev-model-${v.id}`}>Model</label>
                                <input id={`ev-model-${v.id}`} required value={editModel} onChange={(e) => setEditModel(e.target.value)} />
                              </div>
                              <div className="field" style={{ marginBottom: 0 }}>
                                <label htmlFor={`ev-year-${v.id}`}>Year</label>
                                <input id={`ev-year-${v.id}`} type="number" required value={editYear} onChange={(e) => setEditYear(e.target.value)} />
                              </div>
                              <div className="field" style={{ marginBottom: 0 }}>
                                <label htmlFor={`ev-fuel-${v.id}`}>Fuel Type</label>
                                <SelectMenu
                                  id={`ev-fuel-${v.id}`}
                                  value={editFuel}
                                  onChange={setEditFuel}
                                  options={[
                                    { value: "diesel", label: "Diesel" },
                                    { value: "petrol", label: "Petrol" },
                                  ]}
                                />
                              </div>
                              <div className="field" style={{ marginBottom: 0 }}>
                                <label htmlFor={`ev-tank-${v.id}`}>Tank Size (L)</label>
                                <input id={`ev-tank-${v.id}`} type="number" step="0.1" required value={editTank} onChange={(e) => setEditTank(e.target.value)} />
                              </div>
                              <div className="field" style={{ marginBottom: 0 }}>
                                <label htmlFor={`ev-kmmin-${v.id}`}>Expected km/L Min</label>
                                <input id={`ev-kmmin-${v.id}`} type="number" step="0.1" value={editKmMin} onChange={(e) => setEditKmMin(e.target.value)} />
                              </div>
                              <div className="field" style={{ marginBottom: 0 }}>
                                <label htmlFor={`ev-kmmax-${v.id}`}>Expected km/L Max</label>
                                <input id={`ev-kmmax-${v.id}`} type="number" step="0.1" value={editKmMax} onChange={(e) => setEditKmMax(e.target.value)} />
                              </div>
                              <div className="field" style={{ marginBottom: 0 }}>
                                <label htmlFor={`ev-odo-${v.id}`}>Odometer (km)</label>
                                <input id={`ev-odo-${v.id}`} type="number" step="0.1" required value={editOdo} onChange={(e) => setEditOdo(e.target.value)} />
                              </div>
                              <div className="field" style={{ marginBottom: 0 }}>
                                <label htmlFor={`ev-odost-${v.id}`}>Odometer Status</label>
                                <SelectMenu
                                  id={`ev-odost-${v.id}`}
                                  value={editOdoStatus}
                                  onChange={setEditOdoStatus}
                                  options={[
                                    { value: "working", label: "Working" },
                                    { value: "faulty", label: "Faulty" },
                                  ]}
                                />
                              </div>
                              <div className="field" style={{ marginBottom: 0 }}>
                                <label htmlFor={`ev-driver-${v.id}`}>Assigned Driver</label>
                                <SelectMenu
                                  id={`ev-driver-${v.id}`}
                                  value={editDriverId}
                                  onChange={setEditDriverId}
                                  options={[
                                    { value: "", label: "Unassigned" },
                                    ...drivers.map((d) => ({ value: d.id, label: d.full_name || "" })),
                                  ]}
                                />
                              </div>
                              <div className="field" style={{ marginBottom: 0 }}>
                                <label htmlFor={`ev-dept-${v.id}`}>Assigned Department</label>
                                <SelectMenu
                                  id={`ev-dept-${v.id}`}
                                  value={editDeptId}
                                  onChange={setEditDeptId}
                                  options={[
                                    { value: "", label: "Unassigned" },
                                    ...departments.map((d) => ({ value: d.id, label: d.name || "" })),
                                  ]}
                                />
                              </div>
                              <div className="field" style={{ marginBottom: 0 }}>
                                <label htmlFor={`ev-svc-${v.id}`}>Next Service Date</label>
                                <DatePicker
                                  id={`ev-svc-${v.id}`}
                                  value={editServiceDate}
                                  onChange={setEditServiceDate}
                                  placeholder="Select service date"
                                />
                              </div>
                            </div>
                            <div className="row" style={{ gap: 8 }}>
                              <button className="btn" type="submit" disabled={savingEdit}>
                                {savingEdit ? "Saving..." : "Save changes"}
                              </button>
                              <button
                                className="btn btn-secondary"
                                type="button"
                                onClick={() => setEditingId(null)}
                              >
                                Cancel
                              </button>
                            </div>
                          </form>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
