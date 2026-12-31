/**
 *
 * Reldens - Test Objects Depth By Players
 *
 * Tests the draw order of a town NPC and a player standing next to it (exclusive group, the room loaded again like on a
 * restart, CharacterAnimationsSteps): the NPC picture is moved up by the players top offset in its positionFix, like
 * the players sprites, its random movement is stopped on its original tile, and the player walks into its body from
 * below and from its right side with its body a bit lower or a bit higher; the player is drawn over the NPC only when
 * the bottom of its picture is under the NPC one (it stands in front of it), since both depths come from the bottom of
 * their bodies.
 *
 */

const { projectRequire } = require('../project-require');
const { BaseE2eTest } = require('./base-e2e-test');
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

class TestObjectsDepthByPlayers
{

    static TOP_OFFSET_PATH = 'client/players/size/topOffset';
    static TILES_RADIUS = 3;
    static START_TILES_DISTANCE = 2;
    static PLAYER_TOWARDS_NPC_CASES = [
        {name: 'below', arrowKey: 'ArrowUp', step: [0, 1], bodyOffsetY: 0, isInFront: true},
        {name: 'beside a bit lower', arrowKey: 'ArrowLeft', step: [1, 0], bodyOffsetY: 10, isInFront: true},
        {name: 'beside a bit higher', arrowKey: 'ArrowLeft', step: [1, 0], bodyOffsetY: -10, isInFront: false}
    ];
    static READ_DRAW_ORDER = (args) => [
        window.reldens.getActiveScene().player.players[args.sessionId],
        window.reldens.getActiveScene().objectsAnimations[args.npcKey].sceneSprite
    ].map(sprite => ({bottom: sprite.getBounds().bottom, depth: sprite.depth}));

    static async walkPlayerToNpc(context, npc, walkCase)
    {
        let gameConfig = context.gameConfig;
        let tiles = await RoomMovementApi.fetchTiles(
            gameConfig,
            Login.TOWN_ROOM_NAME,
            [npc.originalCol, npc.originalRow],
            TestObjectsDepthByPlayers.TILES_RADIUS
        );
        let walkableKeys = tiles.walkable.map(tile => tile.join());
        let pathTiles = [...Array(TestObjectsDepthByPlayers.START_TILES_DISTANCE).keys()].map(index => [
            npc.originalCol + walkCase.step[0] * (index + 1),
            npc.originalRow + walkCase.step[1] * (index + 1)
        ]);
        expect(
            pathTiles.filter(tile => !walkableKeys.includes(tile.join())),
            'The tiles '+walkCase.name+' the NPC are walkable'
        ).toEqual([]);
        let startPoint = WalkableTileLocator.worldPoint(pathTiles[pathTiles.length - 1]);
        startPoint.y += walkCase.bodyOffsetY;
        await RoomMovementApi.placePlayer(gameConfig, Login.TOWN_ROOM_NAME, gameConfig.e2ePlayerName, startPoint);
        await context.page.keyboard.down(walkCase.arrowKey);
        await expect.poll(
            async () => (await RoomMovementApi.fetchPlayer(
                gameConfig,
                Login.TOWN_ROOM_NAME,
                gameConfig.e2ePlayerName
            )).contacts,
            {
                message: 'The player '+walkCase.name+' walks until the NPC body stops it',
                timeout: TimeConstants.SERVER_RESPONSE
            }
        ).toContain(npc.bodyKey);
        await context.page.keyboard.up(walkCase.arrowKey);
        return await RoomMovementApi.waitForPlayerSettled(
            gameConfig,
            Login.TOWN_ROOM_NAME,
            gameConfig.e2ePlayerName,
            TimeConstants.SERVER_RESPONSE
        );
    }

    static async readDrawOrderNextToNpc(context, npc, walkCase, sessionId)
    {
        let player = await TestObjectsDepthByPlayers.walkPlayerToNpc(context, npc, walkCase);
        expect(
            await InterpolationFramesRecorder.waitForPlayerSpriteOnState(
                context.page,
                sessionId,
                {x: player.x, y: player.y},
                TimeConstants.SCENE_LOAD
            ),
            'The player sprite '+walkCase.name+' the NPC stops on its body'
        ).toBe(true);
        return [await context.page.evaluate(
            TestObjectsDepthByPlayers.READ_DRAW_ORDER,
            {sessionId, npcKey: context.gameConfig.e2eNpcKey}
        )].map(drawOrder => ({
            name: walkCase.name,
            isInFront: drawOrder[0].bottom > drawOrder[1].bottom,
            isDrawnOver: drawOrder[0].depth > drawOrder[1].depth,
            drawOrder
        })).pop();
    }

    static async placeNpcMovedByTopOffset(context)
    {
        let gameConfig = context.gameConfig;
        let npcKey = gameConfig.e2eNpcKey;
        let topOffset = Number(await E2eSeedAndRestoreApi.fetchConfigValue(
            gameConfig,
            TestObjectsDepthByPlayers.TOP_OFFSET_PATH
        ));
        let npcRow = await CharacterAnimationsSteps.fetchObjectRow(context, Login.TOWN_ROOM_NAME, npcKey);
        await CharacterAnimationsSteps.changeClientParams(context, npcRow, {positionFix: {y: -topOffset}});
        await CharacterAnimationsSteps.reloadRooms(context, [Login.TOWN_ROOM_NAME]);
        await Login.startConfigPlayer(context.page, gameConfig, context.longRun, Login.TOWN_ROOM_NAME);
        await Phaser.waitForObject(context.page, npcKey, TimeConstants.SCENE_LOAD);
        await RoomMovementApi.switchRandomMovement(gameConfig, Login.TOWN_ROOM_NAME, npcKey, false);
        let npc = await RoomMovementApi.fetchObject(gameConfig, Login.TOWN_ROOM_NAME, npcKey);
        npc = await RoomMovementApi.placeObject(
            gameConfig,
            Login.TOWN_ROOM_NAME,
            npcKey,
            [npc.originalCol, npc.originalRow]
        );
        expect(
            await InterpolationFramesRecorder.waitForObjectOnBody(context.page, npcKey, false, TimeConstants.SCENE_LOAD),
            'The NPC sprite stands on its body'
        ).toBe(true);
        return npc;
    }

    static async runPlayerNextToNpcTest(context)
    {
        let npc = await TestObjectsDepthByPlayers.placeNpcMovedByTopOffset(context);
        let sessionId = await context.page.evaluate(() => window.reldens.activeRoomEvents.room.sessionId);
        let results = [];
        for(let walkCase of TestObjectsDepthByPlayers.PLAYER_TOWARDS_NPC_CASES){
            results.push(await TestObjectsDepthByPlayers.readDrawOrderNextToNpc(context, npc, walkCase, sessionId));
        }
        let expected = TestObjectsDepthByPlayers.PLAYER_TOWARDS_NPC_CASES.map(
            walkCase => [walkCase.name, walkCase.isInFront]
        );
        let description = ' (player and NPC bottom and depth: '+sc.toJsonString(results)+')';
        expect(
            results.map(result => [result.name, result.isInFront]),
            'Each case stands the player in front of the NPC or behind it'+description
        ).toEqual(expected);
        expect(
            results.map(result => [result.name, result.isDrawnOver]),
            'The player is drawn over the NPC only when it stands in front of it'+description
        ).toEqual(expected);
        await context.screenshots.capture(context.page, 'player-next-to-the-npc');
    }

    static run()
    {
        test.describe('Objects Depth By Players', () => {
            test(
                'player next to the NPC moved by its positionFix is drawn over it only when standing in front',
                async ({ page, screenshots, gameConfig, e2eGroup, longRun }) => {
                    await TestObjectsDepthByPlayers.runPlayerNextToNpcTest(
                        {page, screenshots, gameConfig, e2eGroup, longRun}
                    );
                }
            );
        });
    }

}

TestObjectsDepthByPlayers.run();
