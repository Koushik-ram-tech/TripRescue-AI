import { test, expect, type Page } from '@playwright/test';
async function navigate(page: Page, name: string) {
  const menu = page.getByRole('button', { name: 'Open menu', exact: true });
  if (await menu.isVisible()) await menu.click();
  await page
    .getByRole('navigation', { name: 'Passenger navigation' })
    .getByRole('button', { name, exact: true })
    .click();
}
test('themes persist across internal navigation, refresh and landing; system and contrast checks', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.goto('/dashboard#settings');
  for (const theme of ['Dark', 'Light']) {
    await page.getByRole('button', { name: new RegExp(`^${theme}( Active)?$`) }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme.toLowerCase());
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme.toLowerCase());
    const contrasts = await page.evaluate(() => {
      const color = (token: string) => {
        const el = document.createElement('span');
        el.style.color = `var(${token})`;
        document.body.append(el);
        const rgb = getComputedStyle(el)
          .color.match(/[\d.]+/g)!
          .slice(0, 3)
          .map(Number);
        el.remove();
        const [r, g, b] = rgb.map((x) => {
          x /= 255;
          return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      return [
        ['--ink', '--panel'],
        ['--muted', '--panel'],
        ['--accent', '--panel'],
        ['--secondary', '--panel'],
        ['--danger', '--danger-subtle'],
        ['--on-action', '--action'],
      ].map(([a, b]) => {
        const x = color(a),
          y = color(b);
        return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
      });
    });
    for (const ratio of contrasts) expect(ratio).toBeGreaterThanOrEqual(4.5);
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme.toLowerCase());
    for (const mobile of [false, true]) {
      await page.setViewportSize(
        mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 },
      );
      await expect(page.locator('button[aria-label^="Theme:"]:visible')).toHaveCount(1);
      await expect(page.locator('footer a[href="#"]')).toHaveCount(0);
      for (const photo of await page.locator('main img').all()) {
        await photo.scrollIntoViewIfNeeded();
        await expect(photo).toBeVisible();
        await expect
          .poll(() => photo.evaluate((el) => (el as HTMLImageElement).naturalWidth))
          .toBeGreaterThan(0);
        await expect(photo).toHaveAttribute('src', /\/_next\/image/);
      }
      for (const section of await page.locator('main section').all())
        await section.scrollIntoViewIfNeeded();
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({
        animations: 'disabled',
        path: `artifacts/redesign/${theme.toLowerCase()}-${mobile ? 'mobile' : 'desktop'}-landing.png`,
        fullPage: true,
      });
    }
    await page.goto('/dashboard#settings');
  }
  await page.getByRole('button', { name: /^System( Active)?$/ }).click();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await navigate(page, 'Overview');
  await navigate(page, 'AI Assistant');
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Overview', exact: true })).toBeVisible();
});
test('mobile navigation supports keyboard dismissal and a visible focus target', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Open menu', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Passenger navigation' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Open menu', exact: true })).toBeFocused();
  await expect(page.getByRole('navigation', { name: 'Passenger navigation' })).not.toBeVisible();
});
