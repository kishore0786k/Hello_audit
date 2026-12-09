# Google Drive setup

The app uses an OAuth 2.0 **Desktop app** client ID. The client ID is public; do not add a client secret.

1. In Google Cloud Console, create/select a project, enable the Google Drive API, and configure its OAuth consent screen.
2. Create an OAuth client ID with application type **Desktop app**.
3. Set `SUPPLIER_LEDGER_GOOGLE_CLIENT_ID` before launching the app, or replace the placeholder in `electron/google-drive-config.cjs` and rebuild the installer.

The app requests only the `drive.file`, `openid`, and `email` scopes. It stores the refresh token encrypted with Electron `safeStorage` in the app's user data directory. Choosing **Change account** starts Google sign-in with the account chooser; the existing connection stays active until the new sign-in succeeds.
