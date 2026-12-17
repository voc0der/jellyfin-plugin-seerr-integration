import { expect } from '@playwright/test';
import { jellyfin, PLUGIN_ID } from './stack.mjs';

export function stack() {
    return JSON.parse(process.env.SEERR_INTEGRATION_E2E);
}

// Signs a user in through Jellyfin Web's own login form. `layout` is a Display mode value:
// undefined for Auto (Modern), or 'desktop-legacy', 'mobile-legacy', 'tv'.
export async function signIn(page, user, layout) {
    const { base } = stack();
    await page.addInitScript(value => {
        if (value) {
            localStorage.setItem('layout', value);
        } else {
            localStorage.removeItem('layout');
        }
    }, layout ?? '');
    await page.goto(`${base}/web/`);
    await page.locator('#txtManualName').fill(user.name);
    await page.locator('#txtManualPassword').fill(user.password);
    await page.locator('#txtManualPassword').press('Enter');
    await page.waitForURL(/#\/home/, { timeout: 30_000 });
}

export async function openRequests(page, query = '') {
    await page.evaluate(hash => { window.location.hash = hash; }, '#/requests' + query);
    await expect(page.locator('#seerrIntegrationPage')).toBeVisible();
}

// Seerr's own view of the requests, through its API key: the ground truth for who asked.
export async function seerrRequests() {
    const { seerrBase, seerrApiKey } = stack();
    const response = await fetch(`${seerrBase}/api/v1/request?take=100&skip=0&filter=all&sort=added`, {
        headers: { 'X-Api-Key': seerrApiKey }
    });
    expect(response.ok).toBeTruthy();
    return (await response.json()).results;
}

export async function seerrRequestsFor(tmdbId) {
    return (await seerrRequests()).filter(request => request.media && request.media.tmdbId === tmdbId);
}

// Changes this plugin's settings as the admin would, keeping the rest.
export async function pluginSettings(values) {
    const { base, adminToken } = stack();
    const config = await jellyfin(base, 'GET', `/Plugins/${PLUGIN_ID}/Configuration`, { token: adminToken });
    await jellyfin(base, 'POST', `/Plugins/${PLUGIN_ID}/Configuration`, { token: adminToken, body: Object.assign(config, values) });
}

// Each call returns a hint revision newer than any before it, so whoever dealt with an earlier one
// sees the hint again: a clean start for every test without touching anyone's preferences.
let hintRevision = Math.floor(Date.now() / 1000) % 1_000_000_000;
export function nextHintRevision() {
    hintRevision += 1;
    return hintRevision;
}
