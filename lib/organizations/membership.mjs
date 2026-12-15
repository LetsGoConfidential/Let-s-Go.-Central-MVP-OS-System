function organizationSlug(value) {
  const relation = Array.isArray(value) ? value[0] : value;
  if (!relation || typeof relation !== "object" || !("slug" in relation)) return undefined;
  return typeof relation.slug === "string" ? relation.slug : undefined;
}

export function resolveOrganizationMembership(memberships, requestedOrganizationId) {
  return (requestedOrganizationId
    ? memberships.find((membership) => membership.organization_id === requestedOrganizationId)
    : undefined)
    ?? memberships.find((membership) => organizationSlug(membership.organizations) === "lets-go-digitals")
    ?? memberships[0];
}
