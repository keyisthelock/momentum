/**
 * Optional Azure Key Vault bootstrap.
 *
 * The recommended production approach is App Service Key Vault *references*
 * (`@Microsoft.KeyVault(SecretUri=...)` app settings — see infrastructure/bicep), which
 * need no code. This loader is the alternative for hosts without that feature: when
 * KEY_VAULT_URL is set, it reads the mapped secrets with the app's Managed Identity
 * (DefaultAzureCredential) and places them in process.env *before* config is parsed.
 * Values that are already set in the environment always win.
 */
const SECRET_MAP: Record<string, string> = {
  'entra-client-secret': 'ENTRA_CLIENT_SECRET',
  'azure-openai-api-key': 'AZURE_OPENAI_API_KEY',
  'jobs-api-key': 'JOBS_API_KEY',
  'sql-password': 'AZURE_SQL_PASSWORD',
};

export async function loadKeyVaultSecrets(log: (msg: string) => void = console.log): Promise<void> {
  const vaultUrl = process.env.KEY_VAULT_URL?.trim();
  if (!vaultUrl) return;
  const [{ DefaultAzureCredential }, { SecretClient }] = await Promise.all([
    import('@azure/identity'),
    import('@azure/keyvault-secrets'),
  ]);
  const credential = new DefaultAzureCredential(
    process.env.AZURE_CLIENT_ID ? { managedIdentityClientId: process.env.AZURE_CLIENT_ID } : undefined,
  );
  const client = new SecretClient(vaultUrl, credential);
  let loaded = 0;
  for (const [secretName, envName] of Object.entries(SECRET_MAP)) {
    if (process.env[envName]) continue;
    try {
      const secret = await client.getSecret(secretName);
      if (secret.value) {
        process.env[envName] = secret.value;
        loaded += 1;
      }
    } catch (err) {
      const code = (err as { code?: string; statusCode?: number }).statusCode;
      if (code !== 404) throw err; // A missing optional secret is fine; anything else is a real failure.
    }
  }
  // Never log secret values — only how many were resolved.
  log(`[keyvault] resolved ${loaded} secret(s) from ${new URL(vaultUrl).host}`);
}
