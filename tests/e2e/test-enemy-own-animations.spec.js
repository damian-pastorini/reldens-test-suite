/**
 *
 * Reldens - Test Enemy Own Animations
 *
 * Tests the animations of the enemies own sprites, given only by their stored rows (exclusive group, the enemy of the
 * forest placed next to the first player by CombatSkillCasting, the second player watching, both clients recorded by
 * CharacterAnimationsSteps): an enemy with a skill with cast time tells every client that the cast starts, so both
 * show the cast sprite over the enemy and the enemy plays its own cast and its own execution; a killed enemy is shown
 * while the death of the skill that killed it plays, hidden until it respawns and shown again with its stored animation;
 * and with "changeBodyVisibilityOnInactiveState" off the killed enemy stays shown.
 *
 */

const { projectRequire } = require('../project-require');
const { BaseE2eTest } = require('./base-e2e-test');
const { CombatSkillCasting } = require('./helpers/combat-skill-casting');
const { CharacterAnimationsSteps } = require('./helpers/character-animations-steps');
const { E2eSeedAndRestoreApi } = require('./helpers/e2e-seed-and-restore-api');
const { GameplayE2eStateApi } = require('./helpers/gameplay-e2e-state-api');
const { NpcDialogSteps } = require('./helpers/npc-dialog-steps');
const { RoomMessagesRecorder } = require('./helpers/room-messages-recorder');
const { RoomObjectsApi } = require('./helpers/room-objects-api');
const { SceneSpritesRecorder } = require('./helpers/scene-sprites-recorder');
const { Login } = require('./helpers/login');
const { TimeConstants } = require('./helpers/time-constants');
const { ActionsConst } = projectRequire('./lib/actions/constants');
const { GameConst } = projectRequire('./lib/game/constants');
const { SkillConst } = projectRequire('@reldens/skills');
let test = BaseE2eTest.test;
let expect = BaseE2eTest.expect;

class TestEnemyOwnAnimations
{

    static ATTACK_SHORT = 'attackShort';
    static ATTACK_BULLET = 'attackBullet';
    static DIRECT_ATTACK = {criticalChance: 0, range: 0};
    static CAST_MS = 1500;
    static CAST_SHEET = 'default_cast';
    static LAST_LIFE_POINTS = 1;
    static RESPAWN_MS = 6000;
    static VISIBILITY_PATH = 'client/objects/animations/changeBodyVisibilityOnInactiveState';

    static async enterWithEnemy(context, animations)
    {
        test.setTimeout(
            test.info().timeout
            + TimeConstants.forLongRun(TimeConstants.GAME_START + TimeConstants.NAVIGATION, context.longRun)
        );
        let enemyRow = await CharacterAnimationsSteps.fetchObjectRow(
            context,
            Login.FOREST_ROOM_NAME,
            context.gameConfig.e2eEnemyKey
        );
        let prefix = CharacterAnimationsSteps.layerPrefix(enemyRow);
        await CharacterAnimationsSteps.addObjectAnimations(context, enemyRow, prefix, animations);
        await CharacterAnimationsSteps.reloadRooms(context, [Login.FOREST_ROOM_NAME]);
        let combat = await CombatSkillCasting.prepareObservedEnemyTarget(context);
        combat.character = {key: combat.enemyKey, prefix};
        for(let page of [context.page, context.secondPage]){
            await CharacterAnimationsSteps.expectCurrent(page, combat.character, {visible: true}, 'The enemy is shown');
            await CharacterAnimationsSteps.record(page, [combat.character]);
            await SceneSpritesRecorder.start(page);
            await RoomMessagesRecorder.start(page);
        }
        return combat;
    }

    static async runCastTest(context)
    {
        let attackBullet = TestEnemyOwnAnimations.ATTACK_BULLET;
        let castKey = attackBullet+ActionsConst.ACTIONS.SUFFIX.CAST;
        let bulletKey = attackBullet+ActionsConst.ACTIONS.SUFFIX.BULLET;
        await E2eSeedAndRestoreApi.updateWithPreserve(
            context.gameConfig,
            context.e2eGroup,
            'skillsSkill',
            {key: attackBullet},
            {castTime: TestEnemyOwnAnimations.CAST_MS}
        );
        await CharacterAnimationsSteps.addSkillSprite(context, attackBullet, 'cast', {
            'img': TestEnemyOwnAnimations.CAST_SHEET,
            repeat: -1,
            destroyTime: TestEnemyOwnAnimations.CAST_MS
        });
        await CharacterAnimationsSteps.reloadSkills(context);
        let combat = await TestEnemyOwnAnimations.enterWithEnemy(context, {
            [castKey]: Object.assign({repeat: -1}, CharacterAnimationsSteps.DIRECTIONS_FRAMES.up),
            [bulletKey]: CharacterAnimationsSteps.DIRECTIONS_FRAMES.left
        });
        await GameplayE2eStateApi.changeEnemyBattle(
            context.gameConfig,
            context.e2eGroup,
            combat.roomName,
            combat.bodyKey,
            {actionsKeys: [attackBullet]},
            false
        );
        let battle = await RoomObjectsApi.startEnemyBattle(
            context.gameConfig,
            combat.roomName,
            combat.playerName,
            combat.enemyKey
        );
        expect(battle.enemyKey, 'The enemy battle must start: '+battle.error).toBe(combat.enemyKey);
        for(let page of [context.page, context.secondPage]){
            await RoomMessagesRecorder.waitForMessage(page, SkillConst.ACTION_SKILL_BEFORE_CAST, combat.timeout);
            let castMessage = [
                ...await RoomMessagesRecorder.fetchMessages(page, SkillConst.ACTION_SKILL_BEFORE_CAST)
            ].shift();
            expect([
                castMessage.data.skillKey,
                castMessage.data.extraData[ActionsConst.DATA_OWNER_TYPE],
                castMessage.data.extraData[ActionsConst.DATA_OWNER_KEY]
            ], 'The cast start reaches the client with its enemy').toEqual([
                attackBullet,
                ActionsConst.DATA_TYPE_VALUE_ENEMY,
                combat.enemyKey
            ]);
            await SceneSpritesRecorder.waitForTextures(page, [castKey], combat.timeout);
            let enemySprite = await CharacterAnimationsSteps.fetchCurrent(page, combat.character);
            let castSprite = [...await SceneSpritesRecorder.fetchSprites(page, castKey)].shift();
            expect([castSprite.x, castSprite.y], 'The cast sprite plays over the enemy').toEqual([
                enemySprite.x,
                enemySprite.y
            ]);
            await expect.poll(
                async () => (await CharacterAnimationsSteps.fetchStates(page, combat.character)).slice(0, 2),
                {message: 'The enemy plays its own cast and its own execution', timeout: combat.timeout}
            ).toEqual([castKey, bulletKey]);
        }
        await context.screenshots.capture(context.secondPage, 'enemy-own-cast');
    }

    static async killEnemy(context, animations)
    {
        let combat = await TestEnemyOwnAnimations.enterWithEnemy(context, animations);
        await CombatSkillCasting.changeSkill(
            combat,
            context.e2eGroup,
            TestEnemyOwnAnimations.ATTACK_SHORT,
            TestEnemyOwnAnimations.DIRECT_ATTACK
        );
        await NpcDialogSteps.changeObjectProperty(
            context,
            combat.roomName,
            combat.enemyKey,
            'respawnTime',
            TestEnemyOwnAnimations.RESPAWN_MS
        );
        await GameplayE2eStateApi.setEnemyBodyLife(
            context.gameConfig,
            combat.roomName,
            combat.bodyKey,
            TestEnemyOwnAnimations.LAST_LIFE_POINTS
        );
        let killingHit = await CombatSkillCasting.castSkill(
            context.page,
            combat,
            TestEnemyOwnAnimations.ATTACK_SHORT,
            1
        );
        expect(killingHit.newValue, 'The hit kills the enemy').toBe(0);
        return combat;
    }

    static async fetchShownState(page, combat)
    {
        return await page.evaluate((args) => [
            window.reldens.activeRoomEvents.room.state.bodies.get(args.bodyKey).inState,
            window.reldens.getActiveScene().objectsAnimations[args.enemyKey].sceneSprite.visible
        ], {bodyKey: combat.bodyKey, enemyKey: combat.enemyKey});
    }

    static async expectShownState(page, combat, expectedState, message, timeout = TimeConstants.SERVER_RESPONSE)
    {
        await expect.poll(
            async () => await TestEnemyOwnAnimations.fetchShownState(page, combat),
            {message, timeout}
        ).toEqual(expectedState);
    }

    static async runDeathTest(context)
    {
        let deathKey = TestEnemyOwnAnimations.ATTACK_SHORT+ActionsConst.ACTIONS.SUFFIX.DEATH;
        let combat = await TestEnemyOwnAnimations.killEnemy(context, {
            [deathKey]: {start: 0, end: 2, frameRate: 2},
            default_death: CharacterAnimationsSteps.DIRECTIONS_FRAMES.left
        });
        for(let page of [context.page, context.secondPage]){
            await CharacterAnimationsSteps.expectStates(
                page,
                combat.character,
                [deathKey],
                'The killed enemy plays the death of the skill that killed it'
            );
            expect(
                await CharacterAnimationsSteps.fetchStarted(page, combat.character),
                'The enemy is shown while it dies'
            ).toContainEqual({stateKey: deathKey, visible: true});
            await TestEnemyOwnAnimations.expectShownState(
                page,
                combat,
                [GameConst.STATUS.DEATH, false],
                'The dead enemy is hidden when its death animation ends'
            );
        }
        for(let page of [context.page, context.secondPage]){
            await TestEnemyOwnAnimations.expectShownState(
                page,
                combat,
                [GameConst.STATUS.ACTIVE, true],
                'The respawned enemy is shown again',
                TestEnemyOwnAnimations.RESPAWN_MS + TimeConstants.SCENE_LOAD
            );
            await CharacterAnimationsSteps.expectCurrent(
                page,
                combat.character,
                {stateKey: combat.enemyKey, isPlaying: true},
                'The respawned enemy plays its stored animation'
            );
        }
        await context.screenshots.capture(context.secondPage, 'enemy-after-its-own-death');
    }

    static async runShownDeadEnemyTest(context)
    {
        await E2eSeedAndRestoreApi.overrideConfigs(
            context.gameConfig,
            context.e2eGroup,
            {[TestEnemyOwnAnimations.VISIBILITY_PATH]: false}
        );
        let combat = await TestEnemyOwnAnimations.killEnemy(context, {});
        for(let page of [context.page, context.secondPage]){
            await TestEnemyOwnAnimations.expectShownState(
                page,
                combat,
                [GameConst.STATUS.DEATH, true],
                'The dead enemy stays shown'
            );
        }
        await context.page.waitForTimeout(TimeConstants.ACTION);
        for(let page of [context.page, context.secondPage]){
            expect(await TestEnemyOwnAnimations.fetchShownState(page, combat), 'Nothing hides it after its death').toEqual([
                GameConst.STATUS.DEATH,
                true
            ]);
        }
        await context.screenshots.capture(context.secondPage, 'dead-enemy-still-shown');
    }

    static run()
    {
        test.describe('Enemy Own Animations', () => {
            test('enemy cast start reaches every client and plays over the enemy and on its own sprite', async ({ page, secondPage, screenshots, gameConfig, e2eGroup, longRun }) => {
                await TestEnemyOwnAnimations.runCastTest({page, secondPage, screenshots, gameConfig, e2eGroup, longRun});
            });
            test('killed enemy plays its death, is hidden when it ends and shown when it respawns', async ({ page, secondPage, screenshots, gameConfig, e2eGroup, longRun }) => {
                await TestEnemyOwnAnimations.runDeathTest({page, secondPage, screenshots, gameConfig, e2eGroup, longRun});
            });
            test('killed enemy stays shown when the option to hide it is off', async ({ page, secondPage, screenshots, gameConfig, e2eGroup, longRun }) => {
                await TestEnemyOwnAnimations.runShownDeadEnemyTest({page, secondPage, screenshots, gameConfig, e2eGroup, longRun});
            });
        });
    }

}

TestEnemyOwnAnimations.run();
