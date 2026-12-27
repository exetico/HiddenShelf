<script setup>
/**
 * Sharing page (account menu → Sharing, dashboard Sharing card).
 * Categories you share, with the people who joined, and categories shared
 * with you, plus joining one with a code. Rows follow the Admin "Who can
 * join" list: plain rows split by lines, one main button, one outlined.
 */
import { ref, reactive, computed, watch, onMounted } from "vue";
import { appUrl } from "@/lib/appUrl";
import { useReconnect } from "@/composables/useReconnect";
import { useAppStore } from "@/stores/app";
import { useToastStore } from "@/stores/toast";
import { useDialogStore } from "@/stores/dialog";
import { sharesApi } from "@/services/api/sharesApi";
import { daysLeft, shareEnded, shareStatus } from "@/lib/shareLink";
import { backdropClose } from "@/lib/backdropClose";

const appStore = useAppStore();
const toastStore = useToastStore();
const dialog = useDialogStore();

const PRIMARY =
  "inline-flex items-center gap-1 px-3 py-1.5 text-sm rounded-md bg-brand-500 hover:bg-brand-600 text-white disabled:opacity-50";
const OUTLINE =
  "inline-flex items-center gap-1 px-3 py-1.5 text-sm rounded-md border border-gray-300 dark:border-brand-700 hover:bg-gray-50 dark:hover:bg-brand-800 disabled:opacity-50";

// ── Shared by you ──
const ownedShares = ref([]);
const ownedLoaded = ref(false);

// Show it per category (default) or per person; remembered on this device
const GROUP_KEY = "hiddenshelf_sharing_group";
const GROUPS = [
  { key: "category", label: "By category", icon: "mdi-folder-outline", hint: "Each category you share, with the people who joined" },
  { key: "person", label: "By person", icon: "mdi-account-outline", hint: "Each person, with the categories they can see" },
];
function savedGroup() {
  try {
    return localStorage.getItem(GROUP_KEY) === "person" ? "person" : "category";
  } catch {
    return "category";
  }
}
const groupBy = ref(savedGroup());
watch(groupBy, (value) => {
  try {
    localStorage.setItem(GROUP_KEY, value);
  } catch {
    // Private mode: just don't remember it
  }
});

/** Everyone who joined any of your categories, each with what they see. */
const people = computed(() => {
  const byEmail = new Map();
  for (const share of ownedShares.value) {
    for (const member of share.members) {
      if (!byEmail.has(member.email)) byEmail.set(member.email, { email: member.email, items: [] });
      byEmail.get(member.email).items.push({ share, member });
    }
  }
  return [...byEmail.values()].sort((a, b) => a.email.localeCompare(b.email));
});
const unjoinedShares = computed(() => ownedShares.value.filter((s) => !s.members.length));

/** The line under the name; the badge already says ended / days left. */
function linkNote(share) {
  if (shareEnded(share)) {
    return share.members.length
      ? "People who joined still have access. Make a new link to invite more."
      : "Make a new link to invite someone.";
  }
  return share.mode === "week" ? "Anyone with the link can join" : "Works for one person";
}

/** Short badge beside the name: "Link off" or "5 days left". */
function linkBadge(share) {
  if (shareEnded(share)) return "Link off";
  const left = daysLeft(share.expires_at);
  return left === 1 ? "Last day" : `${left} days left`;
}

async function loadOwnedShares() {
  try {
    ownedShares.value = await sharesApi.listOwnedShares();
  } catch {
    ownedShares.value = [];
  }
  ownedLoaded.value = true;
}
onMounted(loadOwnedShares);
useReconnect(loadOwnedShares);

function joinedText(share) {
  const n = share.members.length;
  if (!n) return "Nobody has joined yet";
  return `${n} ${n === 1 ? "person" : "people"} can see it`;
}

const shareUrl = (share) => appUrl(`/login?share=${share.share_code}`);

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
  await navigator.clipboard.writeText(shareUrl(share));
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
    await navigator.clipboard.writeText(shareUrl(share));
    toastStore.success(`New link copied. ${shareStatus(share)}.`);
  } catch {
    toastStore.success("New link made. Tap Copy link to share it.");
  }
}

// Keep everyone who joined, but stop new people joining: the link (and its
// code) stop working now. New link turns it on again.
const turningOff = ref(null);
async function turnOffLink(share) {
  turningOff.value = share.id;
  try {
    const ended = await sharesApi.endShareLink(share.id);
    if (ended) Object.assign(share, ended, { id: share.id });
    toastStore.success(
      share.members.length
        ? "Link turned off. People who joined keep access."
        : "Link turned off.",
    );
  } catch (e) {
    toastStore.error(e.message || "Couldn't turn off the link");
  } finally {
    turningOff.value = null;
  }
}

async function removeOwnedMember(share, member) {
  const ok = await dialog.confirm({
    title: `Remove ${member.email}?`,
    message: `They lose access to "${share.name}". To let them back in, send them a new share link.`,
    confirmText: "Remove access",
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
    title: `Remove all access to "${share.name}"?`,
    message: share.members.length
      ? "Everyone who joined loses access, and the share link stops working."
      : "Nobody has joined, so nobody loses access. The share link stops working.",
    confirmText: "Remove all access",
    danger: true,
    icon: "mdi-account-multiple-remove-outline",
  });
  if (!ok) return;
  try {
    await sharesApi.removeSharing(share.id);
    ownedShares.value = ownedShares.value.filter((s) => s.id !== share.id);
    await appStore.loadCategories();
    toastStore.success(`Removed all access to ${share.name}`);
  } catch (e) {
    toastStore.error(e.message || "Failed to stop sharing");
  }
}

async function removePersonEverywhere(person) {
  const names = person.items.map((i) => `"${i.share.name}"`).join(", ");
  const ok = await dialog.confirm({
    title: `Remove ${person.email}'s access to every category?`,
    message: `They lose access to ${names}. To let them back in, send them a new share link.`,
    confirmText: "Remove access",
    danger: true,
    icon: "mdi-account-remove-outline",
  });
  if (!ok) return;
  try {
    for (const { share, member } of person.items) {
      await sharesApi.removeMember(share.id, member.id);
      share.members = share.members.filter((m) => m.id !== member.id);
    }
    toastStore.success(`Removed ${person.email}`);
  } catch (e) {
    toastStore.error(e.message || "Failed to remove member");
  }
}

// ── Shared with you ──
const shareCode = reactive({ code: "" });
const showJoinModal = ref(false);
const joinLoading = ref(false);
const joinPreview = ref(null);
const joinError = ref("");

function extractShareCode(input) {
  const trimmed = input.trim();
  // If it looks like a URL, take the code from ?share=
  const match = trimmed.match(/[?&]share=([^&]+)/);
  if (match) return match[1];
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

function cancelJoinShare() {
  showJoinModal.value = false;
  joinPreview.value = null;
  joinError.value = "";
}
// Closes on a backdrop click, but not when a text selection ends there
const joinBackdrop = backdropClose(() => cancelJoinShare());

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
</script>

<template>
  <section class="max-w-3xl space-y-6" data-testid="sharing-page">
    <div>
      <h1 class="text-xl font-semibold">Sharing</h1>
      <p class="text-sm text-gray-500 dark:text-brand-400">
        Share a category to let other Hidden Shelf users see its links
        (read-only). You can take access back at any time.
      </p>
    </div>

    <!-- Shared by you -->
    <article
      id="shared-by-you"
      class="bg-white dark:bg-brand-900 rounded-lg border border-gray-200 dark:border-brand-800 p-5 space-y-3"
    >
      <div>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-lg font-semibold">Shared by you</h2>
          <div
            v-if="ownedShares.length"
            class="inline-flex rounded-lg bg-gray-100 dark:bg-brand-800 p-1 text-sm"
            role="tablist"
            aria-label="Group what you share"
          >
            <button
              v-for="g in GROUPS"
              :key="g.key"
              type="button"
              role="tab"
              :aria-selected="groupBy === g.key"
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-colors"
              :class="groupBy === g.key ? 'bg-white dark:bg-brand-900 shadow-sm font-medium' : 'text-gray-600 dark:text-brand-300'"
              :title="g.hint"
              :data-testid="`group-${g.key}`"
              @click="groupBy = g.key"
            >
              <i class="mdi" :class="g.icon" aria-hidden="true"></i> {{ g.label }}
            </button>
          </div>
        </div>
        <p class="mt-3 text-sm text-gray-500 dark:text-brand-400">
          To share another category, go to Edit, open
          <strong>Manage categories</strong> and press the
          <i class="mdi mdi-share-variant" aria-hidden="true"></i> share icon
          next to it.
        </p>
      </div>
      <p
        v-if="ownedLoaded && !ownedShares.length"
        class="text-sm text-gray-500 dark:text-brand-400"
      >
        You aren't sharing any categories.
      </p>
      <ul
        v-else-if="groupBy === 'category'"
        class="divide-y divide-gray-100 dark:divide-brand-800"
      >
        <li
          v-for="share in ownedShares"
          :key="share.id"
          class="py-3 space-y-2"
          data-testid="owned-share"
        >
          <div class="flex flex-col sm:flex-row sm:items-start gap-2">
            <div class="flex-1 min-w-0 flex items-start gap-2">
              <i
                :class="share.icon || 'mdi-folder'"
                class="mdi text-lg leading-6 shrink-0"
                :style="`color: ${share.color || '#6B7280'}`"
                aria-hidden="true"
              ></i>
              <div class="min-w-0">
                <p class="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span class="font-medium truncate">{{ share.name }}</span>
                  <span
                    class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium"
                    :class="shareEnded(share)
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'
                      : 'bg-brand-100 text-brand-800 dark:bg-brand-800 dark:text-brand-200'"
                    data-testid="owned-share-badge"
                  >
                    <i
                      class="mdi"
                      :class="shareEnded(share) ? 'mdi-timer-off-outline' : 'mdi-timer-outline'"
                      aria-hidden="true"
                    ></i>
                    {{ linkBadge(share) }}
                  </span>
                </p>
                <p
                  class="text-xs text-gray-500 dark:text-brand-400"
                  data-testid="owned-share-status"
                >
                  {{ linkNote(share) }}
                </p>
              </div>
            </div>
            <div class="flex flex-wrap gap-2 sm:shrink-0 sm:justify-end pl-7 sm:pl-0">
              <button
                v-if="shareEnded(share)"
                :class="PRIMARY"
                :title="`Make a new invite link for ${share.name} and copy it`"
                :aria-label="`Make a new invite link for ${share.name}`"
                :disabled="renewing === share.id"
                data-testid="renew-share"
                @click="renewOwnedShare(share)"
              >
                <i
                  v-if="renewing === share.id"
                  class="mdi mdi-loading mdi-spin"
                  aria-hidden="true"
                ></i>
                New link
              </button>
              <button
                v-else
                :class="PRIMARY"
                title="Copy share link"
                :aria-label="`Copy share link for ${share.name}`"
                @click="copyOwnedShareUrl(share)"
              >
                Copy link
              </button>
              <button
                v-if="!shareEnded(share)"
                :class="OUTLINE"
                :title="`Turn off the link for ${share.name}: nobody new can join, people who joined keep access`"
                :disabled="turningOff === share.id"
                data-testid="turn-off-link"
                @click="turnOffLink(share)"
              >
                <i class="mdi mdi-link-variant-off" aria-hidden="true"></i>
                Turn off link
              </button>
              <button
                :class="OUTLINE"
                :title="`Remove everyone's access to ${share.name}; the link stops working too`"
                data-testid="remove-all-access"
                @click="stopSharing(share)"
              >
                <i class="mdi mdi-account-multiple-remove-outline" aria-hidden="true"></i>
                Remove all access
              </button>
            </div>
          </div>
          <div class="pl-7">
            <p class="text-xs text-gray-500 dark:text-brand-400">
              {{ joinedText(share) }}
            </p>
            <ul
              v-if="share.members.length"
              class="divide-y divide-gray-100 dark:divide-brand-800"
            >
              <li
                v-for="member in share.members"
                :key="member.id"
                class="py-1.5 flex items-center gap-2 text-sm"
                data-testid="owned-share-member"
              >
                <span class="flex-1 min-w-0 truncate" :title="member.email">{{ member.email }}</span>
                <button
                  :title="`Take away ${member.email}'s access to ${share.name}; everyone else keeps it`"
                  :aria-label="`Remove ${member.email} from ${share.name}`"
                  :class="OUTLINE"
                  @click="removeOwnedMember(share, member)"
                >
                  <i class="mdi mdi-account-remove-outline" aria-hidden="true"></i>
                  Remove access
                </button>
              </li>
            </ul>
          </div>
        </li>
      </ul>
      <div v-else>
        <p
          v-if="!people.length"
          class="text-sm text-gray-500 dark:text-brand-400"
        >
          Nobody has joined your shared categories yet.
        </p>
        <ul v-else class="divide-y divide-gray-100 dark:divide-brand-800">
          <li
            v-for="person in people"
            :key="person.email"
            class="py-3 space-y-2"
            data-testid="share-person"
          >
            <div class="flex flex-col sm:flex-row sm:items-start gap-2">
              <div class="flex-1 min-w-0 flex items-start gap-2">
                <i
                  class="mdi mdi-account-circle-outline text-lg leading-6 shrink-0 text-gray-500 dark:text-brand-400"
                  aria-hidden="true"
                ></i>
                <div class="min-w-0">
                  <p class="font-medium break-all">{{ person.email }}</p>
                  <p class="text-xs text-gray-500 dark:text-brand-400">
                    Can see {{ person.items.length }}
                    {{ person.items.length === 1 ? "category" : "categories" }}
                  </p>
                </div>
              </div>
              <div v-if="person.items.length > 1" class="flex gap-2 shrink-0 pl-7 sm:pl-0">
                <button
                  :class="OUTLINE"
                  :title="`Take away ${person.email}'s access to every category you share`"
                  data-testid="remove-person-everywhere"
                  @click="removePersonEverywhere(person)"
                >
                  <i class="mdi mdi-account-remove-outline" aria-hidden="true"></i>
                  Remove access everywhere
                </button>
              </div>
            </div>
            <ul class="pl-7 divide-y divide-gray-100 dark:divide-brand-800">
              <li
                v-for="{ share, member } in person.items"
                :key="share.id"
                class="py-1.5 flex items-center gap-2 text-sm"
                data-testid="share-person-category"
              >
                <i
                  :class="share.icon || 'mdi-folder'"
                  class="mdi shrink-0"
                  :style="`color: ${share.color || '#6B7280'}`"
                  aria-hidden="true"
                ></i>
                <span class="flex-1 min-w-0 truncate">{{ share.name }}</span>
                <button
                  :title="`Take away ${member.email}'s access to ${share.name}; everyone else keeps it`"
                  :aria-label="`Remove ${member.email} from ${share.name}`"
                  :class="OUTLINE"
                  @click="removeOwnedMember(share, member)"
                >
                  <i class="mdi mdi-account-remove-outline" aria-hidden="true"></i>
                  Remove access
                </button>
              </li>
            </ul>
          </li>
        </ul>
        <p
          v-if="unjoinedShares.length"
          class="pt-3 text-xs text-gray-500 dark:text-brand-400"
          data-testid="unjoined-shares"
        >
          Nobody has joined
          {{ unjoinedShares.map((s) => s.name).join(", ") }} yet. Switch to
          By category to copy or renew its link.
        </p>
      </div>
    </article>

    <!-- Shared with you -->
    <article
      id="shared-with-you"
      class="bg-white dark:bg-brand-900 rounded-lg border border-gray-200 dark:border-brand-800 p-5 space-y-3"
    >
      <div>
        <h2 class="text-lg font-semibold">Shared with you</h2>
        <p class="text-sm text-gray-500 dark:text-brand-400">
          Got a share code or URL from someone? Paste it here and press Verify
          to see the category before you join. Joined categories show up on
          View, marked "shared by".
        </p>
      </div>
      <form class="flex gap-2" @submit.prevent="verifyShareCode">
        <input
          v-model="shareCode.code"
          placeholder="Share code or URL"
          aria-label="Share code or URL"
          class="flex-1 min-w-0 px-3 py-1.5 text-base sm:text-sm border border-gray-300 dark:border-brand-700 rounded-md bg-white dark:bg-brand-800"
        />
        <button
          title="Check the share code"
          :class="PRIMARY"
          :disabled="joinLoading"
        >
          <i v-if="joinLoading" class="mdi mdi-loading mdi-spin" aria-hidden="true"></i>
          Verify
        </button>
      </form>
      <p v-if="joinError" class="text-sm text-red-600 dark:text-red-400">
        {{ joinError }}
      </p>
      <ul
        v-if="appStore.sharedCategories.length"
        class="divide-y divide-gray-100 dark:divide-brand-800"
      >
        <li
          v-for="category in appStore.sharedCategories"
          :key="category.id"
          class="py-3 flex flex-col sm:flex-row sm:items-start gap-2"
          data-testid="shared-with-me"
        >
          <div class="flex-1 min-w-0 flex items-start gap-2">
            <i
              :class="category.icon || 'mdi-folder'"
              class="mdi text-lg leading-6 shrink-0"
              :style="`color: ${category.color || '#6B7280'}`"
              aria-hidden="true"
            ></i>
            <div class="min-w-0">
              <p class="font-medium truncate">{{ category.name }}</p>
              <p class="text-xs text-gray-500 dark:text-brand-400 break-all">
                Shared by {{ category.owner_email }}
              </p>
            </div>
          </div>
          <div class="flex gap-2 shrink-0 pl-7 sm:pl-0">
            <button
              :class="OUTLINE"
              :title="`Leave ${category.name}`"
              @click="leaveShared(category)"
            >
              Leave
            </button>
          </div>
        </li>
      </ul>
      <p v-else class="text-sm text-gray-500 dark:text-brand-400">
        Nothing is shared with you yet.
      </p>
    </article>

    <!-- Join share preview -->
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
            <button title="Cancel" :class="OUTLINE" @click="cancelJoinShare">
              Cancel
            </button>
            <button
              title="Join this shared category"
              :class="PRIMARY"
              :disabled="joinLoading"
              @click="confirmJoinShare"
            >
              <i v-if="joinLoading" class="mdi mdi-loading mdi-spin" aria-hidden="true"></i>
              Join
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </section>
</template>
