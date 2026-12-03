import { describe, expect, it } from 'vitest';
import { handlePortfolioBotUpdate } from '../../src/lib/portfolio/control-bot';
import { deliverNextLinkedInBatch, acknowledgeAndContinue, dispatchPortfolioDelivery } from '../../src/lib/portfolio/linkedin-delivery';
import { publishOpportunity } from '../../src/lib/services/publishing';
import { MemoryStore } from '../../src/lib/store/memory-store';
import { RecordingMessenger, SAMPLE_TEXT, fakeAI, seedStore, testEnv } from '../helpers';
import { processCapture, submitCapture } from '../../src/lib/services/capture';
import type { TelegramUpdate } from '../../src/lib/telegram/service';
import { deliverNextXBatch } from '../../src/lib/portfolio/x-delivery';

function responseJson(value: unknown): Response {
  return new Response(JSON.stringify(value), { status: 200, headers: { 'content-type': 'application/json' } });
}

describe('portfolio control bot', () => {
  it('queues one X draft for every three publications and delivers it separately', async () => {
    const { store } = await seedStore();
    const env = testEnv({ portfolioTelegramChatId: '-10012345' });
    const base = (await submitCapture(store, { sourceUrl: 'https://www.linkedin.com/posts/acme_x-ratio-1234567890', rawText: SAMPLE_TEXT, sourceType: 'linkedin_post', actor: 'admin:test' })).capture;
    const processed = await processCapture(store, fakeAI(), base.id, { actor: 'admin:test', siteUrl: env.siteUrl });
    const first = processed.opportunities[0]!;
    for (let index = 0; index < 3; index += 1) {
      const opportunity = index === 0 ? first : await store.createOpportunity({ ...first, id: undefined, job_code: undefined, slug: `x-ratio-${index}`, canonical_source_key: `x-ratio:${index}`, source_capture_id: null, status: 'pending_review', published_at: null, closed_at: null, publication_number: null });
      await publishOpportunity(store, opportunity.id, 'admin:test', env.siteUrl);
    }
    expect((await store.xDeliveryCounts()).queued).toBe(1);
    const messenger = new RecordingMessenger();
    const delivered = await deliverNextXBatch(env, store, messenger, -10012345);
    expect(delivered.sent).toBe(1);
    expect(messenger.sent[0].text).toContain('𝕏 Ready-to-copy post');
    expect(messenger.sent[0].text.length).toBeLessThan(500);
  });
  it('verifies /start and runs one complete initial recent-jobs scan manually', async () => {
    const store = new MemoryStore();
    const messenger = new RecordingMessenger();
    const env = testEnv({
      portfolioTelegramBotToken: 'test-portfolio-token',
      portfolioTelegramChatId: '-10012345',
      portfolioTelegramWebhookSecret: 'portfolio-secret',
      telegramAdminIds: [111],
    });
    await store.createCategory({ name: 'Other Startup Roles', slug: 'other-startup-roles', description: 'Startup roles without a narrower category.', is_active: true, is_featured: false, sort_order: 100 });
    const company = await store.createCompany({ name: 'Northstar', slug: 'northstar', website: 'https://northstar.example', careers_url: 'https://northstar.example/careers', verified: true });
    await store.upsertCompanySource({ company_id: company.id, provider: 'greenhouse', board_identifier: 'northstar', source_url: 'https://boards.greenhouse.io/northstar', sync_status: 'idle' });
    const stagedSource = await store.upsertCompanySource({ company_id: company.id, provider: 'greenhouse', board_identifier: 'staged', source_url: 'https://boards.greenhouse.io/staged', sync_status: 'idle' });
    stagedSource.is_active = false;
    const firstPublished = new Date(Date.now() - 86_400_000).toISOString();
    const fetcher: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('jumpcap-jobs-public/jobs.json')) {
        return responseJson({
          jobs: [{ id: 'jump-1', company: 'Bright Demo', title: 'Software Engineer', location: 'Remote, India', apply_url: 'https://jobs.brightdemo.example/apply/1', first_seen: new Date().toISOString() }],
          companies: [{ company: 'Bright Demo', website: 'https://brightdemo.example', careers_url: 'https://brightdemo.example/careers' }],
        });
      }
      if (url === 'https://jobb.a-hub.se/jobs.rss') {
        const xml = '<rss><channel><item><title>Product Designer</title><link>https://jobs.northstar.example/apply/2</link><guid>ahub-2</guid><pubDate>' + new Date().toUTCString() + '</pubDate><description><![CDATA[Northstar is hiring a product designer to build its scheduling product.]]></description><tt:name>Stockholm</tt:name></item></channel></rss>';
        return new Response(xml, { status: 200 });
      }
      if (url.startsWith('https://boards-api.greenhouse.io/v1/boards/northstar/jobs')) {
        const description = '<p>Build and maintain reliable data pipelines for the company analytics platform. Partner with product and engineering teams to improve data quality, documentation, and reporting for customers.</p>';
        return responseJson({ jobs: [
          { id: 101, title: 'Senior Data Engineer', absolute_url: 'https://boards.greenhouse.io/northstar/jobs/101', content: description, location: { name: 'Remote, US' }, first_published: firstPublished, updated_at: new Date().toISOString() },
          { id: 102, title: 'Older Product Analyst', absolute_url: 'https://boards.greenhouse.io/northstar/jobs/102', content: description, location: { name: 'Remote, US' }, first_published: new Date(Date.now() - 3 * 86_400_000).toISOString(), updated_at: new Date().toISOString() },
        ] });
      }
      if (url.includes('/boards/staged/')) throw new Error('Inactive company source should not be queried.');
      throw new Error('Unexpected source URL: ' + url);
    };
    const start: TelegramUpdate = {
      update_id: 1001,
      message: { message_id: 1, from: { id: 111 }, chat: { id: -10012345, type: 'group' }, text: '/start' },
    };
    await handlePortfolioBotUpdate(start, { env, store, messenger, fetcher });
    expect(await store.getPortfolioAdminChat(111)).toBe(-10012345);

    const fetchCommand: TelegramUpdate = {
      update_id: 1002,
      message: { message_id: 2, from: { id: 111 }, chat: { id: -10012345, type: 'group' }, text: '/fetch' },
    };
    await handlePortfolioBotUpdate(fetchCommand, { env, store, messenger, fetcher });

    await handlePortfolioBotUpdate({
      update_id: 1003,
      message: { message_id: 3, from: { id: 111 }, chat: { id: -10012345, type: 'group' }, text: '/status' },
    }, { env, store, messenger });

    const run = await store.latestPortfolioSearch();
    expect(run?.status).toBe('completed');
    expect(run?.full_backfill).toBe(false);
    expect(run?.report).toMatchObject({ scanned: 3, created: 3, readyForReview: 1, heldForInformation: 2 });
    expect((await store.listAdmin({ status: 'pending_review', page: 1, pageSize: 10 })).total).toBe(1);
    expect((await store.listAdmin({ status: 'draft', page: 1, pageSize: 10 })).total).toBe(2);
    expect(store.opportunities.find((job) => job.title === 'Software Engineer')?.quality_flags).toContain('needs_information');
    expect(store.opportunities.find((job) => job.title === 'Senior Data Engineer')?.original_posted_at).toBe(firstPublished.slice(0, 10));
    expect(store.opportunities.some((job) => job.title === 'Older Product Analyst')).toBe(false);
    expect(messenger.sent.some((message) => message.text.includes('last successful source checkpoints'))).toBe(true);
    expect(messenger.sent.at(-1)?.text).toContain('Latest search: completed');
    expect(messenger.sent.at(-1)?.text).toContain('Pending admin review: 1');
  });

  it('continues and records FETCH when the starting Telegram acknowledgement fails', async () => {
    const store = new MemoryStore();
    const env = testEnv({
      portfolioTelegramBotToken: 'test-portfolio-token',
      portfolioTelegramChatId: '-10012345',
      portfolioTelegramWebhookSecret: 'portfolio-secret',
      telegramAdminIds: [111],
    });
    await store.setPortfolioAdminChat(111, -10012345);
    let failStartingMessage = true;
    const messenger = {
      sendMessage: async (_chatId: number, text: string) => {
        if (failStartingMessage && text.startsWith('Starting a manual scan')) {
          failStartingMessage = false;
          throw new Error('Telegram is temporarily unreachable.');
        }
        return { message_id: 1 };
      },
      editMessageText: async () => undefined,
      answerCallbackQuery: async () => undefined,
    };
    const fetcher: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('jumpcap-jobs-public/jobs.json')) return responseJson({ jobs: [] });
      if (url === 'https://jobb.a-hub.se/jobs.rss') {
        return new Response('<rss><channel><item><title>Nothing recent</title><link>https://example.com/job/1</link><guid>none</guid><pubDate>Mon, 1 Jan 2001 00:00:00 GMT</pubDate></item></channel></rss>', { status: 200 });
      }
      throw new Error('Unexpected source URL: ' + url);
    };
    await handlePortfolioBotUpdate({
      update_id: 1004,
      message: { message_id: 4, from: { id: 111 }, chat: { id: -10012345, type: 'group' }, text: '/fetch' },
    }, { env, store, messenger, fetcher });
    expect((await store.latestPortfolioSearch())?.status).toBe('completed');
    expect((await store.latestPortfolioSearch())?.report).toMatchObject({ scanned: 2, created: 0, readyForReview: 0, heldForInformation: 0 });
  });

  it('queues a factual draft on publication and sends/acknowledges one batch once', async () => {
    const { store } = await seedStore();
    const messenger = new RecordingMessenger();
    const env = testEnv({ portfolioTelegramChatId: '-10012345' });
    const submitted = await submitCapture(store, {
      sourceUrl: 'https://www.linkedin.com/posts/acme_founder-engineer-1234567890',
      rawText: SAMPLE_TEXT,
      sourceType: 'linkedin_post',
      actor: 'admin:test@example.com',
    });
    const processed = await processCapture(store, fakeAI(), submitted.capture.id, { actor: 'admin:test@example.com', siteUrl: env.siteUrl });
    const opportunity = processed.opportunities[0]!;
    await publishOpportunity(store, opportunity.id, 'admin:test@example.com', env.siteUrl);

    const delivered = await deliverNextLinkedInBatch(env, store, messenger);
    expect(delivered.sent).toBe(1);
    const postMessage = messenger.sent[0].text;
    expect(postMessage).toContain('Founding Full Stack Engineer');
    expect(postMessage).toContain('/opportunities/HC-');
    expect(postMessage).toContain('Interested? See the full details and apply here');
    expect(messenger.sent.at(-1)?.options?.reply_markup?.inline_keyboard[0][0]).toMatchObject({ text: 'DONE — SEND NEXT 15' });

    await acknowledgeAndContinue(env, store, messenger, delivered.batchNumber!);
    const counts = await store.linkedinDeliveryCounts();
    expect(counts.acknowledged).toBe(1);
    expect(counts.queued).toBe(0);

    const before = messenger.sent.length;
    await acknowledgeAndContinue(env, store, messenger, delivered.batchNumber!);
    expect(messenger.sent.length).toBe(before + 1);
    expect(messenger.sent.at(-1)?.text).toContain('already acknowledged');
  });

  it('keeps published drafts queued until an allowlisted admin verifies the configured chat', async () => {
    const { store } = await seedStore();
    const messenger = new RecordingMessenger();
    const env = testEnv({
      portfolioTelegramBotToken: 'test-portfolio-token',
      portfolioTelegramChatId: '-10012345',
      portfolioTelegramWebhookSecret: 'portfolio-secret',
      telegramAdminIds: [111],
    });
    const submitted = await submitCapture(store, {
      sourceUrl: 'https://www.linkedin.com/posts/acme_founder-engineer-1234567890',
      rawText: SAMPLE_TEXT,
      sourceType: 'linkedin_post',
      actor: 'admin:test@example.com',
    });
    const processed = await processCapture(store, fakeAI(), submitted.capture.id, { actor: 'admin:test@example.com', siteUrl: env.siteUrl });
    await publishOpportunity(store, processed.opportunities[0]!.id, 'admin:test@example.com', env.siteUrl);

    const delivery = await dispatchPortfolioDelivery(env, store);
    expect(delivery.sent).toBe(0);
    expect(messenger.sent).toHaveLength(0);
    expect((await store.linkedinDeliveryCounts()).queued).toBe(1);
  });

  it('does not hand the same in-flight batch to a concurrent delivery worker', async () => {
    const { store } = await seedStore();
    const submitted = await submitCapture(store, {
      sourceUrl: 'https://www.linkedin.com/posts/acme_founder-engineer-1234567890',
      rawText: SAMPLE_TEXT,
      sourceType: 'linkedin_post',
      actor: 'admin:test@example.com',
    });
    const processed = await processCapture(store, fakeAI(), submitted.capture.id, { actor: 'admin:test@example.com', siteUrl: testEnv().siteUrl });
    await publishOpportunity(store, processed.opportunities[0]!.id, 'admin:test@example.com', testEnv().siteUrl);

    const [first, concurrent] = await Promise.all([
      store.claimNextLinkedInDeliveryBatch(30),
      store.claimNextLinkedInDeliveryBatch(30),
    ]);
    expect(first).toHaveLength(1);
    expect(concurrent).toHaveLength(0);
  });

  it('does not authorize a user who is outside the shared Telegram allowlist', async () => {
    const store = new MemoryStore();
    const messenger = new RecordingMessenger();
    const env = testEnv({ portfolioTelegramChatId: '-10012345', telegramAdminIds: [111] });
    const update: TelegramUpdate = {
      update_id: 2001,
      message: { message_id: 1, from: { id: 222 }, chat: { id: -10012345, type: 'group' }, text: '/start' },
    };
    await handlePortfolioBotUpdate(update, { env, store, messenger });
    expect(await store.getPortfolioAdminChat(222)).toBeNull();
    expect(messenger.sent[0].text).toContain('allowlisted admin accounts');
  });

  it('uses an isolated portfolio allowlist without changing LinkedIn intake admins', async () => {
    const store = new MemoryStore();
    const messenger = new RecordingMessenger();
    const env = testEnv({ telegramAdminIds: [111], portfolioTelegramAdminIds: [222], portfolioTelegramChatId: '-10012345' });
    await handlePortfolioBotUpdate({
      update_id: 1010,
      message: { message_id: 10, from: { id: 222 }, chat: { id: -10012345, type: 'group' }, text: '/start' },
    }, { env, store, messenger });
    expect(await store.getPortfolioAdminChat(222)).toBe(-10012345);
    expect(messenger.sent.at(-1)?.text).toContain('Portfolio control bot is ready');
    expect(env.telegramAdminIds).toEqual([111]);
  });

  it('sends configurable 15-post batches, waits for DONE, then sends the remainder without duplicates', async () => {
    const { store } = await seedStore();
    const env = testEnv({ portfolioTelegramChatId: '-10012345', telegramAdminIds: [111] });
    await store.setPortfolioAdminChat(111, -10012345);
    const submitted = await submitCapture(store, {
      sourceUrl: 'https://www.linkedin.com/posts/acme_founder-engineer-1234567890',
      rawText: SAMPLE_TEXT,
      sourceType: 'linkedin_post',
      actor: 'admin:test@example.com',
    });
    const processed = await processCapture(store, fakeAI(), submitted.capture.id, { actor: 'admin:test@example.com', siteUrl: env.siteUrl });
    const original = processed.opportunities[0]!;
    await store.updateOpportunity(original.id, {
      linkedin_post_draft: `&lt;p&gt;We're hiring: ${original.title} at Acme Labs&lt;/p&gt;\n\nReview the opportunity and apply through Hustler Community: ${env.siteUrl}/opportunities/${original.job_code}\n\n#Hiring #StartupJobs #Careers`,
    });
    for (let index = 2; index <= 31; index += 1) {
      const { id: sourceId, job_code: sourceJobCode, created_at: sourceCreatedAt, updated_at: sourceUpdatedAt, ...copy } = original;
      void sourceId; void sourceJobCode; void sourceCreatedAt; void sourceUpdatedAt;
      await store.createOpportunity({
        ...copy,
        id: undefined,
        job_code: undefined,
        slug: `portfolio-test-role-${index}`,
        title: `Portfolio Test Role ${index}`,
        canonical_source_key: `portfolio-test:${index}`,
        source_capture_id: null,
        linkedin_post_draft: null,
        status: 'pending_review',
        published_at: null,
        closed_at: null,
      });
    }
    for (const opportunity of store.opportunities) await publishOpportunity(store, opportunity.id, 'admin:test@example.com', env.siteUrl);

    const messenger = new RecordingMessenger();
    const first = await deliverNextLinkedInBatch(env, store, messenger, -10012345, 0);
    expect(first.sent).toBe(15);
    const firstPost = messenger.sent.find((item) => item.text.includes('LOOKING FOR A FOUNDING FULL STACK ENGINEER ROLE?'))?.text ?? '';
    expect(firstPost).not.toContain('Ready-to-copy LinkedIn post');
    expect(firstPost).toContain('LOOKING FOR A FOUNDING FULL STACK ENGINEER ROLE?');
    expect(firstPost).toContain(`${env.siteUrl}/opportunities/${original.job_code}`);
    expect(firstPost.split(`${env.siteUrl}/opportunities/${original.job_code}`).length - 1).toBe(1);
    expect(firstPost).not.toMatch(/&lt;|<\/?p>/i);
    await expect(store.linkedinDeliveryCounts().then((counts) => counts.sent)).resolves.toBe(15);

    await acknowledgeAndContinue(env, store, messenger, first.batchNumber!, 0);
    expect(messenger.sent.filter((item) => item.text.includes('/opportunities/'))).toHaveLength(30);
    const secondBatch = await store.currentLinkedInDeliveryBatch();
    expect(secondBatch).toBeGreaterThan(first.batchNumber!);
    await acknowledgeAndContinue(env, store, messenger, secondBatch!, 0);
    expect(messenger.sent.filter((item) => item.text.includes('/opportunities/'))).toHaveLength(31);
    await acknowledgeAndContinue(env, store, messenger, await store.currentLinkedInDeliveryBatch() ?? undefined, 0);
    const postsAfterEmpty = messenger.sent.filter((item) => item.text.includes('/opportunities/')).length;
    await handlePortfolioBotUpdate({ update_id: 3003, message: { message_id: 3003, from: { id: 111 }, chat: { id: -10012345, type: 'group' }, text: '/done' } }, { env, store, messenger });
    expect(messenger.sent.filter((item) => item.text.includes('/opportunities/'))).toHaveLength(postsAfterEmpty);
    expect(messenger.sent.at(-1)?.text).toContain('queue is empty');
  });
});
