# Costume System Contract

> Cross-layer contract for the Residual Star costume shop, character wardrobe, portrait resolution, persistence, and administration.

## 1. Scope / Trigger

- Trigger: any change to costume Prisma models, player/admin costume APIs, costume assets, the shop or handbook wardrobe, global character portraits, candy-effect portraits, or room/replay portrait snapshots.
- Costume ownership and equipment are permanent account state. Shop batches and mascot copy are modal-session UI state.
- Character ownership and costume ownership are separate gates: the catalog may show a locked costume, but equipment requires the base character. The Fractsidus flying Charon outfit can be purchased before recruiting Nabomo.

## 2. Signatures

### Database

- `Character { ..., portraitUrl, cvName, cvUrl, illustName, illustUrl, ... }`; `illustName` / `illustUrl` are the optional credit metadata for that character's virtual default costume.
- `Costume { id, name, characterSlug, portraitUrl, candyEffectPortraitUrl, portraitScalePercent, portraitOffsetXPercent, portraitOffsetYPercent, description, illustName, illustUrl, priceCoins, discountPercent, shopVisible, purchasable, enabled, sortOrder, source, createdAt, updatedAt }`.
- `UserCostume` owns one unique `(userId, costumeId)` pair.
- `UserCostumeEquipment` owns one unique `(userId, characterSlug)` pair.
- `GameRecord` stores each side's costume id, portrait URL, display scale, horizontal offset, and vertical offset.

### Player API

- `GET /api/costumes` -> `{ costumes, ownedCostumeIds, equippedCostumes }`.
- `POST /api/costumes/:id/purchase` -> `{ user, costume }`.
- `POST /api/costumes/equip` body `{ characterSlug, costumeId }` -> `{ user, characterSlug, costumeId }`.
- `costumeId: "default"` removes the character's equipment row and returns to the permanent base portrait.

### Admin API

- `GET /api/admin/characters` includes `illustName` / `illustUrl`; `POST /api/admin/characters` and `PATCH /api/admin/characters/:id` persist those fields through the shared character validation boundary.
- `GET /api/admin/costumes` -> `{ costumes }`.
- `POST /api/admin/costumes` creates one catalog row.
- `PATCH /api/admin/costumes/:id` updates mutable catalog fields; the stable URL id is not renamed.
- Admin character payloads expose the canonical character slug through `id`. Costume-admin selectors and lookups must use `character.id`, with `character.slug` only as a compatibility fallback, and submit that canonical value as `characterSlug`.

### Shared resolution

- `resolveCharacterPortrait(character, { itemEffects, user, equippedCostumes, costumeSnapshot })` returns the effective portrait URL.
- `resolveCharacterPortraitPresentation(...)` returns the URL plus normalized framing, and `characterPortraitImageProps(...)` exposes render-ready image props.
- `finalCostumePrice(costume)` uses `ceil(priceCoins * (100 - discountPercent) / 100)`, clamped to a non-negative safe integer.

## 3. Contracts

- Player catalog rows expose the normalized admin fields plus `finalPrice`, `owned`, `characterOwned`, and `equipped`.
- Player listing returns enabled costumes. Shop visibility and purchase flags still gate store selection and settlement; the handbook may render the complete enabled character catalog.
- The Fractsidus shop lists only the three designated unowned outfits. Once all are owned it shows a centered free token until purchased. A permanent itemPurchaseCounts receipt survives recruitment, leaving the shelf empty. The two retired outfits are excluded from the player catalog. Purchasable rows for owned characters are selected before gray locked rows for unowned characters. Its stage reuses Zahira's measured `layoutShopCards` contract so one to five visible products are centered according to the actual count without empty placeholder slots.
- A purchase runs in one Prisma transaction: re-read user, costume, and ownership; atomically decrement coins with `coins >= finalPrice`; create `UserCostume`; write the progress ledger; return the refreshed public user.
- Purchasing never equips implicitly. The success dialog may offer equipment, but declining equipment must keep the just-purchased costume owned.
- The wardrobe always includes a virtual `default` card. Default is not a `Costume` or `UserCostume` row and is equipable only when the user owns the base character. `defaultCostumeCard(character)` takes its portrait from the character and its optional credit from `Character.illustName` / `Character.illustUrl`; the main character detail must not duplicate this default-costume-only credit. Wardrobe costume details reuse the shared shop item detail art, category, copy, and description structure; the optional credit sits below the costume name and aligns left, and the wardrobe variant omits the shop ownership-status area. The wardrobe art modifier clears the shared shop image drop-shadow while preserving the art frame and the shop product/detail shadow contract.
- Unowned costume cards remain inspectable but gray. Their equipment button is natively disabled and has no extra warning flow.
- Disabling a costume or changing its target character deletes matching equipment rows but keeps ownership rows.
- `publicUser()` and every player projection that renders a portrait must carry `equippedCostumes`.
- Portrait precedence is:
  1. explicit room/replay `costumeSnapshot`;
  2. supplied/account equipped costume;
  3. base character portrait.
- Costume framing defaults to `100/0/0`; scale accepts `50..150`, and each offset accepts `-50..50`. Framing applies to effective equipped-character portraits. Wardrobe comparisons and costume details instead use `PortraitShowcase` with generated visible-alpha bounds; wardrobe siblings share their maximum visible aspect, equal visible height and baseline. Shop product art remains authored. Unknown uploaded art uses centered contain. Regenerate bounds after replacing registered source assets; animated bounds must union all frames. Do not mutate saved framing or snapshot fields to normalize exhibition sizes.
- For Denia's rainbow candy effect, use the equipped costume's `candyEffectPortraitUrl` and costume framing when configured; otherwise fall back to the base candy portrait at `100/0/0`. A costume without a candy asset must not suppress the candy effect.
- Match creation snapshots `{ id, portraitUrl, candyEffectPortraitUrl, portraitScalePercent, portraitOffsetXPercent, portraitOffsetYPercent }` into the room player. Result persistence copies the effective costume id, portrait URL, and framing into `GameRecord`; replay and result UI read snapshots rather than current account equipment.
- Character, costume, and costume candy-effect portraits configured as local `/assets/...` URLs are normalized through `npm run portraits:normalize`: crop to the union of non-zero alpha bounds, preserve aspect ratio and complete visible content, fit the longest edge to a shared 792px safe box, and bottom-center it with a 54px margin on a transparent 900x900 per-frame canvas. Static inputs encode as lossless WebP. Animated WebP inputs preserve every frame, per-frame delay, and loop metadata; every frame uses the same union-bounds transform so animation does not jump, and assets marked `requiresAnimation` fail validation if reduced to one frame. `npm run check:portraits` is part of the repository gate and rejects local catalog portraits that drift from this contract; HTTP(S) URLs are supported but skipped without fetching. The three costume-shop mascot states remain independent 1024x1024 compositions and are outside this portrait contract.
- Built-in normalized portraits use new current URLs while legacy files remain committed for room/replay snapshots that preserve old URL plus framing. `migrateBuiltinPortraitAssets()` updates only exact untouched default character/costume rows and resets those costume rows to `100/0/0`; it must not change custom admin rows, ownership/equipment, rooms, or `GameRecord` history.
- The costume shop title is exactly `残星会cosplay部` and remains a complete single line. Each price badge is a child of the shrink-wrapped `.costume-shop-art` owner so it overlaps the visible portrait's lower-right corner rather than the surrounding grid slot.
- A costume product detail reuses Zahira's `.shop-item-detail-modal`, `.shop-detail-art`, `.shop-detail-copy`, and `.shop-detail-stats` structure. Costume-specific classes are theme modifiers only. Its category label is `{character display name}服装`; the bottom stats slot replaces Zahira's ownership row with a left-aligned price line followed by one full-width purchase button.
- Render the shop detail artwork as a native image inside the existing portrait frame. Use containing aspect-ratio fit and keep SVG foreign-object content out of this frame. At widths up to 768px, the detail uses a shrinkable single column and scrolls vertically through the purchase action. Verify the 320px and 390px storefront entry points.
- A settled detail purchase attempt always closes the costume detail in `finally`. Only a truthy successful purchase result opens the sibling `CostumePurchaseEquipDialog`; rejection or a falsy result shows no equipment prompt. The prompt equips only after the explicit confirmation and closes only when that equipment request succeeds.
- Zahira and Nivora mascot feedback is explicit modal state, not a timer. Purchase success or failure copy and portrait remain until refresh, shop switch, close/reopen, or another explicit state transition; shop hooks must not schedule delayed resets.
- Costume products reuse Zahira's per-batch slight rotation and vertical float parameters. The portrait and nested price badge stay inside the same transform wrappers, pause together on hover/focus/press, and stop continuous floating under reduced motion.
- The wardrobe and costume detail are sibling top-level overlays under the app portal root. A costume detail backdrop must never be a positioned child of the wardrobe dialog. Because the later shared `.nested-modal-backdrop` owner resolves to z-index `80` while the wardrobe uses `161`, the detail owner must use the more specific `.nested-modal-backdrop.character-costume-detail-backdrop { z-index: 162; }`; a bare `.character-costume-detail-backdrop` selector loses in the cascade and leaves the open detail behind the wardrobe. The card detail trigger stays transparent and shadowless; equipped state color belongs to the outer `.character-costume-card.is-equipped`.
- `Costume` is part of `ADMIN_DEFAULT_CONFIG`. Startup creates missing default rows without overwriting admin-edited rows; explicit admin-default sync remains the overwrite-capable deployment path.
- Character default-costume credit fields are part of the character admin snapshot. Export must include both fields, create-only startup must preserve existing rows, and explicit sync may overwrite them only when the committed character snapshot declares them.
- `ensureCostumeSchema()` creates costume tables/indexes before default seeding for legacy development databases. `ensureGameModeSchema()` adds missing `GameRecord` costume snapshot columns before runtime record operations.
- The legacy SQLite guard adds missing `Character.illustName` / `Character.illustUrl` columns before any character snapshot or public/admin character query.

## 4. Validation & Error Matrix

### Wardrobe geometry

The phone wardrobe is a padded-backdrop grid child. Clear the generic nested-modal `inset: 8px` and padding on its scoped owner; use the backdrop's available width and the same 24px total vertical safe-area gutter for height/max-height. Otherwise a relative inset displaces the complete window and clips its outer shadow. Keep wardrobe header and scrolling grid as the two rows. Costume names are constrained to their trigger width before ellipsis, including the mobile centered-grid alignment. Verify the last equip control and its shadow at the end of a long list, and nested costume-detail return/focus, at 320x568 and desktop.

Above 768px, Bright School wardrobe details use a 660px dialog with a 240px art column and 280px portrait reservation. Stretch the copy to the art frame's top and bottom edges: category and heading take their natural heights, while the description fills the remaining grid row and scrolls internally for long text. Keep the copy viewport-bounded and clear the shop's 132px description minimum. This scoped modifier must not change the shop detail or phone layout. Preserve optional artist credit and the independent close button.

| Condition | Result |
|---|---|
| Costume id is not 2-64 lowercase letters, numbers, or hyphens | Admin `400` validation error |
| Missing name, character, valid portrait URL, or non-negative integer price | Admin `400` validation error |
| Default-costume `illustUrl` is not HTTP(S) or a root-relative path | Admin character `400`, error includes `illustUrl` |
| Default-costume `illustUrl` is set while `illustName` is empty | Admin character `400`, error includes `illustName` |
| Both default-costume credit fields are empty | Save succeeds; default costume detail omits the credit label |
| Scale is outside `50..150`, or an offset is outside `-50..50` | Admin `400` validation error |
| Asset URL is neither `/assets/...` nor HTTP(S) | Admin `400` validation error |
| Costume target character does not exist | Admin `400`, `服装所属角色不存在` |
| Create uses an existing costume id | Admin `409` |
| Update target does not exist | Admin `404` |
| Purchase target is missing, disabled, hidden, or not purchasable | Player `400`, `服装不可购买` |
| User already owns the costume | Player `400`, `已拥有该服装` |
| User does not own the base character | Player purchase `400`, `需要先拥有对应角色`; equip `400`, `尚未拥有该角色` |
| Coin balance is below `finalPrice`, including an update race | Player `400`, `金币不足`; transaction creates no ownership |
| Costume purchase rejects or returns no purchased costume | Detail closes; equipment prompt remains absent |
| Costume purchase returns a purchased costume | Detail closes; centered equipment prompt opens with that costume |
| Equipment confirmation rejects or returns false | Prompt remains open so the user can retry or decline |
| Equipment target is disabled or belongs to another character | Player `400`, `服装不可装扮` |
| Equipment target is not owned | Player `400`, `尚未拥有该服装` |
| Default equipment requested for an owned character | Delete only that character's equipment row |
| A catalog asset marked `requiresAnimation` decodes to fewer than two frames | `npm run check:portraits` fails with an animation-required error |
| An animated portrait's per-frame canvas, alpha union, safe box, anchor, or file-size limit drifts | `npm run check:portraits` fails with the corresponding portrait validation error |

## 5. Good / Base / Bad Cases

- Good: buy a 600-coin Denia costume with 800 coins; one transaction returns 200 coins, ownership, a `costume.purchase` ledger entry, and no automatic equipment.
- Good: disable an equipped costume in admin; ownership remains, equipment resets to default, and future portrait projections use the base character.
- Good: edit a Nivora costume from an admin character payload shaped as `{ id: "nabomo", name: "娜波摩" }`; the form keeps and submits `characterSlug: "nabomo"`.
- Good: save `{ illustName: "Artist", illustUrl: "https://example.com/artist" }` on a character, reload admin data, then open that character's default costume detail and see a linked `illust：Artist` credit.
- Good: start a match while a costume is equipped, then change clothes or its admin framing later; the room, result, and replay keep the start-time portrait and framing.
- Good: open a costume detail from the wardrobe; the detail backdrop covers the viewport as a sibling overlay while the wardrobe remains dimmed behind it.
- Good: open a wardrobe costume detail under Bright School; the portrait has no computed filter while the shared art frame and shop product-detail shadows remain intact.
- Good: resize the shop to portrait mobile; the complete `残星会cosplay部` title remains on one line and each price badge still overlaps its alpha-cropped portrait.
- Good: refresh from five visible costumes to three or one; the measured stage recenters only the existing product cards, and each portrait plus price badge floats and rotates as one unit.
- Good: buy a costume from its Zahira-shaped detail; the detail closes, then one centered prompt offers immediate equipment without equipping implicitly.
- Good: fail a costume purchase; the detail still closes, no equipment prompt appears, and Nivora's failure feedback remains visible until an explicit action changes it.
- Good: open Nivora's costume detail; the category reads `娜波摩服装`, then the bottom slot renders a left-aligned `售价 600 金币` line above one horizontal purchase button.
- Good: normalize the 16-frame Denia candy WebP; all frames use one union-bounds transform and retain their authored 70ms delays and infinite loop.
- Base: a user owns the base character but no costumes; the wardrobe shows default first and enabled unowned costumes gray.
- Base: a character has no default-costume credit; its virtual default card still renders and equips normally without an illust label.
- Base: a costume has no candy portrait; Denia's active candy effect uses the existing base candy art.
- Bad: derive replay portraits from the current account equipment, because historical matches would visually change.
- Bad: deduct coins before entering the ownership transaction or trust the client-reported price.
- Bad: hide locked-character costumes from the store when the product contract requires gray discovery rows.
- Bad: delete `UserCostume` ownership when an admin disables a catalog row.
- Bad: put an opaque button surface inside an equipped wardrobe card, because it hides the outer pale-green equipped state.
- Bad: anchor a shop price badge to the full grid slot or a padded square image canvas, because the badge will float below the visible character.
- Bad: hardcode costume slots with `nth-child` columns or animate the price badge outside the portrait card, because counts below five leave holes and the product separates while moving.
- Bad: read only `character.slug` in the costume admin, because current admin character payloads expose the canonical slug as `id` and an undefined option value can submit the display name instead.
- Bad: create a persisted `Costume` row only to store default-costume credit, because default ownership/equipment semantics intentionally depend on one virtual card backed by `Character`.
- Bad: reset either shop mascot with `setTimeout`, because feedback disappears while the player is still reading it and timer cleanup can race with shop switching.
- Bad: keep the costume detail mounted after settlement or open the equipment prompt from a failed request.
- Bad: place the price inside the purchase button or use another descendant `div` for the costume action layout, because Zahira's `.shop-detail-stats div` two-column owner will split and overlap the content.
- Bad: open an animated portrait with the default single-page decoder before normalization, because the output silently becomes a static first frame.

## 6. Tests Required

- Schema and migration tests assert all three costume models, uniqueness/indexes, and all costume/framing `GameRecord` snapshot fields.
- `server/costumes.test.js` covers validation, schema guard SQL, listing projection, atomic purchase, character ownership, default equipment, and owned costume equipment.
- Admin tests cover create/update audits, duplicate ids, localized character-existence failures, equipment reset on disable or character reassignment, and preservation of the canonical target through a `{ id, name }` character payload edit/save cycle.
- Route tests cover authentication and player/admin endpoint wiring.
- Snapshot/export/seed tests assert all costume fields survive bootstrap export and create-only startup seeding.
- Character validation, admin route, draft, merge, schema-guard, migration, and snapshot tests assert default-costume `illustName` / `illustUrl` survive save/reload and public projection while unsafe or nameless links are rejected.
- Shop helper and modal tests cover five-row selection, owned-character priority, gray locks, independent refresh state, insufficient-funds copy, persistent mascot feedback without timers, purchase persistence, role-specific costume labels, price/button sibling structure, detail closure on both purchase outcomes, success-only equipment prompting, and optional post-purchase equipment.
- Wardrobe tests cover virtual default ordering, gray unowned cards, disabled equipment, immediate equipment, and detail-card behavior.
- Wardrobe DOM/CSS tests assert the detail backdrop is a direct app-root overlay with the specific `162` stacking owner above the `161` wardrobe, the trigger surface is transparent and shadowless, the equipped outer card owns the pale-green state, the detail reuses the shop item template classes without an ownership-status node, a rendered illust credit sits below the costume name in a left-aligned heading group, and only the wardrobe detail illustration clears the shared shop image drop-shadow.
- Shop source/CSS tests assert the exact non-wrapping title, alpha-trimmed WebP dimensions, shrink-wrapped art owner, price positioning inside that owner, measured count-aware layout reuse, whole-card motion wrappers, hover pause, and reduced-motion fallback.
- Portrait normalization tests cover alpha trimming, shared canvas/safe-box geometry, bottom-center anchoring, WebP/alpha validation, idempotence, catalog discovery, remote skips, exact built-in migration guards, animation frame/timing/loop preservation, shared frame placement, static-output rejection for `requiresAnimation`, and the committed Denia asset's 16×70ms contract.
- Portrait tests cover base/equipped/snapshot precedence, normalized framing, and candy fallback.
- Room factory/view/result/replay tests assert the start-time costume id, URL, and framing survive the full record path.
- CSS contracts cover shared import-only splits, Bright School overlay order, final-mobile placement, reduced motion, and non-growth metrics.

## 7. Wrong vs Correct

Wrong:

```js
await prisma.user.update({
  where: { id: userId },
  data: { coins: { decrement: clientPrice } }
});
await prisma.userCostume.create({ data: { userId, costumeId } });
```

Correct:

```js
await prisma.$transaction(async (tx) => {
  const costume = await tx.costume.findUnique({ where: { id: costumeId } });
  const price = finalCostumePrice(costume);
  const changed = await tx.user.updateMany({
    where: { id: userId, coins: { gte: price } },
    data: { coins: { decrement: price } }
  });
  if (changed.count !== 1) throw routeError(400, "金币不足");
  await tx.userCostume.create({ data: { userId, costumeId, source: "purchase" } });
});
```

Wrong:

```js
const portraitUrl = user.equippedCostumes[player.character]?.portraitUrl;
```

Correct:

```js
const portraitUrl = resolveCharacterPortrait(character, {
  itemEffects: player.itemEffects,
  costumeSnapshot: player.costumeSnapshot
});
```

The room snapshot is authoritative for an in-progress or recorded match; account equipment is authoritative only before the snapshot boundary.

Wrong:

```js
await prisma.costume.create({
  data: { id: `${character.slug}-default`, characterSlug: character.slug }
});
```

Correct:

```js
const defaultCard = defaultCostumeCard(character);
// character.illustName / character.illustUrl flow through the public character payload.
```

The default outfit remains virtual, so adding its credit does not create purchase, ownership, or equipment rows.

Wrong:

```jsx
<section className="character-costume-dialog">
  <div className="character-costume-detail-backdrop">...</div>
</section>
```

Correct:

```jsx
<>
  <ModalDialog className="character-costume-dialog">...</ModalDialog>
  <div className="modal-backdrop character-costume-detail-backdrop">...</div>
</>
```

The detail overlay is a portal-root sibling, so parent overflow and descendant-position overrides cannot turn it into inline content.

Wrong:

```css
.shop-detail-art img {
  filter: none !important;
}
```

Correct:

```css
.shop-detail-art.character-costume-detail-art img {
  filter: none;
}

.app-shell.player-theme-enabled.theme-bright-school.theme-bright-school
  .shop-detail-art.character-costume-detail-art img {
  filter: none !important;
}
```

The base modifier limits the change to wardrobe details, and the theme-specific winner is required because Bright School's shared shop portrait filter is itself important.

Wrong:

```css
.costume-shop-card-slot:nth-child(1) { grid-column: 2 / span 2; }
.costume-shop-card-slot:nth-child(2) { grid-column: 4 / span 2; }
```

Correct:

```jsx
const size = useShopStageSize(stageRef);
const placements = layoutShopCards({
  width: size.width,
  height: size.height,
  count: batch.length,
  mobile: size.mobile,
  seed: (batchVersion * 97) + batch.length
});
```

Count-aware measured placements keep one to five products centered. The portrait and its nested price badge must then be rendered inside the same shared scale, rotation, and float wrappers.

Wrong:

```js
const frame = await sharp(animatedInput).png().toBuffer();
```

Correct:

```js
const decoded = await decodePortraitFrames(animatedInput);
const bounds = await alphaBoundsAcrossFrames(decoded.frames);
```

Decode every page, calculate one alpha-union transform, normalize every frame with that transform, then rejoin with the source `delay` and `loop`. Assets marked `requiresAnimation` must also fail read-only validation when only one page remains.

Wrong:

```js
const purchased = await onPurchase(costume);
if (purchased) {
  setShowEquipPrompt(true);
  setTimeout(resetMascot, 5000);
}
```

Correct:

```js
let purchased = null;
try {
  purchased = await onPurchase(costume);
} finally {
  onClose();
}
if (purchased) onPurchaseSuccess(purchased);
```

Purchase settlement owns detail closure, while the parent owns the sibling equipment prompt. Mascot feedback changes only through explicit shop actions.
