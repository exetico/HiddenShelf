<script setup>
import { appUrl } from "@/lib/appUrl";
import { bookmarkletHref } from "@/lib/quickAdd";
import { ref, reactive, computed, onMounted, nextTick, watch } from "vue";
import { useReconnect } from "@/composables/useReconnect";
import { useRoute } from "vue-router";
import { useAuthStore } from "@/stores/auth";
import { useAppStore } from "@/stores/app";
import { useToastStore } from "@/stores/toast";
import { useDialogStore } from "@/stores/dialog";
import { sharesApi } from "@/services/api/sharesApi";
import { accountApi } from "@/services/api/accountApi";
import { shareEnded, shareStatus } from "@/lib/shareLink";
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

// Join shared category state
const shareCode = reactive({ code: "" });
const showJoinModal = ref(false);
const joinLoading = ref(false);
const joinPreview = ref(null);
const joinError = ref("");

function extractShareCode(input) {
  const trimmed = input.trim();
  // If it looks like a URL, extract the code from ?share=
  const match = trimmed.match(/[?&]share=([^&]+)/);
  if (match) return match[1];
  // Otherwise treat the whole input as the code
  return trimmed;
}

async function verifyShareCode() {
  const code = extractShareCode(shareCode.code);
  if (!code) return;
  joinLoading.value = true;
  joinError.value = "";
  joinPreview.value = null;
  try {
    const data = await sharesApi.verifyShareCode(code);
    joinPreview.value = { ...data, code };
    showJoinModal.value = true;
  } catch (e) {
    joinError.value = e.message || "Invalid or expired share code";
  }
  joinLoading.value = false;
}

async function confirmJoinShare() {
  if (!joinPreview.value?.code) return;
  joinLoading.value = true;
  try {
    await appStore.acceptShare(joinPreview.value.code);
    shareCode.code = "";
    joinPreview.value = null;
    showJoinModal.value = false;
  } catch (e) {
    toastStore.error(e.message || "Failed to join");
  }
  joinLoading.value = false;
}

// Categories I share with others
const ownedShares = ref([]);
const dialog = useDialogStore();

async function loadOwnedShares() {
  try {
    ownedShares.value = await sharesApi.listOwnedShares();
  } catch {
    ownedShares.value = [];
  }
}
useReconnect(loadOwnedShares);

const route = useRoute();
const sharingSection = ref(null);

onMounted(async () => {
  // The dashboard's Sharing card links here with ?section=sharing
  if (route.query.section === "sharing") {
    await nextTick();
    sharingSection.value?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  // ...and its Import / export button with ?section=data
  if (route.query.section === "data") showImportExport.value = true;
  await loadOwnedShares();
});

async function leaveShared(category) {
  const ok = await dialog.confirm({
    title: `Leave "${category.name}"?`,
    message: "Its links disappear from your shelf until you join again.",
    confirmText: "Leave",
    danger: true,
    icon: "mdi-exit-run",
  });
  if (ok) await appStore.leaveSharedCategory(category.id);
}

// Links work once, so fetch the current one: it changes when someone joins
async function copyOwnedShareUrl(share) {
  try {
    const { share: current } = await sharesApi.getCategoryShare(share.id);
    if (current) Object.assign(share, current, { id: share.id });
  } catch {
    // Copy the one we have
  }
  if (shareEnded(share)) {
    toastStore.error("This invite link has ended. Tap New link to make another.");
    return;
  }
  await navigator.clipboard.writeText(
    appUrl(`/login?share=${share.share_code}`),
  );
  toastStore.success(`Share URL copied. ${shareStatus(share)}.`);
}

// An ended link: make a new one right here, same mode, and copy it.
// Safari may refuse the copy after the request, so say where to tap then.
const renewing = ref(null);
async function renewOwnedShare(share) {
  renewing.value = share.id;
  try {
    const fresh = await sharesApi.resetShareCode(share.id, share.mode);
    if (fresh) Object.assign(share, fresh, { id: share.id });
  } catch (e) {
    toastStore.error(e.message || "Couldn't make a new link");
    return;
  } finally {
    renewing.value = null;
  }
  try {
    await navigator.clipboard.writeText(appUrl(`/login?share=${share.share_code}`));
    toastStore.success(`New link copied. ${shareStatus(share)}.`);
  } catch {
    toastStore.success("New link made. Tap the copy button to share it.");
  }
}

async function removeOwnedMember(share, member) {
  const ok = await dialog.confirm({
    title: `Remove ${member.email}?`,
    message: `They lose access to "${share.name}". To let them back in, send them a new share link.`,
    confirmText: "Remove",
    danger: true,
    icon: "mdi-account-remove-outline",
  });
  if (!ok) return;
  try {
    await sharesApi.removeMember(share.id, member.id);
    share.members = share.members.filter((m) => m.id !== member.id);
    toastStore.success(`Removed ${member.email}`);
  } catch (e) {
    toastStore.error(e.message || "Failed to remove member");
  }
}

async function stopSharing(share) {
  const ok = await dialog.confirm({
    title: `Stop sharing "${share.name}"?`,
    message: share.members.length
      ? "Everyone who joined loses access, and the share link stops working."
      : "Nobody has joined, so nobody loses access. The share link stops working.",
    confirmText: "Stop sharing",
    danger: true,
    icon: "mdi-link-variant-off",
  });
  if (!ok) return;
  try {
    await sharesApi.removeSharing(share.id);
    ownedShares.value = ownedShares.value.filter((s) => s.id !== share.id);
    await appStore.loadCategories();
    toastStore.success(`Stopped sharing ${share.name}`);
  } catch (e) {
    toastStore.error(e.message || "Failed to stop sharing");
  }
}

function cancelJoinShare() {
  showJoinModal.value = false;
  joinPreview.value = null;
  joinError.value = "";
}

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
const joinBackdrop = backdropClose(() => cancelJoinShare());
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
      id="sharing"
      ref="sharingSection"
      class="bg-white dark:bg-brand-900 rounded-lg border border-gray-200 dark:border-brand-800 p-5 space-y-3 scroll-mt-16 sm:scroll-mt-20"
    >
      <h2 class="text-lg font-semibold">Shared categories</h2>
      <p class="text-sm text-gray-500 dark:text-brand-400">
        Share a category to let other Hidden Shelf users see its links
        (read-only). Here you can see everything you share and everything
        shared with you, and take access back at any time.
      </p>

      <!-- Shared by you -->
      <section class="space-y-2">
        <h3 class="text-sm font-semibold text-gray-700 dark:text-brand-300">
          Shared by you
        </h3>
        <p
          v-if="!ownedShares.length"
          class="text-xs text-gray-500 dark:text-brand-400"
        >
          You aren't sharing any categories. To share one, go to Edit, open
          Categories and tap the
          <i class="mdi mdi-share-variant text-blue-600 dark:text-blue-400"></i>
          share icon next to it.
        </p>
        <ul v-else class="space-y-2">
          <li
            v-for="share in ownedShares"
            :key="share.id"
            class="border border-gray-200 dark:border-brand-800 rounded-md p-2 space-y-2"
          >
            <div class="flex items-center gap-2">
              <i
                :class="share.icon || 'mdi-folder'"
                class="mdi text-lg shrink-0"
                :style="`color: ${share.color || '#6B7280'}`"
              ></i>
              <div class="flex-1 min-w-0">
                <p class="font-medium truncate">{{ share.name }}</p>
                <p class="text-xs text-gray-500 dark:text-brand-400">
                  {{ share.members.length }}
                  {{ share.members.length === 1 ? "person" : "people" }} joined
                </p>
                <p
                  class="text-xs"
                  :class="shareEnded(share) ? 'text-amber-700 dark:text-amber-400' : 'text-gray-500 dark:text-brand-400'"
                  data-testid="owned-share-status"
                >
                  <i v-if="shareEnded(share)" class="mdi mdi-timer-off-outline"></i>
                  {{ shareStatus(share) }}
                </p>
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-2 pl-7">
              <button
                v-if="shareEnded(share)"
                class="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-brand-600 text-white text-sm hover:bg-brand-700 disabled:opacity-60"
                :title="`Make a new invite link for ${share.name} and copy it`"
                :aria-label="`Make a new invite link for ${share.name}`"
                :disabled="renewing === share.id"
                data-testid="renew-share"
                @click="renewOwnedShare(share)"
              >
                <i class="mdi" :class="renewing === share.id ? 'mdi-loading mdi-spin' : 'mdi-link-variant-plus'"></i>
                New link
              </button>
              <button
                v-else
                class="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-gray-300 dark:border-brand-700 text-sm text-brand-700 dark:text-brand-200 hover:bg-gray-50 dark:hover:bg-brand-800"
                title="Copy share link"
                :aria-label="`Copy share link for ${share.name}`"
                @click="copyOwnedShareUrl(share)"
              >
                <i class="mdi mdi-content-copy"></i>
                Copy link
              </button>
              <button
                :title="`Stop sharing ${share.name}; people who joined lose access`"
                class="ml-auto px-2 py-1.5 text-sm text-red-600 dark:text-red-400"
                @click="stopSharing(share)"
              >
                Stop sharing
              </button>
            </div>
            <ul v-if="share.members.length" class="pl-7 space-y-1">
              <li
                v-for="member in share.members"
                :key="member.id"
                class="flex items-center justify-between gap-2 text-sm"
              >
                <span class="truncate text-gray-700 dark:text-brand-200">{{
                  member.email
                }}</span>
                <button
                  :title="`Remove ${member.email} from ${share.name}`"
                  class="text-xs text-red-600 dark:text-red-400 shrink-0"
                  @click="removeOwnedMember(share, member)"
                >
                  Remove
                </button>
              </li>
            </ul>
          </li>
        </ul>
      </section>

      <!-- Shared with you -->
      <section
        class="space-y-2 pt-3 border-t border-gray-200 dark:border-brand-800"
      >
        <h3 class="text-sm font-semibold text-gray-700 dark:text-brand-300">
          Shared with you
        </h3>
        <p class="text-xs text-gray-500 dark:text-brand-400">
          Got a share code or URL from someone? Paste it here and press Verify
          to preview the category before joining. Joined categories show up in
          your View page marked "shared by".
        </p>
        <form class="flex gap-2" @submit.prevent="verifyShareCode">
          <input
            v-model="shareCode.code"
            placeholder="Share code or URL"
            aria-label="Share code or URL"
            class="flex-1 min-w-0 px-3 py-2 rounded-md border border-gray-300 dark:border-brand-700 dark:bg-brand-800"
          />
          <button
            title="Check the share code"
            class="px-4 py-2 rounded-md bg-brand-600 text-white hover:bg-brand-700 flex items-center gap-1"
            :disabled="joinLoading"
          >
            <i v-if="joinLoading" class="mdi mdi-loading mdi-spin"></i>
            Verify
          </button>
        </form>
        <p v-if="joinError" class="text-sm text-red-600 dark:text-red-400">
          {{ joinError }}
        </p>
        <ul class="space-y-2">
          <li
            v-for="category in appStore.sharedCategories"
            :key="category.id"
            class="flex items-center justify-between border border-gray-200 dark:border-brand-800 rounded-md p-2"
          >
            <div>
              <p class="font-medium">{{ category.name }}</p>
              <p class="text-xs text-gray-500 dark:text-brand-400">
                Shared by {{ category.owner_email }}
              </p>
            </div>
            <button
              :title="`Leave ${category.name}`"
              class="text-red-600 dark:text-red-400 text-sm"
              @click="leaveShared(category)"
            >
              Leave
            </button>
          </li>
        </ul>
      </section>
    </article>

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

    <!-- Join Share Preview Modal -->
    <Teleport to="body">
      <div
        v-if="showJoinModal && joinPreview"
        class="fixed inset-0 bg-black/50 flex items-center justify-center z-60 p-4"
        v-on="joinBackdrop"
      >
        <div
          class="bg-white dark:bg-brand-900 rounded-lg shadow-xl max-w-sm w-full p-6"
        >
          <h3 class="text-lg font-semibold text-gray-900 dark:text-white mb-4">
            Join Shared Category
          </h3>
          <div
            class="flex items-center gap-3 mb-4 p-3 bg-gray-50 dark:bg-brand-800 rounded-md"
          >
            <i
              :class="joinPreview.icon || 'mdi-folder'"
              class="mdi text-2xl"
              :style="`color: ${joinPreview.color || '#6B7280'}`"
            ></i>
            <div>
              <p class="font-semibold text-gray-900 dark:text-white">
                {{ joinPreview.category_name }}
              </p>
              <p class="text-xs text-gray-500 dark:text-brand-400">
                Shared by {{ joinPreview.owner_email }} ·
                {{ joinPreview.link_count }} links
              </p>
            </div>
          </div>
          <div class="flex justify-end gap-2">
            <button
              title="Cancel"
              class="px-4 py-2 rounded-md border border-gray-300 dark:border-brand-700"
              @click="cancelJoinShare"
            >
              Cancel
            </button>
            <button
              title="Join this shared category"
              class="px-4 py-2 rounded-md bg-brand-600 text-white hover:bg-brand-700 flex items-center gap-1"
              :disabled="joinLoading"
              @click="confirmJoinShare"
            >
              <i v-if="joinLoading" class="mdi mdi-loading mdi-spin"></i>
              Join
            </button>
          </div>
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
