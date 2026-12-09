import type { PoolClient } from "@neondatabase/serverless";
import { assertAdminTenureAllowsRoleChange } from "./admin-tenure";
import { hashEmail } from "./email";
import { lockTeamAdministration } from "./team-handover";
import { listMemberHubAccess, setMemberHubAccess } from "./hub-access";
import { notifyRemovedFromTeam, notifyRoleChanged } from "./membership-notices";

type OrgRole = "owner" | "admin" | "scout" | "viewer";

/**
 * The capabilities the /team/admin member editor manages. 0620 added two more
 * to the enum (`manage_budget`, `edit_docs`) that are granted from their own
 * surfaces (/budget and /doc-roles) under stricter rules, so they are
 * deliberately absent here — and every write below is scoped to this list.
 */
export const ORG_CAPABILITIES = [
  "manage_api_keys",
  "manage_team_settings",
  "manage_members",
  "manage_billing",
  "manage_scouting",
] as const;

export type OrgCapability = (typeof ORG_CAPABILITIES)[number];

export const CAPABILITY_LABELS: Record<OrgCapability, { title: string; description: string }> = {
  manage_scouting: {
    title: "Scouting lead",
    description: "Manage scouting forms, assignments, reports, sharing, formulas and data quality without team-wide administrator access.",
  },
  manage_api_keys: {
    title: "Manage API keys / connectors",
    description: "BYOK providers, TBA connectors, API budgets, and model routing controls.",
  },
  manage_team_settings: {
    title: "Manage team settings",
    description: "Authentication policy, active event context, and org preference toggles.",
  },
  manage_members: {
    title: "Manage members / invites",
    description: "Send, resend, and revoke invites. Does not grant capability admin rights.",
  },
  manage_billing: {
    title: "Manage billing",
    description: "Checkout and billing portal. Off by default — only owners may grant this.",
  },
};

function isCapability(value: string): value is OrgCapability {
  return (ORG_CAPABILITIES as readonly string[]).includes(value);
}

async function auditMembership(
  client: PoolClient,
  input: {
    orgId: string;
    actorUserId: string;
    action: string;
    email?: string;
    metadata?: Record<string, unknown>;
  },
) {
  await client.query(
    `INSERT INTO membership_audit_events(
      org_id,actor_user_id,action,target_email_hash,metadata
    ) VALUES($1,$2,$3,$4,$5::jsonb)`,
    [
      input.orgId,
      input.actorUserId,
      input.action,
      input.email ? hashEmail(input.email) : null,
      JSON.stringify(input.metadata ?? {}),
    ],
  );
}

export async function assertOrgCapability(
  client: PoolClient,
  orgId: string,
  capability: OrgCapability,
): Promise<void> {
  const result = await client.query<{ allowed: boolean }>(
    `SELECT has_org_capability($1::uuid, $2::org_capability) AS allowed`,
    [orgId, capability],
  );
  if (!result.rows[0]?.allowed) {
    throw new Error("Organization administrator access required");
  }
}

export async function listOrganizationMembers(
  client: PoolClient,
  orgId: string,
): Promise<
  Array<{
    userId: string;
    name: string;
    email: string;
    role: OrgRole;
    capabilities: OrgCapability[];
    joinedAt: string;
  }>
> {
  const members = await client.query<{
    userId: string;
    name: string;
    email: string;
    role: OrgRole;
    joinedAt: Date;
  }>(
    `SELECT m.user_id AS "userId", u.name, u.email, m.role, m.created_at AS "joinedAt"
     FROM memberships m
     JOIN users u ON u.id = m.user_id
     WHERE m.org_id = $1
     ORDER BY
       CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'scout' THEN 2 ELSE 3 END,
       u.name ASC`,
    [orgId],
  );
  const caps = await client.query<{ userId: string; capability: OrgCapability }>(
    `SELECT user_id AS "userId", capability
     FROM membership_capabilities
     WHERE org_id = $1`,
    [orgId],
  );
  const byUser = new Map<string, OrgCapability[]>();
  for (const row of caps.rows) {
    const list = byUser.get(row.userId) ?? [];
    list.push(row.capability);
    byUser.set(row.userId, list);
  }
  return members.rows.map((member) => ({
    ...member,
    joinedAt: member.joinedAt.toISOString(),
    capabilities: byUser.get(member.userId) ?? [],
  }));
}

export async function setMemberCapabilities(
  client: PoolClient,
  actorUserId: string,
  input: {
    orgId: string;
    userId: string;
    capabilities: OrgCapability[];
  },
) {
  const actor = await client.query<{ role: OrgRole }>(
    `SELECT role FROM memberships WHERE org_id = $1 AND user_id = $2`,
    [input.orgId, actorUserId],
  );
  if (!actor.rows[0] || !["owner", "admin"].includes(actor.rows[0].role)) {
    throw new Error("Organization administrator access required");
  }

  const target = await client.query<{ role: OrgRole; email: string }>(
    `SELECT m.role, u.email
     FROM memberships m JOIN users u ON u.id = m.user_id
     WHERE m.org_id = $1 AND m.user_id = $2`,
    [input.orgId, input.userId],
  );
  if (!target.rows[0]) throw new Error("Member not found");
  if (["owner", "admin"].includes(target.rows[0].role)) {
    throw new Error("Owners and admins already have full admin capabilities");
  }

  const unique = [...new Set(input.capabilities)];
  for (const capability of unique) {
    if (!isCapability(capability)) throw new Error(`Unknown capability: ${capability}`);
    if (capability === "manage_billing" && actor.rows[0].role !== "owner") {
      throw new Error("Only an owner may grant billing management");
    }
  }

  const before = await client.query<{ capability: OrgCapability }>(
    `SELECT capability FROM membership_capabilities WHERE org_id = $1 AND user_id = $2`,
    [input.orgId, input.userId],
  );

  // Scoped to the capabilities THIS editor manages. `manage_budget` and
  // `edit_docs` (0620) are granted elsewhere — edit_docs only by the owner —
  // and an unscoped delete here would both silently revoke them and be refused
  // by their RLS policies, failing the whole save for an admin.
  await client.query(
    `DELETE FROM membership_capabilities
      WHERE org_id = $1 AND user_id = $2 AND capability = ANY($3::org_capability[])`,
    [input.orgId, input.userId, [...ORG_CAPABILITIES]],
  );
  for (const capability of unique) {
    await client.query(
      `INSERT INTO membership_capabilities(org_id, user_id, capability, granted_by)
       VALUES ($1, $2, $3::org_capability, $4)`,
      [input.orgId, input.userId, capability, actorUserId],
    );
  }

  // A delegated lead must be able to reach every scouting tool even if the
  // person previously had a scout-only tab allowlist. Keep their other hubs.
  if (unique.includes("manage_scouting")) {
    const access = await listMemberHubAccess(client, input.orgId, input.userId);
    if (access.length) await setMemberHubAccess(client, actorUserId, {
      orgId: input.orgId, userId: input.userId,
      access: [...access.filter(row => row.hubId !== "competition"), { hubId: "competition", allowedTabIds: [] }],
    });
  }

  await auditMembership(client, {
    orgId: input.orgId,
    actorUserId,
    action: "member.capabilities.updated",
    email: target.rows[0].email,
    metadata: {
      userId: input.userId,
      before: before.rows.map((row) => row.capability),
      after: unique,
    },
  });
}

export async function setMemberRole(
  client: PoolClient,
  actorUserId: string,
  input: { orgId: string; userId: string; role: OrgRole },
) {
  if (!["admin", "scout", "viewer"].includes(input.role)) {
    throw new Error("Choose Mentor or coach, Student, or Parent or guest.");
  }
  await lockTeamAdministration(client, input.orgId);

  const actor = await client.query<{ role: OrgRole }>(
    `SELECT role FROM memberships WHERE org_id = $1 AND user_id = $2`,
    [input.orgId, actorUserId],
  );
  if (!actor.rows[0] || !["owner", "admin"].includes(actor.rows[0].role)) {
    throw new Error("Organization administrator access required");
  }

  const target = await client.query<{ role: OrgRole; email: string }>(
    `SELECT m.role, u.email
     FROM memberships m JOIN users u ON u.id = m.user_id
     WHERE m.org_id = $1 AND m.user_id = $2`,
    [input.orgId, input.userId],
  );
  if (!target.rows[0]) throw new Error("Member not found");
  const self = input.userId === actorUserId;
  // A second owner could be changed by nobody (QA A3-26). An owner may now change another
  // owner; the team keeps at least one owner, the person making the change. Your own owner
  // access changes only by handing the team over.
  if (target.rows[0].role === "owner" && (self || actor.rows[0].role !== "owner")) {
    throw new Error(
      self
        ? "To give up being owner, hand the team over to someone else first."
        : "Only another owner can change an owner's access.",
    );
  }
  if (target.rows[0].role === "admin" && actor.rows[0].role !== "owner" && !self) {
    throw new Error("Only the team owner can change another mentor or coach's access.");
  }
  // Only an owner makes someone a mentor or coach: a mentor promoting a parent to mentor, whom
  // other mentors then could not change back, made a second tier nobody chose (QA A3-26).
  if (input.role === "admin" && target.rows[0].role !== "admin" && actor.rows[0].role !== "owner") {
    throw new Error("Only the team owner can make someone a mentor or coach.");
  }

  await assertAdminTenureAllowsRoleChange(client, {
    orgId: input.orgId,
    targetCurrentRole: target.rows[0].role,
    nextRole: input.role,
  });

  const previousRole = target.rows[0].role;
  if (self && input.role !== "admin") {
    await auditMembership(client, {
      orgId: input.orgId, actorUserId, action: "member.stepped_down", email: target.rows[0].email,
      metadata: { userId: input.userId, before: previousRole, after: input.role },
    });
    await client.query(`DELETE FROM membership_capabilities WHERE org_id=$1 AND user_id=$2`, [input.orgId, input.userId]);
    await client.query(`UPDATE memberships SET role=$3::org_role WHERE org_id=$1 AND user_id=$2`, [input.orgId, input.userId, input.role]);
    return;
  }
  await client.query(
    `UPDATE memberships SET role = $3::org_role WHERE org_id = $1 AND user_id = $2`,
    [input.orgId, input.userId, input.role],
  );

  if (input.role === "admin") {
    // Same scoping as setMemberCapabilities: an admin holds every capability
    // implicitly, so these rows are redundant — but the owner-granted ones are
    // not this function's to delete.
    await client.query(
      `DELETE FROM membership_capabilities
        WHERE org_id = $1 AND user_id = $2 AND capability = ANY($3::org_capability[])`,
      [input.orgId, input.userId, [...ORG_CAPABILITIES]],
    );
  }

  await auditMembership(client, {
    orgId: input.orgId,
    actorUserId,
    action: input.role === "admin" ? "member.promoted_admin" : "member.role.updated",
    email: target.rows[0].email,
    metadata: { userId: input.userId, before: previousRole, after: input.role },
  });
  // They hear about it: a student lowered to Parent or guest only met "View only" refusals.
  await notifyRoleChanged(client, {
    orgId: input.orgId,
    actorUserId,
    userId: input.userId,
    role: input.role,
    previousRole,
  });
}

/**
 * Take someone off the team. The same guard rails as a role change: owners are never removed
 * here, nobody removes themselves this way, and only an owner removes an admin. Their account
 * stays theirs; the work they did stays with the team (the privacy policy says so).
 */
export async function removeMember(
  client: PoolClient,
  actorUserId: string,
  input: { orgId: string; userId: string; graduate?: boolean },
) {
  await lockTeamAdministration(client, input.orgId);
  const actor = await client.query<{ role: OrgRole }>(
    `SELECT role FROM memberships WHERE org_id = $1 AND user_id = $2`,
    [input.orgId, actorUserId],
  );
  if (!actor.rows[0] || !["owner", "admin"].includes(actor.rows[0].role)) {
    throw new Error("Organization administrator access required");
  }
  if (input.userId === actorUserId) throw new Error("You can't remove yourself from the team here.");

  const target = await client.query<{ role: OrgRole; email: string; name: string }>(
    `SELECT m.role, u.email,u.name
     FROM memberships m JOIN users u ON u.id = m.user_id
     WHERE m.org_id = $1 AND m.user_id = $2`,
    [input.orgId, input.userId],
  );
  if (!target.rows[0]) {
    if (input.graduate && (await client.query("SELECT 1 FROM team_alumni WHERE org_id=$1::uuid AND former_user_id=$2::uuid",[input.orgId,input.userId])).rowCount) return;
    throw new Error("Member not found");
  }
  // Another owner can be taken off by an owner (the one doing it stays); nobody else removes an owner.
  if (target.rows[0].role === "owner" && actor.rows[0].role !== "owner") {
    throw new Error("Only another owner can remove an owner from the team.");
  }
  if (target.rows[0].role === "admin" && actor.rows[0].role !== "owner") {
    throw new Error("Only the team owner can remove a mentor or coach.");
  }
  await assertAdminTenureAllowsRoleChange(client, { orgId: input.orgId, targetCurrentRole: target.rows[0].role, nextRole: "viewer" });

  if (input.graduate) {
    const display = target.rows[0].name?.trim();
    await client.query(`INSERT INTO team_alumni(org_id,former_user_id,full_name,added_by) VALUES($1::uuid,$2::uuid,$3::text,$4::uuid)
      ON CONFLICT(org_id,former_user_id) WHERE former_user_id IS NOT NULL DO NOTHING`,
      [input.orgId,input.userId,display && !display.includes("@") ? display : "Former team member",actorUserId]);
  }
  await client.query(`DELETE FROM membership_capabilities WHERE org_id = $1 AND user_id = $2`, [input.orgId, input.userId]);
  await client.query(`DELETE FROM memberships WHERE org_id = $1 AND user_id = $2`, [input.orgId, input.userId]);
  await auditMembership(client, {
    orgId: input.orgId,
    actorUserId,
    action: "member.removed",
    email: target.rows[0].email,
    metadata: { userId: input.userId, role: target.rows[0].role, alumni: Boolean(input.graduate) },
  });
  // After the audit row: the 0721 policy accepts the notice only right after this lead's removal.
  // No org_id on it, so the person still sees it once they can't open the team.
  await notifyRemovedFromTeam(client, { orgId: input.orgId, actorUserId, userId: input.userId });
}
