import assert from 'node:assert/strict';
import test from 'node:test';
import { legalPage, missingBlocks, robotsTxt, siteUrl } from '../scripts/finish-web-build.mjs';
import { readFileSync } from 'node:fs';

test('siteUrl takes an https address, or the Vercel production domain', () => {
  assert.equal(siteUrl({ EXPO_PUBLIC_SITE_URL: 'https://cutline.se/' }), 'https://cutline.se');
  assert.equal(siteUrl({ VERCEL_PROJECT_PRODUCTION_URL: 'cutline.vercel.app' }), 'https://cutline.vercel.app');
  assert.equal(siteUrl({ EXPO_PUBLIC_SITE_URL: 'http://cutline.se' }), '');
  assert.equal(siteUrl({ EXPO_PUBLIC_SITE_URL: 'javascript:alert(1)' }), '');
  assert.equal(siteUrl({}), '');
});

test('legal pages get a title, escaped, and links between the texts point to the site pages', () => {
  const html = legalPage('# Villkor <script>\n\nLäs [integritetspolicyn](integritetspolicy.md).\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n');
  assert.match(html, /<title>Villkor &lt;script&gt;<\/title>/);
  assert.match(html, /href="\/integritetspolicy"/);
  assert.match(html, /<table>/);
  assert.match(html, /<html lang="sv">/);
});

test('robots.txt points to the sitemap', () => {
  assert.equal(robotsTxt(''), 'User-agent: *\nAllow: /\n');
  assert.match(robotsTxt('https://cutline.se'), /Sitemap: https:\/\/cutline.se\/sitemap.xml/);
});

test('index.html keeps the blocks the search pages fill in', () => {
  assert.deepEqual(missingBlocks(readFileSync(new URL('../public/index.html', import.meta.url), 'utf8')), []);
  assert.deepEqual(missingBlocks('<html></html>'), ['seo', 'boot']);
});
