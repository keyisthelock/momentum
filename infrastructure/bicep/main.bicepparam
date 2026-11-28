using './main.bicep'

// Student-friendly defaults. Fill in your own Entra admin before deploying:
//   az ad signed-in-user show --query "{name:userPrincipalName, id:id}" -o table
param appName = 'momentum'
param appServiceSku = 'F1'
param useFreeSqlOffer = true
param enableFunctions = true
param demoMode = false
param sqlEntraAdminLogin = '<your-upn@example.com>'
param sqlEntraAdminObjectId = '<your-entra-object-id>'
