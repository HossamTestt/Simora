"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSuperAdmin, writePlatformAuditLog } from "@/lib/auth/super-admin";
import { createAdminClient } from "@/lib/supabase/admin";

function generateActivationCode(): string {
  const bytes = crypto.randomBytes(6).toString("hex").toUpperCase();
  return `SIMORA-${bytes.slice(0, 4)}-${bytes.slice(4, 8)}-${bytes.slice(8, 12)}`;
}

const createClientSchema = z.object({
  name: z.string().min(2, "Business/store name is required"),
  slug: z.string().min(1, "Slug is required"),
  owner_name: z.string().min(2, "Owner full name is required"),
  owner_email: z.string().email("Valid owner email is required"),
  owner_password: z.string().optional(),
  phone: z.string().optional(),
  business_type: z.string().default("retail"),
  plan_id: z.enum(["basic", "pro", "enterprise", "starter", "growth"]).default("pro"),
  status: z.enum(["active", "trial"]).default("active"),
  branch_limit: z.coerce.number().int().min(1).max(100).default(1),
  device_limit: z.coerce.number().int().min(1).max(200).default(3),
  expires_days: z.coerce.number().int().min(1).max(3650).default(365),
  initial_device_name: z.string().optional(),
});

export async function createClientWithOwnerAction(
  input: z.infer<typeof createClientSchema>
): Promise<
  | {
      success: true;
      tenant: { id: string; name: string; slug: string; status: string };
      activation_code: string | null;
      ownerAccountStatus: "created" | "invited" | "linked";
    }
  | { success: false; error: string }
> {
  try {
    const session = await requireSuperAdmin();
    const parsed = createClientSchema.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues.map((i) => i.message).join(", ") };
    }

    const admin = createAdminClient();
    if (!admin) {
      return { success: false, error: "SUPABASE_SERVICE_ROLE_KEY is required" };
    }

    const d = parsed.data;
    const slug = d.slug
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "");

    if (!slug) return { success: false, error: "Valid slug is required (e.g. samaka)" };

    // 1. Create or find Owner Auth Account securely via Supabase Admin API
    let ownerUserId: string | null = null;
    let ownerAccountStatus: "created" | "invited" | "linked" = "linked";

    const { data: usersList } = await admin.auth.admin.listUsers({ perPage: 500 });
    const existingUser = usersList?.users?.find(
      (u) => u.email?.toLowerCase() === d.owner_email.trim().toLowerCase()
    );

    if (existingUser) {
      ownerUserId = existingUser.id;
      ownerAccountStatus = "linked";
      if (d.owner_password && d.owner_password.trim().length >= 8) {
        await admin.auth.admin.updateUserById(existingUser.id, {
          password: d.owner_password.trim(),
          email_confirm: true,
        });
      }
    } else if (d.owner_password && d.owner_password.trim().length >= 8) {
      const { data: createdAuth, error: authErr } = await admin.auth.admin.createUser({
        email: d.owner_email.trim(),
        password: d.owner_password.trim(),
        email_confirm: true,
        user_metadata: { full_name: d.owner_name.trim() },
      });
      if (authErr || !createdAuth.user) {
        return { success: false, error: authErr?.message || "Failed to create Owner auth user" };
      }
      ownerUserId = createdAuth.user.id;
      ownerAccountStatus = "created";
    } else {
      const { data: invitedAuth, error: invErr } = await admin.auth.admin.inviteUserByEmail(
        d.owner_email.trim(),
        { data: { full_name: d.owner_name.trim() } }
      );
      if (invErr || !invitedAuth.user) {
        return {
          success: false,
          error:
            invErr?.message ||
            "Provide an Owner password (min 8 chars) or configure SMTP for email invites",
        };
      }
      ownerUserId = invitedAuth.user.id;
      ownerAccountStatus = "invited";
    }

    // 2. Create Tenant
    const { data: tenant, error: tErr } = await admin
      .from("tenants")
      .insert({
        name: d.name.trim(),
        slug,
        status: d.status,
        owner_name: d.owner_name.trim(),
        owner_email: d.owner_email.trim(),
        phone: d.phone?.trim() || null,
        business_type: d.business_type,
        last_activity_at: new Date().toISOString(),
      })
      .select("id, name, slug, status")
      .single();

    if (tErr || !tenant) {
      return { success: false, error: tErr?.message || "Failed to create tenant" };
    }

    // 3. Link Owner to Tenant + staff_profiles
    const ownerPerms = {
      pos_sell: true,
      pos_shift_handover: true,
      pos_return: true,
      pos_discount_unlimited: true,
      view_revenue: true,
      edit_inventory: true,
      manage_devices: true,
      manage_staff: true,
    };

    await admin.from("tenant_members").upsert(
      {
        tenant_id: tenant.id,
        user_id: ownerUserId,
        role: "owner",
        permissions: ownerPerms,
        is_active: true,
      },
      { onConflict: "tenant_id,user_id" }
    );

    await admin.from("staff_profiles").upsert(
      {
        user_id: ownerUserId,
        role: "owner",
        full_name: d.owner_name.trim(),
        permissions: ownerPerms,
      },
      { onConflict: "user_id" }
    );

    // 4. Ensure plan exists & Create Subscription
    await admin.from("subscription_plans").upsert(
      {
        id: d.plan_id,
        name: d.plan_id.toUpperCase(),
        max_devices: d.device_limit,
        max_branches: d.branch_limit,
        price_monthly: d.plan_id === "enterprise" ? 5000 : d.plan_id === "pro" ? 1800 : 900,
      },
      { onConflict: "id", ignoreDuplicates: true }
    );

    const startsAt = new Date();
    const expiresAt = new Date(startsAt.getTime() + d.expires_days * 86_400_000);
    await admin.from("tenant_subscriptions").insert({
      tenant_id: tenant.id,
      plan_id: d.plan_id,
      status: d.status === "trial" ? "trial" : "active",
      branch_limit: d.branch_limit,
      device_limit: d.device_limit,
      starts_at: startsAt.toISOString(),
      expires_at: expiresAt.toISOString(),
    });

    // 4b. Create default Main Branch
    await admin.from("branches").insert({
      tenant_id: tenant.id,
      name: `${d.name.trim()} Main Branch`,
      code: `${slug.slice(0, 4).toUpperCase()}-01`,
      is_active: true,
    });

    // 5. Seed Default Tenant Settings
    await admin.from("settings").upsert(
      [
        { tenant_id: tenant.id, key: "brand_name", value: d.name.trim() },
        { tenant_id: tenant.id, key: "currency", value: "EGP" },
        { tenant_id: tenant.id, key: "pos_schema_version", value: "1.0.0" },
        { tenant_id: tenant.id, key: "low_stock_threshold", value: 5 },
        { tenant_id: tenant.id, key: "paper_width", value: 80 },
        { tenant_id: tenant.id, key: "receipt_footer", value: "شكراً لتسوقكم معنا" },
        { tenant_id: tenant.id, key: "return_policy", value: "الاستبدال والاسترجاع خلال 14 يوماً بالفاتورة" },
      ],
      { onConflict: "tenant_id,key" }
    );

    // 6. Optional Initial POS License
    let generatedCode: string | null = null;
    if (d.initial_device_name?.trim()) {
      generatedCode = generateActivationCode();
      await admin.from("licenses").insert({
        tenant_id: tenant.id,
        activation_code: generatedCode,
        device_name: d.initial_device_name.trim(),
        device_prefix: "P1",
        status: "unpaired",
      });
    }

    // 7. Audit Log (never log plaintext password)
    await writePlatformAuditLog({
      actorId: session.userId,
      actorEmail: session.email,
      action: "client_and_owner_created",
      targetTenantId: tenant.id,
      targetTenantName: tenant.name,
      metadata: {
        slug: tenant.slug,
        plan_id: d.plan_id,
        status: d.status,
        owner_email: d.owner_email.trim(),
        owner_account_status: ownerAccountStatus,
        branch_limit: d.branch_limit,
        device_limit: d.device_limit,
      },
    });

    revalidatePath("/platform");
    revalidatePath("/platform/tenants");
    return { success: true, tenant, activation_code: generatedCode, ownerAccountStatus };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to create client",
    };
  }
}

export async function setTenantStatusAction(
  tenantId: string,
  nextStatus: "active" | "suspended" | "trial",
  reason?: string
) {
  const session = await requireSuperAdmin();
  const admin = createAdminClient();
  if (!admin) throw new Error("Missing service role key");

  const { data: tenant } = await admin
    .from("tenants")
    .select("id, name, status")
    .eq("id", tenantId)
    .single();
  if (!tenant) throw new Error("Tenant not found");

  await admin
    .from("tenants")
    .update({ status: nextStatus, updated_at: new Date().toISOString() })
    .eq("id", tenantId);

  // Sync subscription status safely (never delete business data)
  await admin
    .from("tenant_subscriptions")
    .update({ status: nextStatus, updated_at: new Date().toISOString() })
    .eq("tenant_id", tenantId);

  const actionName =
    nextStatus === "suspended"
      ? "client_suspended"
      : tenant.status === "suspended"
      ? "client_reactivated"
      : "client_activated";

  await writePlatformAuditLog({
    actorId: session.userId,
    actorEmail: session.email,
    action: actionName,
    targetTenantId: tenant.id,
    targetTenantName: tenant.name,
    reason: reason?.trim() || null,
    metadata: { previous_status: tenant.status, new_status: nextStatus },
  });

  revalidatePath("/platform");
  revalidatePath("/platform/tenants");
  revalidatePath(`/platform/clients/${tenantId}`);
  return { success: true };
}

export async function updateClientProfileAction(input: {
  tenantId: string;
  name: string;
  owner_name?: string;
  phone?: string;
  business_type?: string;
}) {
  const session = await requireSuperAdmin();
  const admin = createAdminClient();
  if (!admin) throw new Error("Missing service role key");

  const { error } = await admin
    .from("tenants")
    .update({
      name: input.name.trim(),
      owner_name: input.owner_name?.trim() || null,
      phone: input.phone?.trim() || null,
      business_type: input.business_type?.trim() || "retail",
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.tenantId);

  if (error) throw new Error(error.message);

  await writePlatformAuditLog({
    actorId: session.userId,
    actorEmail: session.email,
    action: "client_profile_updated",
    targetTenantId: input.tenantId,
    targetTenantName: input.name.trim(),
  });

  revalidatePath(`/platform/clients/${input.tenantId}`);
  revalidatePath("/platform/tenants");
  return { success: true };
}

export async function updateSubscriptionAction(input: {
  tenantId: string;
  plan_id: string;
  status: "trial" | "active" | "suspended" | "expired" | "cancelled";
  branch_limit: number;
  device_limit: number;
  expires_at: string | null;
  reason?: string;
}) {
  const session = await requireSuperAdmin();
  const admin = createAdminClient();
  if (!admin) throw new Error("Missing service role key");

  const { data: tenant } = await admin
    .from("tenants")
    .select("name")
    .eq("id", input.tenantId)
    .single();

  await admin.from("tenant_subscriptions").upsert(
    {
      tenant_id: input.tenantId,
      plan_id: input.plan_id,
      status: input.status,
      branch_limit: Math.max(1, input.branch_limit),
      device_limit: Math.max(1, input.device_limit),
      expires_at: input.expires_at ? new Date(input.expires_at).toISOString() : null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "tenant_id" }
  );

  // Reflect suspension/activation on tenant status if applicable
  if (input.status === "suspended" || input.status === "expired" || input.status === "cancelled") {
    await admin.from("tenants").update({ status: "suspended" }).eq("id", input.tenantId);
  } else if (input.status === "active" || input.status === "trial") {
    await admin.from("tenants").update({ status: input.status }).eq("id", input.tenantId);
  }

  await writePlatformAuditLog({
    actorId: session.userId,
    actorEmail: session.email,
    action: "subscription_updated",
    targetTenantId: input.tenantId,
    targetTenantName: tenant?.name ?? null,
    reason: input.reason ?? null,
    metadata: {
      plan_id: input.plan_id,
      status: input.status,
      branch_limit: input.branch_limit,
      device_limit: input.device_limit,
      expires_at: input.expires_at,
    },
  });

  revalidatePath("/platform");
  revalidatePath("/platform/subscriptions");
  revalidatePath(`/platform/clients/${input.tenantId}`);
  return { success: true };
}

export async function generateLicenseAction(input: {
  tenantId: string;
  device_name: string;
  device_prefix: string;
}) {
  const session = await requireSuperAdmin();
  const admin = createAdminClient();
  if (!admin) throw new Error("Missing service role key");

  // Enforce device_limit
  const [{ data: sub }, { count: activeCount }, { data: tenant }] = await Promise.all([
    admin.from("tenant_subscriptions").select("device_limit").eq("tenant_id", input.tenantId).maybeSingle(),
    admin
      .from("licenses")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", input.tenantId)
      .neq("status", "revoked"),
    admin.from("tenants").select("name").eq("id", input.tenantId).single(),
  ]);

  const limit = sub?.device_limit ?? 1;
  if ((activeCount ?? 0) >= limit) {
    throw new Error(`Device limit reached (${activeCount}/${limit}). Increase device limit first.`);
  }

  const code = generateActivationCode();
  const { error } = await admin.from("licenses").insert({
    tenant_id: input.tenantId,
    activation_code: code,
    device_name: input.device_name.trim() || "POS Terminal",
    device_prefix: (input.device_prefix.trim() || "P1").toUpperCase(),
    status: "unpaired",
  });
  if (error) throw new Error(error.message);

  await writePlatformAuditLog({
    actorId: session.userId,
    actorEmail: session.email,
    action: "device_license_created",
    targetTenantId: input.tenantId,
    targetTenantName: tenant?.name ?? null,
    metadata: { device_name: input.device_name, device_prefix: input.device_prefix },
  });

  revalidatePath("/platform/licenses");
  revalidatePath(`/platform/clients/${input.tenantId}`);
  return { success: true, activation_code: code };
}

export async function revokeLicenseAction(licenseId: string, reason?: string) {
  const session = await requireSuperAdmin();
  const admin = createAdminClient();
  if (!admin) throw new Error("Missing service role key");

  const { data: lic } = await admin
    .from("licenses")
    .select("id, tenant_id, device_name")
    .eq("id", licenseId)
    .single();

  await admin.from("licenses").update({ status: "revoked" }).eq("id", licenseId);

  await writePlatformAuditLog({
    actorId: session.userId,
    actorEmail: session.email,
    action: "device_revoked",
    targetTenantId: lic?.tenant_id ?? null,
    reason: reason ?? null,
    metadata: { license_id: licenseId, device_name: lic?.device_name },
  });

  revalidatePath("/platform/licenses");
  if (lic?.tenant_id) revalidatePath(`/platform/clients/${lic.tenant_id}`);
  return { success: true };
}

export async function addSuperAdminAction(email: string) {
  const session = await requireSuperAdmin();
  const admin = createAdminClient();
  if (!admin) throw new Error("Missing service role key");

  const { data: usersList } = await admin.auth.admin.listUsers({ perPage: 500 });
  const target = usersList?.users?.find(
    (u) => u.email?.toLowerCase() === email.trim().toLowerCase()
  );
  if (!target) {
    throw new Error("No Supabase Auth user found with that email.");
  }

  await admin.from("platform_admins").upsert({ user_id: target.id }, { onConflict: "user_id" });

  await writePlatformAuditLog({
    actorId: session.userId,
    actorEmail: session.email,
    action: "super_admin_added",
    metadata: { added_email: email.trim(), added_user_id: target.id },
  });

  revalidatePath("/platform/users");
  return { success: true };
}

const tenantBusinessSchema = z
  .object({
    tenantId: z.string().uuid(),
    businessId: z.string().uuid().nullable(),
    newBusinessName: z.string().trim().min(2).max(120).optional(),
  })
  .refine((v) => !(v.businessId && v.newBusinessName), { message: "Choose an existing business or a new name, not both" });

/**
 * Links a branch tenant to a client business (or unlinks it). Only branches of the same
 * business can exchange stock through transfer requests. Super Admin only.
 */
export async function setTenantBusinessAction(input: {
  tenantId: string;
  businessId: string | null;
  newBusinessName?: string;
}): Promise<{ success: true; businessId: string | null } | { success: false; error: string }> {
  try {
    const session = await requireSuperAdmin();
    const parsed = tenantBusinessSchema.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message || "Invalid input" };
    }
    const admin = createAdminClient();
    if (!admin) return { success: false, error: "Missing service role key" };

    const { data: tenant } = await admin
      .from("tenants")
      .select("id, name, business_id")
      .eq("id", parsed.data.tenantId)
      .maybeSingle();
    if (!tenant) return { success: false, error: "Tenant not found" };

    let businessId = parsed.data.businessId;
    if (parsed.data.newBusinessName) {
      const { data: created, error: bizErr } = await admin
        .from("businesses")
        .insert({ name: parsed.data.newBusinessName })
        .select("id")
        .single();
      if (bizErr || !created) return { success: false, error: bizErr?.message || "Failed to create business" };
      businessId = created.id;
    } else if (businessId) {
      const { data: biz } = await admin.from("businesses").select("id").eq("id", businessId).maybeSingle();
      if (!biz) return { success: false, error: "Business not found" };
    }

    const { error } = await admin
      .from("tenants")
      .update({ business_id: businessId, updated_at: new Date().toISOString() })
      .eq("id", tenant.id);
    if (error) return { success: false, error: error.message };

    await writePlatformAuditLog({
      actorId: session.userId,
      actorEmail: session.email,
      action: businessId ? "client_linked_to_business" : "client_unlinked_from_business",
      targetTenantId: tenant.id,
      targetTenantName: tenant.name,
      metadata: { previous_business_id: tenant.business_id ?? null, business_id: businessId },
    });

    revalidatePath(`/platform/clients/${tenant.id}`);
    revalidatePath("/platform/tenants");
    return { success: true, businessId };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to update business link" };
  }
}
