import { describe, expect, it } from 'vitest';
import { handleTelegramUpdate } from '../../src/lib/telegram/service';
import { fakeAI, RecordingMessenger, SAMPLE_TEXT, seedStore, SITE_URL, testEnv } from '../helpers';

const SOURCE_URL = 'https://www.linkedin.com/posts/acme_founder-engineer-1234567890';

function messageUpdate(updateId: number, text: string, userId = 111) {
  return {
    update_id: updateId,
    message: {
      message_id: updateId,
      from: { id: userId, first_name: 'Owner' },
      chat: { id: 999, type: 'private' },
      text,
    },
  };
}

function callbackUpdate(updateId: number, data: string, userId: number) {
  return {
    update_id: updateId,
    callback_query: {
      id: `cb-${updateId}`,
      from: { id: userId, first_name: 'Admin' },
      message: {
        message_id: 500,
        chat: { id: 999, type: 'private' },
      },
      data,
    },
  };
}

describe('Telegram capture bot', () => {
  it('rejects users who are not on the allowlist', async () => {
    const { store } = await seedStore();
    const messenger = new RecordingMessenger();
    await handleTelegramUpdate(messageUpdate(1, 'hello', 999), {
      store,
      ai: fakeAI(),
      env: testEnv(),
      messenger,
    });

    expect(messenger.sent[0].text).toMatch(/not on the allowlist/i);
    expect(store.captures).toHaveLength(0);
  });

  it('captures an allowlisted message, extracts a draft and sends a preview with buttons', async () => {
    const { store } = await seedStore();
    const messenger = new RecordingMessenger();
    const ai = fakeAI();
    const update = messageUpdate(1, `${SOURCE_URL}\n${SAMPLE_TEXT}`);

    await handleTelegramUpdate(update, { store, ai, env: testEnv(), messenger });

    expect(store.captures).toHaveLength(1);
    expect(store.captures[0].telegram_user_id).toBe(111);
    expect(store.captures[0].raw_text).toBe(SAMPLE_TEXT);
    expect(store.opportunities).toHaveLength(1);
    expect(store.opportunities[0].status).toBe('pending_review');

    const preview = messenger.sent.find((entry) => entry.text.includes('Opportunity preview'));
    expect(preview).toBeTruthy();
    expect(preview?.options?.reply_markup?.inline_keyboard.flat().map((button) => button.text)).toEqual(
      expect.arrayContaining(['Approve & Publish', 'Save Draft', 'Reject', 'Open Admin Review']),
    );
    expect(preview?.text).toContain('Status: Not live yet — approve to publish');
    expect(preview?.text).not.toContain('Comment (professional)');
  });

  it('processes each update id exactly once', async () => {
    const { store } = await seedStore();
    const messenger = new RecordingMessenger();
    const update = messageUpdate(1, `${SOURCE_URL}\n${SAMPLE_TEXT}`);

    await handleTelegramUpdate(update, { store, ai: fakeAI(), env: testEnv(), messenger });
    const sentAfterFirst = messenger.sent.length;
    await handleTelegramUpdate(update, { store, ai: fakeAI(), env: testEnv(), messenger });

    expect(messenger.sent.length).toBe(sentAfterFirst);
    expect(store.captures).toHaveLength(1);
    expect(store.opportunities).toHaveLength(1);
  });

  it('preserves a URL-only capture, explains retrieval failure and leaves manual text optional', async () => {
    const { store } = await seedStore();
    const messenger = new RecordingMessenger();

    await handleTelegramUpdate(messageUpdate(1, SOURCE_URL), {
      store,
      ai: fakeAI(),
      env: testEnv(),
      messenger,
    });
    expect(store.captures[0].status).toBe('awaiting_text');
    expect(messenger.sent.some((entry) => /retrieval_not_authorised/i.test(entry.text))).toBe(true);
    expect(messenger.sent.some((entry) => /original url are preserved/i.test(entry.text))).toBe(true);
    expect(messenger.sent.some((entry) => /copied post text/i.test(entry.text))).toBe(false);
    expect(store.opportunities).toHaveLength(0);

    await handleTelegramUpdate(messageUpdate(2, SAMPLE_TEXT), {
      store,
      ai: fakeAI(),
      env: testEnv(),
      messenger,
    });
    expect(store.captures[0].status).toBe('needs_review');
    expect(store.opportunities).toHaveLength(1);
  });

  it('saves a valid lnkd.in post link once and reports that retrieval must be authorised', async () => {
    const { store } = await seedStore();
    const messenger = new RecordingMessenger();
    const shortUrl = 'https://lnkd.in/p/dtEKwVfK';
    await handleTelegramUpdate(messageUpdate(21, shortUrl), {
      store, ai: fakeAI(), env: testEnv(), messenger,
    });

    expect(store.captures).toHaveLength(1);
    expect(store.captures[0].source_url).toBe(shortUrl);
    expect(store.captures[0].status).toBe('awaiting_text');
    expect(messenger.sent.some((entry) => /retrieval_not_authorised/i.test(entry.text))).toBe(true);
    expect(messenger.sent.some((entry) => /copied post text/i.test(entry.text))).toBe(false);

    await handleTelegramUpdate(messageUpdate(22, shortUrl), {
      store, ai: fakeAI(), env: testEnv(), messenger,
    });
    expect(store.captures).toHaveLength(1);
  });

  it('preserves the exact short post URL when post text is submitted with it', async () => {
    const { store } = await seedStore();
    const messenger = new RecordingMessenger();
    const submittedUrl = 'https://lnkd.in/p/dtEKwVfK?utm_source=telegram';
    await handleTelegramUpdate(messageUpdate(24, `${submittedUrl}\n${SAMPLE_TEXT}`), {
      store, ai: fakeAI(), env: testEnv(), messenger,
    });
    expect(store.captures).toHaveLength(1);
    expect(store.captures[0].source_url).toBe(submittedUrl);
    expect(store.opportunities).toHaveLength(1);
  });

  it('uses the original short LinkedIn post when explicit apply text omits the embedded link', async () => {
    const { store } = await seedStore();
    const messenger = new RecordingMessenger();
    const ai = fakeAI({ application_method: 'none', application_url: null, recruitment_email: null, application_instructions: null });
    const shortUrl = 'https://lnkd.in/p/dtEKwVfK';
    await handleTelegramUpdate(messageUpdate(25, `${shortUrl}\nAcme is hiring a Product Consultant. Interested candidates should apply through the job link or share your updated profile.`), {
      store, ai, env: testEnv(), messenger,
    });
    expect(store.opportunities[0].application_method).toBe('external_url');
    expect(store.opportunities[0].application_url).toBe(shortUrl);
    expect(store.opportunities[0].application_instructions).toMatch(/original LinkedIn post/i);
  });

  it('accepts a LinkedIn job URL first, then uses it as the direct application route', async () => {
    const { store } = await seedStore();
    const messenger = new RecordingMessenger();
    const ai = fakeAI({ application_method: 'none', application_url: null, recruitment_email: null, application_instructions: null });
    const jobUrl = 'https://www.linkedin.com/jobs/view/4494511290/?trackingId=test';
    await handleTelegramUpdate(messageUpdate(26, jobUrl), { store, ai, env: testEnv(), messenger });
    expect(store.captures[0].status).toBe('awaiting_text');

    await handleTelegramUpdate(messageUpdate(27, SAMPLE_TEXT), { store, ai, env: testEnv(), messenger });
    expect(store.opportunities).toHaveLength(1);
    expect(store.opportunities[0].application_method).toBe('external_url');
    expect(store.opportunities[0].application_url).toBe(jobUrl);
    expect(store.opportunities[0].source_type).toBe('company_website');
  });

  it('repairs obvious labelled JD fields when the free model overlooks them', async () => {
    const { store } = await seedStore();
    const messenger = new RecordingMessenger();
    const ai = fakeAI({
      company_name: 'Draperu', location: null, city: null, work_mode: 'unspecified',
      employment_type: 'unspecified', salary_min: null, salary_max: null, currency: null,
      salary_period: 'unspecified', experience_min_years: null, experience_max_years: null,
      recruitment_email: null,
    });
    const jobUrl = 'https://www.linkedin.com/jobs/view/4494511290/?trackingId=test';
    const jd = `## About the job
**Founder's Office Associate DraperU India ·&#x20;**
**Hyderabad (Gachibowli) ·&#x20;** Full-time, on-site · 6 days a week
Experience: 2–4 years, with startup experience
CTC: ₹4.5–7 LPA
About DraperU India
We run founder programs and a startup community in Hyderabad.
How to Apply
Send your resume to headofpeople@india.draperu.com.`;

    await handleTelegramUpdate(messageUpdate(28, `${jobUrl}\n${jd}`), { store, ai, env: testEnv(), messenger });
    const opportunity = store.opportunities[0];
    expect(opportunity.company_id).toBeTruthy();
    expect((await store.getCompanyById(opportunity.company_id!))?.name).toBe('DraperU India');
    expect(opportunity.location_text).toBe('Hyderabad (Gachibowli)');
    expect(opportunity.city).toBe('Hyderabad');
    expect(opportunity.work_mode).toBe('onsite');
    expect(opportunity.employment_type).toBe('full_time');
    expect(opportunity.experience_min_years).toBe(2);
    expect(opportunity.experience_max_years).toBe(4);
    expect(opportunity.salary_min).toBe(450000);
    expect(opportunity.salary_max).toBe(700000);
    expect(opportunity.currency).toBe('INR');
    expect(opportunity.salary_period).toBe('annual');
    expect(opportunity.recruitment_email).toBe('headofpeople@india.draperu.com');
    expect(opportunity.application_url).toBe(jobUrl);
  });

  it('rejects lnkd.in links outside the post-share path without creating captures', async () => {
    const { store } = await seedStore();
    const messenger = new RecordingMessenger();
    await handleTelegramUpdate(messageUpdate(23, 'https://lnkd.in/not-a-post'), {
      store, ai: fakeAI(), env: testEnv(), messenger,
    });
    expect(store.captures).toHaveLength(0);
    expect(messenger.sent.some((entry) => /Only links to specific LinkedIn posts/i.test(entry.text))).toBe(true);
  });

  it('blocks a callback from a different admin and never publishes', async () => {
    const { store } = await seedStore();
    const messenger = new RecordingMessenger();
    await handleTelegramUpdate(messageUpdate(1, `${SOURCE_URL}\n${SAMPLE_TEXT}`), {
      store,
      ai: fakeAI(),
      env: testEnv(),
      messenger,
    });
    const opportunity = store.opportunities[0];

    await handleTelegramUpdate(callbackUpdate(2, `pub:${opportunity.id}`, 222), {
      store,
      ai: fakeAI(),
      env: testEnv(),
      messenger,
    });

    expect(store.opportunities[0].status).toBe('pending_review');
    expect(messenger.answers.some((answer) => /belongs to another admin/i.test(answer.text ?? ''))).toBe(true);
    expect(messenger.edits).toHaveLength(0);
  });

  it('publishes through the shared service when the owner approves', async () => {
    const { store } = await seedStore();
    const messenger = new RecordingMessenger();
    await handleTelegramUpdate(messageUpdate(1, `${SOURCE_URL}\n${SAMPLE_TEXT}`), {
      store,
      ai: fakeAI(),
      env: testEnv(),
      messenger,
    });
    const opportunity = store.opportunities[0];

    await handleTelegramUpdate(callbackUpdate(2, `pub:${opportunity.id}`, 111), {
      store,
      ai: fakeAI(),
      env: testEnv(),
      messenger,
    });

    const published = await store.getOpportunityById(opportunity.id);
    expect(published?.status).toBe('published');
    expect(published?.published_at).toBeTruthy();
    expect(messenger.edits[0].text).toMatch(/Published/);
    expect(messenger.edits[0].text).toContain(`${SITE_URL}/opportunities/${opportunity.job_code ?? opportunity.slug}`);
  });

  it('rejects a callback for an unknown opportunity without changing anything', async () => {
    const { store } = await seedStore();
    const messenger = new RecordingMessenger();
    await handleTelegramUpdate(callbackUpdate(1, 'pub:00000000-0000-4000-8000-000000000000', 111), {
      store,
      ai: fakeAI(),
      env: testEnv(),
      messenger,
    });
    expect(store.opportunities).toHaveLength(0);
    expect(messenger.edits[0].text).toMatch(/no longer exists/i);
  });

  it('reports extraction failures with a preserved admin review link', async () => {
    const { store } = await seedStore();
    const messenger = new RecordingMessenger();
    const failing = {
      name: 'failing',
      async extract(): Promise<unknown> {
        throw new Error('Model returned malformed JSON.');
      },
    };

    await handleTelegramUpdate(messageUpdate(1, `${SOURCE_URL}\n${SAMPLE_TEXT}`), {
      store,
      ai: failing,
      env: testEnv(),
      messenger,
    });

    expect(store.captures[0].status).toBe('extraction_failed');
    expect(store.captures[0].raw_text).toBe(SAMPLE_TEXT);
    expect(messenger.sent.some((entry) => entry.text.includes('/admin/captures/'))).toBe(true);
  });
});
