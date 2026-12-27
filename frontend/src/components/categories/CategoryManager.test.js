import { describe, expect, it, vi, beforeEach } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { useAppStore } from "@/stores/app";
import { useDialogStore } from "@/stores/dialog";
import CategoryManager from "@/components/categories/CategoryManager.vue";

// Mock sharesApi
vi.mock("@/services/api/sharesApi", () => ({
  sharesApi: {
    getCategoryShare: vi.fn(),
    createCategoryShare: vi.fn(),
    resetShareCode: vi.fn(),
    endShareLink: vi.fn(),
    removeMember: vi.fn(),
    removeSharing: vi.fn(),
  },
}));

import { sharesApi } from "@/services/api/sharesApi";

const testCategories = [
  {
    id: 1,
    name: "Work",
    icon: "mdi-briefcase",
    color: "#ff0000",
    link_count: 5,
  },
  {
    id: 2,
    name: "Personal",
    icon: "mdi-home",
    color: "#00ff00",
    link_count: 3,
  },
];

describe("CategoryManager", () => {
  let pinia;

  beforeEach(() => {
    pinia = createPinia();
    setActivePinia(pinia);
  });

  function mountManager(props = {}) {
    return mount(CategoryManager, {
      global: {
        plugins: [pinia],
        stubs: {
          Teleport: true,
          BaseModal: {
            template: '<div v-if="open"><slot /></div>',
            props: ["open", "title"],
          },
        },
      },
      props: {
        open: true,
        categories: testCategories,
        ...props,
      },
    });
  }

  it("renders category list", () => {
    const wrapper = mountManager();
    expect(wrapper.text()).toContain("Work");
    expect(wrapper.text()).toContain("Personal");
  });

  it("shows link count for categories", () => {
    const wrapper = mountManager();
    expect(wrapper.text()).toContain("5 links");
    expect(wrapper.text()).toContain("3 links");
  });

  it("emits create event on form submit", async () => {
    const wrapper = mountManager();

    // Open create form first (hidden by default)
    const addBtn = wrapper
      .findAll("button")
      .find((b) => b.text().includes("Add category"));
    await addBtn.trigger("click");

    await wrapper
      .find('input[placeholder="Category name"]')
      .setValue("New Cat");
    await wrapper.find("form").trigger("submit");

    expect(wrapper.emitted("create")).toHaveLength(1);
    expect(wrapper.emitted("create")[0][0].name).toBe("New Cat");
  });

  it("emits remove event after delete confirmation", async () => {
    const wrapper = mountManager();

    // Click delete button on first category
    const deleteButtons = wrapper
      .findAll("button")
      .filter((b) => b.text() === "Delete");
    await deleteButtons[0].trigger("click");

    // The shared dialog asks first
    const dialog = useDialogStore();
    expect(dialog.current).toMatchObject({ danger: true, confirmText: "Delete" });
    expect(dialog.current.title).toContain("Delete category");
    expect(wrapper.emitted("remove")).toBeFalsy();

    dialog.close(true);
    await flushPromises();
    expect(wrapper.emitted("remove")).toBeTruthy();
  });

  it("says how many links become uncategorized before deleting", async () => {
    const wrapper = mountManager({
      categories: [...testCategories, { id: 3, name: "Empty", link_count: 0 }],
    });
    const deletes = wrapper.findAll("button").filter((b) => b.text() === "Delete");
    await deletes[0].trigger("click");
    const dialog = useDialogStore();
    expect(dialog.current.message).toContain("Its 5 links stay on your shelf as uncategorized");
    dialog.close(false);
    await flushPromises();
    await deletes[2].trigger("click");
    expect(dialog.current.message).toContain("It has no links");
    dialog.close(false);
  });

  it("hides a category with the eye, and says it is hidden", async () => {
    const appStore = useAppStore();
    appStore.toggleHidden = vi.fn();
    const wrapper = mountManager({
      categories: [{ ...testCategories[0], is_hidden: 1 }, testCategories[1]],
    });
    const rows = wrapper.findAll('[data-testid="category-row"]');
    expect(rows[0].text()).toContain("5 links · hidden");
    expect(rows[1].text()).not.toContain("hidden");
    const eye = rows[1].find('[data-testid="toggle-hidden"]');
    expect(eye.attributes("aria-label")).toBe("Hide Personal from lists and search");
    await eye.trigger("click");
    expect(appStore.toggleHidden).toHaveBeenCalledWith(expect.objectContaining({ id: 2 }));
  });

  it("filters a long list, hiding the order arrows meanwhile", async () => {
    const many = ["Work", "Home", "Servers", "Friend servers", "Reading", "Family"].map(
      (name, i) => ({ id: i + 1, name, link_count: 1 }),
    );
    const wrapper = mountManager({ categories: many });
    expect(wrapper.find('[aria-label="Move Work down"]').exists()).toBe(true);
    await wrapper.find('[data-testid="manager-filter"]').setValue("server");
    const rows = wrapper.findAll('[data-testid="category-row"]');
    expect(rows.map((r) => r.find(".font-medium").text())).toEqual(["Servers", "Friend servers"]);
    expect(wrapper.find('[aria-label^="Move"]').exists()).toBe(false);
  });

  it("says what it is, and picking a category shows its links", async () => {
    const wrapper = mountManager();
    expect(wrapper.text()).toContain("Pick a category to see its links");
    await wrapper.find('[title="Show links in Personal"]').trigger("click");
    expect(wrapper.emitted("filter")).toEqual([[2]]);
  });

  it("keeps the category when the delete is cancelled", async () => {
    const wrapper = mountManager();
    await wrapper
      .findAll("button")
      .find((b) => b.text() === "Delete")
      .trigger("click");
    useDialogStore().close(false);
    await flushPromises();
    expect(wrapper.emitted("remove")).toBeFalsy();
  });

  it("enters edit mode when Edit is clicked", async () => {
    const wrapper = mountManager();

    const editButtons = wrapper
      .findAll("button")
      .filter((b) => b.text() === "Edit");
    await editButtons[0].trigger("click");

    // Should now show Save and Cancel buttons
    expect(wrapper.text()).toContain("Save");
    expect(wrapper.text()).toContain("Cancel");
  });

  it("displays shared-with-me section when shared categories exist", () => {
    const appStore = useAppStore();
    appStore.sharedCategories = [
      {
        id: 10,
        name: "Shared Work",
        owner_email: "other@example.com",
        icon: "mdi-folder",
        color: "#333",
      },
    ];

    const wrapper = mountManager();
    expect(wrapper.text()).toContain("Shared with me");
    expect(wrapper.text()).toContain("Shared Work");
    expect(wrapper.text()).toContain("other@example.com");
  });

  it("hides shared-with-me section when no shared categories", () => {
    const appStore = useAppStore();
    appStore.sharedCategories = [];

    const wrapper = mountManager();
    expect(wrapper.text()).not.toContain("Shared with me");
  });

  it("shows leave button for shared categories", () => {
    const appStore = useAppStore();
    appStore.sharedCategories = [
      { id: 10, name: "Shared", owner_email: "x@y.com" },
    ];

    const wrapper = mountManager();
    const leaveBtn = wrapper
      .findAll("button")
      .filter((b) => b.text() === "Leave");
    expect(leaveBtn.length).toBeGreaterThan(0);
  });

  describe("order and favorites", () => {
    it("disables moving the first category up and the last one down", () => {
      const wrapper = mountManager();
      expect(
        wrapper.find('[aria-label="Move Work up"]').attributes("disabled"),
      ).toBeDefined();
      expect(
        wrapper.find('[aria-label="Move Personal down"]').attributes("disabled"),
      ).toBeDefined();
      expect(
        wrapper.find('[aria-label="Move Work down"]').attributes("disabled"),
      ).toBeUndefined();
    });

    it("moves a category and toggles a favorite through the store", async () => {
      const appStore = useAppStore();
      appStore.moveCategory = vi.fn();
      appStore.toggleFavorite = vi.fn();
      const wrapper = mountManager();

      await wrapper.find('[aria-label="Move Work down"]').trigger("click");
      expect(appStore.moveCategory).toHaveBeenCalledWith(
        expect.objectContaining({ id: 1 }),
        "down",
      );

      await wrapper.find('[aria-label="Add Personal to favorites"]').trigger("click");
      expect(appStore.toggleFavorite).toHaveBeenCalledWith(
        expect.objectContaining({ id: 2 }),
      );
    });
  });

  describe("Share link", () => {
    const soon = () => new Date(Date.now() + 5 * 86_400_000 - 1000).toISOString();

    async function openShareFor(wrapper, share = { share_code: "first", mode: "once", expires_at: soon() }) {
      sharesApi.getCategoryShare.mockResolvedValue({ share, members: [] });
      await wrapper.find('button[title="Share"]').trigger("click");
      await flushPromises();
    }

    it("says who the link works for and when it ends", async () => {
      const wrapper = mountManager();
      await openShareFor(wrapper);
      expect(wrapper.find('[data-testid="share-status"]').text()).toContain(
        "Works for one person · ends in 5 days",
      );
      expect(wrapper.find('[data-testid="share-mode-once"]').attributes("aria-checked")).toBe("true");
      expect(wrapper.find("input[readonly]").element.value).toMatch(/share=first$/);
    });

    it("hides an ended link and offers a new one", async () => {
      const wrapper = mountManager();
      await openShareFor(wrapper, { share_code: "old", mode: "week", expires_at: new Date(Date.now() - 1000).toISOString(), expired: true });
      expect(wrapper.find('[data-testid="share-status"]').text()).toContain("ended");
      expect(wrapper.find("input[readonly]").exists()).toBe(false);
      expect(wrapper.find('[data-testid="reset-share"]').exists()).toBe(true);
    });

    it("turns the link off and hides it, keeping the share", async () => {
      sharesApi.endShareLink.mockResolvedValue({ share_code: "dead", mode: "once", expires_at: new Date(Date.now() - 1000).toISOString(), expired: true });
      const wrapper = mountManager();
      await openShareFor(wrapper);
      await wrapper.find('[data-testid="turn-off-link"]').trigger("click");
      await flushPromises();
      expect(sharesApi.endShareLink).toHaveBeenCalledWith(1);
      expect(sharesApi.removeSharing).not.toHaveBeenCalled();
      expect(wrapper.find("input[readonly]").exists()).toBe(false);
      expect(wrapper.find('[data-testid="turn-off-link"]').exists()).toBe(false);
      expect(wrapper.find('[data-testid="reset-share"]').exists()).toBe(true);
    });

    it("makes a new link that replaces the old one", async () => {
      sharesApi.resetShareCode.mockResolvedValue({ share_code: "second", mode: "once", expires_at: soon() });
      const wrapper = mountManager();
      await openShareFor(wrapper);
      await wrapper.find('[data-testid="reset-share"]').trigger("click");
      await flushPromises();
      expect(sharesApi.resetShareCode).toHaveBeenCalledWith(1, "once");
      expect(wrapper.find("input[readonly]").element.value).toMatch(/share=second$/);
      expect(wrapper.text()).toContain("second");
    });

    it("switching to anyone for 7 days makes a new link of that kind", async () => {
      sharesApi.resetShareCode.mockResolvedValue({ share_code: "many", mode: "week", expires_at: soon() });
      const wrapper = mountManager();
      await openShareFor(wrapper);
      await wrapper.find('[data-testid="share-mode-week"]').trigger("click");
      await flushPromises();
      expect(sharesApi.resetShareCode).toHaveBeenCalledWith(1, "week");
      expect(wrapper.find('[data-testid="share-status"]').text()).toContain("Anyone with it can join");
    });

    it("creates the kind of link picked first", async () => {
      sharesApi.createCategoryShare.mockResolvedValue({ share_code: "new", mode: "week", expires_at: soon() });
      const wrapper = mountManager();
      sharesApi.getCategoryShare.mockResolvedValue({ share: null, members: [] });
      await wrapper.find('button[title="Share"]').trigger("click");
      await flushPromises();
      await wrapper.find('[data-testid="share-mode-week"]').trigger("click");
      await wrapper.find('button[title="Create a link others can use to join"]').trigger("click");
      await flushPromises();
      expect(sharesApi.createCategoryShare).toHaveBeenCalledWith(1, "week");
      expect(sharesApi.resetShareCode).not.toHaveBeenCalled();
    });
  });
});
