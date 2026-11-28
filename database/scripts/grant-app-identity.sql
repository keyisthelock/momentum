-- Run ONCE after `az deployment group create`, connected to the Momentum database as the
-- Microsoft Entra admin you set in the Bicep parameters (e.g. in the Azure portal Query
-- editor, Azure Data Studio, or `sqlcmd -G`). Replace APP_NAME with the web app's name
-- (the `webAppName` deployment output).
--
-- This creates a contained database user for the App Service Managed Identity. The app
-- then connects with no password. db_ddladmin lets it apply schema migrations on startup;
-- remove it after the first deployment if you prefer to run migrations manually.

CREATE USER [APP_NAME] FROM EXTERNAL PROVIDER;
ALTER ROLE db_datareader ADD MEMBER [APP_NAME];
ALTER ROLE db_datawriter ADD MEMBER [APP_NAME];
ALTER ROLE db_ddladmin  ADD MEMBER [APP_NAME];
