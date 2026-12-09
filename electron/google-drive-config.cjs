module.exports = {
  clientId:
    process.env.SUPPLIER_LEDGER_GOOGLE_CLIENT_ID?.trim() ||
    "REPLACE_WITH_GOOGLE_DESKTOP_OAUTH_CLIENT_ID.apps.googleusercontent.com",
};
