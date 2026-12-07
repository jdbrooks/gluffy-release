import test from 'node:test';
import assert from 'node:assert/strict';
import { allowedPath } from '../scripts/serve.mjs';

test('the local server resolves the app root and public assets', () => {
  assert.ok(allowedPath('/').endsWith('/index.html'));
  assert.ok(allowedPath('/src/editor.js').endsWith('/src/editor.js'));
  assert.ok(allowedPath('/fixtures/layer-navigation.gluffy').endsWith('/fixtures/layer-navigation.gluffy'));
  assert.ok(allowedPath('/fixtures/imports/sample.gliffy').endsWith('/fixtures/imports/sample.gliffy'));
});

test('the local server never serves repository, private fixture or workspace files', () => {
  for (const path of ['/.git/config', '/.env', '/README.md', '/package.json', '/scripts/serve.mjs', '/private-fixtures/customer.gluffy', '/src/../../.aws/credentials', '/src/%2e%2e/.env', '/src/%5c..%5c.env', '/%FF']) {
    assert.equal(allowedPath(path), null, path);
  }
});
