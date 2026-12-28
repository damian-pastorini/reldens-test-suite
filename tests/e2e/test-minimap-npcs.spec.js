/**
 *
 * Reldens - Test Minimap NPCs
 *
 * Tests the NPCs markers of the minimap (exclusive group, the client/ui/minimap options and the rooms customData
 * overridden on the server): every NPC and trader object of the room has its marker on its position scaled to the minimap
 * image, with the visibility of its sprite, below the player marker and only drawn by the minimap camera, the enemies
 * never get one (the town is checked with its NPCs, the forest with its enemies), and the markers follow the objects on
 * every frame (the read updates them first, so a moving NPC is read on its current position). Each option (showNpcs,
 * npcsColor and npcsRadius)
 * comes from the room customData minimap options, then from the system configuration, and with none of them the markers
 * are hidden and their look is the default one. The showOnMinimap of an object client_params goes over the room option:
 * on, that object is shown with the option off (an NPC and a door of the town, the only markers of the room), off, it
 * is hidden with the option on (the town trader). Every case ends with no page error.
 *
 */

const { projectRequire } = require('../project-require');
const { BaseE2eTest } = require('./base-e2e-test');
const { Login } = require('./helpers/login');
const { MinimapOptionsSteps } = require('./helpers/minimap-options-steps');
const { TimeConstants } = require('./helpers/time-constants');
const { ObjectsConst } = projectRequire('./lib/objects/constants');
const { sc } = projectRequire('@reldens/utils');
let test = BaseE2eTest.test;
let expect = BaseE2eTest.expect;

class TestMinimapNpcs
{

    static HIDDEN = false;
    static DEFAULT_LOOK = {color: 0x33ccff, radius: 3};
    static NPCS_TYPES = [ObjectsConst.TYPE_NPC, ObjectsConst.TYPE_TRADER];
    static CASES = [
        {
            title: 'the minimap shows no NPC by default',
            system: {},
            rooms: {},
            expected: {[Login.TOWN_ROOM_NAME]: TestMinimapNpcs.HIDDEN}
        },
        {
            title: 'the system option shows every NPC of each room with the default look and never an enemy',
            system: {showNpcs: 1},
            rooms: {},
            expected: {
                [Login.TOWN_ROOM_NAME]: TestMinimapNpcs.DEFAULT_LOOK,
                [Login.FOREST_ROOM_NAME]: TestMinimapNpcs.DEFAULT_LOOK
            }
        },
        {
            title: 'the minimap NPCs use the system color and radius',
            system: {showNpcs: 1, npcsColor: '#ff3366', npcsRadius: 5},
            rooms: {},
            expected: {[Login.TOWN_ROOM_NAME]: {color: 0xff3366, radius: 5}}
        },
        {
            title: 'the minimap NPCs use the default color and radius when they are not in the config',
            system: {showNpcs: 1, npcsColor: MinimapOptionsSteps.REMOVED, npcsRadius: MinimapOptionsSteps.REMOVED},
            rooms: {},
            expected: {[Login.TOWN_ROOM_NAME]: TestMinimapNpcs.DEFAULT_LOOK}
        },
        {
            title: 'the minimap NPCs are hidden when no option exists',
            system: {showNpcs: MinimapOptionsSteps.REMOVED},
            rooms: {},
            expected: {[Login.TOWN_ROOM_NAME]: TestMinimapNpcs.HIDDEN}
        },
        {
            title: 'the room options go over the system ones and only change that room',
            system: {showNpcs: 1, npcsColor: '#ff3366'},
            rooms: {[Login.TOWN_ROOM_NAME]: {showNpcs: false}},
            expected: {
                [Login.TOWN_ROOM_NAME]: TestMinimapNpcs.HIDDEN,
                [Login.FOREST_ROOM_NAME]: {color: 0xff3366, radius: 3}
            }
        },
        {
            title: 'a room shows its NPCs with the system option off',
            system: {showNpcs: 0},
            rooms: {[Login.TOWN_ROOM_NAME]: {showNpcs: true, npcsColor: '#00cc66', npcsRadius: 2}},
            expected: {
                [Login.TOWN_ROOM_NAME]: {color: 0x00cc66, radius: 2},
                [Login.FOREST_ROOM_NAME]: TestMinimapNpcs.HIDDEN
            }
        },
        {
            title: 'an object with its showOnMinimap on is the only one shown with the room option off, a door too',
            system: {showNpcs: 0},
            rooms: {},
            objects: {healer_1: true, door_house_3: true},
            expected: {
                [Login.TOWN_ROOM_NAME]: TestMinimapNpcs.HIDDEN,
                [Login.FOREST_ROOM_NAME]: TestMinimapNpcs.HIDDEN
            }
        },
        {
            title: 'an object with its showOnMinimap off is hidden with the room option on',
            system: {showNpcs: 1},
            rooms: {},
            objects: {merchant_1: false},
            expected: {[Login.TOWN_ROOM_NAME]: TestMinimapNpcs.DEFAULT_LOOK}
        }
    ];
    static READ_MINIMAP = () => [window.reldens.getActiveScene()].map((scene) => {
        let minimap = scene.minimap;
        let objects = scene.objectsAnimations;
        let npcsMarkers = minimap.npcsMarkers;
        if(npcsMarkers){
            npcsMarkers.updateMarkers();
        }
        let markers = npcsMarkers ? npcsMarkers.markers : {};
        return {
            isListening: Boolean(npcsMarkers) && scene.events.listeners('update').includes(
                npcsMarkers.updateMarkersListener
            ),
            enemiesKeys: Object.keys(objects).filter(objectKey => 'enemy' === objects[objectKey].type),
            objects: Object.keys(objects).filter(objectKey => objects[objectKey].sceneSprite).map(objectKey => ({
                key: objectKey,
                type: objects[objectKey].type,
                x: objects[objectKey].x * minimap.mapScale,
                y: objects[objectKey].y * minimap.mapScale,
                visible: objects[objectKey].sceneSprite.visible
            })),
            markers: Object.keys(markers).map(objectKey => ({
                key: objectKey,
                x: markers[objectKey].x - minimap.mapOrigin.x,
                y: markers[objectKey].y - minimap.mapOrigin.y,
                visible: markers[objectKey].visible,
                color: markers[objectKey].fillColor,
                radius: markers[objectKey].radius,
                isInGameCamera: 0 === (markers[objectKey].cameraFilter & scene.cameras.main.id),
                isInMinimapCamera: 0 === (markers[objectKey].cameraFilter & minimap.minimapCamera.id),
                isBelowPlayer: scene.children.getIndex(markers[objectKey]) < scene.children.getIndex(minimap.playerMarker)
            }))
        };
    }).pop();

    static sortByKey(entries)
    {
        return entries.sort((entryA, entryB) => entryA.key.localeCompare(entryB.key));
    }

    static mapExpectedMarkers(shownObjects, look)
    {
        return shownObjects.map(shownObject => ({
            key: shownObject.key,
            x: shownObject.x,
            y: shownObject.y,
            visible: shownObject.visible,
            color: look.color,
            radius: look.radius,
            isInGameCamera: false,
            isInMinimapCamera: true,
            isBelowPlayer: true
        }));
    }

    static async expectRoomMarkers(context, roomName, look, objectsOptions)
    {
        await context.page.waitForFunction(
            (activeRoomName) => activeRoomName === window.reldens.getActiveScene()?.key
                && Boolean(window.reldens.getActiveScene().minimap?.minimapCamera)
                && 0 < Object.keys(window.reldens.getActiveScene().objectsAnimations).length,
            roomName,
            {timeout: TimeConstants.SCENE_LOAD}
        );
        let minimap = await context.page.evaluate(TestMinimapNpcs.READ_MINIMAP);
        let npcs = minimap.objects.filter(roomObject => TestMinimapNpcs.NPCS_TYPES.includes(roomObject.type));
        let checkedObjects = Login.TOWN_ROOM_NAME === roomName ? npcs : minimap.enemiesKeys;
        expect(checkedObjects.length, roomName+' has its NPCs (town) or its enemies (forest) to check').toBeGreaterThan(0);
        let roomObjectsKeys = minimap.objects.map(roomObject => roomObject.key);
        expect(
            Object.keys(objectsOptions).filter(objectKey => !roomObjectsKeys.includes(objectKey)),
            roomName+' has every object with its own option'
        ).toEqual([]);
        let shownObjects = minimap.objects.filter(roomObject => sc.get(
            objectsOptions,
            roomObject.key,
            Boolean(look) && TestMinimapNpcs.NPCS_TYPES.includes(roomObject.type)
        ));
        expect(
            minimap.isListening,
            roomName+' NPCs markers follow the frames only when the room or an object shows them'
        ).toBe(Boolean(look) || Object.values(objectsOptions).includes(true));
        expect(
            minimap.markers.filter(marker => minimap.enemiesKeys.includes(marker.key)),
            roomName+' enemies have no marker'
        ).toEqual([]);
        expect(
            TestMinimapNpcs.sortByKey(minimap.markers),
            roomName+' minimap shows the expected NPCs'
        ).toEqual(TestMinimapNpcs.sortByKey(
            TestMinimapNpcs.mapExpectedMarkers(shownObjects, look || TestMinimapNpcs.DEFAULT_LOOK)
        ));
    }

    static async runCase(context, testCase)
    {
        let pageErrors = [];
        let objectsOptions = sc.get(testCase, 'objects', {});
        context.page.on('pageerror', (error) => pageErrors.push(error.message));
        await MinimapOptionsSteps.storeSystemOptions(context, testCase.system);
        await MinimapOptionsSteps.storeRoomsOptions(context, testCase.rooms);
        await MinimapOptionsSteps.storeObjectsOptions(context, Login.TOWN_ROOM_NAME, objectsOptions);
        await Login.loginRootPlayer(context.page, context.gameConfig, context.longRun);
        await TestMinimapNpcs.expectRoomMarkers(
            context,
            Login.TOWN_ROOM_NAME,
            testCase.expected[Login.TOWN_ROOM_NAME],
            objectsOptions
        );
        for(let roomName of Object.keys(testCase.expected).slice(1)){
            await Login.moveThroughChangePoint(context.page, context.gameConfig, Login.TOWN_ROOM_NAME, roomName);
            await TestMinimapNpcs.expectRoomMarkers(context, roomName, testCase.expected[roomName], {});
        }
        expect(pageErrors, 'The rooms started without page errors').toEqual([]);
    }

    static run()
    {
        test.describe('Minimap NPCs', () => {
            for(let testCase of TestMinimapNpcs.CASES){
                test(testCase.title, async ({ page, gameConfig, e2eGroup, longRun }) => {
                    await TestMinimapNpcs.runCase({page, gameConfig, e2eGroup, longRun}, testCase);
                });
            }
        });
    }

}

TestMinimapNpcs.run();
