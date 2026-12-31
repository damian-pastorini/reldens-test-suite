/**
 *
 * Reldens - Test Over Player Foot Row Layers
 *
 * Tests the small layers created with the foot rows of the "over-player" map layers: each one covers only the cells of
 * its row, on their same place of the map, with the depth of that row plus the margin, and its tiles leave the original
 * layer while the tiles without a foot row stay there; a layer without foot rows, with a broken property or whose saved
 * cells are empty or outside the map creates nothing and keeps every tile. The current layer of the map, the one used to
 * read the clicked tile, is kept after creating them. The maps have 5 columns and 6 rows, the cell
 * 6 is the column 1 of the row 1 and the cell 30 is outside the map.
 *
 */

const { projectRequire } = require('./project-require');
const { BaseTest } = require('./base-test');
const { OverPlayerFootRowLayers } = projectRequire('./lib/game/client/over-player-foot-row-layers');
const { GameConst } = projectRequire('./lib/game/constants');
const { sc } = projectRequire('@reldens/utils');

class TestOverPlayerFootRowLayers extends BaseTest
{

    constructor(config)
    {
        super(config);
        this.tileSize = 32;
        this.emptyTile = -1;
        this.margin = 4;
        this.mapSize = {width: 5, height: 6};
    }

    createLayer(name, position, size, tiles = {}, propertyValue = false)
    {
        let data = Array.from({length: size.height}, (emptyRow, y) => Array.from(
            {length: size.width},
            (emptyColumn, x) => ({x, y, index: sc.get(tiles, x+'-'+y, this.emptyTile)})
        ));
        let mapLayer = {
            layer: {name, properties: [{name: GameConst.MAP_FOOT_ROWS.PROPERTY, type: 'string', value: propertyValue}]},
            x: position.x,
            y: position.y,
            data
        };
        mapLayer.getTileAt = (x, y) => this.emptyTile === (data[y]?.[x]?.index ?? this.emptyTile) ? null : data[y][x];
        mapLayer.putTileAt = (tile, x, y) => Object.assign(data[y][x], {index: tile.index});
        mapLayer.removeTileAt = (x, y) => data[y].splice(x, 1, {x, y, index: this.emptyTile});
        mapLayer.setDepth = (depth) => Object.assign(mapLayer, {depth});
        return mapLayer;
    }

    createMap()
    {
        let map = {
            width: this.mapSize.width,
            tileWidth: this.tileSize,
            tileHeight: this.tileSize,
            currentLayerIndex: 1,
            createdLayers: 0
        };
        map.createBlankLayer = (name, tilesets, x, y, width, height) => {
            map.createdLayers++;
            map.currentLayerIndex = 1 + map.createdLayers;
            return this.createLayer(name, {x, y}, {width, height});
        };
        map.setLayer = (layerIndex) => Object.assign(map, {currentLayerIndex: layerIndex});
        return map;
    }

    createFootRowLayers(overPlayerLayers)
    {
        let map = this.createMap();
        return {
            map,
            footRowLayers: new OverPlayerFootRowLayers({map, tilesets: [], margin: this.margin}).create(overPlayerLayers)
        };
    }

    async testTheCurrentLayerOfTheMapIsKept()
    {
        await this.test('the current layer of the map is the same one after creating the small layers', async () => {
            let { map } = this.createFootRowLayers([this.createLayer(
                'merge-over-player',
                {x: 0, y: 0},
                this.mapSize,
                {'1-1': 11, '3-1': 13},
                sc.toJsonString({3: [6], 5: [8]})
            )]);
            this.assert.deepStrictEqual([map.createdLayers, map.currentLayerIndex], [2, 1]);
        });
    }

    async testEveryFootRowGetsItsOwnLayer()
    {
        await this.test('the tiles of every foot row move to a small layer with the depth of that row', async () => {
            let tiles = {'1-1': 11, '2-2': 12, '3-1': 13, '4-0': 14};
            let footRows = {3: [6, 12], 5: [8]};
            let first = this.createLayer(
                'merge-over-player',
                {x: 0, y: 0},
                this.mapSize,
                tiles,
                sc.toJsonString(footRows)
            );
            let second = this.createLayer(
                'merge-over-player-2',
                {x: 0, y: 0},
                this.mapSize,
                {'0-5': 15},
                sc.toJsonString({5: [25]})
            );
            let { footRowLayers } = this.createFootRowLayers([first, second]);
            this.assert.deepStrictEqual(
                footRowLayers.map(mapLayer => [
                    mapLayer.layer.name,
                    mapLayer.x,
                    mapLayer.y,
                    mapLayer.depth,
                    mapLayer.data.map(row => row.map(tile => tile.index))
                ]),
                [
                    ['merge-over-player-foot-row-3', 32, 32, 100, [[11, -1], [-1, 12]]],
                    ['merge-over-player-foot-row-5', 96, 32, 164, [[13]]],
                    ['merge-over-player-2-foot-row-5', 0, 160, 164, [[15]]]
                ]
            );
            this.assert.deepStrictEqual(
                [first, second].map(mapLayer => mapLayer.data.flat().map(tile => tile.index).filter(
                    tileIndex => this.emptyTile !== tileIndex
                )),
                [[14], []]
            );
        });
    }

    async testTheLayersWithoutValidFootRowsStayAsTheyAre()
    {
        await this.test('a layer without foot rows, with broken ones or with cells without tile keeps every tile', async () => {
            let propertyValues = [false, 'broken', '{}', sc.toJsonString({3: [0, 30]})];
            let overPlayerLayers = propertyValues.map(propertyValue => this.createLayer(
                'merge-over-player',
                {x: 0, y: 0},
                this.mapSize,
                {'1-1': 11},
                propertyValue
            ));
            overPlayerLayers[0].layer.properties = {};
            this.assert.deepStrictEqual(this.createFootRowLayers(overPlayerLayers).footRowLayers, []);
            this.assert.deepStrictEqual(
                overPlayerLayers.map(mapLayer => mapLayer.data[1][1].index),
                [11, 11, 11, 11]
            );
        });
    }

}

module.exports.TestOverPlayerFootRowLayers = TestOverPlayerFootRowLayers;
