// The menu hint in the official Jellyfin Android app, run in an Android emulator against the same
// throwaway Jellyfin, Seerr Proxy and Seerr the Playwright harness starts.
//
// Local only: it needs KVM and the Android SDK, and an emulator takes a while to boot, so CI runs
// the Playwright specs at phone size instead. What this adds is the real app: its own WebView, its
// native server screen, and what a restart of the app does to a visit. See README.md.
//
//   node android.mjs

import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { _android } from '@playwright/test';
import { download, HARNESS_ROOT, jellyfin, PLUGIN_ID, startStack, stopStack } from './harness/stack.mjs';

const exec = promisify(execFile);
const sleep = ms => new Promise(done => setTimeout(done, ms));

const SDK = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT;
const AVD = process.env.ANDROID_AVD ?? 'jellyfin-plugin-hints';
// A Google APIs image, not a Google Play one: it is debuggable, which is what lets the release app's
// WebView be inspected.
const IMAGE = process.env.ANDROID_IMAGE ?? 'system-images;android-36;google_apis;x86_64';
const CONSOLE_PORT = 5600;
const SERIAL = `emulator-${CONSOLE_PORT}`;
const APP = 'org.jellyfin.mobile';
// The release people install, pinned by checksum.
const APK = {
    url: process.env.JELLYFIN_APK_URL
        ?? 'https://github.com/jellyfin/jellyfin-android/releases/download/v2.7.3/jellyfin-android-v2.7.3-libre-release.apk',
    sha256: process.env.JELLYFIN_APK_SHA256 ?? 'f9f4b3ab46cc9434df811194c2d4351417f4db83a4c1a0facd0a662d69533f7f'
};
const OUT = join(HARNESS_ROOT, 'test-results', 'android');
const HINT = '#seerrIntegrationHint';
const MENU_BUTTON = '.MuiAppBar-root button:has(svg[data-testid="MenuIcon"])';

function tool(...path) {
    if (!SDK) {
        throw new Error('Set ANDROID_HOME to the Android SDK.');
    }

    return join(SDK, ...path);
}

async function adb(...args) {
    const { stdout } = await exec(tool('platform-tools', 'adb'), ['-s', SERIAL, ...args], { maxBuffer: 64 * 1024 * 1024, encoding: 'buffer' });
    return stdout;
}

const adbText = async (...args) => (await adb(...args)).toString('utf8').trim();

async function until(what, check, timeoutMs) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        if (await check().catch(() => false)) {
            return;
        }

        await sleep(500);
    }

    throw new Error(`${what} did not happen within ${timeoutMs}ms`);
}

// Boots this harness's own emulator, or uses it if it is already up.
async function startEmulator() {
    await exec(tool('platform-tools', 'adb'), ['start-server']);
    if (await adbText('get-state').catch(() => '') === 'device') {
        return null;
    }

    const { stdout: avds } = await exec(tool('emulator', 'emulator'), ['-list-avds']);
    if (!avds.split('\n').map(line => line.trim()).includes(AVD)) {
        const avdmanager = tool('cmdline-tools', 'latest', 'bin', 'avdmanager');
        const created = spawn(avdmanager, ['create', 'avd', '-n', AVD, '-k', IMAGE, '-d', 'pixel_5'], { stdio: ['pipe', 'ignore', 'inherit'] });
        created.stdin.end('no\n');
        await new Promise((done, fail) => created.on('exit', code => (code === 0 ? done() : fail(new Error(`avdmanager exited ${code}`)))));
    }

    const emulator = spawn(tool('emulator', 'emulator'), [
        '-avd', AVD, '-port', String(CONSOLE_PORT), '-no-window', '-no-audio', '-no-boot-anim',
        '-gpu', 'swiftshader_indirect', '-no-snapshot'
    ], { stdio: 'ignore', detached: true });
    emulator.unref();
    await until('the emulator booting', async () => (await adbText('shell', 'getprop', 'sys.boot_completed')) === '1', 300_000);
    return emulator;
}

// Stops the emulator this run started. Not through its console (`adb emu kill`): that needs the
// console's auth token, which adb may be unable to read, and then it does nothing without saying so.
async function stopEmulator(emulator) {
    try {
        process.kill(-emulator.pid, 'SIGTERM');
    } catch {
        // Already gone.
    }

    await until('the emulator stopping', async () => (await adbText('get-state').catch(() => '')) !== 'device', 60_000);
}

// A fresh install each run, so the app starts at its server screen with nothing remembered.
async function installApp(base) {
    await adb('uninstall', APP).catch(() => {});
    await adb('install', await download(APK));
    // The app reaches the harness's Jellyfin at 127.0.0.1:8096 on the device.
    await adb('reverse', 'tcp:8096', `tcp:${new URL(base).port}`);
}

async function launchApp() {
    await adb('shell', 'am', 'force-stop', APP);
    await adb('shell', 'monkey', '-p', APP, '-c', 'android.intent.category.LAUNCHER', '1');
}

// What is on the screen, from Android's own view of it, with each node's centre and bounds in
// screen pixels.
async function uiNodes() {
    await adb('shell', 'uiautomator', 'dump', '/sdcard/ui.xml');
    const xml = await adbText('shell', 'cat', '/sdcard/ui.xml');
    return [...xml.matchAll(/<node [^>]*>/g)].map(([node]) => {
        const read = name => (new RegExp(`${name}="([^"]*)"`).exec(node) ?? [])[1] ?? '';
        const [x1, y1, x2, y2] = (read('bounds').match(/\d+/g) ?? []).map(Number);
        return { text: read('text'), className: read('class'), left: x1, top: y1, x: (x1 + x2) / 2, y: (y1 + y2) / 2 };
    });
}

// The app's own screen, before any WebView: type the server's address and connect.
async function connectToServer() {
    let host;
    await until('the server screen', async () => { host = (await uiNodes()).find(node => node.className.endsWith('EditText')); return !!host; }, 60_000);
    await adb('shell', 'input', 'tap', String(host.x), String(host.y));
    await adb('shell', 'input', 'text', 'http://127.0.0.1:8096');
    const connect = (await uiNodes()).find(node => node.text === 'Connect');
    await adb('shell', 'input', 'tap', String(connect.x), String(connect.y));
}

// A real touch on an element in the WebView: its box, from page pixels to screen pixels.
async function tap(page, selector) {
    const view = (await uiNodes()).find(node => node.className === 'android.webkit.WebView');
    const [box, ratio] = await Promise.all([page.locator(selector).boundingBox(), page.evaluate(() => window.devicePixelRatio)]);
    const x = Math.round(view.left + (box.x + box.width / 2) * ratio);
    const y = Math.round(view.top + (box.y + box.height / 2) * ratio);
    await adb('shell', 'input', 'tap', String(x), String(y));
}

async function webPage(device) {
    const webview = await device.webView({ pkg: APP }, { timeout: 60_000 });
    return webview.page();
}

async function signIn(page, user) {
    await page.waitForSelector('#txtManualName:visible, .btnManual:visible', { timeout: 60_000 });
    if (await page.locator('.btnManual:visible').count()) {
        await page.locator('.btnManual:visible').first().click();
    }

    await page.locator('#txtManualName:visible').fill(user.name);
    await page.locator('#txtManualPassword:visible').fill(user.password);
    await page.locator('#txtManualPassword:visible').press('Enter');
    await page.waitForURL(/#\/home/, { timeout: 60_000 });
}

async function hintState(page) {
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
        const state = await page.evaluate(() => window.SeerrIntegration && window.SeerrIntegration.hint && window.SeerrIntegration.hint.state);
        if (state && state !== 'pending') {
            return state;
        }

        await sleep(250);
    }

    throw new Error('the hint never decided');
}

async function screenshot(name) {
    await mkdir(OUT, { recursive: true });
    await writeFile(join(OUT, `${name}.png`), await adb('exec-out', 'screencap', '-p'));
    console.log(`  screenshot ${join('test-results', 'android', `${name}.png`)}`);
}

async function journey(stack, device) {
    const alice = stack.users.alice;
    const config = await jellyfin(stack.base, 'GET', `/Plugins/${PLUGIN_ID}/Configuration`, { token: stack.adminToken });
    await jellyfin(stack.base, 'POST', `/Plugins/${PLUGIN_ID}/Configuration`, {
        token: stack.adminToken,
        body: Object.assign(config, { HintEnabled: true, HintText: '', HintRevision: Math.floor(Date.now() / 1000) % 1_000_000_000 })
    });

    console.log('Opening the app, connecting and signing in as alice');
    await launchApp();
    await connectToServer();
    let page = await webPage(device);
    await signIn(page, alice);

    console.log('The hint sits beside the menu button, inside the app bar');
    assert.equal(await hintState(page), 'shown');
    await page.locator(`${HINT} .sui-hint-bubble`).waitFor();
    assert.equal(await page.locator(HINT).getAttribute('data-mode'), 'bar');
    const [arrow, bubble, button, bar] = await Promise.all([
        page.locator(`${HINT} .sui-hint-arrow`).boundingBox(),
        page.locator(`${HINT} .sui-hint-bubble`).boundingBox(),
        page.locator(MENU_BUTTON).boundingBox(),
        page.locator('.MuiAppBar-root').boundingBox()
    ]);
    const middle = button.y + button.height / 2;
    assert.ok(arrow.x >= button.x + button.width && arrow.x < button.x + button.width + 16, 'the arrow starts just after the menu button');
    assert.ok(Math.abs(arrow.y + arrow.height / 2 - middle) < 2 && Math.abs(bubble.y + bubble.height / 2 - middle) < 2, 'the hint is level with the menu button');
    assert.ok(bubble.y + bubble.height <= bar.y + bar.height, 'the hint covers nothing below the app bar');
    await screenshot('1-hint');

    console.log('Opening the menu marks Requests');
    await tap(page, MENU_BUTTON);
    await page.locator('.MuiDrawer-root [data-seerr-integration-nav="menu"] a.sui-hint-entry').waitFor();
    assert.equal(await page.locator(HINT).isHidden(), true);
    await screenshot('2-menu');
    // Closed by a tap beside it, as a person would: the app's Back button leaves the app instead.
    const [width, height] = (await adbText('shell', 'wm', 'size')).match(/\d+/g).map(Number);
    await adb('shell', 'input', 'tap', String(Math.round(width * 0.9)), String(Math.round(height / 2)));
    await page.locator(`${HINT} .sui-hint-bubble`).waitFor();

    console.log('Closing the hint is remembered when the app is opened again');
    const saved = page.waitForResponse(response => response.request().method() === 'POST' && response.url().includes('/DisplayPreferences/seerr-integration-hint'));
    await tap(page, `${HINT} .sui-hint-close`);
    assert.equal((await saved).status(), 204);
    await launchApp();
    page = await webPage(device);
    await page.waitForURL(/#\/home/, { timeout: 60_000 });
    assert.equal(await hintState(page), 'none');
    assert.equal(await page.locator(HINT).count(), 0);
    await screenshot('3-reopened');
}

const started = Date.now();
console.log('Starting Jellyfin, Seerr Proxy and Seerr');
const stack = await startStack();
let emulator = null;
let failed = false;
try {
    console.log(`Starting the emulator (${AVD})`);
    emulator = await startEmulator();
    await installApp(stack.base);
    const device = (await _android.devices()).find(candidate => candidate.serial() === SERIAL);
    try {
        await journey(stack, device);
    } finally {
        await device.close();
    }

    console.log(`Passed in ${((Date.now() - started) / 1000).toFixed(0)}s`);
} catch (error) {
    failed = true;
    console.error(error);
    await screenshot('failure').catch(() => {});
} finally {
    if (emulator && !process.env.ANDROID_KEEP) {
        await stopEmulator(emulator);
    }

    if (!process.env.HARNESS_KEEP) {
        await stopStack();
    }
}

process.exitCode = failed ? 1 : 0;
