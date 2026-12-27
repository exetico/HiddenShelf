<script setup>
import { appUrl } from "@/lib/appUrl";
import { bookmarkletHref } from "@/lib/quickAdd";
import { ref, reactive, computed, onMounted, watch } from "vue";
import { useRoute } from "vue-router";
import { useAuthStore } from "@/stores/auth";
import { useAppStore } from "@/stores/app";
import { useToastStore } from "@/stores/toast";
import { useDialogStore } from "@/stores/dialog";
import { accountApi } from "@/services/api/accountApi";
import ImportExportModal from "@/components/common/ImportExportModal.vue";
import { backdropClose } from "@/lib/backdropClose";

const authStore = useAuthStore();
const appStore = useAppStore();
const toastStore = useToastStore();

// Bookmarklets only work from the bookmarks bar; clicking it here would
// just add this page
const bookmarklet = bookmarkletHref(appUrl("/edit?new=1"));
function onBookmarkletClick() {
  toastStore.success("Drag the button to your bookmarks bar, then click it on any page.");
}

const form = reactive({
  brand_color: appStore.settings.brand_color,
});
// Settings can arrive after this page opens (a fresh load straight on
// /profile): show what's saved once it's in
watch(
  () => appStore.settings.brand_color,
  (saved) => {
    form.brand_color = saved;
  },
);

const route = useRoute();
onMounted(() => {
  // The dashboard's Import / export button links here with ?section=data
  if (route.query.section === "data") showImportExport.value = true;
});

const showImportExport = ref(false);
const showDangerZone = ref(false);
const showDeleteProgress = ref(false);
const deleteProgress = ref("");
const deleteProgressPercent = ref(0);

// Empty my shelf confirmation
const showDeleteModal = ref(false);
const deleteConfirmInput = ref("");

const savingSettings = ref(false);
async function saveSettings() {
  savingSettings.value = true;
  try {
    await appStore.updateSettings({
      brand_color: form.brand_color,
    });
    toastStore.success("Settings saved");
  } catch (e) {
    toastStore.error(e?.message || "Couldn't save your settings");
  } finally {
    savingSettings.value = false;
  }
}

// Saved as soon as you flip it, like any switch. Always reads the saved
// setting, so the switch can't show off while the bar is on.
const floatingSearch = computed(() => appStore.settings?.floating_search === true);
const savingFloating = ref(false);
async function toggleFloatingSearch() {
  const next = !floatingSearch.value;
  savingFloating.value = true;
  try {
    await appStore.updateSettings({ floating_search: next });
    toastStore.success(next ? "Floating search bar on" : "Floating search bar off");
  } catch (e) {
    // The switch stays where it was
    toastStore.error(e?.message || "Couldn't save the setting");
  } finally {
    savingFloating.value = false;
  }
}

function resetBrandColor() {
  form.brand_color = "#687061";
  saveSettings();
}

function openDeleteEverythingModal() {
  deleteConfirmInput.value = "";
  showDeleteModal.value = true;
}

async function confirmDeleteEverything() {
  const totalCount =
    appStore.ownLinkCount + appStore.categories.length + appStore.tags.length;
  const expectedAnswer = `delete ${totalCount} now`;

  if (deleteConfirmInput.value !== expectedAnswer) {
    toastStore.error("Confirmation failed. Please type the exact phrase.");
    return;
  }

  showDeleteModal.value = false;

  showDeleteProgress.value = true;
  deleteProgress.value = "Emptying your shelf...";
  deleteProgressPercent.value = 30;

  try {
    const result = await accountApi.deleteAllData();

    deleteProgress.value = "Refreshing data...";
    deleteProgressPercent.value = 80;

    await appStore.loadLinks();
    await appStore.loadCategories();
    await appStore.loadTags();

    deleteProgressPercent.value = 100;
    deleteProgress.value = "Complete!";

    setTimeout(() => {
      showDeleteProgress.value = false;
      const d = result.deleted;
      toastStore.success(
        `Deleted ${d.links_deleted} links, ${d.tags_deleted} tags, ${d.categories_deleted} categories`,
      );
    }, 500);
  } catch (error) {
    showDeleteProgress.value = false;
    toastStore.error("Couldn't empty your shelf: " + error.message);
  }
}

// ─── Sign out everywhere else ────────────────────────────────────
const otherSessions = ref(null);
const signingOutOthers = ref(false);
accountApi
  .otherSessions()
  .then((n) => (otherSessions.value = n))
  .catch(() => {});

async function signOutOtherDevices() {
  const ok = await useDialogStore().confirm({
    title: "Sign out everywhere else?",
    message: "Every other phone, tablet and browser signed in to your account is signed out. This one stays signed in.",
    confirmText: "Sign out",
    danger: true,
    icon: "mdi-devices",
  });
  if (!ok) return;
  signingOutOthers.value = true;
  try {
    const n = await accountApi.signOutOtherDevices();
    otherSessions.value = 0;
    toastStore.success(n === 1 ? "Signed out 1 other device" : `Signed out ${n} other devices`);
  } catch (e) {
    toastStore.error(e?.message || "Couldn't sign out the other devices");
  } finally {
    signingOutOthers.value = false;
  }
}

// ─── Delete my account ───────────────────────────────────────────
const showDeleteAccount = ref(false);
const deleteAccountEmail = ref("");
const deletingAccount = ref(false);
const accountEmail = computed(() => authStore.user?.email || "");
const deleteAccountReady = computed(
  () =>
    deleteAccountEmail.value.trim().toLowerCase() ===
      accountEmail.value.toLowerCase() && accountEmail.value !== "",
);

function openDeleteAccount() {
  deleteAccountEmail.value = "";
  showDeleteAccount.value = true;
}

async function confirmDeleteAccount() {
  if (!deleteAccountReady.value || deletingAccount.value) return;
  deletingAccount.value = true;
  try {
    await accountApi.deleteAccount(deleteAccountEmail.value.trim());
    // Full reload into the login page, so nothing of the account lingers
    window.location.assign(`${import.meta.env.BASE_URL}login?deleted=1`);
  } catch (e) {
    deletingAccount.value = false;
    toastStore.error(e?.message || "Couldn't delete your account");
  }
}
const deleteAccountBackdrop = backdropClose(() => {
  if (!deletingAccount.value) showDeleteAccount.value = false;
});

// Closes on a backdrop click, but not when a text selection ends there
const deleteBackdrop = backdropClose(() => (showDeleteModal.value = false));
</script>

<template>
  <section class="max-w-3xl space-y-6" data-testid="profile-page">
    <article
      class="bg-white dark:bg-brand-900 rounded-lg border border-gray-200 dark:border-brand-800 p-5"
    >
      <h1 class="text-2xl font-bold">Profile</h1>
      <p class="text-gray-600 dark:text-brand-300 mt-1">
        {{ authStore.user?.email }}
      </p>
    </article>

    <article
      class="bg-white dark:bg-brand-900 rounded-lg border border-gray-200 dark:border-brand-800 p-5 space-y-3"
    >
      <h2 class="text-lg font-semibold">Settings</h2>
      <label class="block text-sm">Brand color</label>
      <div class="flex items-center gap-3">
        <input
          v-model="form.brand_color"
          type="color"
          class="h-10 w-20 rounded-md border border-gray-300 dark:border-brand-700 dark:bg-brand-800 cursor-pointer"
        />
        <button
          title="Use the default brand color"
          class="text-xs text-gray-500 dark:text-brand-400 hover:text-gray-700 dark:hover:text-brand-200"
          @click="resetBrandColor"
        >
          Reset to default
        </button>
      </div>

      <div
        class="flex items-start justify-between gap-4 pt-3 border-t border-gray-100 dark:border-brand-800"
        data-testid="floating-search-setting"
      >
        <div>
          <p id="floating-search-label" class="text-sm font-medium">Floating search bar on phones</p>
          <p id="floating-search-hint" class="text-xs text-gray-500 dark:text-brand-400">
            Keeps a search box at the bottom of the screen on every page.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          :aria-checked="floatingSearch ? 'true' : 'false'"
          aria-labelledby="floating-search-label"
          aria-describedby="floating-search-hint"
          :title="floatingSearch ? 'Turn off the floating search bar' : 'Turn on the floating search bar'"
          :disabled="savingFloating"
          class="relative shrink-0 w-11 h-6 rounded-full transition-colors disabled:opacity-60"
          :class="floatingSearch ? 'bg-brand-600' : 'bg-gray-300 dark:bg-brand-700'"
          data-testid="floating-search-switch"
          @click="toggleFloatingSearch"
        >
          <span
            class="absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform"
            :class="floatingSearch && 'translate-x-5'"
            aria-hidden="true"
          ></span>
        </button>
      </div>

      <button
        title="Save your settings"
        class="px-4 py-2 rounded-md bg-brand-600 text-white hover:bg-brand-700 disabled:opacity-60"
        :disabled="savingSettings"
        data-testid="save-settings"
        @click="saveSettings"
      >
        Save settings
      </button>
    </article>

    <!-- Bookmarklet: save the page you're on, from any site -->
    <article
      class="bg-white dark:bg-brand-900 rounded-lg border border-gray-200 dark:border-brand-800 p-5 space-y-3"
      data-testid="quick-add"
    >
      <h2 class="text-lg font-semibold">Save links from anywhere</h2>
      <p class="text-sm text-gray-600 dark:text-brand-400">
        Drag this button to your bookmarks bar. On any page, click it to add
        that page here, with its address and title filled in. Press
        <kbd class="px-1.5 rounded border border-gray-300 dark:border-brand-600 text-xs font-sans">N</kbd>
        in the app to add a link by hand.
      </p>
      <a
        :href="bookmarklet"
        class="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border-2 border-dashed border-brand-400 text-brand-700 dark:text-brand-200 cursor-grab"
        title="Drag me to your bookmarks bar"
        data-testid="bookmarklet"
        @click.prevent="onBookmarkletClick"
      >
        <i class="mdi mdi-bookmark-plus-outline" aria-hidden="true"></i>
        Save to {{ appStore.appConfig.site_name || "Hidden Shelf" }}
      </a>
    </article>

    <!-- Import / Export -->
    <article
      class="bg-white dark:bg-brand-900 rounded-lg border border-gray-200 dark:border-brand-800 p-5 space-y-3"
    >
      <h2 class="text-lg font-semibold">Data</h2>
      <p class="text-sm text-gray-600 dark:text-brand-400">
        Export or import your links, categories, and tags.
      </p>
      <button
        title="Import or export your data"
        class="px-4 py-2 rounded-md bg-brand-600 text-white hover:bg-brand-700"
        @click="showImportExport = true"
      >
        <i class="mdi mdi-swap-horizontal mr-1"></i>
        Import / Export
      </button>
    </article>

    <ImportExportModal
      :open="showImportExport"
      @close="showImportExport = false"
    />

    <article
      class="bg-white dark:bg-brand-900 rounded-lg border border-gray-200 dark:border-brand-800 p-5"
    >
      <div class="flex flex-wrap gap-2">
        <button
          title="Sign out on this device"
          class="px-4 py-2 rounded-md border border-red-400 text-red-700 dark:text-red-300"
          @click="authStore.logout"
        >
          Logout
        </button>
        <button
          title="Sign out every other device signed in to your account, for example a lost phone"
          class="px-4 py-2 rounded-md border border-gray-300 dark:border-brand-700 text-gray-700 dark:text-brand-200 disabled:opacity-50"
          data-testid="sign-out-others"
          :disabled="signingOutOthers || otherSessions === 0"
          @click="signOutOtherDevices"
        >
          <i v-if="signingOutOthers" class="mdi mdi-loading mdi-spin"></i>
          Sign out everywhere else
        </button>
      </div>
      <p
        v-if="otherSessions !== null"
        class="mt-2 text-xs text-gray-500 dark:text-brand-400"
        data-testid="other-sessions"
      >
        {{
          otherSessions === 0
            ? "You're only signed in here."
            : otherSessions === 1
              ? "You're also signed in on 1 other device."
              : `You're also signed in on ${otherSessions} other devices.`
        }}
      </p>
    </article>

    <!-- Danger Zone -->
    <article
      class="bg-red-50 dark:bg-red-950 rounded-lg border-2 border-red-300 dark:border-red-800 p-5"
    >
      <button
        title="Show or hide dangerous actions"
        class="w-full flex items-center justify-between text-left"
        @click="showDangerZone = !showDangerZone"
      >
        <h2 class="text-xl font-semibold text-red-600 dark:text-red-400">
          Danger Zone
        </h2>
        <i
          class="mdi text-red-600 dark:text-red-400 transition-transform duration-200"
          :class="showDangerZone ? 'mdi-chevron-up' : 'mdi-chevron-down'"
        ></i>
      </button>

      <transition
        enter-active-class="transition-all duration-200 ease-out overflow-hidden"
        leave-active-class="transition-all duration-200 ease-in overflow-hidden"
        enter-from-class="max-h-0 opacity-0"
        enter-to-class="max-h-[40rem] opacity-100"
        leave-from-class="max-h-[40rem] opacity-100"
        leave-to-class="max-h-0 opacity-0"
      >
        <div v-if="showDangerZone" class="mt-4 space-y-3">
          <p class="text-sm text-gray-600 dark:text-brand-400">
            Neither can be undone, so
            <button
              title="Open import and export"
              class="underline hover:no-underline font-medium"
              @click="showImportExport = true"
            >export your links</button>
            first if you want a copy.
          </p>
          <section
            class="rounded-md border border-red-200 dark:border-red-900 bg-white/60 dark:bg-red-950/40 p-3"
            data-testid="empty-shelf-section"
          >
            <h3 class="font-medium text-gray-900 dark:text-white">Empty my shelf</h3>
            <p class="text-sm text-gray-600 dark:text-brand-300 mb-2">
              Deletes your links, categories and tags. Your account,
              settings and sign-ins stay, so you can start over.
            </p>
            <button
              title="Delete all your links, categories and tags, but keep your account"
              class="w-full px-4 py-2 border-2 border-red-600 text-red-700 dark:text-red-300 rounded-md hover:bg-red-100 dark:hover:bg-red-900 transition-colors"
              data-testid="empty-shelf"
              @click="openDeleteEverythingModal"
            >
              Empty my shelf
            </button>
          </section>
          <section
            class="rounded-md border border-red-200 dark:border-red-900 bg-white/60 dark:bg-red-950/40 p-3"
            data-testid="delete-account-section"
          >
            <h3 class="font-medium text-gray-900 dark:text-white">Delete my account</h3>
            <p class="text-sm text-gray-600 dark:text-brand-300 mb-2">
              Closes your account for good: your shelf, settings and shares
              go, and you're signed out on every device.
            </p>
            <button
              title="Close your account for good, with everything in it and every sign-in"
              class="w-full px-4 py-2 bg-red-600 dark:bg-red-700 text-white rounded-md hover:bg-red-700 dark:hover:bg-red-600 transition-colors"
              data-testid="delete-account"
              @click="openDeleteAccount"
            >
              Delete my account
            </button>
          </section>
        </div>
      </transition>
    </article>

    <!-- App Version -->
    <p
      v-if="appStore.appConfig.app_version"
      class="text-center text-xs text-gray-400 dark:text-brand-600"
    >
      {{ appStore.appConfig.site_name }} {{ appStore.appConfig.app_version }}
    </p>

    <!-- Delete Progress Modal -->
    <Teleport to="body">
      <div
        v-if="showDeleteProgress"
        class="fixed inset-0 bg-black/50 flex items-center justify-center z-60 p-4"
      >
        <div
          class="bg-white dark:bg-brand-900 rounded-lg shadow-xl max-w-sm w-full p-6"
        >
          <h3 class="text-lg font-semibold dark:text-white mb-4">
            Emptying your shelf...
          </h3>
          <p class="text-sm text-gray-600 dark:text-brand-300 mb-3">
            {{ deleteProgress }}
          </p>
          <div class="w-full bg-gray-200 dark:bg-brand-800 rounded-full h-2.5">
            <div
              class="bg-red-600 h-2.5 rounded-full transition-all"
              :style="{ width: `${deleteProgressPercent}%` }"
            ></div>
          </div>
          <p class="text-right text-xs text-gray-500 mt-1">
            {{ deleteProgressPercent }}%
          </p>
        </div>
      </div>
    </Teleport>

    <!-- Empty my shelf confirmation -->
    <Teleport to="body">
      <div
        v-if="showDeleteModal"
        class="fixed inset-0 bg-black/50 flex items-center justify-center z-60 p-4"
        v-on="deleteBackdrop"
      >
        <div
          class="bg-white dark:bg-brand-900 rounded-lg shadow-xl max-w-md w-full p-6"
        >
          <h3 class="text-lg font-semibold text-red-600 dark:text-red-400 mb-2">
            Empty my shelf
          </h3>
          <p class="text-sm text-gray-600 dark:text-brand-300 mb-3">
            This deletes, for good:
          </p>
          <ul class="text-sm text-gray-600 dark:text-brand-300 mb-4 space-y-1">
            <li>• All links ({{ appStore.ownLinkCount }})</li>
            <li>• All categories ({{ appStore.categories.length }})</li>
            <li>• All tags ({{ appStore.tags.length }})</li>
          </ul>
          <p class="text-sm text-gray-600 dark:text-brand-300 mb-3">
            Your account, settings and sign-ins stay.
          </p>
          <p class="text-sm text-gray-600 dark:text-brand-300 mb-2">
            Type
            <strong class="text-gray-900 dark:text-white"
              >delete
              {{
                appStore.ownLinkCount +
                appStore.categories.length +
                appStore.tags.length
              }}
              now</strong
            >
            to confirm:
          </p>
          <input
            v-model="deleteConfirmInput"
            class="w-full px-3 py-2 rounded-md border border-gray-300 dark:border-brand-700 dark:bg-brand-800 mb-4"
            placeholder="Type the confirmation phrase..."
          />
          <div class="flex justify-end gap-2">
            <button
              title="Keep my links"
              class="px-4 py-2 rounded-md border border-gray-300 dark:border-brand-700"
              @click="showDeleteModal = false"
            >
              Cancel
            </button>
            <button
              title="Empty my shelf for good"
              class="px-4 py-2 rounded-md bg-red-600 text-white hover:bg-red-700"
              @click="confirmDeleteEverything"
            >
              Empty my shelf
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- Delete my account -->
    <Teleport to="body">
      <div
        v-if="showDeleteAccount"
        class="fixed inset-0 bg-black/50 flex items-center justify-center z-60 p-4"
        v-on="deleteAccountBackdrop"
      >
        <form
          class="bg-white dark:bg-brand-900 rounded-lg shadow-xl max-w-md w-full p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-title"
          data-testid="delete-account-dialog"
          @submit.prevent="confirmDeleteAccount"
        >
          <h3
            id="delete-account-title"
            class="text-lg font-semibold text-red-600 dark:text-red-400 mb-2"
          >
            Delete my account
          </h3>
          <p class="text-sm text-gray-600 dark:text-brand-300 mb-2">
            This deletes your account for good: every link, category and tag,
            your settings, the categories you share (people who joined lose
            them), the ones shared with you, and every sign-in on every device.
            It can't be undone.
          </p>
          <p class="text-sm text-gray-600 dark:text-brand-300 mb-3">
            Want a copy first? Export your links under Import and export.
          </p>
          <label class="block text-sm text-gray-600 dark:text-brand-300 mb-2" for="delete-account-email">
            Type <strong class="text-gray-900 dark:text-white">{{ accountEmail }}</strong> to confirm:
          </label>
          <input
            id="delete-account-email"
            v-model="deleteAccountEmail"
            type="email"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            class="w-full px-3 py-2 rounded-md border border-gray-300 dark:border-brand-700 dark:bg-brand-800 mb-4"
            data-testid="delete-account-email"
          />
          <div class="flex justify-end gap-2">
            <button
              type="button"
              title="Keep my account"
              class="px-4 py-2 rounded-md border border-gray-300 dark:border-brand-700"
              :disabled="deletingAccount"
              @click="showDeleteAccount = false"
            >
              Cancel
            </button>
            <button
              type="submit"
              title="Delete my account for good"
              class="px-4 py-2 rounded-md bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 flex items-center gap-1"
              data-testid="delete-account-confirm"
              :disabled="!deleteAccountReady || deletingAccount"
            >
              <i v-if="deletingAccount" class="mdi mdi-loading mdi-spin"></i>
              Delete my account
            </button>
          </div>
        </form>
      </div>
    </Teleport>
  </section>
</template>
