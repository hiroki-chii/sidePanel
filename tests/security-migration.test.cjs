const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('install and update clean up legacy storage keys without deleting active theme', async () => {
  const settings = new Set(['numberingEnabled', 'isNumberingMode', 'wheelSelectEnabled', 'caretModePosition', 'caretModeDelay', 'theme']);
  let install;
  const chrome = {
    sidePanel: { setPanelBehavior: async () => {} },
    runtime: {
      onConnect: { addListener() {} },
      onInstalled: { addListener: listener => { install = listener; } }
    },
    storage: { local: { remove: async keys => keys.forEach(key => settings.delete(key)) } }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../background.js'), 'utf8'), { chrome, importScripts() {} });
  await install({ reason: 'update', previousVersion: '1.10' });
  assert.deepEqual([...settings], ['theme']);
});
