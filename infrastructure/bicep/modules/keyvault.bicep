// Key Vault (RBAC mode). Apps read secrets through App Service Key Vault references using
// their Managed Identities. Optional secrets (Entra client secret, Azure OpenAI key) are
// added by you after deployment — see docs/azure-deployment.md.
param location string
param tags object
param name string
@secure()
param jobsApiKey string

resource vault 'Microsoft.KeyVault/vaults@2023-07-01' = {
  name: name
  location: location
  tags: tags
  properties: {
    tenantId: subscription().tenantId
    sku: { family: 'A', name: 'standard' }
    enableRbacAuthorization: true
    enableSoftDelete: true
    softDeleteRetentionInDays: 7
    publicNetworkAccess: 'Enabled'
  }
}

resource jobsKey 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: vault
  name: 'jobs-api-key'
  properties: { value: jobsApiKey, contentType: 'Shared secret for the reminder job endpoint' }
}

output name string = vault.name
output uri string = vault.properties.vaultUri
