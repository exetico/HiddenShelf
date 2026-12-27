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
    endShareLink: vi.fn(),
  },
}));
vi.mock("@/services/api/categoriesApi", () => ({
  categoriesApi: { list: vi.fn().mockResolvedValue([]) },
}));

import { sharesApi } from "@/services/api/sharesApi";

describe("SharingView", () => {
  let pinia;

  beforeEach(() => {
    localStorage.clear();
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
      expect(wrapper.text()).toContain("2 people can see it");

      const remove = wrapper
        .findAll("button")
        .find((b) => b.text() === "Remove access");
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
        wrapper.findAll("button").find((b) => b.text() === "Remove all access");

      await stop().trigger("click");
      const dialog = useDialogStore();
      expect(dialog.current).toMatchObject({
        title: 'Remove all access to "Team links"?',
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
      expect(wrapper.find('[data-testid="owned-share-badge"]').text()).toBe("Link off");
      expect(wrapper.find('[data-testid="owned-share-status"]').text()).toBe("Make a new link to invite someone.");
      expect(wrapper.find('[aria-label="Copy share link for Team"]').exists()).toBe(false);
      expect(wrapper.find('[data-testid="renew-share"]').text()).toContain("New link");
    });

    it("says people who joined keep access, in calm grey text", async () => {
      sharesApi.listOwnedShares.mockResolvedValueOnce([ended([{ id: 11, email: "a@example.com" }])]);
      const wrapper = mountSharing();
      await flushPromises();
      const status = wrapper.find('[data-testid="owned-share-status"]');
      expect(status.text()).toContain("People who joined still have access");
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
      expect(wrapper.find('[data-testid="owned-share-badge"]').text()).toBe("7 days left");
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
      await wrapper.findAll("button").find((b) => b.text() === "Remove all access").trigger("click");
      expect(useDialogStore().current.message).toContain("nobody loses access");
      useDialogStore().close(false);
    });
  });

  describe("grouping and badges", () => {
    const soon = (d) => new Date(Date.now() + d * 86_400_000 - 1000).toISOString();
    const shares = () => [
      { id: 1, name: "Recipes", share_code: "a", mode: "once", expires_at: soon(5), members: [{ id: 11, email: "b@example.com" }, { id: 12, email: "a@example.com" }] },
      { id: 2, name: "Work", share_code: "b", mode: "week", expires_at: new Date(Date.now() - 1000).toISOString(), expired: true, members: [{ id: 13, email: "a@example.com" }] },
      { id: 3, name: "Empty", share_code: "c", mode: "once", expires_at: soon(2), members: [] },
    ];

    it("puts a badge by each name: days left, or Link off", async () => {
      sharesApi.listOwnedShares.mockResolvedValueOnce(shares());
      const wrapper = mountSharing();
      await flushPromises();
      const badges = wrapper.findAll('[data-testid="owned-share-badge"]');
      expect(badges.map((b) => b.text())).toEqual(["5 days left", "Link off", "2 days left"]);
      expect(badges[1].classes()).toContain("bg-amber-100");
    });

    it("removes a person with a labelled button, not a lone cross", async () => {
      sharesApi.listOwnedShares.mockResolvedValueOnce(shares());
      const wrapper = mountSharing();
      await flushPromises();
      const button = wrapper.find('[aria-label="Remove b@example.com from Recipes"]');
      expect(button.text()).toBe("Remove access");
      expect(button.classes()).toContain("border");
    });

    it("groups by category first, and by person when asked, remembering the choice", async () => {
      sharesApi.listOwnedShares.mockResolvedValue(shares());
      const wrapper = mountSharing();
      await flushPromises();
      expect(wrapper.findAll('[data-testid="owned-share"]')).toHaveLength(3);
      await wrapper.find('[data-testid="group-person"]').trigger("click");
      const people = wrapper.findAll('[data-testid="share-person"]');
      expect(people.map((p) => p.find("p").text())).toEqual(["a@example.com", "b@example.com"]);
      expect(people[0].text()).toContain("Can see 2 categories");
      expect(people[0].findAll('[data-testid="share-person-category"]').map((r) => r.text())).toEqual([
        expect.stringContaining("Recipes"),
        expect.stringContaining("Work"),
      ]);
      expect(wrapper.find('[data-testid="unjoined-shares"]').text()).toContain("Empty");
      expect(localStorage.getItem("hiddenshelf_sharing_group")).toBe("person");

      const again = mountSharing();
      await flushPromises();
      expect(again.find('[data-testid="group-person"]').attributes("aria-selected")).toBe("true");
      sharesApi.listOwnedShares.mockResolvedValue([]);
    });

    it("removes a person from every category after asking", async () => {
      sharesApi.listOwnedShares.mockResolvedValueOnce(shares());
      localStorage.setItem("hiddenshelf_sharing_group", "person");
      const wrapper = mountSharing();
      await flushPromises();
      await wrapper.find('[data-testid="remove-person-everywhere"]').trigger("click");
      const dialog = useDialogStore();
      expect(dialog.current.title).toBe("Remove a@example.com's access to every category?");
      expect(dialog.current.message).toContain('"Recipes", "Work"');
      dialog.close(true);
      await flushPromises();
      expect(sharesApi.removeMember).toHaveBeenCalledWith(1, 12);
      expect(sharesApi.removeMember).toHaveBeenCalledWith(2, 13);
      expect(wrapper.findAll('[data-testid="share-person"]').map((p) => p.find("p").text())).toEqual(["b@example.com"]);
    });
  });

  describe("turning a link off", () => {
    const live = () => ({
      id: 5, name: "Team", share_code: "live", mode: "week",
      expires_at: new Date(Date.now() + 3 * 86_400_000).toISOString(),
      members: [{ id: 11, email: "a@example.com" }],
    });

    it("ends the link but keeps the people, and New link turns it on again", async () => {
      sharesApi.listOwnedShares.mockResolvedValueOnce([live()]);
      sharesApi.endShareLink.mockResolvedValueOnce({
        share_code: "dead", mode: "week", expires_at: new Date(Date.now() - 1000).toISOString(), expired: true,
      });
      const wrapper = mountSharing();
      await flushPromises();
      await wrapper.find('[data-testid="turn-off-link"]').trigger("click");
      await flushPromises();
      expect(sharesApi.endShareLink).toHaveBeenCalledWith(5);
      expect(sharesApi.removeSharing).not.toHaveBeenCalled();
      expect(wrapper.find('[data-testid="owned-share-badge"]').text()).toBe("Link off");
      expect(wrapper.text()).toContain("a@example.com");
      expect(wrapper.find('[data-testid="turn-off-link"]').exists()).toBe(false);
      expect(wrapper.find('[data-testid="renew-share"]').exists()).toBe(true);
      const { useToastStore } = await import("@/stores/toast");
      expect(useToastStore().items.at(-1).message).toBe("Link turned off. People who joined keep access.");
    });

    it("offers Turn off link only while the link works", async () => {
      sharesApi.listOwnedShares.mockResolvedValueOnce([
        live(),
        { ...live(), id: 6, name: "Old", expires_at: new Date(Date.now() - 1000).toISOString(), expired: true },
      ]);
      const wrapper = mountSharing();
      await flushPromises();
      const rows = wrapper.findAll('[data-testid="owned-share"]');
      expect(rows[0].find('[data-testid="turn-off-link"]').exists()).toBe(true);
      expect(rows[1].find('[data-testid="turn-off-link"]').exists()).toBe(false);
    });
  });

});
