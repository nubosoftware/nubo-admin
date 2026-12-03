import appData from "./appData";
import appUtils from "./appUtils";

// Microsoft sign-in to the admin portal (MSAL popup). The id token is returned to the caller and
// never stored here (MSAL runs with an in-memory cache). Never log it.
// MSAL is loaded on demand (separate chunk), so the login page does not ship it when the feature is off.

function fail(code) {
  const e = new Error(code);
  e.code = code;
  return e;
}

export default {
  // -> { microsoftLogin: false } or { microsoftLogin: true, clientId, authority }.
  // Any failure means "off": the login page stays as it is without Microsoft sign-in.
  async getConfig() {
    try {
      const r = await appUtils.post({ url: "api/auth/config", data: {} });
      if (r.data && r.data.status == 1 && r.data.microsoftLogin && r.data.clientId && r.data.authority) {
        return { microsoftLogin: true, clientId: r.data.clientId, authority: r.data.authority };
      }
    } catch (err) {
      // ignore
    }
    return { microsoftLogin: false };
  },

  // -> id token string. Rejects with an Error whose .code is one of:
  // nonce_unavailable (40), nonce_invalid (41), cancelled, failed
  async signIn(cfg) {
    // test hook: only consulted when a test sets it; never set in production
    if (typeof window !== "undefined" && typeof window.__nuboMsLoginStub === "function") {
      return window.__nuboMsLoginStub(cfg);
    }
    let nonce;
    try {
      const r = await appUtils.post({ url: "api/auth/entraNonce", data: { deviceid: appData.deviceid } });
      if (r.data.status == 40) throw fail("nonce_unavailable");
      if (r.data.status != 1 || !r.data.nonce) throw fail("nonce_invalid");
      nonce = r.data.nonce;
    } catch (err) {
      if (err.code) throw err;
      throw fail("nonce_unavailable");
    }
    try {
      const { PublicClientApplication } = await import(/* webpackChunkName: "msal" */ "@azure/msal-browser");
      const pca = new PublicClientApplication({
        auth: {
          clientId: cfg.clientId,
          authority: cfg.authority,
          knownAuthorities: [new URL(cfg.authority).host],
          redirectUri: window.location.origin + "/html/admin/msal-redirect.html",
        },
        cache: { cacheLocation: "memoryStorage" },
      });
      await pca.initialize();
      const result = await pca.loginPopup({
        scopes: ["openid", "profile", "email"],
        nonce,
        prompt: "select_account",
        redirectUri: window.location.origin + "/html/admin/msal-redirect.html",
      });
      if (!result || !result.idToken) throw fail("failed");
      return result.idToken;
    } catch (err) {
      if (err.code === "failed") throw err;
      const c = err && err.errorCode;
      if (c === "user_cancelled" || c === "popup_window_error" || c === "empty_window_error" || c === "interaction_in_progress") {
        throw fail("cancelled");
      }
      throw fail("failed");
    }
  },
};
