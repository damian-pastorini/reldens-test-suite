/**
 *
 * Reldens - Test World Debug Renderer
 *
 * Tests the tiles grid of the collisions debug tool: with the option on every tile border of the map is drawn over the
 * walls and under their texts, the dark line first and the light one over it, and with the option off no line is drawn.
 *
 */

const { projectRequire } = require('./project-require');
const { BaseTest } = require('./base-test');
const { Renderer } = projectRequire('./lib/world/client/renderer');
const { WorldConst } = projectRequire('./lib/world/constants');
const { Box } = projectRequire('p2');

class TestWorldDebugRenderer extends BaseTest
{

    constructor(config)
    {
        super(config);
        this.map = {width: 3, height: 2, tileWidth: 32, tileHeight: 32};
        this.wall = {
            isWall: true,
            position: [48, 16],
            angle: 0,
            firstTileIndex: 0,
            shapes: [new Box({width: 96, height: 32})]
        };
    }

    createContext(calls)
    {
        let context = {lineWidth: 1, measureText: () => ({width: 10})};
        for(let methodName of ['save', 'restore', 'translate', 'rotate', 'beginPath', 'closePath', 'rect', 'fill']){
            context[methodName] = () => calls.push(methodName);
        }
        context.fillText = () => calls.push('fillText');
        context.moveTo = (x, y) => calls.push('from '+x+','+y);
        context.lineTo = (x, y) => calls.push('to '+x+','+y);
        context.stroke = () => calls.push('stroke '+context.strokeStyle+' '+context.lineWidth);
        return context;
    }

    render(showGrid)
    {
        let calls = [];
        let scene = {gameManager: {gameDom: {}}, debugWorld: {bodies: [this.wall]}, map: this.map};
        let renderer = new Renderer(scene, showGrid);
        renderer.canvasContext = this.createContext(calls);
        renderer.renderP2World();
        return calls;
    }

    async testTheGridDrawsEveryTileBorderOverTheWalls()
    {
        await this.test('the debug tool grid draws every tile border over the walls and under their texts', async () => {
            let calls = this.render(true);
            let wallsCalls = this.render(false);
            let textIndex = wallsCalls.indexOf('fillText');
            this.assert.deepStrictEqual(calls, [
                ...wallsCalls.slice(0, textIndex),
                'save',
                'beginPath',
                'from 0,0', 'to 0,64',
                'from 32,0', 'to 32,64',
                'from 64,0', 'to 64,64',
                'from 96,0', 'to 96,64',
                'from 0,0', 'to 96,0',
                'from 0,32', 'to 96,32',
                'from 0,64', 'to 96,64',
                'stroke '+WorldConst.DEBUG_GRID.DARK_COLOR+' '+WorldConst.DEBUG_GRID.DARK_WIDTH,
                'stroke '+WorldConst.DEBUG_GRID.LIGHT_COLOR+' '+WorldConst.DEBUG_GRID.LIGHT_WIDTH,
                'restore',
                ...wallsCalls.slice(textIndex)
            ]);
        });
    }

    async testWithoutTheGridNoLineIsDrawn()
    {
        await this.test('the debug tool without the grid draws only the walls', async () => {
            let calls = this.render(false);
            this.assert.strictEqual(calls.filter(call => call.startsWith('from ')).length, 0);
            this.assert.strictEqual(calls.includes('rect'), true);
        });
    }

}

module.exports.TestWorldDebugRenderer = TestWorldDebugRenderer;
