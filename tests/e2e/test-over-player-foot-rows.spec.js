/**
 *
 * Reldens - Test Over Player Foot Rows
 *
 * Tests a player next to a tree of the default town on two clients (exclusive group): the first client gets the town map
 * with the foot row of that tree saved like in a published map (OverPlayerFootRowsWriter), the second one the default
 * map. On the first client the leaves cover the player only when it stands behind the tree, the bottom of its body over
 * the row of the trunk plus the margin, and never beside the trunk or in front of it, and the same for an NPC, whose
 * picture ends lower than its body; on the second client the leaves always cover them. Both clients draw every tile over
 * the player once, on the same place, and the same minimap image (both get the map without tiles animations, since the
 * minimap is drawn with the frame of the moment each client created it). A click on the map with the foot row walks the
 * player to the clicked tile.
 *
 */

const { projectRequire } = require('../project-require');
const { BaseE2eTest } = require('./base-e2e-test');
const { TeamSteps } = require('./helpers/team-steps');
const { MovementScenario } = require('./helpers/movement-scenario');
const { RoomMovementApi } = require('./helpers/room-movement-api');
const { InterpolationFramesRecorder } = require('./helpers/interpolation-frames-recorder');
const { WalkableTileLocator } = require('./helpers/walkable-tile-locator');
const { Navigation } = require('./helpers/navigation');
const { Login } = require('./helpers/login');
const { TimeConstants } = require('./helpers/time-constants');
const { OverPlayerFootRowsWriter } = projectRequire('./lib/import/server/over-player-foot-rows-writer');
const { sc } = projectRequire('@reldens/utils');
let test = BaseE2eTest.test;
let expect = BaseE2eTest.expect;

class TestOverPlayerFootRows
{

    static TREE_AREA = {fromColumn: 3, toColumn: 8, fromRow: 27, toRow: 32};
    static TREE_LAYERS_TYPES = ['collisions', 'over-player', 'collisions-over-player'];
    static TREE_FOOT_LAYERS = ['merge-collisions-over-player-foot-row-32', 'merge-over-player-foot-row-32'];
    static PLAYER_CASES = [
        {name: 'behind the tree', tile: [7, 31], offsetY: 0, isCovered: true},
        {name: 'behind the tree by one pixel', tile: [7, 31], offsetY: 7, isCovered: true},
        {name: 'in front of the tree by one pixel', tile: [7, 31], offsetY: 8, isCovered: false},
        {name: 'beside the trunk', tile: [7, 32], offsetY: 0, isCovered: false},
        {name: 'in front of the trunk', tile: [5, 33], offsetY: 0, isCovered: false}
    ];
    static CLICK_DISTANCES = [4, 3, 2];
    static CAMERA_POLL_MS = 200;
    static NPC_CASES = [
        {name: 'behind the tree', tile: [7, 31], isCovered: true},
        {name: 'beside the trunk', tile: [7, 32], isCovered: false}
    ];
    static READ_LEAVES_OVER_THE_CHARACTER = (args) => {
        let scene = window.reldens.getActiveScene();
        let sprite = args.npcKey
            ? scene.objectsAnimations[args.npcKey].sceneSprite
            : scene.player.players[args.sessionId];
        let bounds = sprite.getBounds();
        let leaves = {count: 0, covering: 0};
        for(let layerIndex of Object.keys(scene.layers)){
            let mapLayer = scene.layers[layerIndex];
            if(-1 === mapLayer.layer.name.indexOf('over-player')){
                continue;
            }
            let tilesCount = mapLayer.getTilesWithinWorldXY(
                bounds.x,
                bounds.y,
                bounds.width,
                bounds.height,
                {isNotEmpty: true}
            ).length;
            leaves.count += tilesCount;
            leaves.covering += sprite.depth < mapLayer.depth ? tilesCount : 0;
        }
        return leaves;
    };
    static READ_OVER_PLAYER_LAYERS = () => {
        let scene = window.reldens.getActiveScene();
        let overPlayer = {footLayersNames: [], tiles: []};
        for(let layerIndex of Object.keys(scene.layers)){
            let mapLayer = scene.layers[layerIndex];
            if(-1 === mapLayer.layer.name.indexOf('over-player')){
                continue;
            }
            if(-1 !== mapLayer.layer.name.indexOf('foot-row')){
                overPlayer.footLayersNames.push(mapLayer.layer.name);
            }
            overPlayer.tiles.push(...mapLayer.getTilesWithin(
                0,
                0,
                mapLayer.layer.width,
                mapLayer.layer.height,
                {isNotEmpty: true}
            ).map(tile => tile.getLeft()+','+tile.getTop()+','+tile.index));
        }
        overPlayer.footLayersNames.sort();
        overPlayer.tiles.sort();
        return overPlayer;
    };
    static READ_MINIMAP_IMAGE = () => window.reldens.getActiveScene().textures.get(
        window.reldens.getActiveScene().minimap.textureKey
    ).getSourceImage().toDataURL();

    static async fetchMapWithoutAnimatedTiles(route)
    {
        let mapJson = await (await route.fetch()).json();
        for(let tile of mapJson.tilesets.flatMap(tileset => tileset.tiles || [])){
            tile.animation = null;
        }
        return mapJson;
    }

    static async sendMapWithTreeFoot(route)
    {
        let mapJson = await TestOverPlayerFootRows.fetchMapWithoutAnimatedTiles(route);
        let area = TestOverPlayerFootRows.TREE_AREA;
        let layers = TestOverPlayerFootRows.TREE_LAYERS_TYPES.map(type => ({
            type,
            tiles: sc.fetchByProperty(mapJson.layers, 'name', 'merge-'+type).data.map((gid, cell) => ({
                gid,
                col: cell % mapJson.width,
                row: Math.floor(cell / mapJson.width)
            })).filter(
                tile => 0 !== tile.gid
                    && area.fromColumn <= tile.col && area.toColumn >= tile.col
                    && area.fromRow <= tile.row && area.toRow >= tile.row
            )
        }));
        await route.fulfill({json: new OverPlayerFootRowsWriter().apply(mapJson, {elements: [{layers}]})});
    }

    static async readPlayerCase(context, players, playerCase)
    {
        let position = WalkableTileLocator.worldPoint(playerCase.tile);
        position.y += playerCase.offsetY;
        await RoomMovementApi.placePlayer(context.gameConfig, Login.TOWN_ROOM_NAME, players[0].playerName, position);
        let leaves = [];
        for(let player of players){
            expect(
                await InterpolationFramesRecorder.waitForPlayerSpriteOnState(
                    player.page,
                    players[0].sessionId,
                    position,
                    TimeConstants.SCENE_LOAD
                ),
                'The player stands '+playerCase.name
            ).toBe(true);
            leaves.push(await player.page.evaluate(
                TestOverPlayerFootRows.READ_LEAVES_OVER_THE_CHARACTER,
                {sessionId: players[0].sessionId}
            ));
        }
        await context.screenshots.capture(context.page, 'player-'+playerCase.name.replaceAll(' ', '-'));
        return leaves;
    }

    static async readNpcCase(context, players, npcCase)
    {
        let npcKey = context.gameConfig.e2eNpcKey;
        await RoomMovementApi.placeObject(context.gameConfig, Login.TOWN_ROOM_NAME, npcKey, npcCase.tile);
        let leaves = [];
        for(let player of players){
            expect(
                await InterpolationFramesRecorder.waitForObjectOnBody(
                    player.page,
                    npcKey,
                    WalkableTileLocator.worldPoint(npcCase.tile),
                    TimeConstants.SCENE_LOAD
                ),
                'The NPC stands '+npcCase.name
            ).toBe(true);
            leaves.push(await player.page.evaluate(
                TestOverPlayerFootRows.READ_LEAVES_OVER_THE_CHARACTER,
                {npcKey}
            ));
        }
        await context.screenshots.capture(context.page, 'npc-'+npcCase.name.replaceAll(' ', '-'));
        return leaves;
    }

    static expectLeaves(leaves, characterCase, characterName)
    {
        let leavesCount = leaves[1].count;
        expect(leavesCount, 'There are leaves over the '+characterName+' '+characterCase.name).toBeGreaterThan(0);
        expect(leaves, 'The leaves covering the '+characterName+' '+characterCase.name).toEqual([
            {count: leavesCount, covering: characterCase.isCovered ? leavesCount : 0},
            {count: leavesCount, covering: leavesCount}
        ]);
    }

    static async runNpcCases(context, players)
    {
        let gameConfig = context.gameConfig;
        let npc = await RoomMovementApi.switchRandomMovement(
            gameConfig,
            Login.TOWN_ROOM_NAME,
            gameConfig.e2eNpcKey,
            false
        );
        for(let npcCase of TestOverPlayerFootRows.NPC_CASES){
            TestOverPlayerFootRows.expectLeaves(
                await TestOverPlayerFootRows.readNpcCase(context, players, npcCase),
                npcCase,
                'NPC'
            );
        }
        await RoomMovementApi.placeObject(
            gameConfig,
            Login.TOWN_ROOM_NAME,
            gameConfig.e2eNpcKey,
            [npc.originalCol, npc.originalRow]
        );
    }

    static async clickFreeTile(context, player)
    {
        let gameConfig = context.gameConfig;
        let tile = await RoomMovementApi.fetchClearLineTile(
            gameConfig,
            Login.TOWN_ROOM_NAME,
            player.playerName,
            TestOverPlayerFootRows.CLICK_DISTANCES
        );
        expect(tile, 'A clear line of tiles starts on the player').toBeTruthy();
        let point = WalkableTileLocator.worldPoint(tile);
        await Navigation.waitForCameraSettled(
            player.page,
            TimeConstants.SCENE_LOAD,
            TestOverPlayerFootRows.CAMERA_POLL_MS
        );
        expect(
            await Navigation.navigateToWorldPoint(player.page, point.x, point.y, 'right'),
            'The tile '+tile.join(',')+' is shown on the canvas'
        ).toBe(true);
        await expect.poll(
            async () => (({currentCol, currentRow}) => [currentCol, currentRow])(
                await RoomMovementApi.fetchPlayer(gameConfig, Login.TOWN_ROOM_NAME, player.playerName)
            ),
            {
                message: 'The click on the map with the foot rows walks the player to the tile',
                timeout: TimeConstants.SCENE_LOAD
            }
        ).toEqual([tile[0], tile[1]]);
    }

    static async runTreeFootTest(context)
    {
        let mapFile = '**/'+Login.TOWN_ROOM_NAME+'.json*';
        await context.page.route(mapFile, TestOverPlayerFootRows.sendMapWithTreeFoot);
        await context.secondPage.route(mapFile, async (route) => {
            await route.fulfill({json: await TestOverPlayerFootRows.fetchMapWithoutAnimatedTiles(route)});
        });
        let players = await TeamSteps.enterPlayers(context, 2);
        await MovementScenario.waitForReadyScene(players[0].page);
        await MovementScenario.waitForReadyScene(players[1].page);
        for(let playerCase of TestOverPlayerFootRows.PLAYER_CASES){
            TestOverPlayerFootRows.expectLeaves(
                await TestOverPlayerFootRows.readPlayerCase(context, players, playerCase),
                playerCase,
                'player'
            );
        }
        await TestOverPlayerFootRows.runNpcCases(context, players);
        let publishedMap = await players[0].page.evaluate(TestOverPlayerFootRows.READ_OVER_PLAYER_LAYERS);
        let defaultMap = await players[1].page.evaluate(TestOverPlayerFootRows.READ_OVER_PLAYER_LAYERS);
        expect(
            [publishedMap.footLayersNames, defaultMap.footLayersNames],
            'Only the client with the saved foot rows has the layers of that row'
        ).toEqual([TestOverPlayerFootRows.TREE_FOOT_LAYERS, []]);
        expect(
            publishedMap.tiles,
            'Every tile over the player is drawn once on its same place'
        ).toEqual(defaultMap.tiles);
        expect(
            await players[0].page.evaluate(TestOverPlayerFootRows.READ_MINIMAP_IMAGE)
                === await players[1].page.evaluate(TestOverPlayerFootRows.READ_MINIMAP_IMAGE),
            'Both clients draw the same minimap'
        ).toBe(true);
        await TestOverPlayerFootRows.clickFreeTile(context, players[0]);
    }

    static run()
    {
        test.describe('Over Player Foot Rows', () => {
            test(
                'the leaves of a tree with its foot row saved cover the player only when it stands behind it',
                async ({ page, secondPage, screenshots, gameConfig, e2eGroup, longRun }) => {
                    await TestOverPlayerFootRows.runTreeFootTest(
                        {page, secondPage, screenshots, gameConfig, e2eGroup, longRun}
                    );
                }
            );
        });
    }

}

TestOverPlayerFootRows.run();
