// ─────────────────────────────────────────────────────────────────────────────
// Momentum — Azure infrastructure (Bicep)
//
//   Users → App Service (Express API + React build) → Azure SQL Database
//   Azure Functions (Flex Consumption) → timer → API reminder job
//   Blob Storage (profile pictures) · Key Vault (secrets) · App Insights (telemetry)
//
// Passwordless by design: the web app and function app use system-assigned Managed
// Identities for SQL, Blob Storage and Key Vault. SQL uses Microsoft Entra-only auth,
// so no database password exists anywhere.
//
// ⚠ Deploying this template creates billable resources. Defaults are chosen to cost
//   (close to) nothing for a student project — see docs/azure-cost.md — but you must
//   run the deployment yourself, deliberately. Nothing is provisioned automatically.
// ─────────────────────────────────────────────────────────────────────────────
targetScope = 'resourceGroup'

@description('Short name used to derive resource names (lowercase letters/numbers, 3–12 chars).')
@minLength(3)
@maxLength(12)
param appName string = 'momentum'

@description('Azure region. Choose one close to you that offers the Azure SQL free offer, e.g. centralindia, eastus, westeurope.')
param location string = resourceGroup().location

@description('App Service plan SKU. F1 is free (60 CPU minutes/day, no Always On); B1 is ~USD 13/month and always on.')
@allowed(['F1', 'B1', 'B2', 'P0v3'])
param appServiceSku string = 'F1'

@description('Use the Azure SQL Database free offer (100,000 vCore-seconds + 32 GB per month). The database auto-pauses for the rest of the month when the free amount is used up — it never bills.')
param useFreeSqlOffer bool = true

@description('Display name of the Microsoft Entra user or group that administers Azure SQL (usually you).')
param sqlEntraAdminLogin string

@description('Object ID of that Entra user/group: az ad signed-in-user show --query id -o tsv')
param sqlEntraAdminObjectId string

@description('Deploy the Azure Functions app that sends reminders on a schedule. If false, the API runs the reminder job in-process.')
param enableFunctions bool = true

@description('Expose the seeded demo account (labelled demo data). Recommended false for a real deployment.')
param demoMode bool = false

@description('Optional: Entra ID app registration client ID for "Sign in with Microsoft". Leave empty to disable.')
param entraClientId string = ''

@description('Optional: tenant for Microsoft sign-in (common, organizations, or a tenant ID).')
param entraTenantId string = 'common'

@description('Optional: Azure OpenAI endpoint for the opt-in AI coach. The API key goes into Key Vault as "azure-openai-api-key" (never here).')
param azureOpenAiEndpoint string = ''

@description('Optional: Azure OpenAI chat deployment name.')
param azureOpenAiDeployment string = ''

@secure()
@description('Shared secret the Functions timer uses to call the API job endpoint. Generated automatically; stored only in Key Vault.')
param jobsApiKey string = newGuid()

param tags object = {
  app: 'momentum'
  environment: 'student'
}

var suffix = uniqueString(resourceGroup().id, appName)
var names = {
  logs: 'log-${appName}-${suffix}'
  insights: 'appi-${appName}-${suffix}'
  storage: toLower(take('st${appName}${suffix}', 24))
  keyVault: take('kv-${appName}-${suffix}', 24)
  sqlServer: 'sql-${appName}-${suffix}'
  sqlDb: 'momentum'
  plan: 'asp-${appName}-${suffix}'
  web: 'app-${appName}-${suffix}'
  funcPlan: 'fcp-${appName}-${suffix}'
  func: 'func-${appName}-${suffix}'
}

module monitoring 'modules/monitoring.bicep' = {
  name: 'monitoring'
  params: { location: location, tags: tags, workspaceName: names.logs, insightsName: names.insights }
}

module storage 'modules/storage.bicep' = {
  name: 'storage'
  params: { location: location, tags: tags, name: names.storage }
}

module keyVault 'modules/keyvault.bicep' = {
  name: 'keyvault'
  params: { location: location, tags: tags, name: names.keyVault, jobsApiKey: jobsApiKey }
}

module sql 'modules/sql.bicep' = {
  name: 'sql'
  params: {
    location: location
    tags: tags
    serverName: names.sqlServer
    databaseName: names.sqlDb
    useFreeOffer: useFreeSqlOffer
    entraAdminLogin: sqlEntraAdminLogin
    entraAdminObjectId: sqlEntraAdminObjectId
  }
}

module web 'modules/web.bicep' = {
  name: 'web'
  params: {
    location: location
    tags: tags
    planName: names.plan
    siteName: names.web
    sku: appServiceSku
    appInsightsConnectionString: monitoring.outputs.connectionString
    keyVaultName: keyVault.outputs.name
    sqlServerFqdn: sql.outputs.serverFqdn
    sqlDatabaseName: names.sqlDb
    blobEndpoint: storage.outputs.blobEndpoint
    demoMode: demoMode
    inProcessScheduler: !enableFunctions
    entraClientId: entraClientId
    entraTenantId: entraTenantId
    azureOpenAiEndpoint: azureOpenAiEndpoint
    azureOpenAiDeployment: azureOpenAiDeployment
  }
}

module functions 'modules/functions.bicep' = if (enableFunctions) {
  name: 'functions'
  params: {
    location: location
    tags: tags
    planName: names.funcPlan
    siteName: names.func
    storageAccountName: storage.outputs.name
    blobEndpoint: storage.outputs.blobEndpoint
    deploymentContainer: storage.outputs.deploymentContainer
    appInsightsConnectionString: monitoring.outputs.connectionString
    keyVaultName: keyVault.outputs.name
    apiUrl: web.outputs.url
  }
}

module roles 'modules/roles.bicep' = {
  name: 'roles'
  params: {
    storageAccountName: storage.outputs.name
    keyVaultName: keyVault.outputs.name
    webPrincipalId: web.outputs.principalId
    functionsPrincipalId: enableFunctions ? functions!.outputs.principalId : ''
  }
}

output webAppUrl string = web.outputs.url
output webAppName string = names.web
output functionAppName string = enableFunctions ? names.func : ''
output sqlServerFqdn string = sql.outputs.serverFqdn
output sqlDatabaseName string = names.sqlDb
output keyVaultName string = keyVault.outputs.name
output storageAccountName string = storage.outputs.name
output nextStep string = 'Grant the web app access to SQL: run database/scripts/grant-app-identity.sql against ${names.sqlDb}, replacing APP_NAME with ${names.web}.'
