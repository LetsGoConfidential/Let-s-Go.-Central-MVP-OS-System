type OrganizationMembership = { organization_id: string; organizations?: unknown };
export function resolveOrganizationMembership<T extends OrganizationMembership>(memberships: readonly T[], requestedOrganizationId?: string): T | undefined;
