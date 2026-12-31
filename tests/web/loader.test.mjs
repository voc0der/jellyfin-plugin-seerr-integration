// Unit tests for the loader JavaScript Injector runs: it asks for the page with the user's login,
// and runs nothing but the page.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const read = path => readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../..', path), 'utf8');
const LOADER = read('Browser/bootstrap.js').replace('__SEERR_INTEGRATION_VERSION__', '1.0.0.9');
const PAGE = read('Web/seerr-integration.js');

function browser(client) {
    const requests = [];
    const waiting = [];
    const scripts = [];
    const warnings = [];
    const window = { ApiClient: client };
    const sandbox = {
        window,
        setTimeout: callback => waiting.push(callback),
        console: { warn: text => warnings.push(text) },
        document: {
            createElement: tag => ({ tag, attributes: {}, setAttribute(name, value) { this.attributes[name] = value; } }),
            head: { appendChild: script => scripts.push(script) }
        },
        XMLHttpRequest: class {
            constructor() { this.headers = {}; requests.push(this); }
            open(method, url) { Object.assign(this, { method, url }); }
            setRequestHeader(name, value) { this.headers[name] = value; }
            getResponseHeader() { return this.type; }
            send() { this.sent = true; }
            answer(status, type, text) { Object.assign(this, { status, type, responseText: text }); this.onload(); }
        }
    };
    const run = () => vm.runInNewContext(LOADER, sandbox);
    run();
    return { window, requests, waiting, scripts, warnings, run };
}

const signedIn = (overrides = {}) => Object.assign({
    getUrl: (path, query) => `http://jf/base/${path}?${new URLSearchParams(query)}`,
    setRequestHeaders: headers => { headers.Authorization = 'MediaBrowser Client="Jellyfin Web", Token="user-token"'; },
    accessToken: () => 'user-token'
}, overrides);

test('asks for this version of the page with the user\'s own login', () => {
    const { requests } = browser(signedIn());
    assert.equal(requests.length, 1);
    assert.ok(requests[0].sent);
    assert.equal(requests[0].method, 'GET');
    assert.equal(requests[0].url, 'http://jf/base/Plugins/SeerrIntegration/Client/seerr-integration.js?v=1.0.0.9');
    assert.deepEqual({ ...requests[0].headers }, { Authorization: 'MediaBrowser Client="Jellyfin Web", Token="user-token"' });

    const older = browser(signedIn({ setRequestHeaders: undefined }));
    assert.deepEqual({ ...older.requests[0].headers }, { Authorization: 'MediaBrowser Token="user-token"' });
});

test('runs the page, which learns its version from the loader', () => {
    const { requests, scripts, warnings } = browser(signedIn());
    requests[0].answer(200, 'application/javascript; charset=utf-8', PAGE);

    assert.equal(scripts.length, 1);
    assert.equal(scripts[0].tag, 'script');
    assert.deepEqual(warnings, []);

    const window = { __seerrIntegrationNoInit: true };
    const document = { currentScript: { getAttribute: name => scripts[0].attributes[name] ?? null } };
    vm.runInNewContext(scripts[0].textContent, { window, document, URLSearchParams, Intl, console });
    assert.equal(window.SeerrIntegration.version, '1.0.0.9');
});

test('runs nothing else, and says so', () => {
    for (const [status, type] of [[401, ''], [404, null], [200, 'text/html'], [500, 'application/javascript']]) {
        const { requests, scripts, warnings } = browser(signedIn());
        requests[0].answer(status, type, 'throw new Error("not the page")');
        assert.equal(scripts.length, 0, `${status} ${type}`);
        assert.equal(warnings.length, 1, `${status} ${type}`);
    }

    const offline = browser(signedIn());
    offline.requests[0].onerror();
    assert.equal(offline.scripts.length, 0);
    assert.equal(offline.warnings.length, 1);
});

test('waits for the login, and not for ever', () => {
    let token = '';
    const { requests, waiting } = browser(signedIn({ accessToken: () => token }));
    assert.equal(requests.length, 0);
    token = 'user-token';
    waiting.shift()();
    assert.equal(requests.length, 1);

    const nobody = browser(undefined);
    let waits = 0;
    while (nobody.waiting.length) {
        nobody.waiting.shift()();
        waits += 1;
    }

    assert.equal(waits, 39);
    assert.equal(nobody.requests.length, 0);
});

test('loads the page once however often it runs', () => {
    const { requests, run } = browser(signedIn());
    run();
    assert.equal(requests.length, 1);
});
