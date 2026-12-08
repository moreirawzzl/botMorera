export function permissionRequiresAdmin(command, permissions, canonicalize = value => value) {
  if (typeof command !== 'string' || !permissions || typeof permissions !== 'object' || Array.isArray(permissions)) return false;
  const target = canonicalize(command);
  if (typeof target !== 'string' || !target) return false;
  return Object.entries(permissions).some(([configured, role]) =>
    role === 'admins' && canonicalize(configured) === target
  );
}
