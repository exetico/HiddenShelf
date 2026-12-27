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

import { sharesApi } from "@/services/api/sharesApi";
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

  it("shows verify button for share code input", () => {
    const wrapper = mountProfile();
    const verifyBtn = wrapper
      .findAll("button")
      .filter((b) => b.text().includes("Verify"));
    expect(verifyBtn.length).toBeGreaterThan(0);
  });

  it("shows share code input with URL placeholder", () => {
    const wrapper = mountProfile();
    const input = wrapper.find('input[placeholder="Share code or URL"]');
    expect(input.exists()).toBe(true);
  });

  it("shows error on invalid share code verification", async () => {
    sharesApi.verifyShareCode.mockRejectedValue(new Error("Invalid code"));

    const wrapper = mountProfile();
    const input = wrapper.find('input[placeholder="Share code or URL"]');
    await input.setValue("badcode");
    await wrapper.find("form").trigger("submit");
    await flushPromises();

    expect(wrapper.text()).toContain("Invalid code");
  });

  it("shows join preview modal on successful verification", async () => {
    sharesApi.verifyShareCode.mockResolvedValue({
      category_name: "Shared Links",
      icon: "mdi-folder",
      color: "#ff0000",
      owner_email: "owner@example.com",
      link_count: 42,
    });

    const wrapper = mountProfile();
    const input = wrapper.find('input[placeholder="Share code or URL"]');
    await input.setValue("abc123");
    await wrapper.find("form").trigger("submit");
    await flushPromises();

    expect(wrapper.text()).toContain("Join Shared Category");
    expect(wrapper.text()).toContain("Shared Links");
    expect(wrapper.text()).toContain("owner@example.com");
    expect(wrapper.text()).toContain("42 links");
  });

  it("extracts share code from full URL", async () => {
    sharesApi.verifyShareCode.mockResolvedValue({
      category_name: "Test",
      owner_email: "x@y.com",
      link_count: 1,
    });

    const wrapper = mountProfile();
    const input = wrapper.find('input[placeholder="Share code or URL"]');
    await input.setValue(
      "https://example.com/public/app/index.html#/login?share=mycode123",
    );
    await wrapper.find("form").trigger("submit");
    await flushPromises();

    expect(sharesApi.verifyShareCode).toHaveBeenCalledWith("mycode123");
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

  it("lists shared categories with leave buttons", () => {
    const appStore = useAppStore();
    appStore.sharedCategories = [
      { id: 5, name: "Shared Stuff", owner_email: "friend@example.com" },
    ];

    const wrapper = mountProfile();
    expect(wrapper.text()).toContain("Shared Stuff");
    expect(wrapper.text()).toContain("friend@example.com");

    const leaveBtn = wrapper
      .findAll("button")
      .filter((b) => b.text() === "Leave");
    expect(leaveBtn.length).toBeGreaterThan(0);
  });

  it("asks before leaving a shared category", async () => {
    const appStore = useAppStore();
    appStore.sharedCategories = [
      { id: 5, name: "Shared Stuff", owner_email: "friend@example.com" },
    ];
    appStore.leaveSharedCategory = vi.fn();
    const wrapper = mountProfile();
    await wrapper.findAll("button").find((b) => b.text() === "Leave").trigger("click");
    expect(useDialogStore().current.title).toBe('Leave "Shared Stuff"?');
    expect(appStore.leaveSharedCategory).not.toHaveBeenCalled();
    useDialogStore().close(true);
    await flushPromises();
    expect(appStore.leaveSharedCategory).toHaveBeenCalledWith(5);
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

  describe("Shared by you", () => {
    const share = () => ({
      id: 5,
      name: "Team links",
      share_code: "abc",
      mode: "once",
      expires_at: new Date(Date.now() + 3 * 86_400_000 - 1000).toISOString(),
      members: [
        { id: 11, email: "a@example.com" },
        { id: 12, email: "b@example.com" },
      ],
    });

    it("explains how to share when nothing is shared", async () => {
      sharesApi.listOwnedShares.mockResolvedValueOnce([]);
      const wrapper = mountProfile();
      await flushPromises();
      expect(wrapper.text()).toContain("You aren't sharing any categories");
    });

    it("lists own shares with members and removes one", async () => {
      sharesApi.listOwnedShares.mockResolvedValueOnce([share()]);
      const wrapper = mountProfile();
      await flushPromises();
      expect(wrapper.text()).toContain("Team links");
      expect(wrapper.text()).toContain("2 people joined");

      const remove = wrapper
        .findAll("button")
        .find((b) => b.text() === "Remove");
      await remove.trigger("click");
      expect(useDialogStore().current.title).toBe("Remove a@example.com?");
      useDialogStore().close(true);
      await flushPromises();
      expect(sharesApi.removeMember).toHaveBeenCalledWith(5, 11);
      expect(wrapper.text()).not.toContain("a@example.com");
    });

    it("asks before it stops sharing", async () => {
      sharesApi.listOwnedShares.mockResolvedValueOnce([share()]);
      const wrapper = mountProfile();
      await flushPromises();
      const stop = () =>
        wrapper.findAll("button").find((b) => b.text() === "Stop sharing");

      await stop().trigger("click");
      const dialog = useDialogStore();
      expect(dialog.current).toMatchObject({
        title: 'Stop sharing "Team links"?',
        danger: true,
      });
      dialog.close(false);
      await flushPromises();
      expect(sharesApi.removeSharing).not.toHaveBeenCalled();

      await stop().trigger("click");
      dialog.close(true);
      await flushPromises();
      expect(sharesApi.removeSharing).toHaveBeenCalledWith(5);
      expect(wrapper.text()).not.toContain("Team links");
    });
  });

  describe("Shared categories card", () => {
    it("explains what sharing does", async () => {
      const wrapper = mountProfile();
      await flushPromises();
      const text = wrapper.text();
      expect(text).toContain("Share a category to let other Hidden Shelf users");
      expect(text).toContain("read-only");
      expect(text).toContain("Shared with you");
    });

    it("copies the share URL for one of my shares", async () => {
      const writeText = vi.fn().mockResolvedValue();
      Object.assign(navigator, { clipboard: { writeText } });
      sharesApi.listOwnedShares.mockResolvedValueOnce([
        { id: 5, name: "Team", share_code: "xyz", mode: "once", expires_at: new Date(Date.now() + 86_400_000).toISOString(), members: [] },
      ]);
      const wrapper = mountProfile();
      await flushPromises();
      await wrapper.find('[aria-label="Copy share link for Team"]').trigger("click");
      expect(writeText).toHaveBeenCalledWith(
        expect.stringMatching(/\/login\?share=xyz$/),
      );
      expect(wrapper.text()).toContain("0 people joined");
    });

    it("copies the current link, since a link is used up when someone joins", async () => {
      const writeText = vi.fn().mockResolvedValue();
      Object.assign(navigator, { clipboard: { writeText } });
      sharesApi.listOwnedShares.mockResolvedValueOnce([
        { id: 5, name: "Team", share_code: "used", mode: "once", expires_at: new Date(Date.now() + 86_400_000).toISOString(), members: [] },
      ]);
      sharesApi.getCategoryShare.mockResolvedValueOnce({
        share: { share_code: "fresh" },
      });
      const wrapper = mountProfile();
      await flushPromises();
      await wrapper.find('[aria-label="Copy share link for Team"]').trigger("click");
      await flushPromises();
      expect(sharesApi.getCategoryShare).toHaveBeenCalledWith(5);
      expect(writeText).toHaveBeenCalledWith(
        expect.stringMatching(/\/login\?share=fresh$/),
      );
    });
  });

  describe("an ended invite link", () => {
    const ended = (members = []) => ({
      id: 5, name: "Team", share_code: "old", mode: "week",
      expires_at: new Date(Date.now() - 1000).toISOString(), expired: true, members,
    });

    it("offers a new link instead of copying the dead one", async () => {
      sharesApi.listOwnedShares.mockResolvedValueOnce([ended()]);
      const wrapper = mountProfile();
      await flushPromises();
      expect(wrapper.find('[data-testid="owned-share-status"]').text()).toContain("Invite link ended");
      expect(wrapper.find('[aria-label="Copy share link for Team"]').exists()).toBe(false);
      expect(wrapper.find('[data-testid="renew-share"]').text()).toContain("New link");
    });

    it("says people who joined keep access, without red warning text", async () => {
      sharesApi.listOwnedShares.mockResolvedValueOnce([ended([{ id: 11, email: "a@example.com" }])]);
      const wrapper = mountProfile();
      await flushPromises();
      const status = wrapper.find('[data-testid="owned-share-status"]');
      expect(status.text()).toContain("people who joined still have access");
      expect(status.classes()).not.toContain("text-red-600");
    });

    it("makes a new link in the same mode and copies it", async () => {
      const writeText = vi.fn().mockResolvedValue();
      Object.assign(navigator, { clipboard: { writeText } });
      sharesApi.listOwnedShares.mockResolvedValueOnce([ended()]);
      sharesApi.resetShareCode.mockResolvedValueOnce({
        id: 99, category_id: 5, share_code: "fresh", mode: "week",
        expires_at: new Date(Date.now() + 7 * 86_400_000).toISOString(), expired: false,
      });
      const wrapper = mountProfile();
      await flushPromises();
      await wrapper.find('[data-testid="renew-share"]').trigger("click");
      await flushPromises();
      expect(sharesApi.resetShareCode).toHaveBeenCalledWith(5, "week");
      expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/\/login\?share=fresh$/));
      // The row is live again: copy is back, New link is gone
      expect(wrapper.find('[aria-label="Copy share link for Team"]').exists()).toBe(true);
      expect(wrapper.find('[data-testid="renew-share"]').exists()).toBe(false);
      expect(wrapper.find('[data-testid="owned-share-status"]').text()).toContain("ends in 7 days");
    });

    it("still makes the link when the browser won't copy it", async () => {
      const writeText = vi.fn().mockRejectedValue(new Error("NotAllowedError"));
      Object.assign(navigator, { clipboard: { writeText } });
      sharesApi.listOwnedShares.mockResolvedValueOnce([ended()]);
      sharesApi.resetShareCode.mockResolvedValueOnce({
        share_code: "fresh", mode: "week",
        expires_at: new Date(Date.now() + 7 * 86_400_000).toISOString(), expired: false,
      });
      const wrapper = mountProfile();
      await flushPromises();
      await wrapper.find('[data-testid="renew-share"]').trigger("click");
      await flushPromises();
      const { useToastStore } = await import("@/stores/toast");
      expect(useToastStore().items.at(-1).message).toContain("Tap the copy button");
      expect(wrapper.find('[aria-label="Copy share link for Team"]').exists()).toBe(true);
    });

    it("tells you nobody loses access when nobody joined", async () => {
      sharesApi.listOwnedShares.mockResolvedValueOnce([ended()]);
      const wrapper = mountProfile();
      await flushPromises();
      await wrapper.findAll("button").find((b) => b.text() === "Stop sharing").trigger("click");
      expect(useDialogStore().current.message).toContain("nobody loses access");
      useDialogStore().close(false);
    });
  });

  it("scrolls to the sharing card when opened from the dashboard", async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    mockRoute.query = { section: "sharing" };
    const wrapper = mountProfile();
    await flushPromises();
    expect(scrollIntoView).toHaveBeenCalled();
    expect(scrollIntoView.mock.instances[0].id).toBe("sharing");
    mockRoute.query = {};
    wrapper.unmount();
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
