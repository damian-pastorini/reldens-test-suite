/**
 *
 * Reldens - Test Target Life
 *
 * Tests the targeted enemy life line of the target box (the users feature TargetLifeUi) on a placed forest enemy,
 * targeted next to the player with every other enemy disabled (CombatSkillCasting): the line shows the enemy current /
 * total life below its name (its life bar drawn with the enemies color), follows the server life changes of that enemy only (the life change of another enemy
 * reaches the client and keeps the line), is removed with the target box clear and shown again once when the enemy is
 * targeted again, is removed when the enemy dies, and is never shown for a player target, with the enemies life bars
 * off (the life bar config of that client page only) or without the life template (removed from the client cache),
 * with no client error. Every target change waits for the recorded TargetLifeUi.showTargetLife result, so a missing
 * line is checked once the client handled the target.
 *
 */

const { projectRequire } = require('../project-require');
const { BaseE2eTest } = require('./base-e2e-test');
const { CombatSkillCasting } = require('./helpers/combat-skill-casting');
const { GameplayE2eStateApi } = require('./helpers/gameplay-e2e-state-api');
const { RoomObjectsApi } = require('./helpers/room-objects-api');
const { LifeBarState } = require('./helpers/life-bar-state');
const { E2eSeedAndRestoreApi } = require('./helpers/e2e-seed-and-restore-api');
const { InterpolationFramesRecorder } = require('./helpers/interpolation-frames-recorder');
const { DeathObserverSteps } = require('./helpers/death-observer-steps');
const { Login } = require('./helpers/login');
const { Phaser } = require('./helpers/phaser');
const { Selectors } = require('./selectors');
const { ObjectsConst } = projectRequire('./lib/objects/constants');
const { UsersConst } = projectRequire('./lib/users/constants');
let test = BaseE2eTest.test;
let expect = BaseE2eTest.expect;

class TestTargetLife
{

    static ATTACK_SHORT = 'attackShort';
    static DIRECT_ATTACK = {criticalChance: 0, range: 0};
    static LAST_LIFE_POINTS = 1;
    static TARGET_BOX_SELECTORS = {
        container: UsersConst.TARGET_LIFE.CONTAINER_SELECTOR,
        life: UsersConst.TARGET_LIFE.SELECTOR
    };
    static READ_TARGET_BOX = (selectors) => {
        let container = document.querySelector(selectors.container);
        return {
            name: container.firstChild && 3 === container.firstChild.nodeType ? container.firstChild.textContent : '',
            lifeLines: [...container.querySelectorAll(selectors.life)].map(lifeLine => lifeLine.textContent),
            isLifeLast: Boolean(container.lastElementChild?.matches(selectors.life))
        };
    };
    static RECORD_SHOWN_LIVES = () => {
        let targetLifeUi = window.reldens.features.featuresList.users.lifeBarUi.targetLifeUi;
        let showTargetLife = targetLifeUi.showTargetLife.bind(targetLifeUi);
        window.e2eShownLives = [];
        targetLifeUi.showTargetLife = (target) => {
            let isShown = showTargetLife(target);
            window.e2eShownLives.push(isShown);
            return isShown;
        };
    };

    static async prepareTarget(page, gameConfig, e2eGroup, longRun)
    {
        let context = await CombatSkillCasting.prepareEnemyTarget(page, gameConfig, longRun, e2eGroup);
        context.pageErrors = InterpolationFramesRecorder.trackPageErrors(page);
        context.enemyTitle = await page.evaluate(
            (bodyKey) => window.reldens.getActiveScene().objectsAnimations[bodyKey].targetName,
            context.bodyKey
        );
        await page.evaluate(TestTargetLife.RECORD_SHOWN_LIVES);
        return context;
    }

    static async expectLifeLine(page, context, life, message)
    {
        let totalLife = (await GameplayE2eStateApi.fetchEnemyLife(
            context.gameConfig,
            context.roomName,
            context.bodyKey
        )).totalLife;
        await expect.poll(
            async () => (await page.evaluate(TestTargetLife.READ_TARGET_BOX, TestTargetLife.TARGET_BOX_SELECTORS)).lifeLines,
            {message, timeout: context.timeout}
        ).toEqual([life+' / '+totalLife]);
        let targetBox = await page.evaluate(TestTargetLife.READ_TARGET_BOX, TestTargetLife.TARGET_BOX_SELECTORS);
        expect([targetBox.name, targetBox.isLifeLast], 'The life line is below the enemy name').toEqual([
            context.enemyTitle,
            true
        ]);
    }

    static async expectNoLifeLine(page, context, message)
    {
        let targetBox = await page.evaluate(TestTargetLife.READ_TARGET_BOX, TestTargetLife.TARGET_BOX_SELECTORS);
        expect(targetBox.lifeLines, message).toEqual([]);
        expect(context.pageErrors, 'No client error').toEqual([]);
    }

    static async changeTarget(page, context, targetChange, isShown)
    {
        let shownBefore = await page.evaluate(() => window.e2eShownLives.length);
        await targetChange();
        await expect.poll(
            async () => await page.evaluate((from) => window.e2eShownLives.slice(from), shownBefore),
            {message: 'The client must handle the target life once', timeout: context.timeout}
        ).toEqual([isShown]);
    }

    static async targetEnemy(page, context, isShown)
    {
        await TestTargetLife.changeTarget(page, context, async () => {
            let isTargeted = await RoomObjectsApi.targetBodyAtPosition(
                page,
                context.bodyKey,
                context.enemyPosition,
                context.timeout
            );
            expect(isTargeted, 'The placed enemy is targeted again').toBe(true);
        }, isShown);
    }

    static async setEnemyLife(context, bodyKey, life)
    {
        let changed = await GameplayE2eStateApi.setEnemyBodyLife(context.gameConfig, context.roomName, bodyKey, life);
        expect(changed.life, 'The enemy life must be set: '+changed.error).toBe(life);
    }

    static async findOtherEnemyKey(context)
    {
        let otherEnemy = (await RoomObjectsApi.fetchRoomObjects(context.gameConfig, context.roomName)).find(
            roomObject => ObjectsConst.TYPE_ENEMY === roomObject.type && context.bodyKey !== roomObject.bodyKey
        );
        expect(otherEnemy, 'The forest must have another enemy').toBeTruthy();
        return otherEnemy.bodyKey;
    }

    static async runLifeChangesTest(page, screenshots, gameConfig, e2eGroup, longRun)
    {
        let context = await TestTargetLife.prepareTarget(page, gameConfig, e2eGroup, longRun);
        let serverLife = await GameplayE2eStateApi.fetchEnemyLife(gameConfig, context.roomName, context.bodyKey);
        await TestTargetLife.expectLifeLine(page, context, serverLife.life, 'The targeted enemy life is shown');
        expect(
            await LifeBarState.fetchBarFillColor(page, await page.evaluate(() => window.reldens.getCurrentPlayer().currentTarget.id)),
            'The enemy bar uses the enemies color'
        ).toBe(Number(await E2eSeedAndRestoreApi.fetchConfigValue(gameConfig, 'client/ui/lifeBar/fillStyle')));
        let changedLife = Math.ceil(serverLife.totalLife / 2);
        expect(changedLife, 'The changed life must differ from the current one').not.toBe(serverLife.life);
        await TestTargetLife.setEnemyLife(context, context.bodyKey, changedLife);
        await TestTargetLife.expectLifeLine(page, context, changedLife, 'The line follows the enemy life change');
        await screenshots.capture(page, 'target-enemy-life');
        let otherKey = await TestTargetLife.findOtherEnemyKey(context);
        await TestTargetLife.setEnemyLife(context, otherKey, TestTargetLife.LAST_LIFE_POINTS);
        await expect.poll(
            async () => (await LifeBarState.fetchObjectBar(page, otherKey)).value,
            {message: 'The other enemy life change reaches the client', timeout: context.timeout}
        ).toBe(TestTargetLife.LAST_LIFE_POINTS);
        await TestTargetLife.expectLifeLine(page, context, changedLife, 'Another enemy life change keeps the line');
        await page.keyboard.press('Escape');
        await expect(page.locator(Selectors.combat.targetBox), 'ESC closes the target box').toBeHidden();
        await TestTargetLife.expectNoLifeLine(page, context, 'The cleared target box has no life line');
        await TestTargetLife.targetEnemy(page, context, true);
        await TestTargetLife.expectLifeLine(page, context, changedLife, 'The enemy targeted again shows one line');
    }

    static async runEnemyDeathTest(page, screenshots, gameConfig, e2eGroup, longRun)
    {
        let context = await TestTargetLife.prepareTarget(page, gameConfig, e2eGroup, longRun);
        await CombatSkillCasting.changeSkill(context, e2eGroup, TestTargetLife.ATTACK_SHORT, TestTargetLife.DIRECT_ATTACK);
        await TestTargetLife.setEnemyLife(context, context.bodyKey, TestTargetLife.LAST_LIFE_POINTS);
        await TestTargetLife.expectLifeLine(page, context, TestTargetLife.LAST_LIFE_POINTS, 'The last life point is shown');
        await CombatSkillCasting.castSkill(page, context, TestTargetLife.ATTACK_SHORT, 1);
        await expect.poll(
            async () => (await page.evaluate(TestTargetLife.READ_TARGET_BOX, TestTargetLife.TARGET_BOX_SELECTORS)).lifeLines,
            {message: 'The dead enemy life line is removed', timeout: context.timeout}
        ).toEqual([]);
        await TestTargetLife.expectNoLifeLine(page, context, 'The dead enemy keeps no life line');
        await screenshots.capture(page, 'target-enemy-life-death');
    }

    static async runNoLifeLineTest(page, secondPage, screenshots, gameConfig, e2eGroup, longRun)
    {
        let context = await TestTargetLife.prepareTarget(page, gameConfig, e2eGroup, longRun);
        let serverLife = await GameplayE2eStateApi.fetchEnemyLife(gameConfig, context.roomName, context.bodyKey);
        await TestTargetLife.expectLifeLine(page, context, serverLife.life, 'The targeted enemy life is shown');
        await Login.loginRootPlayer(secondPage, gameConfig, longRun, '2');
        let secondSessionId = await DeathObserverSteps.fetchSessionId(secondPage);
        await Phaser.waitForPlayerBySessionId(page, secondSessionId, context.timeout);
        await TestTargetLife.changeTarget(page, context, async () => await page.evaluate(
            (sessionId) => window.reldens.getCurrentPlayer().setTargetPlayerById(sessionId),
            secondSessionId
        ), false);
        expect(
            (await page.evaluate(TestTargetLife.READ_TARGET_BOX, TestTargetLife.TARGET_BOX_SELECTORS)).name,
            'The target box shows the player name (its played time label follows it)'
        ).toBe(gameConfig.e2ePlayerName2);
        await TestTargetLife.expectNoLifeLine(page, context, 'A player target has no life line');
        await LifeBarState.setPageConfig(page, {showEnemies: false});
        await TestTargetLife.targetEnemy(page, context, false);
        await TestTargetLife.expectNoLifeLine(page, context, 'The enemies life bars off show no life line');
        await LifeBarState.setPageConfig(page, {showEnemies: true});
        await page.evaluate(
            (templateKey) => window.reldens.gameEngine.uiScene.cache.html.remove(templateKey),
            UsersConst.TARGET_LIFE.TEMPLATE_KEY
        );
        await TestTargetLife.targetEnemy(page, context, false);
        expect(
            (await page.evaluate(TestTargetLife.READ_TARGET_BOX, TestTargetLife.TARGET_BOX_SELECTORS)).name,
            'The target box shows the enemy name'
        ).toBe(context.enemyTitle);
        await TestTargetLife.expectNoLifeLine(page, context, 'A missing life template shows no life line');
        await screenshots.capture(page, 'target-enemy-no-life');
    }

    static run()
    {
        test.describe('Target Life', () => {
            test('the targeted enemy life is shown below its name and follows its own life changes', async ({ page, screenshots, gameConfig, e2eGroup, longRun }) => {
                await TestTargetLife.runLifeChangesTest(page, screenshots, gameConfig, e2eGroup, longRun);
            });
            test('the targeted enemy life line is removed when the enemy dies', async ({ page, screenshots, gameConfig, e2eGroup, longRun }) => {
                await TestTargetLife.runEnemyDeathTest(page, screenshots, gameConfig, e2eGroup, longRun);
            });
            test('no life line for a player target, the enemies bars off or a missing template', async ({ page, secondPage, screenshots, gameConfig, e2eGroup, longRun }) => {
                await TestTargetLife.runNoLifeLineTest(page, secondPage, screenshots, gameConfig, e2eGroup, longRun);
            });
        });
    }

}

TestTargetLife.run();
