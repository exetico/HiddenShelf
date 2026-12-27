import { describe, expect, it, vi, beforeEach } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { useAppStore } from "@/stores/app";
import { useAuthStore } from "@/stores/auth";
import { useDialogStore } from "@/stores/dialog";
import ProfileView from "@/views/ProfileView.vue";

const mockRoute = { query: {} };
vi.mock("vue-router", () => ({ useRoute: () => mockRoute }));

// Mock all API modules
vi.mock("@/services/api/sharesApi", () => ({
  sharesApi: {
    verifyShareCode: vi.fn(),
    listSharedCategories: vi.fn().mockResolvedValue([]),
    listOwnedShares: vi.fn().mockResolvedValue([]),
    getCategoryShare: vi.fn().mockResolvedValue({ share: null }),
    removeMember: vi.fn().mockResolvedValue({}),
    removeSharing: vi.fn().mockResolvedValue({}),
    resetShareCode: vi.fn(),
  },
}));
vi.mock("@/services/api/linksApi", () => ({
  linksApi: { list: vi.fn(), remove: vi.fn() },
}));
vi.mock("@/services/api/categoriesApi", () => ({
  categoriesApi: { remove: vi.fn(), list: vi.fn().mockResolvedValue([]) },
}));
vi.mock("@/services/api/tagsApi", () => ({
  tagsApi: { remove: vi.fn() },
}));
vi.mock("@/services/api/settingsApi", () => ({
  settingsApi: {
    get: vi
      .fn()
      .mockResolvedValue({ brand_color: "#687061" }),
    update: vi
      .fn()
      .mockResolvedValue({ brand_color: "#687061" }),
  },
}));
vi.mock("@/services/api/configApi", () => ({
  configApi: {
    get: vi
      .fn()
      .mockResolvedValue({ app_version: "v1.2.3", site_name: "Hidden Shelf" }),
  },
}));

vi.mock("@/services/api/accountApi", () => ({
  accountApi: {
    deleteAllData: vi.fn(),
    otherSessions: vi.fn().mockResolvedValue(2),
    signOutOtherDevices: vi.fn().mockResolvedValue(2),
    deleteAccount: vi.fn().mockResolvedValue({ success: true }),
  },
}));
vi.mock("@/services/api/updatesApi", () => ({
  updatesApi: { status: vi.fn().mockResolvedValue({ success: true, available: { count: 0, commits: [] } }) },
}));
vi.mock("@/services/api/linkVisitsApi", () => ({
  linkVisitsApi: { getSummary: vi.fn().mockResolvedValue({ total_visits: 0, days: 30, summary: [] }) },
}));

import { accountApi } from "@/services/api/accountApi";
import { settingsApi } from "@/services/api/settingsApi";

describe("ProfileView", () => {
  let pinia;

  beforeEach(() => {
    pinia = createPinia();
    setActivePinia(pinia);
    const authStore = useAuthStore();
    authStore.user = { email: "test@example.com" };
    const appStore = useAppStore();
    appStore.settings = { brand_color: "#687061" };
    appStore.appConfig = { app_version: "v1.2.3", site_name: "Hidden Shelf" };
    // 10 links of your own; a shared one doesn't count towards deleting
    appStore.allLinks = [
      ...Array.from({ length: 10 }, (_, i) => ({ id: i + 1 })),
      { id: 99, is_from_shared_category: 1 },
    ];
    appStore.categories = [{ id: 1, name: "Cat" }];
    appStore.tags = [{ id: 1, name: "Tag" }];
    appStore.sharedCategories = [];
  });

  function mountProfile() {
    return mount(ProfileView, {
      global: {
        plugins: [pinia],
        stubs: {
          Teleport: true,
          ImportExportModal: true,
        },
      },
    });
  }

  describe("Save settings", () => {
    it("says so in a toast when saved", async () => {
      const wrapper = mountProfile();
      await wrapper.find('[data-testid="save-settings"]').trigger("click");
      await flushPromises();
      const { useToastStore } = await import("@/stores/toast");
      const last = useToastStore().items.at(-1);
      expect(last.message).toBe("Settings saved");
      expect(last.type).toBe("success");
    });

    it("says so in a toast when saving fails", async () => {
      settingsApi.update.mockRejectedValueOnce(new Error("Server is restarting"));
      const wrapper = mountProfile();
      await wrapper.find('[data-testid="save-settings"]').trigger("click");
      await flushPromises();
      const { useToastStore } = await import("@/stores/toast");
      const last = useToastStore().items.at(-1);
      expect(last.message).toBe("Server is restarting");
      expect(last.type).toBe("error");
    });
  });

  describe("floating search bar setting", () => {
    const toggle = (w) => w.find('[data-testid="floating-search-switch"]');

    it("is off by default, also when the setting is missing", () => {
      const wrapper = mountProfile();
      expect(toggle(wrapper).attributes("aria-checked")).toBe("false");
      expect(toggle(wrapper).attributes("role")).toBe("switch");
      expect(toggle(wrapper).attributes("title")).toBeTruthy();
    });

    it("saves at once when flipped on, and shows what the server saved", async () => {
      settingsApi.update.mockResolvedValueOnce({ brand_color: "#687061", floating_search: true });
      const wrapper = mountProfile();
      await toggle(wrapper).trigger("click");
      await flushPromises();
      expect(settingsApi.update).toHaveBeenLastCalledWith({ floating_search: true });
      expect(toggle(wrapper).attributes("aria-checked")).toBe("true");
      expect(useAppStore().settings.floating_search).toBe(true);
    });

    it("shows the saved setting when it loads after the page opened", async () => {
      // A fresh load straight on Settings: the page is up before the settings
      const wrapper = mountProfile();
      expect(toggle(wrapper).attributes("aria-checked")).toBe("false");
      useAppStore().settings = { brand_color: "#123456", floating_search: true };
      await flushPromises();
      expect(toggle(wrapper).attributes("aria-checked")).toBe("true");
      expect(wrapper.find('input[type="color"]').element.value).toBe("#123456");
    });

    it("stays off when saving fails", async () => {
      settingsApi.update.mockRejectedValueOnce(new Error("Server is restarting"));
      const wrapper = mountProfile();
      await toggle(wrapper).trigger("click");
      await flushPromises();
      expect(toggle(wrapper).attributes("aria-checked")).toBe("false");
    });
  });

  it("offers a bookmarklet that opens this app's add form", async () => {
    const wrapper = mountProfile();
    const link = wrapper.find('[data-testid="bookmarklet"]');
    const href = link.attributes("href");
    expect(href.startsWith("javascript:")).toBe(true);
    expect(href).toContain(`"${window.location.origin}/edit?new=1"`);
    // Clicking it inside the app explains instead of running it
    await link.trigger("click");
    const { useToastStore } = await import("@/stores/toast");
    expect(useToastStore().items.at(-1).message).toMatch(/bookmarks bar/);
  });

  it("leaves sharing to the Sharing page", () => {
    const wrapper = mountProfile();
    expect(wrapper.find("#sharing").exists()).toBe(false);
    expect(wrapper.text()).not.toContain("Shared by you");
  });

  it("leaves server updates to the Admin page", async () => {
    useAuthStore().canUpdate = true;
    expect(mountProfile().find('[data-testid="server-updates"]').exists()).toBe(false);
  });

  it("shows no beta notice", () => {
    expect(mountProfile().text()).not.toMatch(/beta/i);
  });

  it("displays user email", () => {
    const wrapper = mountProfile();
    expect(wrapper.text()).toContain("test@example.com");
  });

  it("displays app version", () => {
    const wrapper = mountProfile();
    expect(wrapper.text()).toContain("Hidden Shelf v1.2.3");
    expect(wrapper.text()).not.toContain("vv1.2.3");
  });

  it("hides app version when not available", () => {
    const appStore = useAppStore();
    appStore.appConfig = { app_version: "", site_name: "Hidden Shelf" };
    const wrapper = mountProfile();
    expect(wrapper.text()).not.toContain("Hidden Shelf v");
  });

  it("shows Danger Zone toggle button", () => {
    const wrapper = mountProfile();
    expect(wrapper.text()).toContain("Danger Zone");
  });

  it("tells the two dangerous actions apart after expanding Danger Zone", async () => {
    const wrapper = mountProfile();
    const dangerButton = wrapper
      .findAll("button")
      .find((b) => b.text().includes("Danger Zone"));
    await dangerButton.trigger("click");

    const empty = wrapper.find('[data-testid="empty-shelf-section"]').text();
    expect(empty).toContain("Empty my shelf");
    expect(empty).toContain("Your account, settings and sign-ins stay");
    const account = wrapper.find('[data-testid="delete-account-section"]').text();
    expect(account).toContain("Delete my account");
    expect(account).toContain("signed out on every device");
    expect(wrapper.text()).not.toContain("Delete Everything");
  });

  it("asks for the phrase before emptying the shelf", async () => {
    const wrapper = mountProfile();

    // Expand danger zone
    const dangerBtn = wrapper
      .findAll("button")
      .find((b) => b.text().includes("Danger Zone"));
    await dangerBtn.trigger("click");

    await wrapper.find('[data-testid="empty-shelf"]').trigger("click");

    // Should show the modal with confirmation input
    expect(wrapper.text()).toContain("delete 12 now");
    expect(wrapper.text()).toContain("Your account, settings and sign-ins stay.");
    expect(
      wrapper
        .find('input[placeholder="Type the confirmation phrase..."]')
        .exists(),
    ).toBe(true);
  });

  describe("Sign out everywhere else", () => {
    it("says how many other devices are signed in and signs them out after asking", async () => {
      const wrapper = mountProfile();
      await flushPromises();
      expect(wrapper.find('[data-testid="other-sessions"]').text()).toContain("2 other devices");

      await wrapper.find('[data-testid="sign-out-others"]').trigger("click");
      const dialog = useDialogStore();
      expect(dialog.current.title).toBe("Sign out everywhere else?");
      dialog.close(true);
      await flushPromises();
      expect(accountApi.signOutOtherDevices).toHaveBeenCalled();
      expect(wrapper.find('[data-testid="other-sessions"]').text()).toContain("only signed in here");
      expect(wrapper.find('[data-testid="sign-out-others"]').attributes("disabled")).toBeDefined();
    });
  });

  describe("Delete my account", () => {
    it("only deletes once the account's email is typed", async () => {
      useAuthStore().user = { id: 1, email: "Me@Example.com" };
      const assign = vi.fn();
      vi.stubGlobal("location", { ...window.location, assign });
      const wrapper = mountProfile();
      await flushPromises();
      await wrapper.find('button[title="Show or hide dangerous actions"]').trigger("click");
      await wrapper.find('[data-testid="delete-account"]').trigger("click");

      const confirm = () => wrapper.find('[data-testid="delete-account-confirm"]');
      expect(confirm().attributes("disabled")).toBeDefined();
      await wrapper.find('[data-testid="delete-account-email"]').setValue("someone@example.com");
      expect(confirm().attributes("disabled")).toBeDefined();
      await wrapper.find('[data-testid="delete-account-email"]').setValue(" me@example.com ");
      expect(confirm().attributes("disabled")).toBeUndefined();

      await wrapper.find('[data-testid="delete-account-dialog"]').trigger("submit");
      await flushPromises();
      expect(accountApi.deleteAccount).toHaveBeenCalledWith("me@example.com");
      expect(assign).toHaveBeenCalledWith(expect.stringMatching(/login\?deleted=1$/));
      vi.unstubAllGlobals();
    });
  });

  it("opens import/export straight away when sent from the dashboard", async () => {
    mockRoute.query = { section: "data" };
    const wrapper = mountProfile();
    await flushPromises();
    expect(
      wrapper.findComponent({ name: "ImportExportModal" }).props("open"),
    ).toBe(true);
    mockRoute.query = {};
    wrapper.unmount();
  });
});
