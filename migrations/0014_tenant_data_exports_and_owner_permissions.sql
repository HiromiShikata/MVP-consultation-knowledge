CREATE TABLE tenant_data_exports (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  requested_by_user_id TEXT NOT NULL,
  status TEXT NOT NULL,
  object_key TEXT,
  requested_at_iso TEXT NOT NULL,
  expires_at_iso TEXT
);

UPDATE roles
SET permissions_json = (
  SELECT json_group_array(permission)
  FROM (
    SELECT value AS permission FROM json_each(roles.permissions_json)
    UNION
    SELECT value AS permission FROM json_each('["manageContract","exportTenantData","manageIdentityProvider"]')
  )
)
WHERE fixed = 'owner';
