<template>
  <v-card-text data-test="entra-sso-card">
    <v-divider class="mb-6"></v-divider>
    <h3 class="mb-2">{{ $t("Microsoft 365 sign-in inside sessions (certificate)") }}</h3>
    <v-progress-linear v-if="loading" indeterminate></v-progress-linear>
    <v-alert v-if="loadError" type="error" dense data-test="entra-sso-load-error">{{ loadError }}</v-alert>
    <div v-if="!loading && !loadError">
      <v-switch v-model="enabled" dense hide-details class="mt-0" :loading="saving" :disabled="saving" :label="$t('Allow single sign-on to Microsoft 365 inside sessions')"
        @change="toggle" data-test="entra-sso-enabled"></v-switch>
      <div class="text--secondary text-caption mb-3">
        {{ $t("Requires Microsoft Entra ID P1 (Microsoft 365 Business Premium, E3 or E5) with Conditional Access. Not supported with Security Defaults.") }}
      </div>

      <v-alert v-if="missingApps.length" type="warning" text dense data-test="entra-sso-missing-apps">
        {{ $t("These apps are missing from the organization's apps, so single sign-on will not work in them:") }}
        <b data-test="entra-sso-missing-list">{{ missingApps.join(", ") }}</b>
      </v-alert>

      <div class="mb-2">
        <v-btn small :disabled="!caAvailable || downloading" :loading="downloading" @click="downloadCa" data-test="entra-sso-download">
          <v-icon left small>mdi-download</v-icon>{{ $t("Download CA certificate (.cer)") }}
        </v-btn>
      </div>

      <div class="d-flex align-start">
        <v-text-field :value="crlUrl" :label="$t('CRL URL')" readonly outlined dense hide-details class="mr-2" data-test="entra-sso-crl"></v-text-field>
        <v-btn icon small class="mt-1" :disabled="!crlUrl" @click="copyCrl" :aria-label="$t('Copy')" data-test="entra-sso-crl-copy"><v-icon>mdi-content-copy</v-icon></v-btn>
      </div>

      <div class="mt-3 mb-1 font-weight-medium">
        {{ $t("Set up your Microsoft tenant") }}
        (<a :href="guideUrl" target="_blank" rel="noopener noreferrer" data-test="entra-sso-guide">{{ $t("setup guide") }}</a>)
      </div>
      <ol class="text-body-2" data-test="entra-sso-steps">
        <li>{{ $t('Upload the CA certificate to Entra "Certificate authorities" and set the CRL URL above.') }}</li>
        <li>{{ $t("Enable Certificate-based authentication for the Nubo users group, with protection level Multi-factor and username binding PrincipalName to userPrincipalName.") }}</li>
        <li>{{ $t("Add a Certificate issuer scoping policy for the Nubo CA, scoped to the Nubo users group.") }}</li>
        <li>{{ $t("Conditional Access must be used, not Security Defaults.") }}</li>
      </ol>

      <div class="text--secondary text-caption" data-test="entra-sso-counts">
        {{ $t("Active certificates") }}: <b data-test="entra-sso-active">{{ counts.active }}</b>,
        {{ $t("Revoked certificates") }}: <b data-test="entra-sso-revoked">{{ counts.revoked }}</b>
      </div>
    </div>
    <v-dialog v-model="offDialog" max-width="460" persistent>
      <v-card>
        <v-card-title>{{ $t("Turn off single sign-on?") }}</v-card-title>
        <v-card-text data-test="entra-sso-off-text">{{ $t("Turn off Microsoft 365 sign-in inside sessions? All certificates issued to this organization's users are revoked. Users stay signed in to Microsoft apps until their Microsoft sessions expire.") }}</v-card-text>
        <v-card-actions>
          <v-spacer></v-spacer>
          <v-btn text @click="cancelOff" data-test="entra-sso-off-cancel">{{ $t("Cancel") }}</v-btn>
          <v-btn color="error" text @click="confirmOff" data-test="entra-sso-off-ok">{{ $t("Turn off") }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
    <v-snackbar v-model="snackbar" :timeout="3000">{{ snackbarText }}</v-snackbar>
  </v-card-text>
</template>

<script>
import appUtils from "../modules/appUtils";

// Setup guide written separately; keep the URL in one place.
const GUIDE_URL = "https://docs.nubosoftware.com/entra-sso-setup";

export default {
  name: "EntraSsoCard",
  data: () => ({
    guideUrl: GUIDE_URL,
    loading: true,
    loadError: "",
    saving: false,
    offDialog: false,
    downloading: false,
    enabled: false,
    crlUrl: "",
    caAvailable: false,
    counts: { active: 0, revoked: 0 },
    missingApps: [],
    snackbar: false,
    snackbarText: "",
  }),
  methods: {
    errText(err, response) {
      if (response && response.data && response.data.message) return response.data.message;
      return (err && err.message) || this.$t("Error");
    },
    notify(text) {
      this.snackbarText = text;
      this.snackbar = true;
    },
    apply(r) {
      this.enabled = !!r.enabled;
      this.crlUrl = r.crlUrl || "";
      this.caAvailable = !!r.caAvailable;
      this.counts = { active: (r.counts && r.counts.active) || 0, revoked: (r.counts && r.counts.revoked) || 0 };
      this.missingApps = Array.isArray(r.missingApps) ? r.missingApps : [];
    },
    load() {
      this.loading = true;
      return appUtils
        .get({ url: "api/entra/sso" })
        .then((response) => {
          if (response.data.status != 1) {
            this.loadError = this.errText(null, response);
            return;
          }
          this.apply(response.data);
        })
        .catch((error) => {
          this.loadError = this.errText(error, error.response);
        })
        .finally(() => (this.loading = false));
    },
    toggle(value) {
      if (value === false) {
        this.offDialog = true; // turning off revokes every certificate: ask first
        return;
      }
      this.save(true);
    },
    cancelOff() {
      this.offDialog = false;
      this.enabled = true;
    },
    confirmOff() {
      this.offDialog = false;
      this.save(false);
    },
    save(value) {
      this.saving = true;
      appUtils
        .put({ url: "api/entra/sso", data: { enabled: !!value } })
        .then((response) => {
          if (response.data.status == 1) {
            this.apply(response.data);
            this.notify(this.$t("Saved"));
          } else {
            this.notify(this.errText(null, response));
            return this.load();
          }
        })
        .catch((error) => {
          this.notify(this.errText(error, error.response));
          return this.load();
        })
        .finally(() => (this.saving = false));
    },
    // The endpoint needs the admin's auth header, so a plain link would not work: fetch as a blob and save it.
    downloadCa() {
      this.downloading = true;
      appUtils
        .get({ url: "api/entra/sso/ca.cer", responseType: "blob" })
        .then((response) => {
          const dataurl = window.URL.createObjectURL(new Blob([response.data], { type: "application/pkix-cert" }));
          const link = document.createElement("a");
          link.href = dataurl;
          link.setAttribute("download", "nubo-ca.cer");
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          window.URL.revokeObjectURL(dataurl);
        })
        .catch((error) => this.notify(this.errText(error, error.response)))
        .finally(() => (this.downloading = false));
    },
    copyCrl() {
      const done = () => this.notify(this.$t("Copied"));
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(this.crlUrl).then(done, () => this.notify(this.$t("Error")));
        return;
      }
      const ta = document.createElement("textarea");
      ta.value = this.crlUrl;
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
        done();
      } catch (e) {
        this.notify(this.$t("Error"));
      }
      document.body.removeChild(ta);
    },
  },
  created() {
    this.load();
  },
};
</script>
