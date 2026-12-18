import { expect, test } from '@playwright/test';
import { nextHintRevision, pluginSettings, signIn, stack } from './harness/session.mjs';

// The menu hint: a small arrow and a line of text pointing users at Requests, until they open it
// or close the hint. Each test sets a newer hint revision, so every user starts with it unseen.

test.describe.configure({ mode: 'serial' });
// Still, so where the arrow sits can be measured; it also proves the arrow keeps still for anyone
// who asked their system for less motion.
test.use({ reducedMotion: 'reduce' });

const PHONE = { viewport: { width: 393, height: 851 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, reducedMotion: 'reduce' };
const HINT = '#seerrIntegrationHint';

let clientErrors = [];
test.beforeEach(async ({ page }) => {
    clientErrors = [];
    page.on('pageerror', error => {
        if (/seerr-integration\.js/.test(error.stack || '')) {
            clientErrors.push(error.stack);
        }
    });
});
test.afterEach(() => {
    expect(clientErrors, clientErrors.join('\n')).toEqual([]);
});
test.afterAll(async () => {
    await pluginSettings({ HintEnabled: false });
});

async function showHint(values = {}) {
    await pluginSettings(Object.assign({ HintEnabled: true, HintText: 'Ask for films here', HintRevision: nextHintRevision() }, values));
}

async function phone(browser, user, layout) {
    const context = await browser.newContext(PHONE);
    const page = await context.newPage();
    await signIn(page, user, layout);
    return { context, page };
}

const hintState = page => page.evaluate(() => window.SeerrIntegration && window.SeerrIntegration.hint && window.SeerrIntegration.hint.state);

// Resolves with the status of the call that records the hint as dealt with.
const hintSaved = page => page.waitForResponse(response => response.request().method() === 'POST'
    && response.url().includes('/DisplayPreferences/seerr-integration-hint')).then(response => response.status());

// The arrow's tip sits just under the middle of what it points at.
async function expectPointingAt(page, target) {
    await expect(page.locator(`${HINT} .sui-hint-bubble`)).toBeVisible();
    await expect(page.locator(HINT)).toHaveAttribute('data-mode', 'below');
    expect(await page.locator(`${HINT} .sui-hint-arrow`).evaluate(arrow => getComputedStyle(arrow).animationName)).toBe('none');
    const [arrow, box] = await Promise.all([page.locator(`${HINT} .sui-hint-arrow`).boundingBox(), target.boundingBox()]);
    expect(arrow.y).toBeGreaterThanOrEqual(box.y + box.height);
    expect(arrow.y).toBeLessThan(box.y + box.height + 8);
    const tipX = arrow.x + (await page.locator(HINT).getAttribute('data-side') === 'left' ? arrow.width - 6 : 6);
    expect(Math.abs(tipX - (box.x + box.width / 2))).toBeLessThan(2);
}


// Beside a menu button the hint sits inside the bar, so nothing on the page is covered: the arrow
// just after the button and level with it, and the bubble ending before the next control on that row.
async function expectBesideMenuButton(page, button) {
    await expect(page.locator(`${HINT} .sui-hint-bubble`)).toBeVisible();
    await expect(page.locator(HINT)).toHaveAttribute('data-mode', 'bar');
    expect(await page.locator(`${HINT} .sui-hint-arrow`).evaluate(arrow => getComputedStyle(arrow).animationName)).toBe('none');
    const [arrow, bubble, box] = await Promise.all([
        page.locator(`${HINT} .sui-hint-arrow`).boundingBox(),
        page.locator(`${HINT} .sui-hint-bubble`).boundingBox(),
        button.boundingBox()
    ]);
    const middle = box.y + box.height / 2;
    expect(arrow.x).toBeGreaterThanOrEqual(box.x + box.width);
    expect(arrow.x).toBeLessThan(box.x + box.width + 16);
    expect(Math.abs(arrow.y + arrow.height / 2 - middle)).toBeLessThan(2);
    expect(Math.abs(bubble.y + bubble.height / 2 - middle)).toBeLessThan(2);
    const next = await button.evaluate(node => {
        const own = node.getBoundingClientRect();
        const bar = node.closest('.MuiToolbar-root, .skinHeader');
        return Math.min(...Array.from(bar.querySelectorAll('button, a[href]'))
            .map(control => control.getBoundingClientRect())
            .filter(other => other.width > 0 && other.left >= own.right - 1 && other.top < own.bottom && other.bottom > own.top)
            .map(other => other.left));
    });
    expect(bubble.x + bubble.width).toBeLessThanOrEqual(next);
}

test('a phone gets the hint by the menu button, and closing it is remembered on every device', async ({ browser }) => {
    await showHint();
    const first = await phone(browser, stack().users.alice);
    try {
        await expect.poll(() => hintState(first.page)).toBe('shown');
        await expect(first.page.locator(`${HINT} .sui-hint-text`)).toHaveText('Ask for films here');
        await expectBesideMenuButton(first.page, first.page.locator('.MuiAppBar-root button:has(svg[data-testid="MenuIcon"])'));
        expect(await first.page.evaluate(() => window.__jellyfinNavHint)).toEqual({ owner: 'seerr-integration' });

        const saved = hintSaved(first.page);
        await first.page.locator(`${HINT} .sui-hint-close`).click();
        await expect(first.page.locator(HINT)).toHaveCount(0);
        expect(await saved).toBe(204);

        await first.page.reload();
        await expect.poll(() => hintState(first.page)).toBe('none');
        await expect(first.page.locator(HINT)).toHaveCount(0);
    } finally {
        await first.context.close();
    }

    const second = await phone(browser, stack().users.alice);
    try {
        await expect.poll(() => hintState(second.page)).toBe('none');
        await expect(second.page.locator(HINT)).toHaveCount(0);
    } finally {
        await second.context.close();
    }
});

test('opening the menu marks the Requests entry, and opening Requests from it is remembered', async ({ browser }) => {
    await showHint();
    const { context, page } = await phone(browser, stack().users.bob);
    try {
        await expect(page.locator(`${HINT} .sui-hint-bubble`)).toBeVisible();
        await page.locator('.MuiAppBar-root button:has(svg[data-testid="MenuIcon"])').click();
        const entry = page.locator('.MuiDrawer-root [data-seerr-integration-nav="menu"] a');
        await expect(entry).toBeVisible();
        await expect(entry).toHaveClass(/sui-hint-entry/);
        await expect(page.locator(HINT)).toBeHidden();

        const saved = hintSaved(page);
        await entry.click();
        await expect(page.locator('#seerrIntegrationPage')).toBeVisible();
        expect(await saved).toBe(204);
        await expect(page.locator(HINT)).toHaveCount(0);
        // A new visit: back to Home, and reload.
        await page.evaluate(() => { window.location.hash = '#/home'; });
        await page.reload();
        await expect.poll(() => hintState(page)).toBe('none');
        await expect(page.locator(HINT)).toHaveCount(0);
    } finally {
        await context.close();
    }
});

test('a wide screen points at the Requests link, and tapping the hint opens Requests', async ({ page }) => {
    await showHint({ HintText: '' });
    await signIn(page, stack().users.alice);
    const link = page.locator('.MuiAppBar-root [data-seerr-integration-nav="appbar"]');
    await expectPointingAt(page, link);
    // An empty text is the default.
    await expect(page.locator(`${HINT} .sui-hint-text`)).toHaveText('Request movies & shows');

    const saved = hintSaved(page);
    await page.locator(`${HINT} .sui-hint-text`).click();
    await expect(page).toHaveURL(/#\/requests$/);
    expect(await saved).toBe(204);
    await expect(page.locator(HINT)).toHaveCount(0);
    await page.reload();
    await expect.poll(() => hintState(page)).toBe('none');
});

test('a phone too narrow for the hint beside the menu button gets it under the button', async ({ browser }) => {
    await showHint();
    const context = await browser.newContext({ ...PHONE, viewport: { width: 320, height: 640 } });
    try {
        const page = await context.newPage();
        await signIn(page, stack().users.bob);
        await expectPointingAt(page, page.locator('.MuiAppBar-root button:has(svg[data-testid="MenuIcon"])'));
    } finally {
        await context.close();
    }
});

test('the legacy layout points at its menu button and marks the drawer entry', async ({ browser }) => {
    await showHint();
    const { context, page } = await phone(browser, stack().users.alice, 'mobile-legacy');
    try {
        await expectBesideMenuButton(page, page.locator('.mainDrawerButton'));
        await page.locator('.mainDrawerButton').click();
        await expect(page.locator('.mainDrawer [data-seerr-integration-nav="drawer"]')).toHaveClass(/sui-hint-entry/);
        await expect(page.locator(HINT)).toBeHidden();
    } finally {
        await context.close();
    }
});

test('the hint stays on Home, and showing it again brings it back for those who closed it', async ({ browser }) => {
    await showHint();
    const { context, page } = await phone(browser, stack().users.bob);
    try {
        await expect(page.locator(`${HINT} .sui-hint-bubble`)).toBeVisible();
        await page.evaluate(() => { window.location.hash = '#/search'; });
        await expect(page.locator(HINT)).toBeHidden();
        await page.evaluate(() => { window.location.hash = '#/home'; });
        await expect(page.locator(`${HINT} .sui-hint-bubble`)).toBeVisible();

        const saved = hintSaved(page);
        await page.locator(`${HINT} .sui-hint-close`).click();
        expect(await saved).toBe(204);
        await page.reload();
        await expect.poll(() => hintState(page)).toBe('none');

        await pluginSettings({ HintRevision: nextHintRevision() });
        await page.reload();
        await expect(page.locator(`${HINT} .sui-hint-bubble`)).toBeVisible();
    } finally {
        await context.close();
    }
});

test('no hint for an unlinked user, in TV mode, or when it is switched off', async ({ browser }) => {
    await showHint();
    const carol = await phone(browser, stack().users.carol);
    try {
        await expect.poll(() => hintState(carol.page)).toBe('none');
        await expect(carol.page.locator(HINT)).toHaveCount(0);
        expect(await carol.page.evaluate(() => window.__jellyfinNavHint)).toBeUndefined();
    } finally {
        await carol.context.close();
    }

    const tv = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    try {
        const page = await tv.newPage();
        await signIn(page, stack().users.alice, 'tv');
        await expect.poll(() => hintState(page)).toBe('none');
        await expect(page.locator(HINT)).toHaveCount(0);
    } finally {
        await tv.close();
    }

    await showHint({ HintEnabled: false });
    const off = await phone(browser, stack().users.alice);
    try {
        await expect.poll(() => hintState(off.page)).toBe('none');
        await expect(off.page.locator(HINT)).toHaveCount(0);
    } finally {
        await off.context.close();
    }
});
