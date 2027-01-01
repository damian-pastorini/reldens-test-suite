/**
 *
 * Reldens - Test Objects Own Animations
 *
 * Tests the own animations of the objects sprites, given only by their stored data (exclusive group, the room of each
 * object loaded again like on a restart, CharacterAnimationsSteps): a town NPC with an idle for each direction in its
 * client params plays one while it stands and, once it walked to another tile, the one of its last direction on both
 * clients; the same NPC with a positionFix in its client params draws its picture moved by it on every frame of its
 * walk on both clients, with the depth of its body; every forest enemy of an object with one idle in its
 * animations rows (found by its layer name and id) plays
 * it, while the enemies of an object without idle keep their stored animation; and an object with its own "frameRate"
 * in its client params plays at that speed, while an object without it plays at the configured one.
 *
 */

const { projectRequire } = require('../project-require');
const { BaseE2eTest } = require('./base-e2e-test');
const { TeamSteps } = require('./helpers/team-steps');
const { CharacterAnimationsSteps } = require('./helpers/character-animations-steps');
const { E2eSeedAndRestoreApi } = require('./helpers/e2e-seed-and-restore-api');
const { RoomMovementApi } = require('./helpers/room-movement-api');
const { InterpolationFramesRecorder } = require('./helpers/interpolation-frames-recorder');
const { WalkableTileLocator } = require('./helpers/walkable-tile-locator');
const { Phaser } = require('./helpers/phaser');
const { Login } = require('./helpers/login');
const { TimeConstants } = require('./helpers/time-constants');
const { sc } = projectRequire('@reldens/utils');
let test = BaseE2eTest.test;
let expect = BaseE2eTest.expect;

class TestObjectsOwnAnimations
{

    static IDLE_KEY = 'idle';
    static WALK_OFFSET = [0, 3];
    static ENEMY_WITHOUT_IDLE_KEY = 'enemy_forest_2';
    static FRAME_RATE_OBJECT_KEY = 'fish_spawn_forest_1';
    static CONFIGURED_OBJECT_KEY = 'fish_spawn_forest_2';
    static FRAME_RATE_PATH = 'client/general/animations/frameRate';
    static OWN_FRAME_RATE = 3;
    static POSITION_FIX = {x: 4, y: -22};

    static async fetchBodyDirection(page, objectKey)
    {
        return await page.evaluate(
            (bodyKey) => window.reldens.activeRoomEvents.room.state.bodies.get(bodyKey).dir,
            objectKey
        );
    }

    static async fetchObjectsAnimations(page, assetKey)
    {
        return await page.evaluate((expectedAssetKey) => {
            let objectsAnimations = window.reldens.getActiveScene().objectsAnimations;
            return Object.keys(objectsAnimations).filter(
                objectKey => expectedAssetKey === objectsAnimations[objectKey].asset_key
            ).map(objectKey => ({
                objectKey,
                animationKey: objectsAnimations[objectKey].sceneSprite.anims.getName(),
                isPlaying: objectsAnimations[objectKey].sceneSprite.anims.isPlaying,
                frameRate: objectsAnimations[objectKey].sceneSprite.anims.currentAnim?.frameRate
            }));
        }, assetKey);
    }

    static async walkNpc(context, npcKey, players, recordPlayerPage)
    {
        let npcSnapshot = await RoomMovementApi.fetchObject(context.gameConfig, Login.TOWN_ROOM_NAME, npcKey);
        let origin = [npcSnapshot.currentCol, npcSnapshot.currentRow];
        let targetTile = WalkableTileLocator.findWalkableNearOffset(
            await RoomMovementApi.fetchTiles(
                context.gameConfig,
                Login.TOWN_ROOM_NAME,
                origin,
                npcSnapshot.maxTiles
            ),
            origin,
            TestObjectsOwnAnimations.WALK_OFFSET
        );
        expect(targetTile, 'The NPC has a tile to walk to').toBeTruthy();
        for(let player of players){
            await recordPlayerPage(player.page);
        }
        await RoomMovementApi.moveObject(context.gameConfig, Login.TOWN_ROOM_NAME, npcKey, targetTile, true);
        await expect.poll(
            async () => (({currentCol, currentRow, pathSteps}) => [currentCol, currentRow, pathSteps])(
                await RoomMovementApi.fetchObject(context.gameConfig, Login.TOWN_ROOM_NAME, npcKey)
            ),
            {message: 'The NPC walks to its tile', timeout: TimeConstants.SCENE_LOAD}
        ).toEqual([targetTile[0], targetTile[1], 0]);
    }

    static async recordObjectPositions(page, objectKey)
    {
        await page.evaluate((key) => {
            let scene = window.reldens.getActiveScene();
            let objectAnimation = scene.objectsAnimations[key];
            window.e2eObjectPositions = [];
            objectAnimation.sceneSprite.scene.sys.events.on('postupdate', () => window.e2eObjectPositions.push({
                position: [objectAnimation.x, objectAnimation.y],
                spritePosition: [objectAnimation.sceneSprite.x, objectAnimation.sceneSprite.y],
                depth: objectAnimation.sceneSprite.depth,
                bodyDepth: scene.fetchCharacterDepth(objectAnimation.x, objectAnimation.y + scene.map.tileHeight / 2)
            }));
        }, objectKey);
    }

    static async runNpcPositionFixTest(context)
    {
        let npcKey = context.gameConfig.e2eNpcKey;
        let positionFix = TestObjectsOwnAnimations.POSITION_FIX;
        let npcRow = await CharacterAnimationsSteps.fetchObjectRow(context, Login.TOWN_ROOM_NAME, npcKey);
        await CharacterAnimationsSteps.changeClientParams(context, npcRow, {positionFix});
        await CharacterAnimationsSteps.reloadRooms(context, [Login.TOWN_ROOM_NAME]);
        let players = await TeamSteps.enterPlayers(context, 2);
        for(let player of players){
            await Phaser.waitForObject(player.page, npcKey, TimeConstants.SCENE_LOAD);
        }
        await TestObjectsOwnAnimations.walkNpc(
            context,
            npcKey,
            players,
            async (playerPage) => await TestObjectsOwnAnimations.recordObjectPositions(playerPage, npcKey)
        );
        for(let player of players){
            expect(
                await InterpolationFramesRecorder.waitForObjectOnBody(player.page, npcKey, false, TimeConstants.SCENE_LOAD),
                'The stopped NPC is on its body position'
            ).toBe(true);
            let frames = await player.page.evaluate(() => window.e2eObjectPositions);
            expect(
                frames.filter(frame => frames[0].position.join() !== frame.position.join()).length,
                'The NPC walks on the client'
            ).toBeGreaterThan(0);
            expect(
                frames.filter(
                    frame => frame.position[0] + positionFix.x !== frame.spritePosition[0]
                        || frame.position[1] + positionFix.y !== frame.spritePosition[1]
                        || frame.bodyDepth !== frame.depth
                ),
                'Every NPC frame draws its picture moved by its positionFix, with the depth of its body'
            ).toEqual([]);
        }
        await context.screenshots.capture(context.page, 'npc-position-fix-after-the-walk');
    }

    static async runNpcIdleTest(context)
    {
        let npcKey = context.gameConfig.e2eNpcKey;
        let idleKey = TestObjectsOwnAnimations.IDLE_KEY;
        let npcRow = await CharacterAnimationsSteps.fetchObjectRow(context, Login.TOWN_ROOM_NAME, npcKey);
        await CharacterAnimationsSteps.changeClientParams(context, npcRow, {
            animations: Object.assign(
                sc.toJson(npcRow.client_params).animations,
                CharacterAnimationsSteps.buildDirections(npcKey+'_'+idleKey, {repeat: -1})
            )
        });
        await CharacterAnimationsSteps.reloadRooms(context, [Login.TOWN_ROOM_NAME]);
        let players = await TeamSteps.enterPlayers(context, 2);
        let npc = {key: npcKey, prefix: npcKey};
        for(let player of players){
            await Phaser.waitForObject(player.page, npcKey, TimeConstants.SCENE_LOAD);
            await CharacterAnimationsSteps.expectCurrent(
                player.page,
                npc,
                {stateKey: expect.stringMatching(new RegExp('^'+idleKey+'_')), isPlaying: true},
                'The standing NPC plays its idle'
            );
        }
        await TestObjectsOwnAnimations.walkNpc(
            context,
            npcKey,
            players,
            async (playerPage) => await CharacterAnimationsSteps.recordFrames(playerPage, npc)
        );
        for(let player of players){
            await CharacterAnimationsSteps.expectCurrent(
                player.page,
                npc,
                {
                    stateKey: idleKey+'_'+await TestObjectsOwnAnimations.fetchBodyDirection(player.page, npcKey),
                    isPlaying: true
                },
                'The stopped NPC plays the idle of its last direction'
            );
            expect(
                (await CharacterAnimationsSteps.fetchMovingFrames(player.page)).filter(
                    frame => !sc.hasOwn(CharacterAnimationsSteps.DIRECTIONS_FRAMES, frame.stateKey)
                ),
                'Every moving frame of the NPC plays a walk'
            ).toEqual([]);
        }
        await context.screenshots.capture(context.page, 'npc-idle-after-the-walk');
    }

    static async runEnemiesIdleTest(context)
    {
        let gameConfig = context.gameConfig;
        let enemyRow = await CharacterAnimationsSteps.fetchObjectRow(context, Login.FOREST_ROOM_NAME, gameConfig.e2eEnemyKey);
        let idleKey = TestObjectsOwnAnimations.IDLE_KEY;
        let layerPrefix = CharacterAnimationsSteps.layerPrefix(enemyRow);
        await CharacterAnimationsSteps.addObjectAnimations(
            context,
            enemyRow,
            layerPrefix,
            {[idleKey]: Object.assign({repeat: -1}, CharacterAnimationsSteps.DIRECTIONS_FRAMES.down)}
        );
        await CharacterAnimationsSteps.reloadRooms(context, [Login.FOREST_ROOM_NAME]);
        let forestData = await Login.loginAndEnterForest(context.page, gameConfig, context.longRun);
        for(let enemyKey of [gameConfig.e2eEnemyKey, TestObjectsOwnAnimations.ENEMY_WITHOUT_IDLE_KEY]){
            await Phaser.waitForObjectByAssetKey(context.page, enemyKey, forestData.sceneTimeout);
        }
        let idleEnemies = await TestObjectsOwnAnimations.fetchObjectsAnimations(context.page, gameConfig.e2eEnemyKey);
        expect(
            idleEnemies.map(enemy => [enemy.animationKey, enemy.isPlaying]),
            'Every enemy of the object with an idle plays it'
        ).toEqual(idleEnemies.map(() => [layerPrefix+'_'+idleKey, true]));
        let otherEnemies = await TestObjectsOwnAnimations.fetchObjectsAnimations(
            context.page,
            TestObjectsOwnAnimations.ENEMY_WITHOUT_IDLE_KEY
        );
        expect(
            otherEnemies.map(enemy => [enemy.animationKey, enemy.isPlaying]),
            'The enemies without an idle play their stored animation'
        ).toEqual(otherEnemies.map(enemy => [enemy.objectKey, true]));
        await context.screenshots.capture(context.page, 'enemies-idle');
    }

    static async runFrameRateTest(context)
    {
        let objectRow = await CharacterAnimationsSteps.fetchObjectRow(
            context,
            Login.FOREST_ROOM_NAME,
            TestObjectsOwnAnimations.FRAME_RATE_OBJECT_KEY
        );
        await CharacterAnimationsSteps.changeClientParams(
            context,
            objectRow,
            {frameRate: TestObjectsOwnAnimations.OWN_FRAME_RATE}
        );
        await CharacterAnimationsSteps.reloadRooms(context, [Login.FOREST_ROOM_NAME]);
        let forestData = await Login.loginAndEnterForest(context.page, context.gameConfig, context.longRun);
        let frameRates = [];
        for(let objectKey of [TestObjectsOwnAnimations.FRAME_RATE_OBJECT_KEY, TestObjectsOwnAnimations.CONFIGURED_OBJECT_KEY]){
            await Phaser.waitForObjectByAssetKey(context.page, objectKey, forestData.sceneTimeout);
            frameRates.push((await TestObjectsOwnAnimations.fetchObjectsAnimations(context.page, objectKey)).map(
                animation => [animation.frameRate, animation.isPlaying]
            ));
        }
        expect(frameRates, 'Each object plays at its own speed or at the configured one').toEqual([
            [[TestObjectsOwnAnimations.OWN_FRAME_RATE, true]],
            [[
                Number(await E2eSeedAndRestoreApi.fetchConfigValue(
                    context.gameConfig,
                    TestObjectsOwnAnimations.FRAME_RATE_PATH
                )),
                true
            ]]
        ]);
    }

    static run()
    {
        test.describe('Objects Own Animations', () => {
            test('NPC plays the idle of its direction while it stands and its walk while it moves', async ({ page, secondPage, screenshots, gameConfig, e2eGroup, longRun }) => {
                await TestObjectsOwnAnimations.runNpcIdleTest({page, secondPage, screenshots, gameConfig, e2eGroup, longRun});
            });
            test('walking NPC keeps its picture moved by its positionFix and the depth of its body on both clients', async ({ page, secondPage, screenshots, gameConfig, e2eGroup, longRun }) => {
                await TestObjectsOwnAnimations.runNpcPositionFixTest({page, secondPage, screenshots, gameConfig, e2eGroup, longRun});
            });
            test('enemies with an idle play it and the ones without it keep their stored animation', async ({ page, screenshots, gameConfig, e2eGroup, longRun }) => {
                await TestObjectsOwnAnimations.runEnemiesIdleTest({page, screenshots, gameConfig, e2eGroup, longRun});
            });
            test('object with its own frame rate plays at that speed and the others at the configured one', async ({ page, gameConfig, e2eGroup, longRun }) => {
                await TestObjectsOwnAnimations.runFrameRateTest({page, gameConfig, e2eGroup, longRun});
            });
        });
    }

}

TestObjectsOwnAnimations.run();
