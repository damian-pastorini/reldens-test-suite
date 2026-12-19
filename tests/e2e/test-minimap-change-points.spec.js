/**
 *
 * Reldens - Test Minimap Change Points
 *
 * Tests the change points markers of the minimap (exclusive group, the client/ui/minimap options and the rooms
 * customData overridden on the server): every stored change point of the room has its marker on the center of its tile,
 * below the player marker and only drawn by the minimap camera, and the next room shows only its own ones. Each option
 * (showChangePoints, changePointsColor and changePointsRadius) comes from the room customData minimap options, then from
 * the system configuration, and with none of them the markers are hidden and their look is the default one (a missing
 * option is removed from the running server and from the initial client config). Every case ends with no page error.
 *
 */

const { projectRequire } = require('../project-require');
const { BaseE2eTest } = require('./base-e2e-test');
const { ChangePointsSteps } = require('./helpers/change-points-steps');
const { E2eSeedAndRestoreApi } = require('./helpers/e2e-seed-and-restore-api');
const { InitialClientConfig } = require('./helpers/initial-client-config');
const { Login } = require('./helpers/login');
const { SecurityApi } = require('./helpers/security-api');
const { TimeConstants } = require('./helpers/time-constants');
const { sc } = projectRequire('@reldens/utils');
let test = BaseE2eTest.test;
let expect = BaseE2eTest.expect;

class TestMinimapChangePoints
{

    static OPTIONS_PATH = 'client/ui/minimap';
    static REMOVED = null;
    static HIDDEN = false;
    static DEFAULT_LOOK = {color: 0xffcc00, radius: 3};
    static CASES = [
        {
            title: 'the minimap shows the change points of each room by default',
            system: {},
            rooms: {},
            expected: {
                [Login.TOWN_ROOM_NAME]: TestMinimapChangePoints.DEFAULT_LOOK,
                [Login.FOREST_ROOM_NAME]: TestMinimapChangePoints.DEFAULT_LOOK
            }
        },
        {
            title: 'the minimap change points use the system color and radius',
            system: {changePointsColor: '#3366cc', changePointsRadius: 5},
            rooms: {},
            expected: {[Login.TOWN_ROOM_NAME]: {color: 0x3366cc, radius: 5}}
        },
        {
            title: 'the minimap change points use the default color and radius when they are not in the config',
            system: {
                changePointsColor: TestMinimapChangePoints.REMOVED,
                changePointsRadius: TestMinimapChangePoints.REMOVED
            },
            rooms: {},
            expected: {[Login.TOWN_ROOM_NAME]: TestMinimapChangePoints.DEFAULT_LOOK}
        },
        {
            title: 'the system option off hides the minimap change points',
            system: {showChangePoints: 0},
            rooms: {},
            expected: {[Login.TOWN_ROOM_NAME]: TestMinimapChangePoints.HIDDEN}
        },
        {
            title: 'the minimap change points are hidden when no option exists',
            system: {showChangePoints: TestMinimapChangePoints.REMOVED},
            rooms: {},
            expected: {[Login.TOWN_ROOM_NAME]: TestMinimapChangePoints.HIDDEN}
        },
        {
            title: 'the room options go over the system ones and only change that room',
            system: {changePointsColor: '#3366cc', changePointsRadius: 5},
            rooms: {
                [Login.TOWN_ROOM_NAME]: {showChangePoints: false},
                [Login.FOREST_ROOM_NAME]: {changePointsColor: '#cc3366'}
            },
            expected: {
                [Login.TOWN_ROOM_NAME]: TestMinimapChangePoints.HIDDEN,
                [Login.FOREST_ROOM_NAME]: {color: 0xcc3366, radius: 5}
            }
        },
        {
            title: 'a room shows its change points with the system option off',
            system: {showChangePoints: 0},
            rooms: {[Login.TOWN_ROOM_NAME]: {showChangePoints: true, changePointsColor: '#00ccff', changePointsRadius: 2}},
            expected: {
                [Login.TOWN_ROOM_NAME]: {color: 0x00ccff, radius: 2},
                [Login.FOREST_ROOM_NAME]: TestMinimapChangePoints.HIDDEN
            }
        },
        {
            title: 'a room shows its change points when no system option exists',
            system: {
                showChangePoints: TestMinimapChangePoints.REMOVED,
                changePointsColor: TestMinimapChangePoints.REMOVED,
                changePointsRadius: TestMinimapChangePoints.REMOVED
            },
            rooms: {[Login.TOWN_ROOM_NAME]: {showChangePoints: true}},
            expected: {[Login.TOWN_ROOM_NAME]: TestMinimapChangePoints.DEFAULT_LOOK}
        }
    ];
    static READ_MINIMAP = () => [window.reldens.getActiveScene()].map((scene) => ({
        mapWidth: scene.map.width,
        pixelsPerTile: scene.minimap.pixelsPerTile,
        hasPlayerMarker: Boolean(scene.minimap.playerMarker),
        markers: (scene.minimap.changePointsMarkers || []).map((marker) => ({
            x: marker.x - scene.minimap.mapOrigin.x,
            y: marker.y - scene.minimap.mapOrigin.y,
            color: marker.fillColor,
            radius: marker.radius,
            isInGameCamera: 0 === (marker.cameraFilter & scene.cameras.main.id),
            isInMinimapCamera: 0 === (marker.cameraFilter & scene.minimap.minimapCamera.id),
            isBelowPlayer: scene.children.getIndex(marker) < scene.children.getIndex(scene.minimap.playerMarker)
        }))
    })).pop();

    static async storeSystemOptions(context, options)
    {
        await InitialClientConfig.merge(
            context.page,
            TestMinimapChangePoints.OPTIONS_PATH,
            {},
            Object.keys(options).filter((optionKey) => TestMinimapChangePoints.REMOVED === options[optionKey])
        );
        for(let optionKey of Object.keys(options)){
            let optionPath = TestMinimapChangePoints.OPTIONS_PATH+'/'+optionKey;
            if(TestMinimapChangePoints.REMOVED === options[optionKey]){
                await E2eSeedAndRestoreApi.removeConfig(context.gameConfig, context.e2eGroup, optionPath);
                continue;
            }
            await E2eSeedAndRestoreApi.overrideConfig(
                context.gameConfig,
                context.e2eGroup,
                optionPath,
                options[optionKey]
            );
        }
    }

    static async storeRoomsOptions(context, roomsOptions)
    {
        for(let roomName of Object.keys(roomsOptions)){
            let roomRow = [...await E2eSeedAndRestoreApi.loadRows(context.gameConfig, 'rooms', {name: roomName})].shift();
            await E2eSeedAndRestoreApi.updateWithPreserve(
                context.gameConfig,
                context.e2eGroup,
                'rooms',
                {name: roomName},
                {
                    customData: sc.toJsonString(
                        Object.assign(sc.toJson(roomRow.customData, {}), {minimap: roomsOptions[roomName]})
                    )
                }
            );
        }
        await SecurityApi.request(context.gameConfig, 'POST', '/api/e2e/data/reload-rooms', {
            group: context.e2eGroup,
            roomsNames: Object.keys(roomsOptions)
        });
    }

    static sortMarkers(markers)
    {
        return markers.sort((markerA, markerB) => markerA.y - markerB.y || markerA.x - markerB.x);
    }

    static mapExpectedMarkers(storedTiles, minimap, look)
    {
        return storedTiles.map(tileIndex => ({
            x: (tileIndex % minimap.mapWidth + 0.5) * minimap.pixelsPerTile,
            y: (Math.floor(tileIndex / minimap.mapWidth) + 0.5) * minimap.pixelsPerTile,
            color: look.color,
            radius: look.radius,
            isInGameCamera: false,
            isInMinimapCamera: true,
            isBelowPlayer: true
        }));
    }

    static async expectRoomMarkers(context, roomName, look)
    {
        await context.page.waitForFunction(
            (activeRoomName) => activeRoomName === window.reldens.getActiveScene()?.key
                && Boolean(window.reldens.getActiveScene().minimap?.minimapCamera),
            roomName,
            {timeout: TimeConstants.SCENE_LOAD}
        );
        let minimap = await context.page.evaluate(TestMinimapChangePoints.READ_MINIMAP);
        let topology = await ChangePointsSteps.loadTopology(context.gameConfig);
        let storedTiles = topology.changePoints.filter(
            row => topology.roomsIds[roomName] === Number(row.room_id)
        ).map(row => Number(row.tile_index));
        expect(storedTiles.length, roomName+' has stored change points').toBeGreaterThan(0);
        expect(minimap.hasPlayerMarker, roomName+' shows the player marker').toBe(true);
        expect(
            TestMinimapChangePoints.sortMarkers(minimap.markers),
            roomName+' minimap shows the expected change points'
        ).toEqual(TestMinimapChangePoints.sortMarkers(
            look ? TestMinimapChangePoints.mapExpectedMarkers(storedTiles, minimap, look) : []
        ));
    }

    static async runCase(context, testCase)
    {
        let pageErrors = [];
        context.page.on('pageerror', (error) => pageErrors.push(error.message));
        await TestMinimapChangePoints.storeSystemOptions(context, testCase.system);
        await TestMinimapChangePoints.storeRoomsOptions(context, testCase.rooms);
        await Login.loginRootPlayer(context.page, context.gameConfig, context.longRun);
        await TestMinimapChangePoints.expectRoomMarkers(
            context,
            Login.TOWN_ROOM_NAME,
            testCase.expected[Login.TOWN_ROOM_NAME]
        );
        for(let roomName of Object.keys(testCase.expected).slice(1)){
            await Login.moveThroughChangePoint(context.page, context.gameConfig, Login.TOWN_ROOM_NAME, roomName);
            await TestMinimapChangePoints.expectRoomMarkers(context, roomName, testCase.expected[roomName]);
        }
        expect(pageErrors, 'The rooms started without page errors').toEqual([]);
    }

    static run()
    {
        test.describe('Minimap Change Points', () => {
            for(let testCase of TestMinimapChangePoints.CASES){
                test(testCase.title, async ({ page, gameConfig, e2eGroup, longRun }) => {
                    await TestMinimapChangePoints.runCase({page, gameConfig, e2eGroup, longRun}, testCase);
                });
            }
        });
    }

}

TestMinimapChangePoints.run();
