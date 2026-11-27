"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { requirePlatformAdmin } from "@/lib/auth/tenant";
import { createAdminClient } from "@/lib/supabase/admin";

function generateActivationCode(): string {
  const bytes = crypto.randomBytes(6).toString("hex").toUpperCase();
  return `SIMORA-${bytes.slice(0, 4)}-${bytes.slice(4, 8)}-${bytes.slice(8, 12)}`;
}

export async function createTenantAction(input: {
  name: string;
  slug: string;
  plan_id: "starter" | "growth" | "enterprise";
  status: "active" | "trial";
  device_limit: number;
  initial_device_name?: string;
  owner_email?: string;
}) {
  await requirePlatformAdmin();
  const admin = createAdminClient();
  if (!admin) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY is required for platform operations");
  }

  const name = input.name.trim();
  const slug = input.slug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

  if (!name || !slug) {
    throw new Error("اسم المتجر والمعرف (Slug) مطلوبان");
  }

  const { data: tenant, error: tErr } = await admin
    .from("tenants")
    .insert({ name, slug, status: input.status })
    .select("id, name, slug, status")
    .single();

  if (tErr || !tenant) {
    throw new Error(tErr?.message || "Failed to create tenant");
  }

  const { error: subErr } = await admin.from("tenant_subscriptions").insert({
    tenant_id: tenant.id,
    plan_id: input.plan_id,
    status: input.status === "trial" ? "trialing" : "active",
    device_limit: Math.max(1, input.device_limit || 1),
  });
  if (subErr) {
    throw new Error(subErr.message);
  }

  // Seed default tenant settings
  await admin.from("settings").insert([
    { tenant_id: tenant.id, key: "brand_name", value: name },
    { tenant_id: tenant.id, key: "currency", value: "EGP" },
    { tenant_id: tenant.id, key: "pos_schema_version", value: "1.0.0" },
    { tenant_id: tenant.id, key: "low_stock_threshold", value: 5 },
    { tenant_id: tenant.id, key: "paper_width", value: 80 },
    { tenant_id: tenant.id, key: "receipt_footer", value: "شكراً لتسوقكم معنا" },
    { tenant_id: tenant.id, key: "return_policy", value: "الاستبدال والاسترجاع خلال 14 يوماً بالفاتورة" },
  ]);

  let generatedCode: string | null = null;
  if (input.initial_device_name?.trim()) {
    generatedCode = generateActivationCode();
    await admin.from("licenses").insert({
      tenant_id: tenant.id,
      activation_code: generatedCode,
      device_name: input.initial_device_name.trim(),
      device_prefix: "P1",
      status: "unpaired",
    });
  }

  // Optionally attach existing auth user as tenant owner by email
  if (input.owner_email?.trim()) {
    const { data: usersPage } = await admin.auth.admin.listUsers({ perPage: 200 });
    const matchedUser = usersPage?.users?.find(
      (u) => u.email?.toLowerCase() === input.owner_email!.trim().toLowerCase()
    );
    if (matchedUser) {
      await admin.from("tenant_members").upsert(
        {
          tenant_id: tenant.id,
          user_id: matchedUser.id,
          role: "owner",
          is_active: true,
        },
        { onConflict: "tenant_id,user_id" }
      );
    }
  }

  revalidatePath("/platform/tenants");
  return { success: true, tenant, activation_code: generatedCode };
}

export async function toggleTenantStatusAction(tenantId: string, currentStatus: string) {
  await requirePlatformAdmin();
  const admin = createAdminClient();
  if (!admin) throw new Error("Missing service role key");

  const nextStatus = currentStatus === "suspended" ? "active" : "suspended";
  const { error } = await admin
    .from("tenants")
    .update({ status: nextStatus, updated_at: new Date().toISOString() })
    .eq("id", tenantId);

  if (error) throw new Error(error.message);
  revalidatePath("/platform/tenants");
  return { success: true, status: nextStatus };
}

export async function generateTenantLicenseAction(input: {
  tenant_id: string;
  device_name: string;
  device_prefix: string;
}) {
  await requirePlatformAdmin();
  const admin = createAdminClient();
  if (!admin) throw new Error("Missing service role key");

  const code = generateActivationCode();
  const { error } = await admin.from("licenses").insert({
    tenant_id: input.tenant_id,
    activation_code: code,
    device_name: input.device_name.trim() || "POS Terminal",
    device_prefix: (input.device_prefix.trim() || "P1").toUpperCase(),
    status: "unpaired",
  });

  if (error) throw new Error(error.message);
  revalidatePath("/platform/tenants");
  return { success: true, activation_code: code };
}

export async function revokeTenantLicenseAction(licenseId: string) {
  await requirePlatformAdmin();
  const admin = createAdminClient();
  if (!admin) throw new Error("Missing service role key");

  const { error } = await admin
    .from("licenses")
    .update({ status: "revoked" })
    .eq("id", licenseId);

  if (error) throw new Error(error.message);
  revalidatePath("/platform/tenants");
  return { success: true };
}
