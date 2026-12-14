export async function findAuthUserByEmail(listUsers, email, pageSize = 1000) {
  const normalizedEmail = email.trim().toLowerCase();

  for (let page = 1; ; page += 1) {
    const { data, error } = await listUsers({ page, perPage: pageSize });
    if (error) return { user: null, error };

    const users = data?.users ?? [];
    const user = users.find((candidate) => candidate.email?.trim().toLowerCase() === normalizedEmail);
    if (user) return { user, error: null };
    if (users.length < pageSize) return { user: null, error: null };
  }
}
