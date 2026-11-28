-- Thirty live, parser-compatible ATS boards with current India openings.
-- Verified against the public Greenhouse, Lever and Ashby APIs on 2026-11-28.
with roster(company_name, board_identifier, provider, career_url) as (
  values
    ('Okta', 'okta', 'greenhouse', 'https://boards.greenhouse.io/okta'),
    ('Zscaler', 'zscaler', 'greenhouse', 'https://boards.greenhouse.io/zscaler'),
    ('Meesho', 'meesho', 'lever', 'https://jobs.lever.co/meesho'),
    ('Databricks', 'databricks', 'greenhouse', 'https://boards.greenhouse.io/databricks'),
    ('Weekday', 'weekdayworks', 'lever', 'https://jobs.lever.co/weekdayworks'),
    ('Rubrik', 'rubrik', 'greenhouse', 'https://boards.greenhouse.io/rubrik'),
    ('Stripe', 'stripe', 'greenhouse', 'https://boards.greenhouse.io/stripe'),
    ('Hevo Data', 'hevodata', 'lever', 'https://jobs.lever.co/hevodata'),
    ('Sarvam AI', 'sarvam', 'ashby', 'https://jobs.ashbyhq.com/sarvam'),
    ('InMobi', 'inmobi', 'greenhouse', 'https://boards.greenhouse.io/inmobi'),
    ('Zeta', 'zeta', 'lever', 'https://jobs.lever.co/zeta'),
    ('GitLab', 'gitlab', 'greenhouse', 'https://boards.greenhouse.io/gitlab'),
    ('Sprinto', 'Sprinto', 'lever', 'https://jobs.lever.co/Sprinto'),
    ('Fivetran', 'fivetran', 'greenhouse', 'https://boards.greenhouse.io/fivetran'),
    ('Netradyne', 'netradyne', 'greenhouse', 'https://boards.greenhouse.io/netradyne'),
    ('Toast', 'toast', 'greenhouse', 'https://boards.greenhouse.io/toast'),
    ('Netskope', 'netskope', 'greenhouse', 'https://boards.greenhouse.io/netskope'),
    ('Acceldata', 'acceldata', 'lever', 'https://jobs.lever.co/acceldata'),
    ('Elastic', 'elastic', 'greenhouse', 'https://boards.greenhouse.io/elastic'),
    ('JumpCloud', 'jumpcloud', 'lever', 'https://jobs.lever.co/jumpcloud'),
    ('MindTickle', 'mindtickle', 'lever', 'https://jobs.lever.co/mindtickle'),
    ('Twilio', 'twilio', 'greenhouse', 'https://boards.greenhouse.io/twilio'),
    ('Coinbase', 'coinbase', 'greenhouse', 'https://boards.greenhouse.io/coinbase'),
    ('Druva', 'druva', 'greenhouse', 'https://boards.greenhouse.io/druva'),
    ('Bolna', 'bolna', 'ashby', 'https://jobs.ashbyhq.com/bolna'),
    ('Groww', 'groww', 'greenhouse', 'https://boards.greenhouse.io/groww'),
    ('Cloudflare', 'cloudflare', 'greenhouse', 'https://boards.greenhouse.io/cloudflare'),
    ('Datadog', 'datadog', 'greenhouse', 'https://boards.greenhouse.io/datadog'),
    ('Gushwork', 'gushwork', 'lever', 'https://jobs.lever.co/gushwork'),
    ('SpotDraft', 'spotdraft', 'ashby', 'https://jobs.ashbyhq.com/spotdraft')
)
insert into companies (name, slug, careers_url, verified)
select company_name,
       lower(regexp_replace(board_identifier, '[^a-zA-Z0-9]+', '-', 'g')),
       career_url,
       true
from roster
on conflict (lower(name)) do update
set careers_url = excluded.careers_url,
    verified = true,
    updated_at = now();

with roster(company_name, board_identifier, provider, career_url) as (
  values
    ('Okta', 'okta', 'greenhouse', 'https://boards.greenhouse.io/okta'),
    ('Zscaler', 'zscaler', 'greenhouse', 'https://boards.greenhouse.io/zscaler'),
    ('Meesho', 'meesho', 'lever', 'https://jobs.lever.co/meesho'),
    ('Databricks', 'databricks', 'greenhouse', 'https://boards.greenhouse.io/databricks'),
    ('Weekday', 'weekdayworks', 'lever', 'https://jobs.lever.co/weekdayworks'),
    ('Rubrik', 'rubrik', 'greenhouse', 'https://boards.greenhouse.io/rubrik'),
    ('Stripe', 'stripe', 'greenhouse', 'https://boards.greenhouse.io/stripe'),
    ('Hevo Data', 'hevodata', 'lever', 'https://jobs.lever.co/hevodata'),
    ('Sarvam AI', 'sarvam', 'ashby', 'https://jobs.ashbyhq.com/sarvam'),
    ('InMobi', 'inmobi', 'greenhouse', 'https://boards.greenhouse.io/inmobi'),
    ('Zeta', 'zeta', 'lever', 'https://jobs.lever.co/zeta'),
    ('GitLab', 'gitlab', 'greenhouse', 'https://boards.greenhouse.io/gitlab'),
    ('Sprinto', 'Sprinto', 'lever', 'https://jobs.lever.co/Sprinto'),
    ('Fivetran', 'fivetran', 'greenhouse', 'https://boards.greenhouse.io/fivetran'),
    ('Netradyne', 'netradyne', 'greenhouse', 'https://boards.greenhouse.io/netradyne'),
    ('Toast', 'toast', 'greenhouse', 'https://boards.greenhouse.io/toast'),
    ('Netskope', 'netskope', 'greenhouse', 'https://boards.greenhouse.io/netskope'),
    ('Acceldata', 'acceldata', 'lever', 'https://jobs.lever.co/acceldata'),
    ('Elastic', 'elastic', 'greenhouse', 'https://boards.greenhouse.io/elastic'),
    ('JumpCloud', 'jumpcloud', 'lever', 'https://jobs.lever.co/jumpcloud'),
    ('MindTickle', 'mindtickle', 'lever', 'https://jobs.lever.co/mindtickle'),
    ('Twilio', 'twilio', 'greenhouse', 'https://boards.greenhouse.io/twilio'),
    ('Coinbase', 'coinbase', 'greenhouse', 'https://boards.greenhouse.io/coinbase'),
    ('Druva', 'druva', 'greenhouse', 'https://boards.greenhouse.io/druva'),
    ('Bolna', 'bolna', 'ashby', 'https://jobs.ashbyhq.com/bolna'),
    ('Groww', 'groww', 'greenhouse', 'https://boards.greenhouse.io/groww'),
    ('Cloudflare', 'cloudflare', 'greenhouse', 'https://boards.greenhouse.io/cloudflare'),
    ('Datadog', 'datadog', 'greenhouse', 'https://boards.greenhouse.io/datadog'),
    ('Gushwork', 'gushwork', 'lever', 'https://jobs.lever.co/gushwork'),
    ('SpotDraft', 'spotdraft', 'ashby', 'https://jobs.ashbyhq.com/spotdraft')
)
insert into company_sources (
  company_id, provider, board_identifier, source_url,
  is_active, activation_batch, activated_at, sync_status
)
select c.id, r.provider::ats_provider, r.board_identifier, r.career_url,
       true, null, now(), 'idle'::sync_status
from roster r
join companies c on lower(c.name) = lower(r.company_name)
on conflict (provider, board_identifier) do update
set company_id = excluded.company_id,
    source_url = excluded.source_url,
    is_active = true,
    activation_batch = null,
    activated_at = now(),
    sync_status = 'idle',
    error_message = null,
    updated_at = now();
