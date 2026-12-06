import { describe, it, expect } from "vitest";
import { isBootstrapSuperAdminEmail } from "../lib/auth/super-admin";
import fs from "node:fs";
import path from "node:path";

describe("Super Admin Authentication & Bootstrap Guard", () => {
  it("recognizes bootstrap emails case-insensitively and rejects non-admin emails", () => {
    const prev = process.env.SUPER_ADMIN_EMAILS;
    process.env.SUPER_ADMIN_EMAILS = "boss@911systems.io, ops@911systems.io";

    expect(isBootstrapSuperAdminEmail("BOSS@911systems.io")).toBe(true);
    expect(isBootstrapSuperAdminEmail("ops@911systems.io")).toBe(true);
    expect(isBootstrapSuperAdminEmail("client-owner@shop.com")).toBe(false);
    expect(isBootstrapSuperAdminEmail("")).toBe(false);
    expect(isBootstrapSuperAdminEmail(null)).toBe(false);

    process.env.SUPER_ADMIN_EMAILS = prev;
  });

  it("never exposes SUPABASE_SERVICE_ROLE_KEY in client components under /platform", () => {
    const platformDir = path.join(process.cwd(), "app", "platform");
    const files: string[] = [];
    function walk(dir: string) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith(".tsx") || entry.name.endsWith(".ts")) files.push(full);
      }
    }
    walk(platformDir);

    for (const f of files) {
      const content = fs.readFileSync(f, "utf8");
      if (content.includes('"use client"') || content.includes("'use client'")) {
        expect(content).not.toContain("SUPABASE_SERVICE_ROLE_KEY");
        expect(content).not.toContain("createAdminClient");
      }
    }
  });
});

describe("Super Admin Server Actions Authorization & Audit Trail", () => {
  it("requires Super Admin and writes audit logs in platform actions", () => {
    const actionsPath = path.join(process.cwd(), "app", "platform", "(authenticated)", "actions.ts");
    const content = fs.readFileSync(actionsPath, "utf8");
    expect(content).toContain("await requireSuperAdmin()");
    expect(content).toContain("writePlatformAuditLog");
    expect(content).toContain("client_and_owner_created");
    expect(content).toContain("client_suspended");
    expect(content).toContain("device_revoked");
    expect(content).toContain("Device limit reached");
  });
});
