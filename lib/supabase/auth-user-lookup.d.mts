type AuthUser = { id: string; email?: string | null };
type ListUsersPage = (pagination: { page: number; perPage: number }) => Promise<{
  data: { users: AuthUser[] };
  error: unknown | null;
}>;

export function findAuthUserByEmail(
  listUsers: ListUsersPage,
  email: string,
  pageSize?: number,
): Promise<{ user: AuthUser | null; error: unknown | null }>;
