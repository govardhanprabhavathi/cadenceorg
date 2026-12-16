export interface LegalDoc {
  slug: string
  title: string
  short: string
  source: string
}

export const LEGAL_DATE = '15 December 2026'

export const LEGAL_DOCS: LegalDoc[] = [
  {
    slug: 'terms',
    title: 'Terms of Service',
    short: 'Terms',
    source: `These terms form a binding agreement between you and **Cadence Studio** («cadence», «we», «us»). We operate the Cadence web platform at cadence.io, the studio editor at app.cadence.io, our API, and our Model Context Protocol (MCP) integration (together, the «Service»).

By opening the studio or creating an account, you agree to these Terms alongside the incorporated policies below:

- the [Scene License](https://cadence.io/legal/license), covering how you may use spatial rigs, shaders, and exported renders;
- the [Acceptable Use Policy](https://cadence.io/legal/acceptable-use), describing permitted content and conduct;
- the [Refund Policy](https://cadence.io/legal/refunds);
- the [Privacy Policy](https://cadence.io/legal/privacy) and [Cookie Policy](https://cadence.io/legal/cookies), detailing how project and account data are processed.

If you do not agree to these terms, discontinue use of the Service. Questions can be directed to **hello@cadence.io**.

## 1. The Service

Cadence is a real-time browser studio for choreographed 3D loops and visual reels. You pick a spatial formation from our catalogue, load your own imagery, video clips, typography, and audio, customize stage appearance, and export finished media.

Use of the Service grants you a limited, non-exclusive, non-transferable, revocable right to access Cadence online in accordance with your selected plan. It does not transfer ownership of our runtime engine, shaders, formations, or interface design.

## 2. Plans

<!-- cols 185 137 137 137 -->
|   | Sandbox | Starter | Studio Pro |
|---|---|---|---|
| Account | none | free | paid |
| Scene storage | this browser only | your account | your account |
| Cloud media storage | local browser | 1 GB | 50 GB |
| Exports | up to 720p, MP4 | up to 720p, MP4 | up to 4K, MP4 and WebM |
| Monthly renders | 10 | 10 | unlimited |
| AI agent bridge (MCP) | no | no | yes |
| Price | free | free | $15 a month or $120 a year |

- A render counts upon completion of one exported file. Failed or cancelled jobs do not reduce your quota. Monthly limits reset at 00:00 UTC on the first day of each calendar month.
- **Fair use.** Reasonable technical safeguards apply to automated rendering, API requests, and MCP throughput so the studio remains responsive for every user. Any plan limit relevant to your session appears in the editor.
- Downgrading never deletes existing uploads, though adding new files requires returning below the tier's storage cap.

## 3. Accounts and Security

- Sign-in uses one-time verification codes or supported OAuth providers.
- You must be at least 16 years old to register, and of legal age in your jurisdiction to purchase Studio Pro.
- Accounts are single-user credentials and may not be resold, shared across teams without seat authorization, or duplicated to bypass Starter quotas.
- Notify **hello@cadence.io** promptly if you suspect unauthorized access to your workspace.

## 4. Billing and Renewals

**Payments for Studio Pro are processed through our designated Merchant of Record, which handles tax calculation, invoicing, renewals, and chargebacks.**

- Listed rates are in US dollars before regional sales tax or VAT.
- Subscriptions renew automatically per billing cycle until cancelled in **Settings → Plan & billing** or via the billing portal.
- Cancelling stops future charges while keeping Studio Pro active through the end of the already paid cycle, after which your workspace reverts to Starter without deleting saved scenes.
- Price updates apply only at your next renewal following at least 30 days' advance notice.

## 5. Refunds

New Studio Pro subscriptions and monthly-to-yearly upgrades qualify for a full refund within 14 days of initial payment under our [Refund Policy](https://cadence.io/legal/refunds). Duplicate or erroneous charges are refunded promptly in full.

## 6. Intellectual Property

All software architecture, WebGL/canvas renderers, spatial presets, camera curves, shader pipelines, sample assets, typography pairings, and branding («Cadence Materials») belong exclusively to Cadence Studio or its licensors. Except as explicitly permitted in the [Scene License](https://cadence.io/legal/license), you may not copy, extract, reverse-engineer, scrape, train competing generative models on, or resell Cadence Materials.

## 7. Your Content

- You retain complete ownership of every image, video, audio track, custom typeface, and text string («Your Content») you load into Cadence.
- You grant us a limited, non-exclusive license strictly to process, preview, store, and render Your Content on your behalf and for MCP integrations you authorize. This license ends when you remove the content or delete your account.
- You confirm that you hold necessary rights and consents for all assets you upload and that your scenes comply with our [Acceptable Use Policy](https://cadence.io/legal/acceptable-use).

## 8. Connected AI Agents (MCP)

Studio Pro supports external AI assistants connected via the Model Context Protocol. Actions triggered by an authorized agent operate within the permissions you approve and carry the same responsibility as direct manual edits. You can audit or revoke any connected client under **Settings → Connected apps** at any time.

## 9. Feedback

Suggestions, bug reports, or workflow ideas shared with us may be used to improve Cadence without restriction or compensation.

## 10. Termination

You may close and purge your account anytime inside **Settings → Account**. We may suspend or close accounts that violate these Terms, the Scene License, or the Acceptable Use Policy, or when required by law.

## 11. Availability and Liability

Cadence is provided on an «as is» and «as available» basis. To the fullest extent permitted by applicable law, Cadence Studio is not liable for indirect, incidental, or consequential damages, and aggregate liability is capped at fees paid in the prior 12 months (or $50 for unpaid plans), except where local consumer law forbids such limits.

## 12. Updates and Contact

Material revisions to these Terms will be announced via email or in-app notice at least 14 days prior to taking effect. Contact: **Cadence Studio**, **hello@cadence.io**.
`,
  },
  {
    slug: 'privacy',
    title: 'Privacy Policy',
    short: 'Privacy',
    source: `This policy explains what information Cadence handles across **cadence.io** and **app.cadence.io**, why we process it, and the controls available to you. Data controller: **Cadence Studio** (**hello@cadence.io**).

## On cadence.io

The public showcase loads strictly essential resources by default. Optional analytics run only if you grant explicit consent via the cookie banner; otherwise no analytics script executes and no tracking identifiers are placed.

## In Sandbox mode (no account)

When using **app.cadence.io** without signing in, your projects, uploaded textures, and render counters remain locally inside your browser (IndexedDB and local storage) and are not transmitted to Cadence servers.

## With an account

<!-- cols 378 252 -->
| Category | Purpose |
|---|---|
| **Account profile**: email address, display name, and optional avatar | Authenticate sessions and deliver sign-in codes |
| **Security & sessions**: active device summaries, timestamps, and hashed login tokens | Protect your account and let you manage sessions |
| **Workspace media**: scenes, covers, custom rigs, and uploaded images, clips, audio, and fonts | Render previews, sync across devices, and export loops |
| **Quota metrics**: storage footprint and monthly finished render count | Enforce plan limits accurately |
| **Billing records**: customer ID, plan tier, renewal status, and invoice email | Manage subscriptions without storing full card numbers |
| **MCP audit trail**: connected client name, scopes, hashed tokens, and recent undo snapshots | Allow authorized AI agents to edit scenes safely |
| **Operational logs**: HTTP requests, errors, and IP addresses | Prevent abuse and preserve uptime |

We never sell personal data, run third-party advertising trackers, or build ad-targeting profiles.

## Legal Bases

- **Contract performance**: operating your workspace, cloud sync, exports, billing, and authorized MCP integrations.
- **Legitimate interests**: defending against abuse, rate-limit evasion, and service outages.
- **Consent**: optional website usage measurement on cadence.io, revocable anytime under **Cookie settings**.

## Sub-processors

Cloud infrastructure, object storage, transactional email delivery, payment processing (Merchant of Record), and optional sign-in / font services process data solely under contractual data-protection safeguards. Cadence itself does not transmit your private media to third-party AI training pipelines.

## Retention and Your Rights

- Scenes and uploads remain until deleted by you or upon account closure.
- Exported bundles and transient MCP render previews expire automatically after 7 days.
- You may export a full archive, update profile fields, or permanently delete your account inside **Settings**, or contact **hello@cadence.io** for access, correction, portability, or deletion requests.
`,
  },
  {
    slug: 'cookies',
    title: 'Cookie Policy',
    short: 'Cookies',
    source: `Cadence uses strictly necessary cookies and local browser storage to operate sessions reliably, plus optional analytics only when you opt in on **cadence.io**. Change your choice anytime under **Cookie settings** in the footer.

This document supplements our [Privacy Policy](https://cadence.io/legal/privacy).

## cadence.io

<!-- cols 149 83 221 143 -->
| Name | Provider | Purpose | Duration |
|---|---|---|---|
| cadence_consent | Cadence | Remembers your analytics cookie choice and consent date. Strictly necessary | 6 months |
| _ga, _ga_* | Google | Only set if you click Accept: anonymized visit and page-view counts | 6 months |

Rejecting or revoking consent prevents analytics scripts from loading and clears associated measurement cookies.

## app.cadence.io

### Essential Cookies

<!-- cols 149 83 221 143 -->
| Name | Provider | Purpose | Duration |
|---|---|---|---|
| cadence_session | Cadence | Stores an opaque hashed session token so you stay signed in | 60 days |
| cadence_oauth | Cadence | Protects OAuth sign-in callbacks in the initiating browser | 10 minutes |

### Local Browser Storage

Used locally for theme preference, active canvas panels, recent color swatches, export settings, and—while in Sandbox mode—your offline scenes and media. Clearing browser site data removes local storage immediately.

## Questions

Write to **hello@cadence.io**.
`,
  },
  {
    slug: 'refunds',
    title: 'Refund Policy',
    short: 'Refunds',
    source: `Payments for **Studio Pro** are handled by our Merchant of Record, which issues tax invoices and processes all refunds back to the original payment method.

## 14-Day First-Payment Guarantee

If Studio Pro does not fit your workflow, request a refund within **14 days of your initial subscription charge** or your first upgrade from monthly to yearly billing for a full refund, no questions asked.

You can test the full motion studio free in **Sandbox** or **Starter** before upgrading.

## Renewals and Cancellation

Recurring monthly or annual renewals are non-refundable unless required by local consumer protection law. Cancel anytime via **Settings → Plan & billing** to stop future charges while retaining Studio Pro access through the paid period.

## Duplicate or Erroneous Charges

Accidental double charges or unintended purchases are refunded promptly in full.

## How to Request a Refund

Email **hello@cadence.io** from your workspace email address with your order receipt ID, or use your billing portal invoice link. Please reach out to us prior to initiating a bank chargeback so we can resolve it quickly.

Refund eligibility may be declined in cases of clear abuse or violation of our [Scene License](https://cadence.io/legal/license) or [Acceptable Use Policy](https://cadence.io/legal/acceptable-use).
`,
  },
  {
    slug: 'license',
    title: 'Scene License',
    short: 'Scene license',
    source: `This Scene License accompanies the Cadence [Terms of Service](https://cadence.io/legal/terms) and defines what you may do with Cadence presets, rigs, and exported videos.

## Definitions

- **Rigs & Presets**: all spatial formations, camera trajectories, post-processing shaders, transitions, sample posters, and stage configurations provided by Cadence.
- **Your Content**: images, clips, fonts, sounds, and copy supplied by you.
- **Rendered Output**: an exported MP4, WebM, or frame sequence created from Cadence.

## Permitted Uses

For every Rendered Output exported legitimately under your plan, Cadence grants a worldwide, non-exclusive, perpetual license to incorporate Cadence Rigs & Presets inside that finished video. You may:

- publish renders across websites, social channels, pitch decks, product launches, and exhibitions;
- deliver custom client work and commercial campaigns;
- edit, cut, grade, or composite exported clips into larger films.

## Restrictions

Rigs & Presets are licensed, not sold. You may not:

1. **Redistribute outputs as stock assets or templates.** Do not package blank, minimally customized, or generic loops as stock footage, overlays, or competing template packs on asset marketplaces.
2. **Share or resell project source files.** Scene configurations remain for use inside your workspace.
3. **Clone or extract Rigs & Presets.** Do not scrape, reconstruct, or port Cadence formations, shader graphs, or parameter catalogs into competing products or datasets.
4. **Train generative models.** Do not feed Cadence Rigs & Presets or unedited renders into datasets used to train motion or design generation models.

Sample photography included in starter scenes is strictly for previewing layouts; replace sample media with Your Content before publishing commercially.

Questions or custom studio team licensing: **hello@cadence.io**.
`,
  },
  {
    slug: 'acceptable-use',
    title: 'Acceptable Use Policy',
    short: 'Acceptable use',
    source: `This policy forms part of the Cadence [Terms of Service](https://cadence.io/legal/terms) and governs everyone using Cadence and connected MCP clients.

## Prohibited Content

You may not upload, render, or distribute:

- unlawful material or content violating export or local regulations;
- sexual exploitation of minors (zero tolerance; reported immediately to authorities);
- non-consensual intimate imagery or deceptive likenesses/impersonation;
- hate speech, harassment, or incitement to violence;
- assets infringing third-party copyrights, trademarks, publicity rights, or font licenses;
- fraudulent phishing visuals or malicious payloads.

## Prohibited Platform Conduct

- Bypassing render quotas, plan limits, storage caps, or rate protections through automation or multi-accounting;
- Scraping templates, reverse-engineering shaders, or probing infrastructure without prior written consent;
- Reselling raw editor capabilities via white-label wrappers without an enterprise agreement;
- Sending unsolicited bulk communications through platform services.

## Vulnerability Disclosure & IP Notices

Report security vulnerabilities or copyright claims directly to **hello@cadence.io** with relevant URLs and ownership details. We investigate every report promptly and take proportionate action.
`,
  },
]

export function getLegalDoc(slug: string): LegalDoc | undefined {
  return LEGAL_DOCS.find((doc) => doc.slug === slug)
}
