import { describe, expect, it } from 'vitest';
import {
  canonicalSourceKey,
  extractLinkedInPostId,
  isSafeEmail,
  isLinkedInPostUrl,
  isLinkedInJobUrl,
  isLinkedInShortPostUrl,
  isValidHttpUrl,
  normalizeEmail,
  normalizeSourceUrl,
  safeOutboundUrl,
  linkedInPostUrl,
  slugify,
} from '../../src/lib/domain/url';

describe('normalizeSourceUrl', () => {
  it('lowercases the host, drops www/m and tracking parameters', () => {
    expect(
      normalizeSourceUrl('https://WWW.Example.com/Jobs/Founder/?utm_source=linkedin&utm_medium=social&ref=abc#apply'),
    ).toBe('https://example.com/Jobs/Founder');
  });

  it('collapses equivalent LinkedIn post URLs to the activity id', () => {
    const variants = [
      'https://www.linkedin.com/posts/acme_founder-role-1234567890?utm_source=share',
      'https://m.linkedin.com/posts/acme_founder-role-1234567890',
      'https://linkedin.com/posts/acme_founder-role-1234567890/',
    ];
    const normalized = variants.map((url) => normalizeSourceUrl(url));
    expect(new Set(normalized).size).toBe(1);
    expect(normalized[0]).toBe('https://www.linkedin.com/feed/update/urn:li:activity:1234567890');
  });

  it('adds https when the scheme is missing and keeps real query parameters', () => {
    expect(normalizeSourceUrl('example.com/role?team=engineering')).toBe('https://example.com/role?team=engineering');
  });

  it('rejects non-http protocols and invalid input', () => {
    expect(normalizeSourceUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeSourceUrl('ftp://example.com/file')).toBeNull();
    expect(normalizeSourceUrl('')).toBeNull();
    expect(normalizeSourceUrl(null)).toBeNull();
  });
});

describe('LinkedIn post ids', () => {
  const suppliedPostUrls = [
    {
      url: 'https://www.linkedin.com/posts/krishi-prasad_were-hiring-at-sure-role-founders-office-share-7526946904958668801-Aogk',
      id: '7526946904958668801',
    },
    {
      url: 'https://www.linkedin.com/posts/shivani-shenoy-2605a7261_hiring-executiveassistant-ceosoffice-share-7526946885132234752-sF6p',
      id: '7526946885132234752',
    },
  ];

  it.each(suppliedPostUrls)('extracts the actual activity id from the shared-post suffix: $id', ({ url, id }) => {
    const tracked = `${url}?utm_source=linkedin&utm_medium=member_desktop&rcm=ACoAAA&utm_campaign=share`;
    const canonical = `https://www.linkedin.com/feed/update/urn:li:activity:${id}`;

    for (const candidate of [url, tracked]) {
      expect(extractLinkedInPostId(candidate)).toBe(id);
      expect(isLinkedInPostUrl(candidate)).toBe(true);
      expect(normalizeSourceUrl(candidate)).toBe(canonical);
    }
  });

  it('rejects LinkedIn posts that do not contain a numeric activity id', () => {
    expect(isLinkedInPostUrl('https://www.linkedin.com/posts/acme_hiring-team-Aogk')).toBe(false);
    expect(extractLinkedInPostId('https://www.linkedin.com/posts/acme_hiring-team-Aogk?utm_campaign=7526946904958668801')).toBeNull();
    expect(isLinkedInPostUrl('https://example.com/posts/acme_hiring-7526946904958668801-Aogk')).toBe(false);
  });

  it('recognises only LinkedIn /p/ short share links as post URLs', () => {
    const short = 'https://lnkd.in/p/dtEKwVfK';
    expect(isLinkedInShortPostUrl(short)).toBe(true);
    expect(isLinkedInPostUrl(short)).toBe(true);
    expect(isLinkedInPostUrl(`${short}?utm_source=telegram`)).toBe(true);
    expect(isLinkedInPostUrl('https://lnkd.in/dtEKwVfK')).toBe(false);
    expect(isLinkedInPostUrl('https://lnkd.in/p/../../evilxx')).toBe(false);
    expect(isLinkedInPostUrl('http://lnkd.in/p/dtEKwVfK')).toBe(false);
    expect(isLinkedInPostUrl('https://lnkd.in:444/p/dtEKwVfK')).toBe(false);
    expect(extractLinkedInPostId(short)).toBeNull();
    expect(linkedInPostUrl(short)).toBe(short);
  });

  it('extracts ids from post, feed and activity URLs', () => {
    expect(extractLinkedInPostId('https://www.linkedin.com/posts/acme_hiring-1234567890')).toBe('1234567890');
    expect(extractLinkedInPostId('https://www.linkedin.com/feed/update/urn:li:activity:7123456789012345678')).toBe(
      '7123456789012345678',
    );
    expect(extractLinkedInPostId('https://www.linkedin.com/feed/update/urn:li:share:7123456789012345678')).toBe(
      '7123456789012345678',
    );
  });

  it('returns null for non-post URLs', () => {
    expect(extractLinkedInPostId('https://example.com/careers')).toBeNull();
    expect(extractLinkedInPostId('https://www.linkedin.com/company/acme')).toBeNull();
  });

  it('recognises LinkedIn job-detail URLs separately from posts', () => {
    const job = 'https://www.linkedin.com/jobs/view/4494511290/?trackingId=abc';
    expect(isLinkedInJobUrl(job)).toBe(true);
    expect(isLinkedInPostUrl(job)).toBe(false);
    expect(linkedInPostUrl(job)).toBeNull();
    expect(isLinkedInJobUrl('https://www.linkedin.com/jobs/search/?keywords=engineer')).toBe(false);
  });

  it('canonical keys prefer the LinkedIn post id', () => {
    expect(canonicalSourceKey('https://example.com/careers', '1234567890')).toBe('linkedin:1234567890');
    expect(canonicalSourceKey('https://example.com/careers/', null)).toBe('https://example.com/careers');
  });
});

describe('outbound URL and email safety', () => {
  it('only allows http(s) application URLs', () => {
    expect(safeOutboundUrl('https://acme.test/careers')).toBe('https://acme.test/careers');
    expect(safeOutboundUrl('javascript:alert(1)')).toBeNull();
    expect(safeOutboundUrl('mailto:jobs@acme.test')).toBeNull();
    expect(safeOutboundUrl('https://user:pass@acme.test/careers')).toBeNull();
    expect(safeOutboundUrl('')).toBeNull();
  });

  it('validates and normalises email addresses', () => {
    expect(normalizeEmail(' Jobs@Acme.TEST ')).toBe('jobs@acme.test');
    expect(normalizeEmail('not-an-email')).toBeNull();
    expect(normalizeEmail('line\nbreak@acme.test')).toBeNull();
    expect(isSafeEmail('a@b.co')).toBe(true);
  });

  it('rejects non-http URLs', () => {
    expect(isValidHttpUrl('https://acme.test')).toBe(true);
    expect(isValidHttpUrl('ftp://acme.test')).toBe(false);
    expect(isValidHttpUrl('not a url')).toBe(false);
  });
});

describe('slugify', () => {
  it('creates stable, readable slugs', () => {
    expect(slugify("Founder's Office & Strategy (Remote)")).toBe('founders-office-and-strategy-remote');
    expect(slugify('  ***  ')).toBe('');
  });
});
