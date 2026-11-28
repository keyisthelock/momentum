# Estimated operating cost

Estimates for the **default Bicep configuration**, for a single student / showcase
deployment with light use (a handful of users). Prices change and vary by region —
always confirm with the [Azure pricing calculator](https://azure.microsoft.com/pricing/calculator/)
and set a budget alert (below).

| Resource | Default configuration | Free allowance | Expected monthly cost |
| --- | --- | --- | --- |
| App Service | Linux **F1** (shared, 60 CPU-minutes/day, sleeps when idle) | F1 tier is free | **USD 0** |
| Azure SQL Database | Serverless GP, 2 vCore max, auto-pause after 60 min, **free offer** | 100,000 vCore-seconds + 32 GB data + 32 GB backup per month, per database (up to 10 per subscription) | **USD 0** — with `AutoPause` behaviour the database pauses instead of billing if the allowance runs out |
| Azure Functions | **Flex Consumption**, 512 MB instances, timer every 5 min (~8,640 runs/month, ~1 s each ≈ 4,300 GB-s) | 250,000 executions + 100,000 GB-s per month (on-demand) | **USD 0** |
| Blob Storage | StorageV2, LRS, Hot, a few MB of images + deployment packages | — | **< USD 0.10** |
| Key Vault | Standard, a few secrets, cached references | — | **< USD 0.05** (operations are billed per 10,000) |
| Application Insights + Log Analytics | Workspace-based, 30-day retention, **1 GB/day cap** | Log Analytics ingestion includes a free monthly allowance | **USD 0** at this volume |
| **Total** | | | **≈ USD 0 – 1 / month** |

### If you upgrade

| Change | Approximate extra cost |
| --- | --- |
| App Service **B1** (always on, no CPU quota, custom domains with TLS) | ~USD 13 / month |
| SQL free limit set to "continue using for additional charges" | pay-per-use vCore-seconds beyond the free amount |
| Azure OpenAI coach | pay-per-token; a few cents for occasional use |

### Notes on the free offers

- The **Azure SQL free offer** is not available on the *Azure for Students Starter* offer;
  it works on *Azure for Students* and pay-as-you-go.
- The F1 App Service plan sleeps when idle, so the first request after a pause takes a few
  seconds. The Functions timer keeps it warm during the day as a side effect.
- The serverless database auto-pauses after 60 minutes idle; the first query afterwards
  waits ~30–60 s while it resumes. The app's health check reflects this.

### Protect yourself with a budget alert

```bash
az consumption budget create --budget-name momentum-budget --amount 5 --time-grain Monthly \
  --resource-group rg-momentum --category Cost \
  --start-date $(date +%Y-%m-01) --end-date 2027-12-31
```

Or in the portal: **Cost Management → Budgets → Add** (USD 5, alert at 50% and 100%).

### Cleanup

`az group delete --name rg-momentum --yes` removes everything. See
[azure-deployment.md](azure-deployment.md#cleanup).
