/**
 * Category shares routes — create/accept/leave/remove shares.
 *
 * Endpoint mapping:
 *   GET    /api/category_shares                        → list shared-with-me
 *   GET    /api/category_shares?category_id=           → share info for own category
 *   GET    /api/category_shares?owned=1                → own shared categories + members
 *   GET    /api/category_shares?code=                  → verify share code (public)
 *   POST   /api/category_shares  {category_id, mode}         → create share code
 *   POST   /api/category_shares  {category_id, reset, mode}  → new code; the old one stops working
 *   POST   /api/category_shares  {category_id, end_link}     → end the link now; members keep access
 *   POST   /api/category_shares  {share_code}                → accept share
 *
 * Every share code stops working SHARE_LINK_DAYS days after it was made.
 * The owner picks a mode:
 *   "once" (default; also any missing or unknown value): the code works for
 *          one person. When someone joins, the category gets a new code, so
 *          a code passed on to a third person no longer works.
 *   "week": anyone with the code can join until it ends.
 *   DELETE /api/category_shares?category_id=&leave=1    → leave shared category
 *   DELETE /api/category_shares?category_id=&member_id= → remove member
 *   DELETE /api/category_shares?category_id=            → remove sharing
 */

import { Hono } from "hono";
import { getDb } from "../lib/database.js";
import {
  generateShareCode,
  successResponse,
  errorResponse,
} from "../lib/helpers.js";
import { revalidate } from "../middleware/revalidate.js";
import { requireAuth, optionalAuth } from "../middleware/auth.js";

const shares = new Hono();

export const SHARE_LINK_DAYS = 7;
const EXPIRES = `datetime('now', '+${SHARE_LINK_DAYS} days')`;

/** "week" means many people for 7 days; anything else is one use. */
function singleUseFor(mode) {
  return mode === "week" ? 0 : 1;
}

/** A share row as the owner sees it: ISO end time, mode and whether it ended. */
function ownerShare(row) {
  if (!row) return null;
  const expiresAt = row.expires_at ? new Date(`${row.expires_at.replace(" ", "T")}Z`) : null;
  return {
    id: row.id,
    category_id: row.category_id,
    share_code: row.share_code,
    created_at: row.created_at,
    expires_at: expiresAt ? expiresAt.toISOString() : null,
    mode: row.single_use ? "once" : "week",
    expired: expiresAt ? expiresAt.getTime() <= Date.now() : true,
  };
}

// ─── GET /api/category_shares ────────────────────────────────────

shares.get("/", optionalAuth(), revalidate(), (c) => {
  const db = getDb();
  const categoryId = c.req.query("category_id");
  const shareCode = c.req.query("code");

  // ── Verify share code (public) ──
  if (shareCode) {
    const share = db
      .prepare(
        `SELECT cs.*, c.name as category_name, c.icon, c.color, u.email as owner_email
       FROM category_shares cs
       JOIN categories c ON cs.category_id = c.id
       JOIN users u ON cs.created_by = u.id
       WHERE cs.share_code = ? AND cs.expires_at > datetime('now')`,
      )
      .get(shareCode);

    if (!share) return errorResponse(c, "This share link has ended, been used or been replaced. Ask the owner for a new one.", 404);

    const linkCount = db
      .prepare("SELECT COUNT(*) as count FROM links WHERE category_id = ? AND deleted_at IS NULL")
      .get(share.category_id);

    return successResponse(c, {
      share: {
        category_name: share.category_name,
        icon: share.icon,
        color: share.color,
        owner_email: share.owner_email,
        link_count: linkCount.count,
        created_at: share.created_at,
      },
    });
  }

  // Everything else requires auth
  if (!c.userId) return errorResponse(c, "Authentication required", 401);

  // ── Share info for own category ──
  if (categoryId) {
    const category = db
      .prepare("SELECT * FROM categories WHERE id = ? AND user_id = ?")
      .get(categoryId, c.userId);
    if (!category) return errorResponse(c, "Category not found", 404);

    const share = db
      .prepare("SELECT * FROM category_shares WHERE category_id = ?")
      .get(categoryId);

    const members = db
      .prepare(
        `SELECT csm.*, u.email
       FROM category_share_members csm
       JOIN users u ON csm.user_id = u.id
       WHERE csm.category_id = ?`,
      )
      .all(categoryId);

    return successResponse(c, { share: ownerShare(share), members });
  }

  // ── List my own shared categories with their members ──
  if (c.req.query("owned") !== undefined) {
    const owned = db
      .prepare(
        `SELECT c.id, c.name, c.icon, c.color, cs.share_code, cs.created_at as shared_at,
              cs.expires_at, cs.single_use
       FROM category_shares cs
       JOIN categories c ON cs.category_id = c.id
       WHERE c.user_id = ?
       ORDER BY c.position ASC, c.created_at DESC`,
      )
      .all(c.userId);

    const memberStmt = db.prepare(
      `SELECT csm.id, csm.accepted_at, u.email
       FROM category_share_members csm
       JOIN users u ON csm.user_id = u.id
       WHERE csm.category_id = ?
       ORDER BY csm.accepted_at ASC`,
    );
    for (const cat of owned) {
      cat.members = memberStmt.all(cat.id);
      const share = ownerShare({ ...cat, created_at: cat.shared_at });
      cat.expires_at = share.expires_at;
      cat.mode = share.mode;
      cat.expired = share.expired;
      delete cat.single_use;
    }

    return successResponse(c, { owned_shares: owned });
  }

  // ── List shared-with-me ──
  const sharedCategories = db
    .prepare(
      `SELECT c.*, u.email as owner_email, csm.accepted_at
     FROM category_share_members csm
     JOIN categories c ON csm.category_id = c.id
     JOIN users u ON c.user_id = u.id
     WHERE csm.user_id = ?
     ORDER BY csm.accepted_at ASC, c.id ASC`,
    )
    .all(c.userId);

  if (sharedCategories.length > 0) {
    const placeholders = sharedCategories.map(() => "?").join(",");
    const counts = db
      .prepare(
        `SELECT category_id, COUNT(*) as count FROM links WHERE category_id IN (${placeholders}) AND deleted_at IS NULL GROUP BY category_id`,
      )
      .all(...sharedCategories.map((c) => c.id));
    const countMap = Object.fromEntries(
      counts.map((r) => [r.category_id, r.count]),
    );
    for (const cat of sharedCategories) {
      cat.link_count = countMap[cat.id] || 0;
    }
  }

  return successResponse(c, { shared_categories: sharedCategories });
});

// ─── POST /api/category_shares ───────────────────────────────────

shares.post("/", requireAuth(), async (c) => {
  const db = getDb();
  const input = await c.req.json().catch(() => ({}));
  const categoryId = input.category_id || null;
  const shareCode = input.share_code || null;

  // ── Accept a share ──
  if (shareCode) {
    const share = db
      .prepare(
        `SELECT cs.*, c.user_id as owner_id
       FROM category_shares cs
       JOIN categories c ON cs.category_id = c.id
       WHERE cs.share_code = ? AND cs.expires_at > datetime('now')`,
      )
      .get(shareCode);

    if (!share) return errorResponse(c, "This share link has ended, been used or been replaced. Ask the owner for a new one.", 404);
    if (share.owner_id === c.userId)
      return errorResponse(c, "You cannot accept your own share");

    const existing = db
      .prepare(
        "SELECT * FROM category_share_members WHERE category_id = ? AND user_id = ?",
      )
      .get(share.category_id, c.userId);
    if (existing)
      return errorResponse(c, "You have already accepted this share");

    db.transaction(() => {
      db.prepare(
        "INSERT INTO category_share_members (category_id, user_id) VALUES (?, ?)",
      ).run(share.category_id, c.userId);
      // A one-use code is spent: the next person gets a new one
      if (share.single_use) {
        db.prepare(
          `UPDATE category_shares SET share_code = ?, expires_at = ${EXPIRES} WHERE id = ?`,
        ).run(generateShareCode(), share.id);
      }
    })();

    return successResponse(c, {}, "Successfully joined shared category");
  }

  // ── Create share code ──
  if (categoryId) {
    const category = db
      .prepare("SELECT * FROM categories WHERE id = ? AND user_id = ?")
      .get(categoryId, c.userId);
    if (!category) return errorResponse(c, "Category not found", 404);

    const existing = db
      .prepare("SELECT * FROM category_shares WHERE category_id = ?")
      .get(categoryId);
    // Turn the link off now: a new, already-ended code, so the old one is
    // refused at once and can't come back. People who joined keep access;
    // "reset" (New link) turns it on again.
    if (input.end_link) {
      if (!existing) return errorResponse(c, "This category isn't shared", 404);
      db.prepare(
        "UPDATE category_shares SET share_code = ?, expires_at = datetime('now', '-1 second') WHERE id = ?",
      ).run(generateShareCode(), existing.id);
      const share = db
        .prepare("SELECT * FROM category_shares WHERE id = ?")
        .get(existing.id);
      return successResponse(
        c,
        { share: ownerShare(share) },
        "Link turned off; people who joined keep access",
      );
    }
    if (existing && input.reset) {
      const singleUse = input.mode === undefined ? existing.single_use : singleUseFor(input.mode);
      db.prepare(
        `UPDATE category_shares SET share_code = ?, single_use = ?, expires_at = ${EXPIRES} WHERE id = ?`,
      ).run(generateShareCode(), singleUse, existing.id);
      const share = db
        .prepare("SELECT * FROM category_shares WHERE id = ?")
        .get(existing.id);
      return successResponse(
        c,
        { share: ownerShare(share) },
        "New share link made; the old one no longer works",
      );
    }
    if (existing)
      return successResponse(
        c,
        { share: ownerShare(existing) },
        "Share code already exists",
      );

    const code = generateShareCode();
    db.prepare(
      `INSERT INTO category_shares (category_id, share_code, created_by, single_use, expires_at)
       VALUES (?, ?, ?, ?, ${EXPIRES})`,
    ).run(categoryId, code, c.userId, singleUseFor(input.mode));

    const share = db
      .prepare("SELECT * FROM category_shares WHERE category_id = ?")
      .get(categoryId);

    return successResponse(c, { share: ownerShare(share) }, "Share code created");
  }

  return errorResponse(c, "Category ID or share code required");
});

// ─── DELETE /api/category_shares ─────────────────────────────────

shares.delete("/", requireAuth(), (c) => {
  const db = getDb();
  const categoryId = c.req.query("category_id");
  const memberId = c.req.query("member_id");
  const leave = c.req.query("leave") !== undefined;

  if (!categoryId) return errorResponse(c, "Category ID required");

  // ── Leave a shared category ──
  if (leave) {
    db.prepare(
      "DELETE FROM category_share_members WHERE category_id = ? AND user_id = ?",
    ).run(categoryId, c.userId);
    return successResponse(c, {}, "Left shared category");
  }

  // Must own the category for removal operations
  const category = db
    .prepare("SELECT * FROM categories WHERE id = ? AND user_id = ?")
    .get(categoryId, c.userId);
  if (!category) return errorResponse(c, "Category not found", 404);

  // ── Remove specific member ──
  if (memberId) {
    db.prepare(
      "DELETE FROM category_share_members WHERE category_id = ? AND id = ?",
    ).run(categoryId, memberId);
    return successResponse(c, {}, "Member removed");
  }

  // ── Remove all sharing ──
  db.prepare("DELETE FROM category_share_members WHERE category_id = ?").run(
    categoryId,
  );
  db.prepare("DELETE FROM category_shares WHERE category_id = ?").run(
    categoryId,
  );
  return successResponse(c, {}, "Share removed");
});

export default shares;
