import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

function loadEnv() {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnv();

const rawUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_SERVICE_ROLE_KEY;
if (!rawUrl || !serviceKey) {
  console.error("Missing Supabase URL or SUPABASE_SERVICE_ROLE_KEY in .env");
  process.exit(1);
}

const supabaseUrl = new URL(rawUrl).origin;
const supabaseAdmin = createClient(supabaseUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const PORT = Number(process.env.PORT || 3001);

const ACTIVE_VIEWING_STATUSES = ["Scheduled", "Pending", "Approved"];
const LEGACY_VIEWING_STATUSES = ["Scheduled"];
const ACTIVE_RESERVATION_STATUSES = ["Pending Payment", "For Review", "Active", "Completed"];

const DEFAULT_COMPUTATION_SETTINGS = {
  id: "default",
  label: "Sample Standard Rates (Configurable)",
  reservation_fee: 50000,
  reservation_hold_hours: 48,
  default_down_pct: 20,
  interest_rate_pct: 6.5,
  cash_discount_pct: 8.0,
  promo_discount_pct: 0,
  tax_and_fees_pct: 3.5,
  installment_terms_years: [5, 10, 15, 20, 25],
  bank_transfer_instructions: "BDO Account: 0012-3456-7890 (AEY Prime Escapes Realty Corp.) | BPI: 1234-5678-90",
  ewallet_instructions: "GCash / Maya: 0970-876-9224 (AEY Prime Escapes)",
};

function json(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
  });
  res.end(JSON.stringify(data));
}

async function readBody(req, maxBytes = 12 * 1024 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) throw Object.assign(new Error("Payload too large"), { status: 413 });
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

async function getAuthUser(req) {
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) return null;
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data?.user) return null;
  return data.user;
}

async function getUserRoleInfo(user) {
  const email = (user.email || "").trim().toLowerCase();
  const [{ data: profile }, { data: agentRow }] = await Promise.all([
    supabaseAdmin.from("profiles").select("id, role, full_name, email").eq("id", user.id).maybeSingle(),
    email ? supabaseAdmin.from("agents").select("id, name, email").ilike("email", email).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const isAgent = profile?.role === "agent" || Boolean(agentRow);
  return {
    role: isAgent ? "agent" : "customer",
    agentId: agentRow?.id ?? null,
    profile,
  };
}

async function releaseExpiredReservations() {
  const nowIso = new Date().toISOString();
  const { data: expired } = await supabaseAdmin
    .from("reservations")
    .select("id, property_id, status, deadline")
    .in("status", ["Awaiting Payment", "Pending Payment"])
    .lt("deadline", nowIso);

  if (!expired?.length) return 0;

  let released = 0;
  for (const r of expired) {
    const { data: payments } = await supabaseAdmin
      .from("payments")
      .select("id, status")
      .eq("reservation_id", r.id)
      .in("status", ["Pending", "For Review", "Verified"]);

    if (payments && payments.length > 0) continue;

    await supabaseAdmin
      .from("reservations")
      .update({
        status: "Expired",
        cancel_reason: "Reservation hold expired without submitted payment.",
        cancelled_at: nowIso,
      })
      .eq("id", r.id);

    await supabaseAdmin
      .from("properties")
      .update({ status: "For Sale" })
      .eq("id", r.property_id)
      .in("status", ["Reserved", "Awaiting Payment"]);

    released++;
  }
  return released;
}

function isValidDateString(s) {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

async function resolveValidAgentId(preferredId) {
  const candidate = String(preferredId || "").trim();
  if (candidate) {
    const { data: found } = await supabaseAdmin.from("agents").select("id").eq("id", candidate).maybeSingle();
    if (found?.id) return found.id;
  }
  const { data: first } = await supabaseAdmin.from("agents").select("id").limit(1).maybeSingle();
  return first?.id || candidate || "a1";
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
    });
    return res.end();
  }

  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const pathname = url.pathname;

    if (req.method === "GET" && pathname === "/api/health") {
      return json(res, 200, { ok: true });
    }

    // Public: get computation settings (sample rates/fees/terms)
    if (req.method === "GET" && pathname === "/api/computation-settings") {
      const { data, error } = await supabaseAdmin
        .from("computation_settings")
        .select("*")
        .eq("id", "default")
        .maybeSingle();
      if (error) {
        return json(res, 200, { settings: DEFAULT_COMPUTATION_SETTINGS, source: "fallback" });
      }
      return json(res, 200, { settings: data || DEFAULT_COMPUTATION_SETTINGS, source: "database" });
    }

    // Public: booked viewing slots for a given agent & date
    if (req.method === "GET" && pathname === "/api/viewings/booked-slots") {
      const agentId = url.searchParams.get("agentId") || "";
      const date = url.searchParams.get("date") || "";
      if (!agentId || !isValidDateString(date)) {
        return json(res, 400, { error: "agentId and valid date (YYYY-MM-DD) are required." });
      }
      let { data, error } = await supabaseAdmin
        .from("viewings")
        .select("time_slot, status")
        .eq("agent_id", agentId)
        .eq("viewing_date", date)
        .in("status", ACTIVE_VIEWING_STATUSES);

      if (error && error.code === "22P02") {
        const retry = await supabaseAdmin
          .from("viewings")
          .select("time_slot, status")
          .eq("agent_id", agentId)
          .eq("viewing_date", date)
          .in("status", LEGACY_VIEWING_STATUSES);
        data = retry.data;
        error = retry.error;
      }

      if (error) return json(res, 500, { error: error.message });
      return json(res, 200, { bookedSlots: (data || []).map((v) => v.time_slot) });
    }

    // Require authenticated user for all routes below
    const user = await getAuthUser(req);
    if (!user) return json(res, 401, { error: "Authentication required." });
    const roleInfo = await getUserRoleInfo(user);

    // Who am I (role + agentId)
    if (req.method === "GET" && pathname === "/api/auth/me") {
      return json(res, 200, { userId: user.id, email: user.email, role: roleInfo.role, agentId: roleInfo.agentId });
    }

    // Update computation settings (agent only)
    if (req.method === "PUT" && pathname === "/api/computation-settings") {
      if (roleInfo.role !== "agent") return json(res, 403, { error: "Only agents can update computation settings." });
      const body = await readBody(req);
      const patch = {
        reservation_fee: Number(body.reservation_fee) || DEFAULT_COMPUTATION_SETTINGS.reservation_fee,
        reservation_hold_hours: Math.max(1, Number(body.reservation_hold_hours) || 48),
        default_down_pct: Math.min(90, Math.max(5, Number(body.default_down_pct) || 20)),
        interest_rate_pct: Math.max(0, Number(body.interest_rate_pct) ?? 6.5),
        cash_discount_pct: Math.min(50, Math.max(0, Number(body.cash_discount_pct) ?? 8)),
        promo_discount_pct: Math.min(50, Math.max(0, Number(body.promo_discount_pct) ?? 0)),
        tax_and_fees_pct: Math.min(30, Math.max(0, Number(body.tax_and_fees_pct) ?? 3.5)),
        updated_at: new Date().toISOString(),
      };
      const { data, error } = await supabaseAdmin
        .from("computation_settings")
        .update(patch)
        .eq("id", "default")
        .select("*")
        .single();
      if (error) return json(res, 500, { error: error.message });
      return json(res, 200, { settings: data });
    }

    // ─── 1. VIEWINGS (SCHEDULE) ───────────────────────────────────────────────
    if (req.method === "GET" && pathname === "/api/viewings") {
      let query = supabaseAdmin.from("viewings").select("*").order("created_at", { ascending: false });
      if (roleInfo.role !== "agent") {
        query = query.eq("user_id", user.id);
      }
      const { data, error } = await query;
      if (error) return json(res, 500, { error: error.message });
      return json(res, 200, { viewings: data || [] });
    }

    if (req.method === "POST" && pathname === "/api/viewings") {
      const body = await readBody(req);
      const propertyId = String(body.propertyId || "").trim();
      const viewingDate = String(body.viewingDate || "").trim();
      const timeSlot = String(body.timeSlot || "").trim();
      const viewingType = body.viewingType === "online_meeting" ? "online_meeting" : "site_visit";
      const visitorName = String(body.visitorName || "").trim();
      const visitorPhone = String(body.visitorPhone || "").trim();

      if (!propertyId || !isValidDateString(viewingDate) || !timeSlot || !visitorName || !visitorPhone) {
        return json(res, 400, { error: "Property, date, time slot, name, and phone are required." });
      }

      const today = new Date().toISOString().slice(0, 10);
      if (viewingDate < today) {
        return json(res, 400, { error: "Please select today or a future date." });
      }

      const { data: prop } = await supabaseAdmin
        .from("properties")
        .select("id, agent_id")
        .eq("id", propertyId)
        .maybeSingle();
      const agentId = await resolveValidAgentId(body.agentId || prop?.agent_id || "a1");

      // Double-booking guard: same agent + date + timeSlot
      let { data: conflicts, error: conflictErr } = await supabaseAdmin
        .from("viewings")
        .select("id")
        .eq("agent_id", agentId)
        .eq("viewing_date", viewingDate)
        .eq("time_slot", timeSlot)
        .in("status", ACTIVE_VIEWING_STATUSES);

      if (conflictErr && conflictErr.code === "22P02") {
        const retry = await supabaseAdmin
          .from("viewings")
          .select("id")
          .eq("agent_id", agentId)
          .eq("viewing_date", viewingDate)
          .eq("time_slot", timeSlot)
          .in("status", LEGACY_VIEWING_STATUSES);
        conflicts = retry.data;
        conflictErr = retry.error;
      }

      if (conflictErr) return json(res, 500, { error: conflictErr.message });
      if (conflicts && conflicts.length > 0) {
        return json(res, 409, { error: "This agent already has a viewing booked for that date and time slot. Please choose another time." });
      }

      const payload = {
        user_id: user.id,
        property_id: propertyId,
        agent_id: agentId,
        viewing_date: viewingDate,
        time_slot: timeSlot,
        viewing_type: viewingType,
        visitor_name: visitorName,
        visitor_phone: visitorPhone,
        status: "Pending",
      };

      let { data, error } = await supabaseAdmin.from("viewings").insert(payload).select("*").single();
      if (error && (error.code === "22P02" || error.message?.includes("viewing_type"))) {
        const fallbackPayload = {
          user_id: user.id,
          property_id: propertyId,
          agent_id: agentId,
          viewing_date: viewingDate,
          time_slot: timeSlot,
          visitor_name: `${visitorName} (${viewingType === "online_meeting" ? "Online Meeting" : "Site Visit"})`,
          visitor_phone: visitorPhone,
          status: error.code === "22P02" ? "Scheduled" : "Pending",
        };
        const retry = await supabaseAdmin.from("viewings").insert(fallbackPayload).select("*").single();
        data = retry.data;
        error = retry.error;
      }

      if (error) {
        const status = error.code === "23505" ? 409 : 500;
        return json(res, status, { error: status === 409 ? "This time slot was just booked. Please choose another." : error.message });
      }
      return json(res, 201, { viewing: data });
    }

    const viewingMatch = pathname.match(/^\/api\/viewings\/([^/]+)$/);
    if (req.method === "PATCH" && viewingMatch) {
      const viewingId = viewingMatch[1];
      const body = await readBody(req);
      const action = String(body.action || "");

      const { data: existing, error: fetchErr } = await supabaseAdmin
        .from("viewings")
        .select("*")
        .eq("id", viewingId)
        .maybeSingle();
      if (fetchErr || !existing) return json(res, 404, { error: "Viewing not found." });

      if (action === "cancel") {
        if (roleInfo.role !== "agent" && existing.user_id !== user.id) {
          return json(res, 403, { error: "You can only cancel your own viewing requests." });
        }
        const { data, error } = await supabaseAdmin
          .from("viewings")
          .update({ status: "Cancelled", updated_at: new Date().toISOString() })
          .eq("id", viewingId)
          .select("*")
          .single();
        if (error) return json(res, 500, { error: error.message });
        return json(res, 200, { viewing: data });
      }

      if (roleInfo.role !== "agent") return json(res, 403, { error: "Only agents can manage viewing schedules." });

      const updates = { updated_at: new Date().toISOString() };
      if (action === "approve") {
        // Check double-booking before approving
        const { data: conflicts } = await supabaseAdmin
          .from("viewings")
          .select("id")
          .eq("agent_id", existing.agent_id)
          .eq("viewing_date", existing.viewing_date)
          .eq("time_slot", existing.time_slot)
          .in("status", ACTIVE_VIEWING_STATUSES)
          .neq("id", viewingId);
        if (conflicts && conflicts.length > 0) {
          return json(res, 409, { error: "Cannot approve: another viewing is already booked at that slot." });
        }
        updates.status = "Approved";
      } else if (action === "decline") {
        updates.status = "Cancelled";
        updates.agent_note = body.agentNote ? String(body.agentNote).trim() : "Declined by agent";
      } else if (action === "suggest") {
        const suggestedDate = String(body.suggestedDate || "").trim();
        const suggestedSlot = String(body.suggestedTimeSlot || "").trim();
        if (!isValidDateString(suggestedDate) || !suggestedSlot) {
          return json(res, 400, { error: "Suggested date and time slot are required." });
        }
        const { data: conflicts } = await supabaseAdmin
          .from("viewings")
          .select("id")
          .eq("agent_id", existing.agent_id)
          .eq("viewing_date", suggestedDate)
          .eq("time_slot", suggestedSlot)
          .in("status", ACTIVE_VIEWING_STATUSES)
          .neq("id", viewingId);
        if (conflicts && conflicts.length > 0) {
          return json(res, 409, { error: "Suggested slot is already booked for this agent." });
        }
        updates.status = "Reschedule Suggested";
        updates.suggested_date = suggestedDate;
        updates.suggested_time_slot = suggestedSlot;
        if (body.agentNote) updates.agent_note = String(body.agentNote).trim();
      } else {
        return json(res, 400, { error: "Invalid action. Use approve, decline, or suggest." });
      }

      let { data, error } = await supabaseAdmin
        .from("viewings")
        .update(updates)
        .eq("id", viewingId)
        .select("*")
        .single();
      if (error && (error.message?.includes("suggested_date") || error.message?.includes("agent_note"))) {
        const fallbackUpdates = { status: updates.status, updated_at: updates.updated_at };
        const retry = await supabaseAdmin.from("viewings").update(fallbackUpdates).eq("id", viewingId).select("*").single();
        data = retry.data;
        error = retry.error;
      }
      if (error) return json(res, 500, { error: error.message });
      return json(res, 200, { viewing: data });
    }

    // Trigger expired reservation release on read
    if (req.method === "POST" && pathname === "/api/reservations/release-expired") {
      const released = await releaseExpiredReservations();
      return json(res, 200, { released });
    }

    // Helper: upload private file (valid ID or payment proof)
    const uploadPrivateFile = async (bucket, objectPath, fileObj) => {
      const allowed = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);
      const mime = String(fileObj?.type || "").toLowerCase();
      if (!allowed.has(mime)) {
        throw Object.assign(new Error("Only JPG, PNG, WEBP, or PDF files are allowed."), { status: 400 });
      }
      const b64 = String(fileObj?.base64 || "");
      const buf = Buffer.from(b64, "base64");
      if (!buf.length || buf.length > 5 * 1024 * 1024) {
        throw Object.assign(new Error("File must be non-empty and under 5 MB."), { status: 400 });
      }
      const { error: uploadErr } = await supabaseAdmin.storage
        .from(bucket)
        .upload(objectPath, buf, { contentType: mime, upsert: false });
      if (uploadErr) throw Object.assign(new Error(uploadErr.message), { status: 500 });
      return objectPath;
    };

    // ─── 2. RESERVATIONS ──────────────────────────────────────────────────────
    if (req.method === "GET" && pathname === "/api/reservations") {
      await releaseExpiredReservations();
      let query = supabaseAdmin.from("reservations").select("*").order("created_at", { ascending: false });
      if (roleInfo.role !== "agent") {
        query = query.eq("user_id", user.id);
      }
      const { data: rows, error } = await query;
      if (error) return json(res, 500, { error: error.message });

      const ids = (rows || []).map((r) => r.id);
      const [{ data: payRows }, { data: rcptRows }] = ids.length
        ? await Promise.all([
            supabaseAdmin.from("payments").select("*").in("reservation_id", ids).order("created_at", { ascending: false }),
            supabaseAdmin.from("receipts").select("*").in("reservation_id", ids),
          ])
        : [{ data: [] }, { data: [] }];

      return json(res, 200, {
        reservations: rows || [],
        payments: payRows || [],
        receipts: rcptRows || [],
      });
    }

    if (req.method === "POST" && pathname === "/api/reservations") {
      await releaseExpiredReservations();
      const body = await readBody(req);
      const propertyId = String(body.propertyId || "").trim();
      const buyerName = String(body.buyerName || "").trim();
      const buyerEmail = String(body.buyerEmail || user.email || "").trim().toLowerCase();
      const buyerPhone = String(body.buyerPhone || "").trim();
      const preferredContact = String(body.preferredContact || "Email").trim();
      const plan = ["reservation", "downpayment", "cash"].includes(body.plan) ? body.plan : "reservation";
      const downPct = Number(body.downPct || 20);
      const loanYears = Number(body.loanYears || 20);
      const idFile = body.idFile;

      if (!propertyId || !buyerName || !buyerEmail || !buyerPhone) {
        return json(res, 400, { error: "Property, buyer name, email, and phone are required." });
      }
      if (!idFile?.base64 || !idFile?.name) {
        return json(res, 400, { error: "Please upload a valid government ID." });
      }

      // Check property & active reservation lock
      const [{ data: propRow }, { data: activeRes }] = await Promise.all([
        supabaseAdmin.from("properties").select("id, title, price, status, agent_id").eq("id", propertyId).maybeSingle(),
        supabaseAdmin
          .from("reservations")
          .select("id, user_id, status")
          .eq("property_id", propertyId)
          .in("status", ACTIVE_RESERVATION_STATUSES),
      ]);

      if (propRow && (propRow.status === "Reserved" || propRow.status === "Sold")) {
        return json(res, 409, { error: "This property is already Reserved or Sold." });
      }
      if (activeRes && activeRes.length > 0) {
        return json(res, 409, { error: "Another customer already has an active hold or reservation on this property." });
      }

      const { data: settingsRow } = await supabaseAdmin.from("computation_settings").select("*").eq("id", "default").maybeSingle();
      const cfg = settingsRow || DEFAULT_COMPUTATION_SETTINGS;

      const reservationId = `AEY-${Date.now().toString(36).toUpperCase()}`;
      const safeFileName = String(idFile.name).replace(/[^a-zA-Z0-9._-]/g, "_");
      const idFilePath = await uploadPrivateFile("valid-ids", `${user.id}/${reservationId}/${Date.now()}-${safeFileName}`, idFile);

      const contractPrice = Number(propRow?.price || body.contractPrice || 0);
      const reservationFee = Number(cfg.reservation_fee || 50000);
      const holdHours = Number(cfg.reservation_hold_hours || 48);
      const deadline = new Date(Date.now() + holdHours * 3600 * 1000).toISOString();
      const amountDue = plan === "cash"
        ? Math.round(contractPrice * (1 - Number(cfg.cash_discount_pct || 0) / 100))
        : plan === "downpayment"
        ? Math.round((contractPrice * downPct) / 100)
        : reservationFee;

      const resolvedAgentId = await resolveValidAgentId(propRow?.agent_id || body.agentId || "a1");

      const resPayload = {
        id: reservationId,
        user_id: user.id,
        property_id: propertyId,
        agent_id: resolvedAgentId,
        viewing_date: isValidDateString(body.viewingDate) ? body.viewingDate : null,
        viewing_time: body.viewingTime ? String(body.viewingTime).trim() : null,
        plan,
        buyer_name: buyerName,
        buyer_email: buyerEmail,
        buyer_phone: buyerPhone,
        preferred_contact: preferredContact,
        id_file_name: safeFileName,
        id_file_path: idFilePath,
        status: "Pending Payment",
        amount_due: amountDue,
        amt_paid: 0,
        contract_price: contractPrice,
        deadline,
        date_created: new Date().toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "numeric" }),
        events: { heldAt: Date.now(), loanYears, downPct },
      };

      let { data: created, error: resErr } = await supabaseAdmin.from("reservations").insert(resPayload).select("*").single();
      if (resErr && resErr.message?.includes("id_file_path")) {
        const { id_file_path: _p, ...legacyPayload } = resPayload;
        legacyPayload.events = { ...resPayload.events, idFilePath };
        const retry = await supabaseAdmin.from("reservations").insert(legacyPayload).select("*").single();
        created = retry.data;
        resErr = retry.error;
      }

      if (resErr) {
        const status = resErr.code === "23505" ? 409 : 500;
        return json(res, status, { error: status === 409 ? "Another customer just reserved this property." : resErr.message });
      }

      // Also record viewing if scheduled in Step 1 of reservation flow
      if (isValidDateString(body.viewingDate) && body.viewingTime) {
        const vDate = body.viewingDate;
        const vSlot = String(body.viewingTime).trim();
        const vType = body.viewingType === "online_meeting" ? "online_meeting" : "site_visit";
        const vAgentId = resolvedAgentId;
        const vPayload = {
          user_id: user.id,
          property_id: propertyId,
          agent_id: vAgentId,
          viewing_date: vDate,
          time_slot: vSlot,
          viewing_type: vType,
          visitor_name: buyerName,
          visitor_phone: buyerPhone,
          status: "Pending",
        };
        const { error: vErr } = await supabaseAdmin.from("viewings").insert(vPayload);
        if (vErr && (vErr.code === "22P02" || vErr.message?.includes("viewing_type"))) {
          await supabaseAdmin.from("viewings").insert({
            user_id: user.id,
            property_id: propertyId,
            agent_id: vAgentId,
            viewing_date: vDate,
            time_slot: vSlot,
            visitor_name: `${buyerName} (${vType === "online_meeting" ? "Online Meeting" : "Site Visit"})`,
            visitor_phone: buyerPhone,
            status: vErr.code === "22P02" ? "Scheduled" : "Pending",
          });
        }
      }

      // Save computation record
      const compPayload = body.computation;
      if (compPayload && contractPrice > 0) {
        await supabaseAdmin.from("computations").insert({
          reservation_id: reservationId,
          user_id: user.id,
          property_id: propertyId,
          mode: plan === "cash" ? "cash" : "term",
          down_pct: downPct,
          years: loanYears,
          rate: Number(cfg.interest_rate_pct || 6.5),
          spot_discount: plan === "cash" ? Number(cfg.cash_discount_pct || 0) : Number(cfg.promo_discount_pct || 0),
          selling_price: contractPrice,
          down_payment: Number(compPayload.downPayment || 0),
          loan_amount: Number(compPayload.loanAmount || 0),
          monthly_amortization: Number(compPayload.monthlyAmortization || 0),
          total_interest: Number(compPayload.totalInterest || 0),
          total_payable: Number(compPayload.totalPayable || contractPrice),
          months: loanYears * 12,
        });
      }

      return json(res, 201, { reservation: created, idFilePath });
    }

    // ─── 3. PAYMENTS & AGENT VERIFICATION ─────────────────────────────────────
    if (req.method === "GET" && pathname === "/api/payments") {
      let query = supabaseAdmin.from("payments").select("*").order("created_at", { ascending: false });
      if (roleInfo.role !== "agent") {
        query = query.eq("user_id", user.id);
      }
      const { data, error } = await query;
      if (error) return json(res, 500, { error: error.message });
      return json(res, 200, { payments: data || [] });
    }

    if (req.method === "POST" && pathname === "/api/payments") {
      await releaseExpiredReservations();
      const body = await readBody(req);
      const reservationId = String(body.reservationId || "").trim();
      const method = ["bank", "gcash", "cashier"].includes(body.method) ? body.method : null;
      const reference = String(body.reference || "").trim();
      const amount = Number(body.amount || 0);
      const proofFile = body.proofFile;

      if (!reservationId || !method || !reference || amount <= 0 || !proofFile?.base64 || !proofFile?.name) {
        return json(res, 400, { error: "Reservation, payment method, reference number, amount, and proof file are required." });
      }

      const { data: resRow, error: resFetchErr } = await supabaseAdmin
        .from("reservations")
        .select("*")
        .eq("id", reservationId)
        .maybeSingle();

      if (resFetchErr || !resRow) return json(res, 404, { error: "Reservation not found." });
      if (resRow.user_id !== user.id && roleInfo.role !== "agent") {
        return json(res, 403, { error: "Forbidden." });
      }
      if (resRow.status === "Expired" || resRow.status === "Cancelled") {
        return json(res, 400, { error: `Cannot submit payment for a ${resRow.status.toLowerCase()} reservation.` });
      }

      const safeName = String(proofFile.name).replace(/[^a-zA-Z0-9._-]/g, "_");
      const proofPath = await uploadPrivateFile("payment-proofs", `${user.id}/${reservationId}/${Date.now()}-${safeName}`, proofFile);

      const { data: payment, error: payErr } = await supabaseAdmin
        .from("payments")
        .insert({
          reservation_id: reservationId,
          user_id: user.id,
          method,
          reference,
          proof_name: safeName,
          proof_path: proofPath,
          amount,
          status: "Under Review",
          submitted_at: new Date().toISOString(),
        })
        .select("*")
        .single();

      if (payErr) return json(res, 500, { error: payErr.message });

      await supabaseAdmin
        .from("reservations")
        .update({ status: "For Review", updated_at: new Date().toISOString() })
        .eq("id", reservationId);

      return json(res, 201, { payment });
    }

    const paymentMatch = pathname.match(/^\/api\/payments\/([^/]+)$/);
    if (req.method === "PATCH" && paymentMatch) {
      if (roleInfo.role !== "agent") return json(res, 403, { error: "Only agents can verify or reject payments." });
      const paymentId = paymentMatch[1];
      const body = await readBody(req);
      const action = String(body.action || "");
      const reason = String(body.reason || "").trim();

      const { data: payRow, error: payFetchErr } = await supabaseAdmin
        .from("payments")
        .select("*")
        .eq("id", paymentId)
        .maybeSingle();
      if (payFetchErr || !payRow) return json(res, 404, { error: "Payment not found." });

      const { data: resRow } = await supabaseAdmin
        .from("reservations")
        .select("*")
        .eq("id", payRow.reservation_id)
        .maybeSingle();

      if (action === "reject") {
        if (!reason) return json(res, 400, { error: "A rejection reason is required." });
        const payPatch = { status: "Rejected", rejection_reason: reason, updated_at: new Date().toISOString() };
        let { data: updatedPay, error: updErr } = await supabaseAdmin
          .from("payments")
          .update(payPatch)
          .eq("id", paymentId)
          .select("*")
          .single();
        if (updErr && updErr.message?.includes("rejection_reason")) {
          const retry = await supabaseAdmin
            .from("payments")
            .update({ status: "Rejected", proof_url: `REJECTED: ${reason}`, updated_at: payPatch.updated_at })
            .eq("id", paymentId)
            .select("*")
            .single();
          updatedPay = retry.data;
          updErr = retry.error;
        }
        if (updErr) return json(res, 500, { error: updErr.message });

        await supabaseAdmin
          .from("reservations")
          .update({ status: "Pending Payment", cancel_reason: reason, updated_at: new Date().toISOString() })
          .eq("id", payRow.reservation_id);

        return json(res, 200, { payment: updatedPay });
      }

      if (action === "verify") {
        const nowIso = new Date().toISOString();
        const { data: updatedPay, error: updErr } = await supabaseAdmin
          .from("payments")
          .update({ status: "Verified", verified_at: nowIso, updated_at: nowIso })
          .eq("id", paymentId)
          .select("*")
          .single();
        if (updErr) return json(res, 500, { error: updErr.message });

        await supabaseAdmin
          .from("reservations")
          .update({
            status: "Active",
            amt_paid: Number(payRow.amount || 0),
            approved_at: nowIso,
            cancel_reason: null,
            updated_at: nowIso,
          })
          .eq("id", payRow.reservation_id);

        if (resRow?.property_id) {
          await supabaseAdmin.from("properties").update({ status: "Reserved", updated_at: nowIso }).eq("id", resRow.property_id);
        }

        // Generate Receipt ONLY after payment is verified
        const { data: propRow } = resRow?.property_id
          ? await supabaseAdmin.from("properties").select("title, address, city").eq("id", resRow.property_id).maybeSingle()
          : { data: null };

        const receiptNumber = `RCPT-${payRow.reservation_id}`;
        const { data: existingRcpt } = await supabaseAdmin
          .from("receipts")
          .select("*")
          .eq("payment_id", paymentId)
          .maybeSingle();

        const receipt = existingRcpt || (
          await supabaseAdmin
            .from("receipts")
            .insert({
              receipt_number: receiptNumber,
              reservation_id: payRow.reservation_id,
              payment_id: paymentId,
              user_id: payRow.user_id,
              amount: payRow.amount,
              method: payRow.method,
              reference: payRow.reference,
              issued_at: nowIso,
              payload: {
                plan: resRow?.plan || "reservation",
                buyerName: resRow?.buyer_name || "",
                buyerEmail: resRow?.buyer_email || "",
                propertyId: resRow?.property_id || "",
                propertyTitle: propRow?.title || "",
                propertyAddress: propRow ? `${propRow.address}, ${propRow.city}` : "",
              },
            })
            .select("*")
            .single()
        ).data;

        return json(res, 200, { payment: updatedPay, receipt });
      }

      return json(res, 400, { error: "Invalid action. Use verify or reject." });
    }

    // ─── 4. RECEIPTS ──────────────────────────────────────────────────────────
    if (req.method === "GET" && pathname === "/api/receipts") {
      let query = supabaseAdmin.from("receipts").select("*").order("issued_at", { ascending: false });
      if (roleInfo.role !== "agent") {
        query = query.eq("user_id", user.id);
      }
      const { data, error } = await query;
      if (error) return json(res, 500, { error: error.message });
      return json(res, 200, { receipts: data || [] });
    }

    // Private signed URL for valid IDs and payment proofs (owner or agent only)
    if (req.method === "GET" && pathname === "/api/private-file") {
      const bucket = url.searchParams.get("bucket") || "";
      const filePath = url.searchParams.get("path") || "";
      if (!["valid-ids", "payment-proofs"].includes(bucket) || !filePath) {
        return json(res, 400, { error: "Valid bucket and path are required." });
      }
      if (roleInfo.role !== "agent" && !filePath.startsWith(`${user.id}/`)) {
        return json(res, 403, { error: "Forbidden." });
      }
      const { data, error } = await supabaseAdmin.storage.from(bucket).createSignedUrl(filePath, 120);
      if (error) return json(res, 500, { error: error.message });
      return json(res, 200, { signedUrl: data.signedUrl });
    }

    // ─── 6. CUSTOMER Q&A & AGENT INBOX ────────────────────────────────────────
    if (req.method === "GET" && pathname === "/api/chat/conversations") {
      let query = supabaseAdmin.from("chat_conversations").select("*").order("last_message_at", { ascending: false });
      if (roleInfo.role !== "agent") {
        query = query.eq("customer_id", user.id);
      }
      const { data, error } = await query;
      if (error) {
        if (error.code === "PGRST205" || error.message?.includes("chat_conversations")) {
          return json(res, 200, { conversations: [], needsMigration: true });
        }
        return json(res, 500, { error: error.message });
      }
      return json(res, 200, { conversations: data || [] });
    }

    if (req.method === "GET" && pathname === "/api/chat/messages") {
      const conversationId = url.searchParams.get("conversationId") || "";
      if (!conversationId) return json(res, 400, { error: "conversationId is required." });

      const { data: conv } = await supabaseAdmin
        .from("chat_conversations")
        .select("*")
        .eq("id", conversationId)
        .maybeSingle();

      if (conv && roleInfo.role !== "agent" && conv.customer_id !== user.id) {
        return json(res, 403, { error: "Forbidden." });
      }

      const { data: msgs, error } = await supabaseAdmin
        .from("chat_messages")
        .select("*")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: true });

      if (error) {
        if (error.code === "PGRST205" || error.message?.includes("chat_messages")) {
          return json(res, 200, { messages: [], conversation: null, needsMigration: true });
        }
        return json(res, 500, { error: error.message });
      }

      // Reset unread count for reader
      if (conv) {
        const unreadReset = roleInfo.role === "agent" ? { agent_unread: 0 } : { customer_unread: 0 };
        await supabaseAdmin.from("chat_conversations").update(unreadReset).eq("id", conversationId);
      }

      return json(res, 200, { messages: msgs || [], conversation: conv });
    }

    if (req.method === "POST" && pathname === "/api/chat/messages") {
      const body = await readBody(req);
      const propertyId = String(body.propertyId || "").trim();
      const propertyTitle = String(body.propertyTitle || "").trim();
      const agentId = String(body.agentId || "a1").trim();
      const messageText = String(body.message || "").trim();
      const isAgentSender = roleInfo.role === "agent" && body.asAgent === true;
      const conversationId = String(body.conversationId || `property:${propertyId}:customer:${user.id}`).trim();

      if (!propertyId || !messageText) {
        return json(res, 400, { error: "propertyId and message are required." });
      }

      const { data: existingConv } = await supabaseAdmin
        .from("chat_conversations")
        .select("*")
        .eq("id", conversationId)
        .maybeSingle();

      if (existingConv && roleInfo.role !== "agent" && existingConv.customer_id !== user.id) {
        return json(res, 403, { error: "Forbidden." });
      }

      const nowIso = new Date().toISOString();
      if (!existingConv) {
        const { error: convErr } = await supabaseAdmin.from("chat_conversations").insert({
          id: conversationId,
          property_id: propertyId,
          property_title: propertyTitle,
          agent_id: agentId,
          customer_id: user.id,
          customer_name: roleInfo.profile?.full_name || user.user_metadata?.full_name || user.email || "Customer",
          customer_email: user.email || "",
          status: isAgentSender ? "Answered" : "Open",
          customer_unread: isAgentSender ? 1 : 0,
          agent_unread: isAgentSender ? 0 : 1,
          last_message: messageText,
          last_message_at: nowIso,
        });
        if (convErr) return json(res, 500, { error: convErr.message });
      } else {
        await supabaseAdmin
          .from("chat_conversations")
          .update({
            status: isAgentSender ? "Answered" : "Open",
            customer_unread: isAgentSender ? (existingConv.customer_unread || 0) + 1 : 0,
            agent_unread: isAgentSender ? 0 : (existingConv.agent_unread || 0) + 1,
            last_message: messageText,
            last_message_at: nowIso,
            updated_at: nowIso,
          })
          .eq("id", conversationId);
      }

      const { data: msg, error: msgErr } = await supabaseAdmin
        .from("chat_messages")
        .insert({
          conversation_id: conversationId,
          property_id: propertyId,
          agent_id: agentId,
          sender_id: user.id,
          sender_role: isAgentSender ? "agent" : "user",
          message: messageText,
        })
        .select("*")
        .single();

      if (msgErr) return json(res, 500, { error: msgErr.message });
      return json(res, 201, { message: msg });
    }

    const convMatch = pathname.match(/^\/api\/chat\/conversations\/([^/]+)$/);
    if (req.method === "PATCH" && convMatch) {
      if (roleInfo.role !== "agent") return json(res, 403, { error: "Only agents can update conversation status." });
      const conversationId = decodeURIComponent(convMatch[1]);
      const body = await readBody(req);
      const status = ["Open", "Answered", "Closed"].includes(body.status) ? body.status : null;
      if (!status) return json(res, 400, { error: "Status must be Open, Answered, or Closed." });

      const { data, error } = await supabaseAdmin
        .from("chat_conversations")
        .update({ status, updated_at: new Date().toISOString() })
        .eq("id", conversationId)
        .select("*")
        .single();
      if (error) return json(res, 500, { error: error.message });
      return json(res, 200, { conversation: data });
    }

    return json(res, 404, { error: "Not found" });
  } catch (err) {
    console.error(err);
    return json(res, err?.status || 500, { error: err?.message || "Internal server error" });
  }
});

server.listen(PORT, () => {
  console.log(`AEY Prime Escapes backend running on http://localhost:${PORT}`);
});
