import { describe, expect, it, vi, beforeEach } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { useAppStore } from "@/stores/app";
import { useDialogStore } from "@/stores/dialog";
import { useToastStore } from "@/stores/toast";
import SharingView from "@/views/SharingView.vue";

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
vi.mock("@/services/api/categoriesApi", () => ({
  categoriesApi: { list: vi.fn().mockResolvedValue([]) },
}));

import { sharesApi } from "@/services/api/sharesApi";

describe("SharingView", () => {
  let pinia;

  beforeEach(() => {
    pinia = createPinia();
    setActivePinia(pinia);
    useAppStore().sharedCategories = [];
  });

  function mountSharing() {
    return mount(SharingView, {
      global: { plugins: [pinia], stubs: { Teleport: true } },
    });
  }

  it("has its own page with both lists", async () => {
    const wrapper = mountSharing();
    await flushPromises();
    expect(wrapper.find("h1").text()).toBe("Sharing");
    expect(wrapper.find("#shared-by-you").exists()).toBe(true);
    expect(wrapper.find("#shared-with-you").exists()).toBe(true);
  });

  it("uses the same two button styles on every row", async () => {
    sharesApi.listOwnedShares.mockResolvedValueOnce([
      { id: 1, name: "Live", share_code: "a", mode: "once", expires_at: new Date(Date.now() + 86_400_000).toISOString(), members: [] },
      { id: 2, name: "Ended", share_code: "b", mode: "week", expires_at: new Date(Date.now() - 1000).toISOString(), expired: true, members: [] },
    ]);
    useAppStore().sharedCategories = [{ id: 9, name: "Theirs", owner_email: "f@example.com" }];
    const wrapper = mountSharing();
    await flushPromises();
    const rowButtons = wrapper.findAll('[data-testid="owned-share"] button, [data-testid="shared-with-me"] button');
    const styles = new Set(rowButtons.map((b) => b.classes().includes("bg-brand-500") ? "primary" : b.classes().includes("border") ? "outline" : "other"));
    expect([...styles].sort()).toEqual(["outline", "primary"]);
  });

  it("shows verify button for share code input", () => {
    const wrapper = mountSharing();
    const verifyBtn = wrapper
      .findAll("button")
      .filter((b) => b.text().includes("Verify"));
    expect(verifyBtn.length).toBeGreaterThan(0);
  });

  it("shows share code input with URL placeholder", () => {
    const wrapper = mountSharing();
    const input = wrapper.find('input[placeholder="Share code or URL"]');
    expect(input.exists()).toBe(true);
  });

  it("shows error on invalid share code verification", async () => {
    sharesApi.verifyShareCode.mockRejectedValue(new Error("Invalid code"));

    const wrapper = mountSharing();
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

    const wrapper = mountSharing();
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

    const wrapper = mountSharing();
    const input = wrapper.find('input[placeholder="Share code or URL"]');
    await input.setValue(
      "https://example.com/public/app/index.html#/login?share=mycode123",
    );
    await wrapper.find("form").trigger("submit");
    await flushPromises();

    expect(sharesApi.verifyShareCode).toHaveBeenCalledWith("mycode123");
  });

  it("lists shared categories with leave buttons", () => {
    const appStore = useAppStore();
    appStore.sharedCategories = [
      { id: 5, name: "Shared Stuff", owner_email: "friend@example.com" },
    ];

    const wrapper = mountSharing();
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
    const wrapper = mountSharing();
    await wrapper.findAll("button").find((b) => b.text() === "Leave").trigger("click");
    expect(useDialogStore().current.title).toBe('Leave "Shared Stuff"?');
    expect(appStore.leaveSharedCategory).not.toHaveBeenCalled();
    useDialogStore().close(true);
    await flushPromises();
    expect(appStore.leaveSharedCategory).toHaveBeenCalledWith(5);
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
      const wrapper = mountSharing();
      await flushPromises();
      expect(wrapper.text()).toContain("You aren't sharing any categories");
    });

    it("lists own shares with members and removes one", async () => {
      sharesApi.listOwnedShares.mockResolvedValueOnce([share()]);
      const wrapper = mountSharing();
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
      const wrapper = mountSharing();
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

  describe("copying and the page text", () => {
    it("explains what sharing does", async () => {
      const wrapper = mountSharing();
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
      const wrapper = mountSharing();
      await flushPromises();
      await wrapper.find('[aria-label="Copy share link for Team"]').trigger("click");
      expect(writeText).toHaveBeenCalledWith(
        expect.stringMatching(/\/login\?share=xyz$/),
      );
      expect(wrapper.text()).toContain("Nobody has joined yet");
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
      const wrapper = mountSharing();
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
      const wrapper = mountSharing();
      await flushPromises();
      expect(wrapper.find('[data-testid="owned-share-status"]').text()).toContain("Invite link ended");
      expect(wrapper.find('[aria-label="Copy share link for Team"]').exists()).toBe(false);
      expect(wrapper.find('[data-testid="renew-share"]').text()).toContain("New link");
    });

    it("says people who joined keep access, in calm grey text", async () => {
      sharesApi.listOwnedShares.mockResolvedValueOnce([ended([{ id: 11, email: "a@example.com" }])]);
      const wrapper = mountSharing();
      await flushPromises();
      const status = wrapper.find('[data-testid="owned-share-status"]');
      expect(status.text()).toContain("people who joined still have access");
      expect(status.classes()).not.toContain("text-red-600");
      expect(status.classes()).not.toContain("text-amber-700");
    });

    it("makes a new link in the same mode and copies it", async () => {
      const writeText = vi.fn().mockResolvedValue();
      Object.assign(navigator, { clipboard: { writeText } });
      sharesApi.listOwnedShares.mockResolvedValueOnce([ended()]);
      sharesApi.resetShareCode.mockResolvedValueOnce({
        id: 99, category_id: 5, share_code: "fresh", mode: "week",
        expires_at: new Date(Date.now() + 7 * 86_400_000).toISOString(), expired: false,
      });
      const wrapper = mountSharing();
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
      const wrapper = mountSharing();
      await flushPromises();
      await wrapper.find('[data-testid="renew-share"]').trigger("click");
      await flushPromises();
      const { useToastStore } = await import("@/stores/toast");
      expect(useToastStore().items.at(-1).message).toContain("Tap Copy link");
      expect(wrapper.find('[aria-label="Copy share link for Team"]').exists()).toBe(true);
    });

    it("tells you nobody loses access when nobody joined", async () => {
      sharesApi.listOwnedShares.mockResolvedValueOnce([ended()]);
      const wrapper = mountSharing();
      await flushPromises();
      await wrapper.findAll("button").find((b) => b.text() === "Stop sharing").trigger("click");
      expect(useDialogStore().current.message).toContain("nobody loses access");
      useDialogStore().close(false);
    });
  });

});
