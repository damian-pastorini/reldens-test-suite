/**
 *
 * Reldens - Test Over Player Foot Rows Writer
 *
 * Tests the map row where every "over-player" tile of a published map stands on the ground: the last row of the first
 * group of collisions tiles of its element at or under it in its own column, or the lowest collisions row of the element
 * for a column without them; a collisions tile without picture (gid 0) counts as the foot of a hidden trunk; the
 * elements without collisions tiles save nothing, two elements with the same tile in the
 * same cell save one row for each layer, the existing layer properties are kept, and the published map carries the rows
 * while the source map stays the same. The maps have 5 columns, the cell 6 is the column 1 of the row 1.
 *
 */

const { projectRequire } = require('./project-require');
const { BaseTest } = require('./base-test');
const { OverPlayerFootRowsWriter } = projectRequire('./lib/import/server/over-player-foot-rows-writer');
const { PublishedMapMerger } = projectRequire('./lib/import/server/published-map-merger');
const { GameConst } = projectRequire('./lib/game/constants');
const { FileHandler } = projectRequire('@reldens/server-utils');
const { sc } = projectRequire('@reldens/utils');

class TestOverPlayerFootRowsWriter extends BaseTest
{

    constructor(config)
    {
        super(config);
        this.mapWidth = 5;
        this.mapHeight = 8;
        this.testFolder = FileHandler.joinPaths(process.cwd(), 'test-results', 'over-player-foot-rows');
    }

    createElement(instanceId, tilesByType)
    {
        return {layers: Object.keys(tilesByType).map(type => ({
            name: instanceId+'-'+type,
            type,
            tiles: tilesByType[type].map(tile => ({col: tile[0], row: tile[1], gid: tile[2]}))
        }))};
    }

    createLayer(name, tiles, extraData = {})
    {
        let data = new Array(this.mapWidth * this.mapHeight).fill(0);
        for(let tile of tiles){
            data[tile[1] * this.mapWidth + tile[0]] = tile[2];
        }
        return {name, type: 'tilelayer', width: this.mapWidth, height: this.mapHeight, data, ...extraData};
    }

    applyFootRows(layers, elements)
    {
        return new OverPlayerFootRowsWriter().apply(
            {width: this.mapWidth, height: this.mapHeight, layers},
            {elements}
        );
    }

    fetchFootRows(mapJson)
    {
        return mapJson.layers.map(layer => [
            layer.name,
            sc.toJson(sc.fetchByProperty(layer.properties, 'name', GameConst.MAP_FOOT_ROWS.PROPERTY)?.value, false)
        ]);
    }

    async testTheFootIsTheFirstCollisionsGroupUnderTheTile()
    {
        await this.test('the foot of a tile is the first collisions group under it, or the lowest one of the element', async () => {
            let leaves = [[1, 1, 11], [2, 1, 12], [0, 1, 13], [1, 6, 14], [2, 7, 15]];
            let closedLeaves = [[1, 3, 16]];
            let trunk = [[1, 5, 21], [1, 4, 22], [1, 7, 23], [2, 6, 24]];
            let mapJson = this.applyFootRows(
                [
                    this.createLayer('merge-collisions', trunk),
                    this.createLayer('merge-over-player', leaves),
                    this.createLayer('merge-collisions-over-player', closedLeaves)
                ],
                [this.createElement('tree-0001', {
                    'collisions': trunk,
                    'over-player': leaves,
                    'collisions-over-player': closedLeaves
                })]
            );
            this.assert.deepStrictEqual(this.fetchFootRows(mapJson), [
                ['merge-collisions', false],
                ['merge-over-player', {5: [6], 6: [7], 7: [5, 31, 37]}],
                ['merge-collisions-over-player', {5: [16]}]
            ]);
        });
    }

    async testAnEmptyCollisionsTileGivesTheFootRow()
    {
        await this.test('a collisions tile without picture in the element gives the foot row of its hidden trunk', async () => {
            let mapJson = this.applyFootRows(
                [this.createLayer('merge-over-player', [[1, 1, 11], [2, 1, 12]])],
                [this.createElement('tree-0001', {'over-player': [[1, 1, 11], [2, 1, 12]], 'collisions': [[1, 5, 0]]})]
            );
            this.assert.deepStrictEqual(this.fetchFootRows(mapJson), [['merge-over-player', {5: [6, 7]}]]);
        });
    }

    async testTheElementsWithoutCollisionsHaveNoFoot()
    {
        await this.test('the tiles of an element without collisions and the tiles of no element save no foot row', async () => {
            let mapJson = this.applyFootRows(
                [
                    this.createLayer('merge-over-player', [[1, 1, 11], [3, 3, 12]]),
                    {name: 'objects-over-player', type: 'objectgroup', objects: []}
                ],
                [this.createElement('cloud-0001', {'over-player': [[1, 1, 11]], 'collisions-over-player': [[2, 2, 13]]})]
            );
            this.assert.deepStrictEqual(
                mapJson.layers.map(layer => sc.hasOwn(layer, 'properties')),
                [false, false]
            );
        });
    }

    async testTwoElementsWithTheSameTileSaveOneRowForEachLayer()
    {
        await this.test('two elements with the same tile in the same cell save their rows in their own layers', async () => {
            let properties = [{name: 'e2e-kept', type: 'int', value: 4}];
            let mapJson = this.applyFootRows(
                [
                    this.createLayer('merge-over-player', [[1, 1, 11]], {properties}),
                    this.createLayer('merge-over-player-2', [[1, 1, 11]])
                ],
                [
                    this.createElement('tree-0001', {'over-player': [[1, 1, 11]], 'collisions': [[1, 2, 21]]}),
                    this.createElement('tree-0002', {'over-player': [[1, 1, 11]], 'collisions': [[1, 5, 21]]})
                ]
            );
            this.assert.deepStrictEqual(this.fetchFootRows(mapJson), [
                ['merge-over-player', {2: [6]}],
                ['merge-over-player-2', {5: [6]}]
            ]);
            this.assert.deepStrictEqual(mapJson.layers[0].properties.slice(0, 1), properties);
        });
    }

    async testThePublishedMapCarriesTheFootRows()
    {
        await this.test('the published map carries the foot rows and the source map stays the same', async () => {
            FileHandler.remove(this.testFolder);
            FileHandler.createFolder(this.testFolder);
            let tilesByType = {'collisions': [[1, 4, 21]], 'over-player': [[1, 2, 11]], 'base': [[3, 3, 31]]};
            let mapJson = {
                width: this.mapWidth,
                height: this.mapHeight,
                layers: Object.keys(tilesByType).map(type => this.createLayer('tree-0001-'+type, tilesByType[type]))
            };
            let sourceMap = sc.deepJsonClone(mapJson);
            let paths = ['assets', 'dist'].map(name => FileHandler.joinPaths(this.testFolder, name+'.json'));
            let isPublished = new PublishedMapMerger({getWithoutLogs: (path, defaultValue) => defaultValue}).mergeAndPublish(
                mapJson,
                {elements: [this.createElement('tree-0001', tilesByType)]},
                paths[0],
                paths[1]
            );
            let publishedFootRows = paths.map(path => this.fetchFootRows(FileHandler.fetchFileJson(path)));
            FileHandler.remove(this.testFolder);
            let expected = [
                ['merge-collisions', false],
                ['merge-over-player', {4: [11]}],
                ['merge-base', false]
            ];
            this.assert.deepStrictEqual(
                [isPublished, publishedFootRows, mapJson],
                [true, [expected, expected], sourceMap]
            );
        });
    }

}

module.exports.TestOverPlayerFootRowsWriter = TestOverPlayerFootRowsWriter;
