/**
 *
 * Reldens - Test Characters Behind Over Player Tiles
 *
 * Tests the draw order of the characters and the "over-player" layers next to a tree of the default town (exclusive
 * group): a player and an NPC are drawn under the leaves only when their feet are on one of the leaves tiles, and over
 * them beside the trunk, always with leaves over their picture. The player is also drawn over them in front of the trunk
 * and one pixel out of the tile, on its own client and on another one. Two players next to the tree are ordered by the
 * bottom of their bodies, one in front is drawn over one behind, and the positions out of the map have no leaves. A
 * player and an NPC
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
        behind: {name: 'behind the tree', tile: [7, 31], offset: [0, 0], isBehind: true},
        behindOtherSide: {name: 'behind the other side of the tree', tile: [4, 31], offset: [0, 0], isBehind: true},
        lastRowPixel: {name: 'on the last pixel of the leaves tile', tile: [7, 31], offset: [0, 4], isBehind: true},
        belowTile: {name: 'one pixel below the leaves tile', tile: [7, 31], offset: [0, 5], isBehind: false},
        lastColumnPixel: {name: 'on the last column of the leaves tile', tile: [7, 31], offset: [15, 0], isBehind: true},
        besideTile: {name: 'one pixel at the right of the leaves tile', tile: [7, 31], offset: [16, 0], isBehind: false},
        besideTrunk: {name: 'beside the trunk', tile: [7, 32], offset: [0, 0], isBehind: false},
        inFront: {name: 'in front of the trunk', tile: [5, 33], offset: [0, 0], isBehind: false}
    };
    static FIRST_DRAWN_OVER_SECOND = [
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
        let leaves = {depth: sprite.depth, tiles: 0, layers: 0, layersOver: 0, layersUnder: 0};
        for(let layerIndex of Object.keys(scene.layers)){
            let mapLayer = scene.layers[layerIndex];
            if(-1 === mapLayer.layer.name.indexOf('over-player')){
                continue;
            }
            leaves.tiles += mapLayer.getTilesWithinWorldXY(
                bounds.x,
                bounds.y,
                bounds.width,
                bounds.height,
                {isNotEmpty: true}
            ).length;
            leaves.layers++;
            leaves.layersOver += sprite.depth < mapLayer.depth ? 1 : 0;
            leaves.layersUnder += sprite.depth > mapLayer.depth ? 1 : 0;
        }
        return leaves;
    };
    static READ_DEPTHS_OUT_OF_THE_MAP = () => {
        let scene = window.reldens.getActiveScene();
        return [
            [-1, scene.map.tileHeight],
            [scene.map.widthInPixels, scene.map.tileHeight],
            [scene.map.tileWidth, 0],
            [scene.map.tileWidth, scene.map.heightInPixels + 1]
        ].map(position => Object.keys(scene.layers).some(
            layerIndex => -1 !== scene.layers[layerIndex].layer.name.indexOf('over-player')
                && scene.layers[layerIndex].depth >= scene.fetchCharacterDepth(position[0], position[1])
        ));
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
        expect(leaves.tiles, 'There are leaves over the picture of the '+description).toBeGreaterThan(0);
        expect(
            [leaves.layersOver, leaves.layersUnder],
            'The leaves layers drawn over and under the '+description
        ).toEqual(place.isBehind ? [leaves.layers, 0] : [0, leaves.layers]);
        return leaves.depth;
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
        expect(
            await context.page.evaluate(TestCharactersBehindOverPlayerTiles.READ_DEPTHS_OUT_OF_THE_MAP),
            'No leaves cover the left, right, top and bottom positions out of the map'
        ).toEqual([false, false, false, false]);
        expect(pagesErrors, 'The clients do not throw').toEqual([[], []]);
    }

    static async runNpcTest(context)
    {
        let npcKey = context.gameConfig.e2eNpcKey;
        await TeamSteps.enterPlayers(context, 1);
        await TestCharactersBehindOverPlayerTiles.waitForShownLayers(context.page);
        let npc = await RoomMovementApi.fetchObject(context.gameConfig, Login.TOWN_ROOM_NAME, npcKey);
        for(let placeKey of ['behind', 'behindOtherSide', 'besideTrunk']){
            let place = TestCharactersBehindOverPlayerTiles.PLACES[placeKey];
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
            places.besideTrunk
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
                'the leaves of a tree cover a player only when its feet are on their tiles',
                async ({ page, secondPage, screenshots, gameConfig, e2eGroup, longRun }) => {
                    await TestCharactersBehindOverPlayerTiles.runPlayersTest(
                        {page, secondPage, screenshots, gameConfig, e2eGroup, longRun}
                    );
                }
            );
            test(
                'the leaves of a tree cover an NPC only when its feet are on their tiles',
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
