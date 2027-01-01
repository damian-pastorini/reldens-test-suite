/**
 *
 * Reldens - Test Characters Behind Over Player Tiles
 *
 * Tests the draw order of the characters and the "over-player" tiles next to a tree of the default town (exclusive
 * group), read from the objects list the scene draws in order: a player and an NPC are drawn under every column of leaves
 * that ends below their feet and over the ones that end above them: on the first and last leaves rows, on the last pixel
 * of a leaves tile and one below it, one pixel beside it, beside the trunk and in front of it, on the player own client
 * and on another one. Two players next to the tree are always ordered by the bottom of their bodies: the one in front is
 * drawn over the one behind, also when only the one in front stands on a leaves tile. A player and an NPC
 * that stay still are drawn right on a client that joins later, and again when that client comes back to the town from
 * the forest, where its own player is also covered only behind the tree.
 *
 */

const { BaseE2eTest } = require('./base-e2e-test');
const { TeamSteps } = require('./helpers/team-steps');
const { RoomMovementApi } = require('./helpers/room-movement-api');
const { InterpolationFramesRecorder } = require('./helpers/interpolation-frames-recorder');
const { WalkableTileLocator } = require('./helpers/walkable-tile-locator');
const { Login } = require('./helpers/login');
const { TimeConstants } = require('./helpers/time-constants');
let test = BaseE2eTest.test;
let expect = BaseE2eTest.expect;

class TestCharactersBehindOverPlayerTiles
{

    static PLACES = {
        aboveLeaves: {name: 'above the leaves', tile: [5, 26], offset: [0, 0], over: [], under: []},
        firstLeavesRow: {
            name: 'on the first row of the leaves',
            tile: [5, 27],
            offset: [0, 0],
            over: [4, 5, 6],
            under: []
        },
        behind: {name: 'behind the tree', tile: [7, 31], offset: [0, 0], over: [6, 7], under: [8]},
        behindOtherSide: {
            name: 'behind the other side of the tree',
            tile: [4, 31],
            offset: [0, 0],
            over: [4, 5],
            under: [3]
        },
        lastRowPixel: {
            name: 'on the last pixel of the leaves tile',
            tile: [7, 31],
            offset: [0, 4],
            over: [6, 7],
            under: [8]
        },
        belowTile: {
            name: 'one pixel below the leaves tile',
            tile: [7, 31],
            offset: [0, 5],
            over: [],
            under: [6, 7, 8]
        },
        lastColumnPixel: {
            name: 'on the last column of the leaves tile',
            tile: [7, 31],
            offset: [15, 0],
            over: [7],
            under: [8]
        },
        besideTile: {
            name: 'one pixel at the right of the leaves tile',
            tile: [7, 31],
            offset: [16, 0],
            over: [7],
            under: [8]
        },
        besideLeaves: {
            name: 'one body at the right of the leaves',
            tile: [7, 31],
            offset: [26, 0],
            over: [7],
            under: [8]
        },
        besideTree: {name: 'beside the tree above its end', tile: [2, 30], offset: [0, 0], over: [3], under: []},
        belowSide: {name: 'beside the tree below its end', tile: [2, 31], offset: [0, 0], over: [], under: [3]},
        besideTrunk: {name: 'beside the trunk', tile: [7, 32], offset: [0, 0], over: [], under: [6, 7, 8]},
        inFront: {name: 'in front of the trunk', tile: [5, 33], offset: [0, 0], over: [], under: [4, 5, 6]}
    };
    static NPC_BESIDE_TRUNK = Object.assign({}, this.PLACES.besideTrunk, {under: [6, 7]});
    static FIRST_DRAWN_OVER_SECOND = [
        ['firstLeavesRow', 'aboveLeaves'],
        ['lastRowPixel', 'besideLeaves'],
        ['lastRowPixel', 'behindOtherSide'],
        ['inFront', 'besideTrunk'],
        ['inFront', 'behindOtherSide']
    ];
    static ARE_LAYERS_SHOWN = () => {
        let scene = window.reldens.getActiveScene();
        return Boolean(scene?.layers?.[0]) && scene === scene.layers[0].scene;
    };
    static READ_LEAVES = (character) => {
        let scene = window.reldens.getActiveScene();
        let sprite = character.npcKey
            ? scene.objectsAnimations[character.npcKey].sceneSprite
            : scene.player.players[character.sessionId];
        let bounds = sprite.getBounds();
        let wholeMapCamera = {worldView: {x: 0, y: 0, right: scene.map.widthInPixels, bottom: scene.map.heightInPixels}};
        scene.children.depthSort();
        let spriteOrder = scene.children.list.indexOf(sprite);
        let leaves = {spriteOrder, over: [], under: []};
        for(let drawOrder of scene.children.list.keys()){
            let mapLayer = scene.children.list[drawOrder];
            if('TilemapLayer' !== mapLayer.type || !mapLayer.visible || !mapLayer.layer.name.includes('over-player')){
                continue;
            }
            leaves[spriteOrder < drawOrder ? 'over' : 'under'].push(...mapLayer.cull(wholeMapCamera).filter(
                tile => tile.pixelX < bounds.right && tile.pixelX + tile.width > bounds.left
                    && tile.pixelY < bounds.bottom && tile.pixelY + tile.height > bounds.top
            ).map(tile => tile.x));
        }
        return leaves;
    };

    static fetchPosition(place)
    {
        return [WalkableTileLocator.worldPoint(place.tile)].map(
            center => ({x: center.x + place.offset[0], y: center.y + place.offset[1]})
        ).pop();
    }

    static async waitForShownLayers(page)
    {
        await page.waitForFunction(
            TestCharactersBehindOverPlayerTiles.ARE_LAYERS_SHOWN,
            null,
            {timeout: TimeConstants.SCENE_LOAD}
        );
    }

    static async placePlayer(context, player, place)
    {
        await RoomMovementApi.placePlayer(
            context.gameConfig,
            Login.TOWN_ROOM_NAME,
            player.playerName,
            TestCharactersBehindOverPlayerTiles.fetchPosition(place)
        );
    }

    static async placeStillNpc(context, place)
    {
        let npcKey = context.gameConfig.e2eNpcKey;
        await RoomMovementApi.switchRandomMovement(context.gameConfig, Login.TOWN_ROOM_NAME, npcKey, false);
        await RoomMovementApi.placeObject(context.gameConfig, Login.TOWN_ROOM_NAME, npcKey, place.tile);
    }

    static async expectShown(page, character, place)
    {
        let waitForCharacter = character.npcKey
            ? InterpolationFramesRecorder.waitForObjectOnBody
            : InterpolationFramesRecorder.waitForPlayerSpriteOnState;
        let description = (character.npcKey ? 'NPC ' : 'player ')+place.name;
        expect(
            await waitForCharacter(
                page,
                character.npcKey || character.sessionId,
                TestCharactersBehindOverPlayerTiles.fetchPosition(place),
                TimeConstants.SCENE_LOAD
            ),
            'The client shows the '+description
        ).toBe(true);
        let leaves = await page.evaluate(TestCharactersBehindOverPlayerTiles.READ_LEAVES, character);
        expect(leaves.spriteOrder, 'The scene draws the '+description).toBeGreaterThan(-1);
        expect(
            [leaves.over, leaves.under].map(columns => [...new Set(columns)].sort()),
            'The columns of leaves drawn over and under the '+description
        ).toEqual([place.over, place.under]);
        return leaves.spriteOrder;
    }

    static async expectPlayerOnClients(context, players, place)
    {
        await TestCharactersBehindOverPlayerTiles.placePlayer(context, players[0], place);
        for(let observer of players){
            await TestCharactersBehindOverPlayerTiles.expectShown(
                observer.page,
                {sessionId: players[0].sessionId},
                place
            );
        }
        await context.screenshots.capture(context.page, 'player-'+place.name.replaceAll(' ', '-'));
    }

    static async expectFirstDrawnOverSecond(context, players, placesKeys)
    {
        let places = placesKeys.map(placeKey => TestCharactersBehindOverPlayerTiles.PLACES[placeKey]);
        await TestCharactersBehindOverPlayerTiles.placePlayer(context, players[0], places[0]);
        await TestCharactersBehindOverPlayerTiles.placePlayer(context, players[1], places[1]);
        for(let observer of players){
            expect(
                await TestCharactersBehindOverPlayerTiles.expectShown(
                    observer.page,
                    {sessionId: players[0].sessionId},
                    places[0]
                ),
                'The player '+places[0].name+' is drawn over the one '+places[1].name
            ).toBeGreaterThan(await TestCharactersBehindOverPlayerTiles.expectShown(
                observer.page,
                {sessionId: players[1].sessionId},
                places[1]
            ));
        }
        await context.screenshots.capture(
            context.page,
            'player-'+places[0].name.replaceAll(' ', '-')+'-over-the-one-'+places[1].name.replaceAll(' ', '-')
        );
    }

    static async runPlayersTest(context)
    {
        let pagesErrors = [context.page, context.secondPage].map(
            page => InterpolationFramesRecorder.trackPageErrors(page)
        );
        let players = await TeamSteps.enterPlayers(context, 2);
        await TestCharactersBehindOverPlayerTiles.waitForShownLayers(context.page);
        await TestCharactersBehindOverPlayerTiles.waitForShownLayers(context.secondPage);
        let places = TestCharactersBehindOverPlayerTiles.PLACES;
        for(let placeKey of Object.keys(places)){
            await TestCharactersBehindOverPlayerTiles.expectPlayerOnClients(context, players, places[placeKey]);
        }
        for(let placesKeys of TestCharactersBehindOverPlayerTiles.FIRST_DRAWN_OVER_SECOND){
            await TestCharactersBehindOverPlayerTiles.expectFirstDrawnOverSecond(context, players, placesKeys);
        }
        expect(pagesErrors, 'The clients do not throw').toEqual([[], []]);
    }

    static async runNpcTest(context)
    {
        let npcKey = context.gameConfig.e2eNpcKey;
        await TeamSteps.enterPlayers(context, 1);
        await TestCharactersBehindOverPlayerTiles.waitForShownLayers(context.page);
        let npc = await RoomMovementApi.fetchObject(context.gameConfig, Login.TOWN_ROOM_NAME, npcKey);
        let places = TestCharactersBehindOverPlayerTiles.PLACES;
        let npcBesideTrunk = TestCharactersBehindOverPlayerTiles.NPC_BESIDE_TRUNK;
        for(let place of [places.behind, places.behindOtherSide, npcBesideTrunk]){
            await TestCharactersBehindOverPlayerTiles.placeStillNpc(context, place);
            await TestCharactersBehindOverPlayerTiles.expectShown(context.page, {npcKey}, place);
            await context.screenshots.capture(context.page, 'npc-'+place.name.replaceAll(' ', '-'));
        }
        await RoomMovementApi.placeObject(
            context.gameConfig,
            Login.TOWN_ROOM_NAME,
            npcKey,
            [npc.originalCol, npc.originalRow]
        );
    }

    static async expectStillCharacters(context, stillPlayer)
    {
        let places = TestCharactersBehindOverPlayerTiles.PLACES;
        await TestCharactersBehindOverPlayerTiles.waitForShownLayers(context.secondPage);
        await TestCharactersBehindOverPlayerTiles.expectShown(
            context.secondPage,
            {sessionId: stillPlayer.sessionId},
            places.behind
        );
        await TestCharactersBehindOverPlayerTiles.expectShown(
            context.secondPage,
            {npcKey: context.gameConfig.e2eNpcKey},
            TestCharactersBehindOverPlayerTiles.NPC_BESIDE_TRUNK
        );
    }

    static async runStillCharactersTest(context)
    {
        let pageErrors = InterpolationFramesRecorder.trackPageErrors(context.secondPage);
        let places = TestCharactersBehindOverPlayerTiles.PLACES;
        let stillPlayer = (await TeamSteps.enterPlayers(context, 1)).pop();
        await TestCharactersBehindOverPlayerTiles.placePlayer(context, stillPlayer, places.behind);
        await TestCharactersBehindOverPlayerTiles.placeStillNpc(context, places.besideTrunk);
        await Login.loginRootPlayer(context.secondPage, context.gameConfig, context.longRun, '2');
        await TestCharactersBehindOverPlayerTiles.expectStillCharacters(context, stillPlayer);
        let visitor = {page: context.secondPage, playerName: context.gameConfig.e2ePlayerName2};
        await TeamSteps.changeScene(context, visitor, Login.TOWN_ROOM_NAME, Login.FOREST_ROOM_NAME);
        await TeamSteps.changeScene(context, visitor, Login.FOREST_ROOM_NAME, Login.TOWN_ROOM_NAME);
        await TestCharactersBehindOverPlayerTiles.expectStillCharacters(context, stillPlayer);
        let sessionId = await visitor.page.evaluate(() => window.reldens.activeRoomEvents.room.sessionId);
        for(let place of [places.behindOtherSide, places.inFront]){
            await TestCharactersBehindOverPlayerTiles.placePlayer(context, visitor, place);
            await TestCharactersBehindOverPlayerTiles.expectShown(visitor.page, {sessionId}, place);
        }
        await context.screenshots.capture(visitor.page, 'second-visit-to-the-town');
        expect(pageErrors, 'The client does not throw on any visit').toEqual([]);
    }

    static run()
    {
        test.describe('Characters Behind Over Player Tiles', () => {
            test(
                'the leaves of a tree cover a player only when its feet are above their end',
                async ({ page, secondPage, screenshots, gameConfig, e2eGroup, longRun }) => {
                    await TestCharactersBehindOverPlayerTiles.runPlayersTest(
                        {page, secondPage, screenshots, gameConfig, e2eGroup, longRun}
                    );
                }
            );
            test(
                'the leaves of a tree cover an NPC only when its feet are above their end',
                async ({ page, screenshots, gameConfig, e2eGroup, longRun }) => {
                    await TestCharactersBehindOverPlayerTiles.runNpcTest(
                        {page, screenshots, gameConfig, e2eGroup, longRun}
                    );
                }
            );
            test(
                'still characters next to a tree are drawn right on a client that joins later and on its second visit',
                async ({ page, secondPage, screenshots, gameConfig, e2eGroup, longRun }) => {
                    await TestCharactersBehindOverPlayerTiles.runStillCharactersTest(
                        {page, secondPage, screenshots, gameConfig, e2eGroup, longRun}
                    );
                }
            );
        });
    }

}

TestCharactersBehindOverPlayerTiles.run();
