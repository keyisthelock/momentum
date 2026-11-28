// App Service (Linux, Node 22) hosting the Express API and the built React app on one origin.

// App Service resolves these at runtime with the site's Managed Identity.
func kvRef(vault string, secret string) string => '@Microsoft.KeyVault(VaultName=${vault};SecretName=${secret})'

param location string
param tags object
param planName string
param siteName string
param sku string
param appInsightsConnectionString string
param keyVaultName string
param sqlServerFqdn string
param sqlDatabaseName string
param blobEndpoint string
param demoMode bool
param inProcessScheduler bool
param entraClientId string
param entraTenantId string
param azureOpenAiEndpoint string
param azureOpenAiDeployment string

var url = 'https://${siteName}.azurewebsites.net'

var baseSettings = [
  { name: 'NODE_ENV', value: 'production' }
  { name: 'APP_MODE', value: 'azure' }
  { name: 'PUBLIC_APP_URL', value: url }
  { name: 'TRUST_PROXY', value: '1' }
  { name: 'DB_DRIVER', value: 'mssql' }
  { name: 'AZURE_SQL_SERVER', value: sqlServerFqdn }
  { name: 'AZURE_SQL_DATABASE', value: sqlDatabaseName }
  { name: 'AZURE_SQL_AUTH', value: 'managed-identity' }
  { name: 'AUTO_MIGRATE', value: 'true' }
  { name: 'STORAGE_DRIVER', value: 'azure-blob' }
  { name: 'AZURE_STORAGE_ACCOUNT_URL', value: blobEndpoint }
  { name: 'AZURE_STORAGE_CONTAINER', value: 'avatars' }
  { name: 'APPLICATIONINSIGHTS_CONNECTION_STRING', value: appInsightsConnectionString }
  { name: 'JOBS_API_KEY', value: kvRef(keyVaultName, 'jobs-api-key') }
  { name: 'DEMO_MODE', value: string(demoMode) }
  { name: 'IN_PROCESS_SCHEDULER', value: string(inProcessScheduler) }
  { name: 'SCM_DO_BUILD_DURING_DEPLOYMENT', value: 'false' }
  { name: 'WEBSITE_NODE_DEFAULT_VERSION', value: '~22' }
]
var entraSettings = empty(entraClientId) ? [] : [
  { name: 'ENTRA_CLIENT_ID', value: entraClientId }
  { name: 'ENTRA_TENANT_ID', value: entraTenantId }
  { name: 'ENTRA_CLIENT_SECRET', value: kvRef(keyVaultName, 'entra-client-secret') }
  { name: 'ENTRA_REDIRECT_URI', value: '${url}/api/auth/microsoft/callback' }
]
var openAiSettings = empty(azureOpenAiEndpoint) ? [] : [
  { name: 'AZURE_OPENAI_ENDPOINT', value: azureOpenAiEndpoint }
  { name: 'AZURE_OPENAI_DEPLOYMENT', value: azureOpenAiDeployment }
  { name: 'AZURE_OPENAI_API_KEY', value: kvRef(keyVaultName, 'azure-openai-api-key') }
]

resource plan 'Microsoft.Web/serverfarms@2024-04-01' = {
  name: planName
  location: location
  tags: tags
  kind: 'linux'
  sku: { name: sku }
  properties: { reserved: true }
}

resource site 'Microsoft.Web/sites@2024-04-01' = {
  name: siteName
  location: location
  tags: tags
  kind: 'app,linux'
  identity: { type: 'SystemAssigned' }
  properties: {
    serverFarmId: plan.id
    httpsOnly: true
    keyVaultReferenceIdentity: 'SystemAssigned'
    siteConfig: {
      linuxFxVersion: 'NODE|22-lts'
      appCommandLine: 'node backend/dist/server.js'
      alwaysOn: sku != 'F1'
      ftpsState: 'Disabled'
      minTlsVersion: '1.2'
      http20Enabled: true
      healthCheckPath: '/api/health'
      appSettings: concat(baseSettings, entraSettings, openAiSettings)
    }
  }
}

// Disable basic-auth publishing credentials; deployments use Entra ID (GitHub OIDC).
resource scmBasicAuth 'Microsoft.Web/sites/basicPublishingCredentialsPolicies@2024-04-01' = {
  parent: site
  name: 'scm'
  properties: { allow: false }
}
resource ftpBasicAuth 'Microsoft.Web/sites/basicPublishingCredentialsPolicies@2024-04-01' = {
  parent: site
  name: 'ftp'
  properties: { allow: false }
}

output url string = url
output principalId string = site.identity.principalId
