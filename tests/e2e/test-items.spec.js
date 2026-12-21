/**
 *
 * Reldens - Test Items
 *
 * Tests inventory panel, equip/unequip, equipment panel, and consumable use.
 *
 */

const { projectRequire } = require('../project-require');
const { BaseE2eTest } = require('./base-e2e-test');
const { Login } = require('./helpers/login');
const { TimeConstants } = require('./helpers/time-constants');
const { Selectors } = require('./selectors');
const { Logger } = projectRequire('@reldens/utils');
let test = BaseE2eTest.test;
let expect = BaseE2eTest.expect;

class TestItems
{
    static async openStatsPanel(page, longRun)
    {
        await page.click(Selectors.hud.playerStatsOpen);
        await expect(page.locator(Selectors.hud.playerStatsUi)).toBeVisible();
        await expect(page.locator(Selectors.stats.firstValue).first(), 'The stats panel shows the stats values')
            .toHaveText(/\d/, {timeout: TimeConstants.forLongRun(TimeConstants.SERVER_RESPONSE, longRun)});
    }

    static async loginAndOpenEquipButton(page, gameConfig, longRun)
    {
        let itemId = gameConfig.e2eEquipableItemId || '';
        expect(itemId, 'e2eEquipableItemId must be configured').toBeTruthy();
        await Login.loginRootPlayer(page, gameConfig, longRun);
        let pauseMs = TimeConstants.pauseMs(longRun);
        await TestItems.openStatsPanel(page, longRun);
        let statBefore = JSON.stringify(await page.locator(Selectors.stats.firstValue).allTextContents());
        await page.click(Selectors.hud.playerStatsClose);
        await page.click(Selectors.hud.inventoryOpen);
        await expect(page.locator(Selectors.inventory.ui)).toBeVisible();
        let invDiag = await page.evaluate(() => {
            let panel = document.getElementById('inventory-items');
            if(!panel) {
                return { exists: false };
            }
            return {
                exists: true,
                itemBoxCount: Array.from(panel.querySelectorAll('.item-box')).length,
                boxIds: Array.from(panel.querySelectorAll('.item-box')).map(b => b.id),
                imgSrcs: Array.from(panel.querySelectorAll('img')).map(i => i.src)
            };
        });
        Logger.info('[test-items] inv diag: ' + JSON.stringify(invDiag));
        await page.locator(Selectors.inventory.itemImage(itemId)).click({ timeout: TimeConstants.forLongRun(TimeConstants.SERVER_RESPONSE, longRun) });
        await page.waitForTimeout(pauseMs);
        let equipButton = page.locator(Selectors.inventory.itemEquip(itemId));
        await expect(equipButton).toBeVisible();
        return { itemId, pauseMs, statBefore, equipButton };
    }

    static async runUnequipTest(page, screenshots, gameConfig, longRun)
    {
        let setup = await TestItems.loginAndOpenEquipButton(page, gameConfig, longRun);
        await setup.equipButton.click();
        await page.waitForTimeout(1000 + setup.pauseMs);
        await TestItems.openStatsPanel(page, longRun);
        let fetchStats = async () => JSON.stringify(await page.locator(Selectors.stats.firstValue).allTextContents());
        let timeout = TimeConstants.forLongRun(TimeConstants.SERVER_RESPONSE, longRun);
        await expect.poll(fetchStats, {message: 'Stat must change after equipping item', timeout})
            .not.toBe(setup.statBefore);
        await screenshots.capture(page, 'item-equipped');
        await page.click(Selectors.hud.playerStatsClose);
        await page.evaluate((itemIdx) => {
            window.reldens.activeRoomEvents.send({ act: 'ivpEqi', 'idx': itemIdx });
        }, setup.itemId);
        await page.waitForTimeout(1000 + setup.pauseMs);
        await TestItems.openStatsPanel(page, longRun);
        await expect.poll(fetchStats, {message: 'Stat must revert after unequipping item', timeout})
            .toBe(setup.statBefore);
        await screenshots.capture(page, 'stat-reverted-after-unequip');
    }

    static async runEquippedSlotTest(page, screenshots, gameConfig, longRun)
    {
        let setup = await TestItems.loginAndOpenEquipButton(page, gameConfig, longRun);
        await setup.equipButton.click();
        await page.waitForTimeout(1000 + setup.pauseMs);
        await screenshots.capture(page, 'item-equipped-before-slot-click');
        await page.click(Selectors.hud.equipmentOpen);
        await page.waitForTimeout(setup.pauseMs);
        await expect(page.locator(Selectors.equipment.ui)).toBeVisible();
        let slotImages = page.locator(Selectors.equipment.slotImage);
        await expect.poll(async () => await slotImages.count(), {
            message: 'Equipment panel must contain at least one equipped slot image after equipping',
            timeout: TimeConstants.forLongRun(TimeConstants.SERVER_RESPONSE, longRun)
        }).toBeGreaterThan(0);
        await screenshots.capture(page, 'equipment-panel-with-equipped-slot');
        await page.waitForTimeout(1000 + setup.pauseMs);
        await slotImages.first().click({ force: true, timeout: TimeConstants.forLongRun(TimeConstants.UI_OPEN, longRun) });
        await page.waitForTimeout(1000 + setup.pauseMs);
        await expect(page.locator(Selectors.equipment.itemBoxVisible).first()).toBeVisible(
            { timeout: TimeConstants.forLongRun(TimeConstants.UI_OPEN, longRun) }
        );
        await screenshots.capture(page, 'equipped-slot-item-box-visible');
    }

    static async runConsumableTest(page, screenshots, gameConfig, longRun)
    {
        let itemId = gameConfig.e2eConsumableItemId || '';
        expect(itemId, 'e2eConsumableItemId must be configured').toBeTruthy();
        await Login.loginRootPlayer(page, gameConfig, longRun);
        let pauseMs = TimeConstants.pauseMs(longRun);
        await page.click(Selectors.hud.inventoryOpen);
        await expect(page.locator(Selectors.inventory.ui)).toBeVisible();
        let qtyBefore = await page.locator(Selectors.inventory.itemQty(itemId)).textContent();
        await screenshots.capture(page, 'consumable-quantity-before');
        await page.click(Selectors.inventory.itemImage(itemId));
        await page.waitForTimeout(pauseMs);
        let useButton = page.locator(Selectors.inventory.itemUse(itemId));
        await expect(useButton).toBeVisible();
        await page.waitForTimeout(pauseMs);
        await useButton.click();
        await page.waitForTimeout(1000 + pauseMs);
        await expect(page.locator(Selectors.inventory.itemQty(itemId)), 'The used item quantity must change')
            .not.toHaveText(qtyBefore, {timeout: TimeConstants.forLongRun(TimeConstants.SERVER_RESPONSE, longRun)});
        await screenshots.capture(page, 'consumable-quantity-after');
    }

    static run()
    {
        test.describe('Items System', () => {
            test('inventory panel opens and shows items', async ({ page, screenshots, gameConfig, longRun }) => {
                await Login.loginRootPlayer(page, gameConfig, longRun);
                let pauseMs = TimeConstants.pauseMs(longRun);
                await page.click(Selectors.hud.inventoryOpen);
                await page.waitForTimeout(pauseMs);
                await expect(page.locator(Selectors.inventory.ui)).toBeVisible();
                await expect(page.locator(Selectors.inventory.items)).toBeVisible();
                await screenshots.capture(page, 'inventory-panel-open');
            });
            test('equip item changes stat value', async ({ page, screenshots, gameConfig, longRun }) => {
                let setup = await TestItems.loginAndOpenEquipButton(page, gameConfig, longRun);
                await screenshots.capture(page, 'equip-button-visible');
                await page.waitForTimeout(setup.pauseMs);
                await setup.equipButton.click();
                await page.waitForTimeout(1000 + setup.pauseMs);
                await TestItems.openStatsPanel(page, longRun);
                await expect.poll(
                    async () => JSON.stringify(await page.locator(Selectors.stats.firstValue).allTextContents()),
                    {
                        message: 'Stat must change after equipping item',
                        timeout: TimeConstants.forLongRun(TimeConstants.SERVER_RESPONSE, longRun)
                    }
                ).not.toBe(setup.statBefore);
                await screenshots.capture(page, 'stat-changed-after-equip');
            });
            test('equipment panel opens and shows equipment slots', async ({ page, screenshots, gameConfig, longRun }) => {
                await Login.loginRootPlayer(page, gameConfig, longRun);
                let pauseMs = TimeConstants.pauseMs(longRun);
                await page.click(Selectors.hud.equipmentOpen);
                await page.waitForTimeout(pauseMs);
                await expect(page.locator(Selectors.equipment.ui)).toBeVisible();
                await expect(page.locator(Selectors.equipment.items)).toBeVisible();
                await screenshots.capture(page, 'equipment-panel-open');
            });
            test('unequip item reverts stat value to original', async ({ page, screenshots, gameConfig, longRun }) => {
                await TestItems.runUnequipTest(page, screenshots, gameConfig, longRun);
            });
            test('clicking equipped slot in equipment panel shows item details', async ({ page, screenshots, gameConfig, longRun }) => {
                await TestItems.runEquippedSlotTest(page, screenshots, gameConfig, longRun);
            });
            test('use consumable item decreases quantity', async ({ page, screenshots, gameConfig, longRun }) => {
                await TestItems.runConsumableTest(page, screenshots, gameConfig, longRun);
            });
        });
    }
}

TestItems.run();
