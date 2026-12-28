/**
 *
 * Reldens - Test Minimap NPCs Markers
 *
 * Tests the NPCs markers of the minimap over a scene with an NPC, a trader, an enemy, an animation object and an NPC
 * without sprite: only the NPC and the trader get a marker, on their position scaled to the image, below the player
 * marker and never drawn by the game camera; the showOnMinimap of an object goes over the room option (true shows an
 * NPC or an enemy with the option off, false hides a trader with it on, null follows the option); on every frame the
 * markers follow their objects and their visibility, an
 * NPC added later gets its marker, an object that left the scene loses it, and the destroy stops the updates and
 * removes every marker.
 *
 */

const { projectRequire } = require('./project-require');
const { BaseTest } = require('./base-test');
const { MinimapNpcsMarkers } = projectRequire('./lib/game/client/minimap-npcs-markers');
const { ObjectsConst } = projectRequire('./lib/objects/constants');
const { sc } = projectRequire('@reldens/utils');

class TestMinimapNpcsMarkers extends BaseTest
{

    static PLAYER_MARKER = {name: 'playerMarker'};

    /**
     * @param {string} type
     * @param {number} x
     * @param {number} y
     * @param {boolean} [hasSprite]
     * @returns {Object}
     */
    createObject(type, x, y, hasSprite = true)
    {
        return {type, x, y, sceneSprite: hasSprite ? {visible: true} : false};
    }

    /**
     * @returns {Object}
     */
    createScene()
    {
        let scene = {
            listeners: {},
            created: [],
            movedBelow: [],
            ignored: [],
            objectsAnimations: {
                npc_1: this.createObject(ObjectsConst.TYPE_NPC, 100, 200),
                trader_1: this.createObject(ObjectsConst.TYPE_TRADER, 300, 50),
                enemy_1: this.createObject(ObjectsConst.TYPE_ENEMY, 10, 10),
                door_1: this.createObject(ObjectsConst.TYPE_ANIMATION, 20, 20),
                npc_loading: this.createObject(ObjectsConst.TYPE_NPC, 30, 30, false)
            }
        };
        scene.events = {
            on: (eventName, listener) => scene.listeners[eventName] = listener,
            off: (eventName, listener) => listener === scene.listeners[eventName] && delete scene.listeners[eventName]
        };
        scene.add = {circle: (x, y, radius, color) => this.createMarker(scene, {x, y, radius, color})};
        scene.children = {moveBelow: (marker, baseMarker) => scene.movedBelow.push([marker.id, baseMarker.name])};
        scene.cameras = {main: {ignore: (marker) => scene.ignored.push(marker.id)}};
        return scene;
    }

    /**
     * @param {Object} scene
     * @param {Object} props
     * @returns {Object}
     */
    createMarker(scene, props)
    {
        let marker = Object.assign({id: scene.created.length + 1, visible: true, destroyed: false}, props);
        marker.setPosition = (x, y) => Object.assign(marker, {x, y});
        marker.setVisible = (visible) => Object.assign(marker, {visible});
        marker.destroy = () => Object.assign(marker, {destroyed: true});
        scene.created.push(marker);
        return marker;
    }

    /**
     * @param {Object} scene
     * @param {boolean} [showNpcs]
     * @returns {MinimapNpcsMarkers}
     */
    createMarkers(scene, showNpcs = true)
    {
        let npcsMarkers = new MinimapNpcsMarkers({
            scene,
            mapOrigin: {x: 1000, y: 0},
            mapScale: 0.25,
            playerMarker: TestMinimapNpcsMarkers.PLAYER_MARKER,
            showNpcs,
            radius: 4,
            color: 0x33ccff
        });
        npcsMarkers.listenUpdates();
        return npcsMarkers;
    }

    /**
     * @param {MinimapNpcsMarkers} npcsMarkers
     * @returns {Object<string, Array>}
     */
    readMarkers(npcsMarkers)
    {
        let markers = {};
        for(let objectKey of Object.keys(npcsMarkers.markers)){
            let marker = npcsMarkers.markers[objectKey];
            markers[objectKey] = [marker.x, marker.y, marker.radius, marker.color, marker.visible];
        }
        return markers;
    }

    async testOnlyTheNpcsGetAMarker()
    {
        await this.test('only the NPC and trader objects with a sprite get a marker on their scaled position, below the player marker and out of the game camera', async () => {
            let scene = this.createScene();
            let npcsMarkers = this.createMarkers(scene);
            this.assert.deepStrictEqual(
                [this.readMarkers(npcsMarkers), scene.movedBelow, scene.ignored, sc.isFunction(scene.listeners.update)],
                [
                    {npc_1: [1025, 50, 4, 0x33ccff, true], trader_1: [1075, 12.5, 4, 0x33ccff, true]},
                    [[1, 'playerMarker'], [2, 'playerMarker']],
                    [1, 2],
                    true
                ]
            );
        });
    }

    async testTheObjectOptionGoesOverTheRoomOne()
    {
        await this.test('an object showOnMinimap shows it of any type with the room option off and hides it with the option on', async () => {
            let markersKeys = [false, true].map((showNpcs) => {
                let scene = this.createScene();
                scene.objectsAnimations.npc_1.showOnMinimap = true;
                scene.objectsAnimations.enemy_1.showOnMinimap = true;
                scene.objectsAnimations.trader_1.showOnMinimap = false;
                scene.objectsAnimations.door_1.showOnMinimap = null;
                return Object.keys(this.createMarkers(scene, showNpcs).markers);
            });
            this.assert.deepStrictEqual(markersKeys, [['npc_1', 'enemy_1'], ['npc_1', 'enemy_1']]);
        });
    }

    async testTheMarkersFollowTheirObjects()
    {
        await this.test('on every frame the markers follow the position and visibility of their objects, new NPCs get one and the removed objects lose it', async () => {
            let scene = this.createScene();
            let npcsMarkers = this.createMarkers(scene);
            let traderMarker = npcsMarkers.markers.trader_1;
            Object.assign(scene.objectsAnimations.npc_1, {x: 140, y: 240});
            scene.objectsAnimations.npc_1.sceneSprite.visible = false;
            scene.objectsAnimations.npc_loading.sceneSprite = {visible: true};
            delete scene.objectsAnimations.trader_1;
            scene.listeners.update();
            this.assert.deepStrictEqual(
                [this.readMarkers(npcsMarkers), traderMarker.destroyed, scene.created.length, scene.movedBelow.length],
                [
                    {npc_1: [1035, 60, 4, 0x33ccff, false], npc_loading: [1007.5, 7.5, 4, 0x33ccff, true]},
                    true,
                    3,
                    3
                ]
            );
        });
    }

    async testTheDestroyStopsAndRemovesTheMarkers()
    {
        await this.test('the destroy stops the frame updates and removes every marker', async () => {
            let scene = this.createScene();
            let npcsMarkers = this.createMarkers(scene);
            npcsMarkers.destroy();
            this.assert.deepStrictEqual(
                [scene.listeners, npcsMarkers.markers, scene.created.map(marker => marker.destroyed)],
                [{}, {}, [true, true]]
            );
        });
    }

}

module.exports.TestMinimapNpcsMarkers = TestMinimapNpcsMarkers;
