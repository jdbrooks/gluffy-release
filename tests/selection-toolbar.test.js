import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Window} from 'happy-dom';
import {syncSelectionCommands} from '../src/selection-toolbar.js';

const source = await readFile(new URL('../index.html', import.meta.url), 'utf8');

test('selection actions retain descriptive hover labels across disabled and enabled states', async () => {
  const win = new Window({settings:{disableCSSFileLoading:true,disableJavaScriptFileLoading:true,disableJavaScriptEvaluation:true}});
  try {
    win.document.write(source);
    const root = win.document.querySelector('.app');
    const duplicate = root.querySelector('.selection-actions-quick [data-command="duplicate"]');
    const remove = root.querySelector('.selection-actions-quick [data-command="delete"]');
    const actions = [[duplicate, 'Duplicate (Ctrl/⌘ D)', 'Duplicate selected objects'], [remove, 'Delete selection', 'Delete selected objects']];
    const object = {kind:'shape',raw:{},readOnly:false};
    const sync = list => syncSelectionCommands(root, list, {readOnly:object=>object.readOnly});

    sync([]);
    assert.equal(root.querySelector('#arrange-hint').textContent, 'Select objects to arrange.');
    for (const [button] of actions) assert.equal(button.disabled, true);
    for (const selection of [[object], [object, {...object}], [object]]) {
      sync(selection);
      for (const [button, title, label] of actions) {
        assert.equal(button.disabled, false);
        assert.equal(button.title, title);
        assert.equal(button.getAttribute('aria-label'), label);
      }
      sync([{...object, readOnly:true}]);
      for (const [button,, label] of actions) {
        assert.equal(button.disabled, true);
        assert.match(button.title, /Locked and unsupported objects/);
        assert.equal(button.getAttribute('aria-label'), label);
      }
    }
    sync([]);
    sync([object]);
    for (const [button, title] of actions) assert.equal(button.title, title);
    const menuDelete = root.querySelector('.menubar [data-command="delete"]');
    assert.equal(menuDelete.title, menuDelete.textContent.trim(), 'Text-based menu commands retain their normal labels');
  } finally {await win.happyDOM.close();}
});

test('commands without an authored title use their accessible name before an icon', async () => {
  const win = new Window();
  try {
    win.document.body.innerHTML = '<button data-command="delete" aria-label="Delete selected objects">×</button><p id="arrange-hint"></p>';
    const root = win.document.body, button = root.querySelector('button');
    syncSelectionCommands(root, [], {readOnly:()=>false});
    syncSelectionCommands(root, [{kind:'shape',raw:{}}], {readOnly:()=>false});
    assert.equal(button.title, 'Delete selected objects');
  } finally {await win.happyDOM.close();}
});
