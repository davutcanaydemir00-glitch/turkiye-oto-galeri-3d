const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const root = path.resolve(__dirname, '../src/game');
function loadTypeScript(filename) {
  const source = fs.readFileSync(path.join(root, filename), 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', output)(require, module, module.exports);
  return module.exports;
}

const world = loadTypeScript('worldPreferences.ts');
const game = loadTypeScript('types.ts');
const values = new Map();
const storage = {
  getItem: (key) => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, value),
};

assert.deepEqual(world.readWorldPreferences(storage), world.DEFAULT_WORLD_PREFERENCES);
const selected = {
  region: 'mountain',
  weather: 'rain',
  quality: 'low',
  soundEnabled: false,
  volume: 0.27,
};
assert.equal(world.writeWorldPreferences(selected, storage), true);
assert.deepEqual(world.readWorldPreferences(storage), selected);
assert.equal(values.has(game.SAVE_KEY), false, 'visual preferences must not touch the economy save key');
assert.deepEqual(world.normalizeWorldPreferences({ region: 'moon', volume: 4 }).region, 'city');
assert.equal(world.normalizeWorldPreferences({ volume: 4 }).volume, 1);
assert.equal(world.resolveGraphicsQuality('automatic', 402, 4), 'low');
assert.equal(world.resolveGraphicsQuality('automatic', 1200, 8), 'medium');
assert.equal(world.resolveGraphicsQuality('high', 402, 2), 'high');

const fresh = game.makeNewGame();
assert.equal(fresh.money, 5_000_000);
const beforeTestGrant = { ...fresh, money: 74_000, testFundsRevision: undefined };
const funded = game.applyTestFunds(beforeTestGrant);
assert.equal(funded.money, 5_000_000);
assert.strictEqual(funded.ownedCars, beforeTestGrant.ownedCars, 'test money must preserve owned cars');
assert.strictEqual(funded.marketCars, beforeTestGrant.marketCars, 'test money must preserve market stock');
const spent = game.validateSave(JSON.parse(JSON.stringify({ ...funded, money: 4_500_000 })));
assert.equal(game.applyTestFunds(spent).money, 4_500_000, 'reload must not refill spent test money');
const legacy = structuredClone(fresh);
delete legacy.ownedCars[0].cosmetics;
const migrated = game.validateSave(legacy);
assert.ok(migrated, 'the existing v1 save remains valid without new cosmetic fields');
assert.deepEqual(migrated.ownedCars[0].cosmetics, { wheelStyle: 'alloy', spoiler: 'none', bodyKit: 'none' });
const customized = {
  ...migrated,
  money: migrated.money - 46_000,
  ownedCars: migrated.ownedCars.map((car) => car.id === migrated.activeVehicleId
    ? {
        ...car,
        cosmetics: { wheelStyle: 'sport', spoiler: 'track', bodyKit: 'street' },
        modValue: 46_000,
      }
    : car),
};
const roundTrip = game.validateSave(JSON.parse(JSON.stringify(customized)));
assert.equal(roundTrip.money, customized.money);
assert.equal(roundTrip.ownedCars[0].modValue, 46_000);
assert.deepEqual(roundTrip.ownedCars[0].cosmetics, { wheelStyle: 'sport', spoiler: 'track', bodyKit: 'street' });
assert.equal(roundTrip.ownedCars.length + roundTrip.marketCars.length, 60);

// Revision 1 players may have bought and sold any older stock. Adding the new
// bodies must grant ONLY m-50..59, not resurrect missing m-10..49.
const revisionOne = {
  ...structuredClone(customized),
  catalogRevision: 1,
  money: 3_456_789,
  marketCars: customized.marketCars.filter(car => Number(car.id.slice(2)) < 50 && car.id !== 'm-22'),
};
const revisionTwo = game.validateSave(revisionOne);
assert.equal(revisionTwo.money, revisionOne.money);
assert.deepEqual(revisionTwo.ownedCars, game.validateSave({ ...revisionOne, catalogRevision: 2 }).ownedCars);
assert.equal(revisionTwo.marketCars.some(car => car.id === 'm-22'), false, 'sold old stock must stay gone');
assert.equal(revisionTwo.marketCars.filter(car => Number(car.id.slice(2)) >= 50).length, 10);
assert.deepEqual(game.validateSave(revisionTwo).marketCars, revisionTwo.marketCars, 'catalogue grant occurs once');
const boughtNew = revisionTwo.marketCars.find(car => car.id === 'm-50');
const afterBuyingNew = {
  ...revisionTwo,
  marketCars: revisionTwo.marketCars.filter(car => car.id !== boughtNew.id),
  ownedCars: [...revisionTwo.ownedCars, boughtNew],
};
assert.equal(game.validateSave(afterBuyingNew).marketCars.some(car => car.id === boughtNew.id), false);
const oldSave = {
  ...structuredClone(customized),
  catalogRevision: 0,
  marketCars: customized.marketCars.filter(car => Number(car.id.slice(2)) < 10),
};
assert.equal(game.validateSave(oldSave).marketCars.length, 59, 'oldest saves receive both catalogue expansions');

const corrupted = structuredClone(customized);
corrupted.ownedCars[0].cosmetics = { wheelStyle: 'magic', spoiler: 'none', bodyKit: null };
const sanitized = game.validateSave(corrupted);
assert.deepEqual(sanitized.ownedCars[0].cosmetics, { wheelStyle: 'alloy', spoiler: 'none', bodyKit: 'none' });
console.log('PASS: world preferences, v1 saves, cosmetics, 60-entry catalogue, revision-aware migration and no resurrected stock.');
