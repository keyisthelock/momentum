# Deploying Momentum to Azure

> **Cost warning.** These steps create Azure resources in *your* subscription. With the
> defaults (F1 App Service, Azure SQL free offer, Flex Consumption) the expected cost for a
> student project is **about USD 0–1 per month** — see [azure-cost.md](azure-cost.md).
> Nothing is created until you run the commands yourself. Delete everything afterwards
> with the [cleanup steps](#cleanup).

## Before you start

- An Azure subscription. **Note:** the *Azure for Students Starter* offer can't use the Azure
  SQL free offer; *Azure for Students* (with credit) and pay-as-you-go both can.
- [Azure CLI](https://learn.microsoft.com/cli/azure/install-azure-cli) 2.60+ (`az bicep` is included).
- Node.js 22.13+ and npm.
- Choose a region that offers Flex Consumption and the SQL free offer — e.g. `eastus`,
  `westeurope`, `centralindia`. Check with
  `az functionapp list-flexconsumption-locations -o table`.

## 1. Sign in and create a resource group

```bash
az login
az account set --subscription "<your subscription name or id>"
az group create --name rg-momentum --location centralindia
```

## 2. Fill in the parameters

Find your own Entra identity (you become the SQL administrator — no SQL password exists):

```bash
az ad signed-in-user show --query "{login:userPrincipalName, objectId:id}" -o table
```

Edit `infrastructure/bicep/main.bicepparam` and set `sqlEntraAdminLogin` and
`sqlEntraAdminObjectId`. Review the other options (SKU, demo mode, optional Entra sign-in
and Azure OpenAI).

## 3. Preview, then deploy the infrastructure

```bash
# See exactly what will be created (no changes made):
az deployment group what-if -g rg-momentum -p infrastructure/bicep/main.bicepparam -f infrastructure/bicep/main.bicep

# Create it:
az deployment group create -g rg-momentum -p infrastructure/bicep/main.bicepparam -f infrastructure/bicep/main.bicep \
  --query properties.outputs
```

Note the outputs (`webAppName`, `functionAppName`, `sqlServerFqdn`, `keyVaultName`).

## 4. Let the web app's identity use the database

Open the database in the Azure portal → **Query editor** → sign in with Microsoft Entra,
then run `database/scripts/grant-app-identity.sql` with `APP_NAME` replaced by your
`webAppName`. (If the query editor is blocked by the firewall, use **Set server firewall**
to add your client IP temporarily.)

## 5. Deploy the code

### Option A — GitHub Actions (recommended)

1. Push the repository to GitHub.
2. Create an Entra app registration for deployments and add a **federated credential** for
   your repository (`repo:<owner>/<repo>:environment:production`):
   ```bash
   az ad app create --display-name momentum-github-deploy
   # then in the portal: App registrations → momentum-github-deploy → Certificates & secrets
   #   → Federated credentials → GitHub Actions deploying Azure resources
   az role assignment create --assignee <appId> --role "Website Contributor" \
     --scope $(az group show -n rg-momentum --query id -o tsv)
   ```
3. In GitHub → Settings → Environments, create `production`. Add **variables** (not
   secrets — nothing here is sensitive): `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`,
   `AZURE_SUBSCRIPTION_ID`, `AZURE_WEBAPP_NAME`, `AZURE_FUNCTIONAPP_NAME`.
4. Run **Actions → Deploy to Azure → Run workflow**. It tests, builds, deploys the web app
   and the function app, then waits for `/api/health`.

### Option B — from your machine

```bash
npm ci && npm run build
mkdir -p release/backend release/frontend
cp -r backend/dist backend/package.json release/backend/
cp -r frontend/dist release/frontend/dist && cp -r database release/database
(cd release/backend && npm install --omit=dev --workspaces=false)
(cd release && zip -qr ../webapp.zip .)
az webapp deploy -g rg-momentum -n <webAppName> --src-path webapp.zip --type zip

# Functions
(cd azure-functions && npm run build)
func azure functionapp publish <functionAppName>   # Azure Functions Core Tools v4
```

On first start the API applies the database migrations automatically. Visit
`https://<webAppName>.azurewebsites.net` and create an account.

## 6. Optional features

### Sign in with Microsoft (Entra ID)

1. **App registrations → New registration**, redirect URI (Web):
   `https://<webAppName>.azurewebsites.net/api/auth/microsoft/callback`.
2. **Certificates & secrets → New client secret.** Store it in Key Vault — never in GitHub:
   ```bash
   az keyvault secret set --vault-name <keyVaultName> --name entra-client-secret --value "<secret>"
   ```
   (Your user needs the *Key Vault Secrets Officer* role on the vault to do this.)
3. Redeploy the Bicep with `entraClientId='<application (client) id>'`.

### AI coach (Azure OpenAI)

Create an Azure OpenAI resource and a chat model deployment, then:

```bash
az keyvault secret set --vault-name <keyVaultName> --name azure-openai-api-key --value "<key>"
```

Redeploy with `azureOpenAiEndpoint` and `azureOpenAiDeployment`. Users must still opt in
under **Settings → Privacy**. The coach only receives aggregate statistics.

### Demo account in Azure

Set `demoMode=true` and seed once from your machine using your own Entra login:

```bash
cd backend
DB_DRIVER=mssql AZURE_SQL_SERVER=<sqlServerFqdn> AZURE_SQL_DATABASE=momentum AZURE_SQL_AUTH=default \
NODE_ENV=production ALLOW_PRODUCTION_SEED=true npm run db:seed
```

## Monitoring

- **Application Insights → Live metrics / Failures / Performance** for the API.
- **Function app → Monitoring** for timer runs (a failed job call throws, so it shows as a
  failure you can alert on).
- **Log Analytics → Logs** (KQL), e.g. `requests | summarize count() by resultCode, bin(timestamp, 1h)`.

## Alternatives considered

| Option | Why not by default |
| --- | --- |
| Azure Container Apps | Great fit, but App Service is simpler to explain and has a free tier. |
| SQL Managed Instance / SQL on VM | Far more expensive; unnecessary for one small database. |
| Cosmos DB | The data is strongly relational with integrity rules; SQL fits better. |
| Private endpoints + VNet | Recommended for production; adds cost beyond a student budget. |

## Cleanup

Everything lives in one resource group, so deleting it removes all billable resources:

```bash
az group delete --name rg-momentum --yes --no-wait
# Key Vault is soft-deleted for 7 days; purge it to reuse the name immediately:
az keyvault purge --name <keyVaultName>
# Optional: remove the GitHub deployment app registration
az ad app delete --id <appId>
```

Check **Cost Management → Cost analysis** a day later to confirm nothing remains.
