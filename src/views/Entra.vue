<template>
  <v-card color="bg" class="entra-page">
    <v-card-title>{{ $t("Microsoft Entra ID") }}</v-card-title>
    <v-progress-linear v-if="loading" indeterminate></v-progress-linear>
    <v-card-text v-if="!loading">
      <v-alert v-if="loadError" type="error" dense data-test="entra-load-error">{{ loadError }}</v-alert>

      <v-form ref="form" v-model="valid" @submit.prevent="save">
        <h3 class="mb-2">{{ $t("Credentials") }}</h3>
        <v-text-field
          v-model="tenantId"
          :label="$t('Tenant ID')"
          :rules="[rules.required]"
          outlined dense
          data-test="entra-tenant"
        ></v-text-field>
        <v-text-field
          v-model="clientId"
          :label="$t('Client ID')"
          :rules="[rules.required]"
          outlined dense
          data-test="entra-client"
        ></v-text-field>
        <v-text-field
          v-model="clientSecret"
          :label="$t('Client secret')"
          :placeholder="hasSecret ? $t('Saved - leave empty to keep') : ''"
          :persistent-placeholder="hasSecret"
          :rules="hasSecret ? [] : [rules.required]"
          type="password"
          autocomplete="new-password"
          outlined dense
          data-test="entra-secret"
        ></v-text-field>
        <v-alert type="info" text dense class="mb-4" data-test="entra-permissions">
          {{ $t("Grant the app registration these Microsoft Graph application permissions (admin consent required):") }}
          <b>GroupMember.Read.All</b>, <b>User.Read.All</b>
        </v-alert>

        <h3 class="mb-2">{{ $t("Email domains") }}</h3>
        <div class="mb-2" data-test="entra-domains">
          <v-chip v-for="d in domains" :key="d" class="mr-1 mb-1" :close="canEditDomains && !isMainDomain(d)" :data-test="'entra-domain-' + d" @click:close="askRemoveDomain(d)">{{ d }}</v-chip>
          <span v-if="domains.length == 0">{{ appData.mainDomain }} ({{ $t("organization domain") }})</span>
        </div>
        <div v-if="canEditDomains" class="d-flex align-center">
          <v-text-field v-model="newDomain" :label="$t('Add email domain')" outlined dense hide-details class="mr-2"
            @keyup.enter="addDomain" data-test="entra-new-domain"></v-text-field>
          <v-btn small :disabled="!newDomain || !configured || !!loadError" @click="addDomain" data-test="entra-add-domain">{{ $t("Add") }}</v-btn>
        </div>
        <div v-else class="text--secondary text-caption">{{ $t("Only a super administrator can change the email domains.") }}</div>

        <h3 class="mt-4 mb-2">{{ $t("Sync options") }}</h3>
        <v-checkbox v-model="deltaSync" dense hide-details :label="$t('Delta sync (only changes since the last sync)')"
          @change="v => { if (v) nestedGroups = false }" data-test="entra-delta"></v-checkbox>
        <v-checkbox v-model="nestedGroups" dense hide-details :label="$t('Include nested groups')" :disabled="syncAllUsers"
          @change="v => { if (v) deltaSync = false }" data-test="entra-nested"></v-checkbox>
        <div class="text--secondary text-caption mb-2">
          {{ $t("The two options are mutually exclusive. With delta sync select every group to sync, including nested ones.") }}
        </div>

        <v-checkbox v-model="syncAllUsers" dense hide-details class="mt-4" :label="$t('Sync all users in the tenant')"
          @change="onSyncAllUsers" data-test="entra-all-users"></v-checkbox>
        <div v-if="syncAllUsers" class="text--secondary text-caption mb-2" data-test="entra-all-users-hint">
          {{ $t("Guest users are not synced. Selected groups are kept, but ignored while all users are synced.") }}
        </div>

        <h3 class="mt-4 mb-2">{{ $t("Groups to sync") }}</h3>
        <v-autocomplete
          v-model="pickedGroup"
          :items="groupItems"
          :loading="groupLoading"
          :search-input.sync="groupSearch"
          item-text="displayName"
          item-value="id"
          :label="$t('Search Entra groups')"
          :disabled="!configured || syncAllUsers"
          :hint="configured ? '' : $t('Save the credentials first to search groups')"
          persistent-hint
          no-filter
          clearable
          outlined dense
          @focus="loadFirstGroups"
          @change="addGroup"
          data-test="entra-group-search"
        >
          <template v-slot:no-data>
            <v-list-item>
              <v-list-item-content>
                <v-list-item-title data-test="entra-group-nodata">{{ groupLoading ? $t("Searching...") : $t("No groups found") }}</v-list-item-title>
              </v-list-item-content>
            </v-list-item>
          </template>
        </v-autocomplete>
        <div class="mt-2" data-test="entra-selected-groups">
          <v-chip v-for="id in selectedGroups" :key="id" class="mr-1 mb-1" :close="!syncAllUsers" :disabled="syncAllUsers" @click:close="askRemoveGroup(id)">{{ groupLabel(id) }}</v-chip>
          <span v-if="selectedGroups.length == 0" class="text--secondary">{{ $t("No groups selected") }}</span>
        </div>

        <div class="mt-4">
          <v-btn color="primary" type="submit" :loading="saving" :disabled="!valid || !!loadError" data-test="entra-save">{{ $t("Save") }}</v-btn>
        </div>
      </v-form>

      <v-divider class="my-6"></v-divider>

      <h3 class="mb-2">{{ $t("Synchronization") }}</h3>
      <div v-if="configured" data-test="entra-last-sync">
        <div v-if="lastSyncTime">
          {{ $t("Last sync") }}: {{ formatTime(lastSyncTime) }} - {{ $t("mode") }}: {{ $t(lastSyncMode || "") }},
          <b>{{ $t(lastSyncStatus || "") }}</b><span v-if="lastSyncMessage"> - {{ lastSyncMessage }}</span>
        </div>
        <div v-else>{{ $t("Not synced yet") }}</div>
        <div v-if="lastFullSyncTime">{{ $t("Last full sync") }}: {{ formatTime(lastFullSyncTime) }}</div>
      </div>
      <div class="mt-2">
        <v-btn color="primary" :loading="syncing" :disabled="!configured || !!loadError" @click="syncNow(false)" data-test="entra-sync">{{ $t("Sync now") }}</v-btn>
      </div>
      <v-alert v-if="syncResult" :type="syncResult.type" dense text class="mt-2" data-test="entra-sync-result">{{ syncResult.text }}</v-alert>

      <v-divider class="my-6"></v-divider>
      <v-btn color="error" outlined :disabled="!configured || !!loadError" @click="removeDialog = true" data-test="entra-remove">{{ $t("Remove Entra configuration") }}</v-btn>
    </v-card-text>

    <v-card-text data-test="entra-signin-card">
      <v-divider class="mb-6"></v-divider>
      <h3 class="mb-2">{{ $t("Microsoft sign-in") }}</h3>
      <v-progress-linear v-if="signinLoading" indeterminate></v-progress-linear>
      <v-alert v-if="signinLoadError" type="error" dense data-test="entra-signin-load-error">{{ signinLoadError }}</v-alert>
      <div v-if="!signinLoading && !signinLoadError">
        <v-alert v-if="!signinClientIdConfigured" type="warning" text dense data-test="entra-signin-notconfigured">
          {{ $t("Microsoft sign-in is not configured on this Nubo server. Contact your Nubo administrator.") }}
        </v-alert>
        <v-switch v-model="signinEnabled" dense hide-details class="mt-0" :label="$t('Allow Microsoft sign-in in the Nubo apps')"
          data-test="entra-signin-enabled"></v-switch>
        <div class="text--secondary text-caption mb-2">
          {{ $t("Users of your organization can activate the Nubo app by signing in with Microsoft. Only users already defined in Nubo can sign in.") }}
        </div>
        <v-switch v-model="signinAdminEnabled" dense hide-details class="mt-0" :label="$t('Allow Microsoft sign-in to the admin portal')"
          data-test="entra-signin-admin-enabled"></v-switch>
        <v-alert v-if="!signinAdminLoginConfigured" type="warning" text dense class="mt-2" data-test="entra-signin-admin-notconfigured">
          {{ $t("Microsoft sign-in to the admin portal is not configured on this Nubo server. Contact your Nubo administrator.") }}
        </v-alert>
        <div class="text--secondary text-caption mb-2">
          {{ $t("Nubo administrators of your organization can sign in to the admin portal with Microsoft. Only users already defined as administrators in Nubo can sign in.") }}
        </div>
        <v-form ref="signinForm" v-model="signinValid" @submit.prevent="saveSignin">
          <div v-for="(t, i) in signinTenants" :key="i" class="d-flex align-start">
            <v-text-field v-model="signinTenants[i]" :label="$t('Microsoft tenant ID')" :rules="[signinRule]" outlined dense class="mr-2"
              :data-test="'entra-signin-tenant-' + i"></v-text-field>
            <v-btn icon small class="mt-1" @click="removeSigninTenant(i)" :data-test="'entra-signin-remove-' + i" :aria-label="$t('Remove')"><v-icon>mdi-close</v-icon></v-btn>
          </div>
          <v-btn small class="mb-3" :disabled="signinTenants.length >= 10" @click="addSigninTenant" data-test="entra-signin-add">{{ $t("Add tenant ID") }}</v-btn>
          <div v-if="signinConsentLinks.length" class="mb-3">
            {{ $t("Before users can sign in, a Microsoft administrator of the tenant must grant consent:") }}
            <div v-for="l in signinConsentLinks" :key="l.tid">
              <a :href="l.url" target="_blank" rel="noopener noreferrer" data-test="entra-signin-consent">{{ $t("Grant admin consent") }}</a>
              <span class="text--secondary text-caption ml-1">({{ l.tid }})</span>
            </div>
          </div>
          <div>
            <v-btn color="primary" type="submit" :loading="signinSaving" :disabled="!signinValid || !signinCanSave" data-test="entra-signin-save">{{ $t("Save") }}</v-btn>
          </div>
        </v-form>
      </div>
    </v-card-text>

    <entra-sso-card></entra-sso-card>

    <v-dialog v-model="removeDialog" max-width="420">
      <v-card>
        <v-card-title>{{ $t("Remove Entra configuration?") }}</v-card-title>
        <v-card-text>{{ $t("Synced users and groups are kept, but no longer synchronized.") }}</v-card-text>
        <v-card-actions>
          <v-spacer></v-spacer>
          <v-btn text @click="removeDialog = false">{{ $t("Cancel") }}</v-btn>
          <v-btn color="error" text @click="removeConfig" data-test="entra-remove-ok">{{ $t("Remove") }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="groupDialog" max-width="420">
      <v-card>
        <v-card-title>{{ $t("Remove group from sync?") }}</v-card-title>
        <v-card-text>{{ $t("Users who belong only to this group will be disabled at the next sync.") }}
          <b data-test="entra-group-remove-name">{{ groupLabel(groupToRemove) }}</b></v-card-text>
        <v-card-actions>
          <v-spacer></v-spacer>
          <v-btn text @click="groupDialog = false">{{ $t("Cancel") }}</v-btn>
          <v-btn color="error" text @click="removeGroup" data-test="entra-group-remove-ok">{{ $t("Remove") }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="modeDialog" max-width="460" persistent>
      <v-card>
        <v-card-title>{{ syncAllUsers ? $t("Sync all users in the tenant?") : $t("Sync only the selected groups?") }}</v-card-title>
        <v-card-text data-test="entra-mode-text">{{ syncAllUsers
          ? $t("At the next sync, the Entra groups synced to Nubo are kept with their apps, but their members are removed. Every user of the tenant in the allowed email domains is synced. Guest users are not synced, and existing guest users will be disabled.")
          : $t("At the next sync, users who are not in a selected group will be disabled.") }}</v-card-text>
        <v-card-actions>
          <v-spacer></v-spacer>
          <v-btn text @click="cancelMode" data-test="entra-mode-cancel">{{ $t("Cancel") }}</v-btn>
          <v-btn color="primary" text @click="confirmMode" data-test="entra-mode-ok">{{ $t("Continue") }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="domainDialog" max-width="420">
      <v-card>
        <v-card-title>{{ $t("Remove email domain?") }}</v-card-title>
        <v-card-text data-test="entra-domain-remove-text">{{ $t("Users with this domain will be disabled at the next sync.") }}
          <b>{{ domainToRemove }}</b></v-card-text>
        <v-card-actions>
          <v-spacer></v-spacer>
          <v-btn text @click="domainDialog = false">{{ $t("Cancel") }}</v-btn>
          <v-btn color="error" text @click="removeDomain" data-test="entra-domain-remove-ok">{{ $t("Remove") }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="blockedDialog" max-width="460">
      <v-card>
        <v-card-title>{{ $t("Sync blocked") }}</v-card-title>
        <v-card-text data-test="entra-blocked-text">{{ blockedText }}</v-card-text>
        <v-card-actions>
          <v-spacer></v-spacer>
          <v-btn text @click="blockedDialog = false">{{ $t("Cancel") }}</v-btn>
          <v-btn color="error" text @click="syncNow(true)" data-test="entra-force-sync">{{ $t("Run anyway") }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-snackbar v-model="snackbar" :timeout="3000">{{ snackbarText }}</v-snackbar>
  </v-card>
</template>

<script>
import appData from "../modules/appData";
import appUtils from "../modules/appUtils";
import EntraSsoCard from "../components/EntraSsoCard.vue";


const GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export default {
  name: "EntraDirectory",
  components: { EntraSsoCard },
  data: () => ({
    appData,
    loading: true,
    loadError: "",
    valid: true,
    saving: false,
    syncing: false,
    configured: false,
    canEditDomains: false,
    tenantId: "",
    clientId: "",
    clientSecret: "",
    hasSecret: false,
    domains: [],
    newDomain: "",
    deltaSync: false,
    nestedGroups: false,
    syncAllUsers: false,
    savedSyncAllUsers: false,
    modeDialog: false,
    selectedGroups: [],
    groupNames: {},
    groupCounts: {},
    groupItems: [],
    groupSearch: "",
    groupLoading: false,
    groupsLoaded: false,
    groupReq: 0,
    pickedGroup: null,
    groupDialog: false,
    groupToRemove: null,
    domainDialog: false,
    domainToRemove: null,
    removeDialog: false,
    blockedDialog: false,
    blockedText: "",
    lastSyncTime: null,
    lastFullSyncTime: null,
    lastSyncMode: null,
    lastSyncStatus: null,
    lastSyncMessage: null,
    syncResult: null,
    snackbar: false,
    snackbarText: "",
    searchTimer: null,
    signinLoading: true,
    signinLoadError: "",
    signinSaving: false,
    signinValid: true,
    signinEnabled: false,
    signinAdminEnabled: false,
    signinAdminLoginConfigured: true,
    signinTenants: [""],
    signinClientIdConfigured: true,
    signinConsentClientId: null,
  }),
  computed: {
    rules() {
      return { required: (v) => !!(v && String(v).trim()) || this.$t("Required") };
    },
    // trimmed, lower-cased, non-empty tenant ids as sent to the server (the server dedupes)
    signinIds() {
      return this.signinTenants.map((t) => String(t || "").trim().toLowerCase()).filter((t) => t);
    },
    signinCanSave() {
      return !(this.signinEnabled || this.signinAdminEnabled) || this.signinIds.length > 0;
    },
    // one admin-consent link per (distinct, valid) tenant id: each tenant's administrator must consent
    signinConsentLinks() {
      if (!this.signinConsentClientId) return [];
      const ids = [...new Set(this.signinIds.filter((t) => GUID_RE.test(t)))];
      return ids.map((tid) => ({
        tid,
        url: "https://login.microsoftonline.com/" + tid + "/adminconsent?client_id=" + encodeURIComponent(this.signinConsentClientId),
      }));
    },
  },
  watch: {
    groupSearch(val) {
      if (this.searchTimer) clearTimeout(this.searchTimer);
      if (!this.configured || val == null) return;
      this.searchTimer = setTimeout(() => this.searchGroups(val), 300);
    },
  },
  methods: {
    notify(text) {
      this.snackbarText = text;
      this.snackbar = true;
    },
    errText(err, response) {
      if (response && response.data && response.data.message) return response.data.message;
      return (err && err.message) || this.$t("Error");
    },
    formatTime(t) {
      const d = new Date(t);
      return isNaN(d.getTime()) ? String(t) : d.toLocaleString();
    },
    isMainDomain(d) {
      return String(d).toLowerCase() === String(appData.mainDomain || "").toLowerCase();
    },
    groupName(id) {
      return this.groupNames[id] || id;
    },
    groupLabel(id) {
      const n = this.groupName(id);
      const c = this.groupCounts[id];
      if (c === null || c === undefined) return n;
      return n + " (" + this.$t("{n} members", { n: c }) + ")";
    },
    applyGroupsInfo(list) {
      const names = {}, counts = {};
      for (const g of list || []) {
        names[g.id] = g.displayName;
        counts[g.id] = g.memberCount === undefined ? null : g.memberCount;
      }
      this.groupNames = Object.assign({}, this.groupNames, names);
      this.groupCounts = counts;
    },
    applyConfig(r) {
      this.canEditDomains = !!r.canEditDomains;
      this.applyGroupsInfo(r.selectedGroupsInfo);
      const c = r.config;
      this.configured = !!c;
      if (!c) return;
      this.tenantId = c.tenantId;
      this.clientId = c.clientId;
      this.hasSecret = !!c.hasSecret;
      this.clientSecret = "";
      this.domains = c.allowedDomains || [];
      this.deltaSync = !!c.deltaSync;
      this.nestedGroups = !!c.nestedGroups;
      this.syncAllUsers = this.savedSyncAllUsers = !!c.syncAllUsers;
      this.selectedGroups = c.selectedGroups || [];
      this.lastSyncTime = c.lastSyncTime;
      this.lastFullSyncTime = c.lastFullSyncTime;
      this.lastSyncMode = c.lastSyncMode;
      this.lastSyncStatus = c.lastSyncStatus;
      this.lastSyncMessage = c.lastSyncMessage;
    },
    refreshLastSync() {
      return appUtils.get({ url: "api/entra" }).then((response) => {
        const c = response.data && response.data.status == 1 && response.data.config;
        if (!c) return;
        this.lastSyncTime = c.lastSyncTime;
        this.lastFullSyncTime = c.lastFullSyncTime;
        this.lastSyncMode = c.lastSyncMode;
        this.lastSyncStatus = c.lastSyncStatus;
        this.lastSyncMessage = c.lastSyncMessage;
      }).catch(() => {});
    },
    formatCounts(c) {
      if (!c) return "";
      const parts = [];
      const add = (n, key) => { if (n) parts.push(n + " " + this.$t(key)); };
      add(c.created, "new");
      add(c.updated, "updated");
      add(c.disabled, "disabled");
      add(c.skipped, "skipped");
      add(c.failed, "failed");
      return parts.length ? " (" + parts.join(", ") + ")" : "";
    },
    load() {
      this.loading = true;
      return appUtils
        .get({ url: "api/entra" })
        .then((response) => {
          if (response.data.status == 1) {
            this.applyConfig(response.data);
          } else {
            this.loadError = this.errText(null, response);
          }
        })
        .catch((error) => {
          this.loadError = this.errText(error, error.response);
        })
        .finally(() => (this.loading = false));
    },
    // First click into the empty box: list the first page (empty search) instead of waiting for typing.
    loadFirstGroups() {
      if (!this.configured || this.groupsLoaded || this.groupLoading) return;
      this.searchGroups("");
    },
    searchGroups(text) {
      const req = ++this.groupReq;
      this.groupLoading = true;
      appUtils
        .get({ url: "api/entra/groups?search=" + encodeURIComponent(text || "") })
        .then((response) => {
          if (req !== this.groupReq) return;
          if (response.data.status == 1) {
            this.groupsLoaded = true;
            this.groupItems = response.data.groups || [];
            for (const g of this.groupItems) this.groupNames[g.id] = g.displayName;
          } else {
            this.notify(this.errText(null, response));
          }
        })
        .catch((error) => {
          if (req === this.groupReq) this.notify(this.errText(error, error.response));
        })
        .finally(() => {
          if (req === this.groupReq) this.groupLoading = false;
        });
    },
    addGroup(id) {
      if (id && !this.selectedGroups.includes(id)) {
        this.selectedGroups = this.selectedGroups.concat([id]);
      }
      this.$nextTick(() => (this.pickedGroup = null));
    },
    // All users and nested groups are exclusive (server rejects both). Switching the saved mode either way changes
    // which users are synced: confirm first. Nested is unchecked only once the switch is confirmed, so Cancel
    // leaves every option as it was.
    onSyncAllUsers(v) {
      if (this.configured && !!v !== this.savedSyncAllUsers) this.modeDialog = true;
      else this.applyMode();
    },
    applyMode() {
      if (this.syncAllUsers) this.nestedGroups = false;
    },
    confirmMode() {
      this.modeDialog = false;
      this.applyMode();
    },
    cancelMode() {
      this.modeDialog = false;
      this.syncAllUsers = this.savedSyncAllUsers;
    },
    askRemoveGroup(id) {
      this.groupToRemove = id;
      this.groupDialog = true;
    },
    removeGroup() {
      this.selectedGroups = this.selectedGroups.filter((g) => g !== this.groupToRemove);
      this.groupDialog = false;
    },
    save() {
      // after a failed load the form does not show the stored config: saving it would overwrite that config
      if (this.loadError || !this.$refs.form.validate()) return;
      this.saving = true;
      const body = {
        tenantId: this.tenantId.trim(),
        clientId: this.clientId.trim(),
        selectedGroups: this.selectedGroups,
        deltaSync: this.deltaSync,
        nestedGroups: this.nestedGroups,
        syncAllUsers: this.syncAllUsers,
      };
      if (this.clientSecret) body.clientSecret = this.clientSecret;
      appUtils
        .put({ url: "api/entra", data: body })
        .then((response) => {
          if (response.data.status == 1) {
            this.applyConfig({ config: response.data.config, selectedGroupsInfo: response.data.selectedGroupsInfo, canEditDomains: this.canEditDomains });
            this.notify(this.$t("Saved"));
          } else {
            this.notify(this.errText(null, response));
          }
        })
        .catch((error) => this.notify(this.errText(error, error.response)))
        .finally(() => (this.saving = false));
    },
    signinRule(v) {
      const t = String(v || "").trim().toLowerCase();
      if (!t) return true;
      return GUID_RE.test(t) || this.$t("Enter a valid tenant ID (GUID)");
    },
    addSigninTenant() {
      if (this.signinTenants.length < 10) this.signinTenants.push("");
    },
    removeSigninTenant(i) {
      this.signinTenants.splice(i, 1);
      if (this.signinTenants.length == 0) this.signinTenants.push("");
    },
    loadSignin() {
      this.signinLoading = true;
      return appUtils
        .get({ url: "api/entra/signin" })
        .then((response) => {
          const r = response.data;
          if (r.status != 1) {
            this.signinLoadError = this.errText(null, response);
            return;
          }
          this.signinEnabled = !!r.enabled;
          this.signinAdminEnabled = !!r.adminEnabled;
          this.signinAdminLoginConfigured = r.adminLoginConfigured !== false;
          let ids = r.tenantIds || [];
          if (ids.length == 0 && r.suggestedTenantId) ids = [r.suggestedTenantId];
          this.signinTenants = ids.length ? ids.slice() : [""];
          this.signinClientIdConfigured = !!r.clientIdConfigured;
          this.signinConsentClientId = r.adminConsentClientId || null;
        })
        .catch((error) => {
          this.signinLoadError = this.errText(error, error.response);
        })
        .finally(() => (this.signinLoading = false));
    },
    saveSignin() {
      if (this.signinLoadError || !this.$refs.signinForm.validate() || !this.signinCanSave) return;
      this.signinSaving = true;
      const ids = this.signinIds;
      appUtils
        .put({ url: "api/entra/signin", data: { enabled: !!this.signinEnabled, adminEnabled: !!this.signinAdminEnabled, tenantIds: ids } })
        .then((response) => {
          if (response.data.status == 1) {
            this.signinTenants = ids.length ? ids : [""];
            this.notify(this.$t("Saved"));
          } else {
            this.notify(this.errText(null, response));
          }
        })
        .catch((error) => this.notify(this.errText(error, error.response)))
        .finally(() => (this.signinSaving = false));
    },
    saveDomains(list) {
      appUtils
        .put({ url: "api/entra/domains", data: { domains: list } })
        .then((response) => {
          if (response.data.status == 1) {
            this.domains = response.data.config.allowedDomains || list;
            this.notify(this.$t("Saved"));
          } else {
            this.notify(this.errText(null, response));
          }
        })
        .catch((error) => this.notify(this.errText(error, error.response)));
    },
    addDomain() {
      const d = (this.newDomain || "").trim().toLowerCase();
      if (!d || !this.configured) return;
      this.newDomain = "";
      if (!this.domains.includes(d)) this.saveDomains(this.domains.concat([d]));
    },
    askRemoveDomain(d) {
      this.domainToRemove = d;
      this.domainDialog = true;
    },
    removeDomain() {
      const d = this.domainToRemove;
      this.domainDialog = false;
      this.saveDomains(this.domains.filter((x) => x !== d));
    },
    syncNow(force) {
      this.blockedDialog = false;
      this.syncing = true;
      this.syncResult = null;
      appUtils
        .post({ url: "api/entra/sync", data: force ? { force: true } : {} })
        .then((response) => {
          if (response.data.status != 1) {
            this.syncResult = { type: "error", text: this.errText(null, response) };
            return;
          }
          const r = response.data.result || {};
          const counts = this.formatCounts(r.counts);
          if (r.status == "ok") {
            this.syncResult = { type: "success", text: this.$t("Sync completed") + counts };
          } else if (r.status == "partial") {
            this.syncResult = { type: "warning", text: this.$t("Sync completed with errors") + counts + (r.message ? ": " + r.message : "") };
          } else if (r.status == "busy") {
            this.syncResult = { type: "warning", text: r.message || this.$t("A sync is already running") };
          } else if (r.status == "blocked") {
            this.blockedText = (r.message || this.$t("This sync would disable many users.")) + " " + this.$t("Run anyway?");
            this.blockedDialog = true;
            this.syncResult = { type: "warning", text: this.$t("Sync blocked") + ": " + (r.message || "") };
          } else {
            this.syncResult = { type: "error", text: r.message || this.$t("Sync failed") };
          }
          return this.refreshLastSync();
        })
        .catch((error) => {
          this.syncResult = { type: "error", text: this.errText(error, error.response) };
        })
        .finally(() => (this.syncing = false));
    },
    removeConfig() {
      this.removeDialog = false;
      appUtils
        .delete({ url: "api/entra" })
        .then((response) => {
          if (response.data.status == 1) {
            this.notify(this.$t("Entra configuration removed"));
            this.configured = false;
            this.tenantId = this.clientId = this.clientSecret = "";
            this.hasSecret = false;
            this.selectedGroups = [];
            this.domains = [];
            this.deltaSync = this.nestedGroups = this.syncAllUsers = this.savedSyncAllUsers = false;
            this.lastSyncTime = this.lastFullSyncTime = null;
            this.syncResult = null;
          } else {
            this.notify(this.errText(null, response));
          }
        })
        .catch((error) => this.notify(this.errText(error, error.response)));
    },
  },
  created: function () {
    this.$emit("updatePage", [
      { text: appData.productName, to: "/", disabled: false },
      { text: this.$t("Microsoft Entra ID"), to: "/Entra", disabled: false },
    ]);
    this.load();
    this.loadSignin();
  },
};
</script>
