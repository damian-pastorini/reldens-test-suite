/**
 *
 * Reldens - Crafted Over Player Maps
 *
 * Calls the layers methods of the live client scene on crafted maps, with a fake scene that only has what each method
 * reads. Every map is written with one text for each row, where x is a tile, and the expected rows have the row where the
 * column of every over player tile ends.
 *
 */

class CraftedOverPlayerMaps
{

    static LAYERS_NAMES = [
        [],
        ['ground', 'e2e-failing-layer', 'over-player-last'],
        ['over-player-first', 'ground']
    ];
    static END_ROWS = [
        {
            description: 'every column of a round tree ends on its own last row',
            layers: {'over-player': ['.xx.', 'xxxx', '.xx.']},
            endRows: ['.33.', '2332', '.33.']
        },
        {
            description: 'the leaves of a tree do not take the end of the longer trees it touches',
            layers: {'over-player': ['xxxx', 'xx.x', 'x...']},
            endRows: ['3212', '32.2', '3...']
        },
        {
            description: 'a single tile ends on its own row',
            layers: {'over-player': ['...', '.x.', '...']},
            endRows: ['...', '.2.', '...']
        },
        {
            description: 'the tiles of every over player layer make the column and the other layers do not count',
            layers: {
                'over-player': ['x..', '...', '...'],
                'collisions-over-player': ['.x.', '.x.', '...'],
                'house-collisions': ['...', 'x..', '...'],
                'below-player': ['..x', 'x.x', 'xxx']
            },
            endRows: ['12.', '.2.', '...']
        },
        {
            description: 'the tiles after a gap are another column',
            layers: {'over-player': ['x', 'x', '.', 'x']},
            endRows: ['2', '2', '.', '4']
        },
        {
            description: 'the last tile of a row is not joined with the first one of the next row',
            layers: {'over-player': ['.x', 'x.']},
            endRows: ['.1', '2.']
        },
        {
            description: 'a map without over player tiles has no end rows',
            layers: {'over-player': ['..', '..'], ground: ['xx', 'xx'], collisions: ['x.', 'xx']},
            endRows: ['..', '..']
        }
    ];
    static MAP_END_ROWS = (craftedMaps) => craftedMaps.map((crafted) => {
        let layersNames = Object.keys(crafted.layers);
        let firstRows = crafted.layers[layersNames[0]];
        let width = firstRows[0].length;
        let endRows = window.reldens.getActiveScene().mapOverPlayerEndRows.call({
            map: {
                width,
                height: firstRows.length,
                layers: layersNames.map((name) => ({name})),
                hasTileAt: (column, row, layerIndex) => 'x' === crafted.layers[layersNames[layerIndex]][row][column]
            }
        });
        return firstRows.map((craftedRow, row) => [...craftedRow].map(
            (tile, column) => endRows[row * width + column] ?? '.'
        ).join(''));
    });
    static REGISTER_LAYERS = (layersNamesList) => layersNamesList.map((layersNames) => [{
        configManager: window.reldens.getActiveScene().configManager,
        generatedTilesets: [],
        layers: {},
        key: 'e2e-crafted-map',
        overPlayerEndRows: 'e2e-end-rows',
        createTilesDepthLayers: function(mapLayer){
            mapLayer.endRows = this.overPlayerEndRows;
        },
        map: {
            layers: layersNames.map((name) => ({name})),
            createLayer: (name) => 'e2e-failing-layer' === name ? null : {layer: {name}, endRows: false}
        }
    }].map((craftedScene) => ({
        registered: window.reldens.getActiveScene().registerLayers.call(craftedScene),
        layers: Object.keys(craftedScene.layers).map((layerIndex) => ({
            name: craftedScene.layers[layerIndex].layer.name,
            endRows: craftedScene.layers[layerIndex].endRows
        }))
    })).pop());

    static async mapEndRows(page)
    {
        let endRows = await page.evaluate(CraftedOverPlayerMaps.MAP_END_ROWS, CraftedOverPlayerMaps.END_ROWS);
        return CraftedOverPlayerMaps.END_ROWS.map(
            (crafted, index) => ({description: crafted.description, endRows: endRows[index]})
        );
    }

}

module.exports.CraftedOverPlayerMaps = CraftedOverPlayerMaps;
