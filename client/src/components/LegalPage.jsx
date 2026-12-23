import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api';
import { useAuth } from '../context/AuthContext';

const UPDATED = 'December 2026';
const CONTACT = 'hello@drinkedinn.com';
// Designated child-safety contact. Google Play requires a published point of
// contact for CSAE matters, distinct from general support, and the same address
// must be given in the Play Console child-safety declaration.
const CHILD_SAFETY_CONTACT = 'childsafety@drinkedinn.com';
const PRIVACY_CONTACT = 'privacy@drinkedinn.com';

const S = {
  page: { minHeight: '100vh', background: '#FBF8F2', color: '#1E1913', fontFamily: "'Inter', -apple-system, sans-serif" },
  bar: { borderBottom: '1px solid #E4DACA', background: '#fff', position: 'sticky', top: 0, zIndex: 10 },
  barIn: { maxWidth: 760, margin: '0 auto', padding: '14px 22px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '8px 18px' },
  brand: { display: 'flex', alignItems: 'center', gap: 3, fontWeight: 800, fontSize: 19, letterSpacing: -0.4, cursor: 'pointer', background: 'none', border: 'none', color: '#1E1913', padding: 0 },
  chip: { background: 'linear-gradient(135deg,#2D6FC9,#4C8DE0)', color: '#fff', padding: '2px 8px', borderRadius: 6, fontWeight: 900 },
  nav: { display: 'flex', flexWrap: 'wrap', gap: '6px 18px' },
  navLink: { fontSize: 13.5, color: '#5D5343', textDecoration: 'none', fontWeight: 500 },
  navActive: { color: '#C8831F', fontWeight: 700 },
  wrap: { maxWidth: 760, margin: '0 auto', padding: '44px 22px 90px' },
  eyebrow: { fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 11.5, letterSpacing: '0.15em', textTransform: 'uppercase', color: '#C8831F', margin: 0 },
  h1: { fontSize: 34, fontWeight: 800, letterSpacing: -0.7, margin: '12px 0 8px', lineHeight: 1.1 },
  updated: { color: '#8C8271', fontSize: 13.5, margin: '0 0 32px' },
  h2: { fontSize: 19, fontWeight: 700, letterSpacing: -0.2, margin: '34px 0 10px' },
  p: { fontSize: 15.5, lineHeight: 1.72, color: '#3D362B', margin: '0 0 14px' },
  ul: { margin: '0 0 14px', paddingLeft: 22 },
  li: { fontSize: 15.5, lineHeight: 1.72, color: '#3D362B', marginBottom: 7 },
  a: { color: '#A96A14', textDecorationThickness: 1, textUnderlineOffset: 3 },
  callout: { background: '#FDF6EA', border: '1px solid #F2CE8E', borderRadius: 12, padding: '16px 18px', margin: '0 0 26px' },
  calloutT: { fontWeight: 700, fontSize: 15, margin: '0 0 5px' },
  calloutP: { fontSize: 14.5, lineHeight: 1.65, color: '#5D5343', margin: 0 },
  foot: { borderTop: '1px solid #E4DACA', marginTop: 48, paddingTop: 20, fontSize: 13, color: '#8C8271' },
  ol: { margin: '0 0 14px', paddingLeft: 22 },
  card: { background: '#fff', border: '1px solid #E4DACA', borderRadius: 12, padding: '20px 20px 18px', margin: '0 0 14px' },
  label: { display: 'block', fontSize: 13.5, fontWeight: 600, color: '#3D362B', margin: '0 0 6px' },
  input: { width: '100%', boxSizing: 'border-box', padding: '12px 14px', border: '1.5px solid #E4DACA', borderRadius: 10, fontSize: 15, background: '#fff', color: '#1E1913', margin: '0 0 14px', fontFamily: 'inherit', outline: 'none' },
  check: { display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 14.5, lineHeight: 1.55, color: '#3D362B', margin: '0 0 16px', cursor: 'pointer' },
  danger: { width: '100%', padding: '13px 18px', background: '#B42318', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 15, cursor: 'pointer', fontFamily: 'inherit' },
  dangerBusy: { background: '#D9CFC0', color: '#6B6153', cursor: 'not-allowed' },
  error: { background: '#FEF3F2', border: '1px solid #FECDCA', color: '#B42318', borderRadius: 10, padding: '10px 12px', fontSize: 14, lineHeight: 1.5, margin: '0 0 14px' },
  muted: { fontSize: 13.5, color: '#8C8271', margin: '0 0 14px', lineHeight: 1.6 },
  linkBtn: { background: 'none', border: 'none', padding: 0, color: '#A96A14', textDecoration: 'underline', textUnderlineOffset: 3, cursor: 'pointer', font: 'inherit' },
};

function Shell({ kind, eyebrow, title, children }) {
  const navigate = useNavigate();

  useEffect(() => {
    window.scrollTo(0, 0);
    const previous = document.title;
    document.title = `${title} · DrinkedInn`;
    return () => { document.title = previous; };
  }, [kind, title]);

  const links = [
    { to: '/privacy', label: 'Privacy' },
    { to: '/terms', label: 'Terms' },
    { to: '/guidelines', label: 'Guidelines' },
    { to: '/child-safety', label: 'Child Safety' },
  ];

  return (
    <div style={S.page}>
      <div style={S.bar}>
        <div style={S.barIn}>
          <button style={S.brand} onClick={() => navigate('/')}>
            Drinked<span style={S.chip}>Inn</span>
          </button>
          <nav style={S.nav}>
            {links.map((l) => (
              <a
                key={l.to}
                href={l.to}
                style={{ ...S.navLink, ...(l.to === `/${kind}` ? S.navActive : {}) }}
              >
                {l.label}
              </a>
            ))}
          </nav>
        </div>
      </div>

      <main style={S.wrap}>
        <p style={S.eyebrow}>{eyebrow}</p>
        <h1 style={S.h1}>{title}</h1>
        <p style={S.updated}>Last updated {UPDATED}</p>
        {children}
        <div style={S.foot}>
          DrinkedInn · 18+ only · Questions? <a href={`mailto:${CONTACT}`} style={S.a}>{CONTACT}</a>
          {' · '}<a href="/delete-account" style={S.a}>Delete your account</a>
        </div>
      </main>
    </div>
  );
}

export function PrivacyPolicy() {
  return (
    <Shell kind="privacy" eyebrow="Legal" title="Privacy Policy">
      <div style={S.callout}>
        <p style={S.calloutT}>The short version</p>
        <p style={S.calloutP}>
          We collect what we need to run a social network and nothing more. We don't sell your data,
          we don't run third-party advertising trackers, and you can delete your account and all of
          its content at any time, in the app or on our{' '}
          <a href="/delete-account" style={S.a}>delete your account</a> page.
        </p>
      </div>

      <h2 style={S.h2}>Who we are</h2>
      <p style={S.p}>
        DrinkedInn ("we", "us") operates the DrinkedInn website and mobile applications. This policy
        explains what personal data we collect, why, and what rights you have over it. Contact us at{' '}
        <a href={`mailto:${PRIVACY_CONTACT}`} style={S.a}>{PRIVACY_CONTACT}</a>.
      </p>

      <h2 style={S.h2}>What we collect</h2>
      <ul style={S.ul}>
        <li style={S.li}><strong>Account details</strong> — your name, email address, and date of birth. Date of birth is used once to confirm you meet the minimum age for your country and is not shown publicly.</li>
        <li style={S.li}><strong>Profile content</strong> — your headline, bio, profile photo, interests, and any other preferences you add to your profile.</li>
        <li style={S.li}><strong>Content you create</strong> — posts, photos, comments, ratings, collections, and messages.</li>
        <li style={S.li}><strong>Social graph</strong> — who you connect with, and which posts you cheer or comment on.</li>
        <li style={S.li}><strong>Technical data</strong> — IP address (used for rate limiting and abuse prevention, and to work out which country you are in when you sign up; we keep that country on your account to apply its minimum age), device type, and your timezone offset so notifications respect your quiet hours.</li>
        <li style={S.li}><strong>Push tokens</strong> — only if you turn on push notifications.</li>
        <li style={S.li}><strong>Places you tag and visit</strong> — the venues you add or mark as visited, their coordinates, and the country of each visit. This is what builds your Places and Trips.</li>
        <li style={S.li}><strong>Approximate location, only while you're using Nearby</strong> — if you open the Nearby tab in Places and allow it, we ask your device for a rough position (about 100 metres, not a precise fix) and use it in that request to find venues around you. We do not write it to your account, your posts or our analytics, and it is never shared. The one exception is when you add a place and choose <em>Use my current location</em>: that rough position (about 1 km) is saved as the place's location, which everyone can see, as part of the place you created. Decline, and every other part of Places still works.</li>
        <li style={S.li}><strong>An app install identifier</strong> — a random id for your installation, plus a session id, so we can count how many people used a feature rather than how many times it was opened. It is not an advertising identifier and is not shared.</li>
        <li style={S.li}><strong>Crash and error diagnostics</strong> — when something breaks: the error message and stack trace, the screen it happened on, your app version and platform, and which account hit it, so we know how many people are affected.</li>
      </ul>

      <h2 style={S.h2}>How we measure the product</h2>
      <p style={S.p}>
        We record which features are used so we can tell what's working — events like
        "opened the app", "shared a moment", "completed sign-up", along with your country and
        platform. This is <strong>first-party only</strong>: we run it ourselves, there is no
        third-party analytics SDK in DrinkedInn, and none of it is shared with anyone.
      </p>
      <p style={S.p}>
        These records deliberately exclude the content of what you write. Post text, comments,
        messages, search terms and your IP address are never stored in our analytics. Each event
        may only carry a short, fixed set of values — for example whether a post had a photo,
        not what the post said.
      </p>

      <h2 style={S.h2}>What we don't collect</h2>
      <p style={S.p}>
        We do not collect your contacts, health data, or advertising identifiers. We ask for location
        only while you are using Nearby or adding a place, and only at approximate accuracy — never a
        precise fix and never in the background. It is not stored, except as the location of a place
        you choose to add with <em>Use my current location</em>.
        We never see your password — it is hashed with bcrypt before storage and cannot be reversed.
      </p>

      <h2 style={S.h2}>How we use it</h2>
      <ul style={S.ul}>
        <li style={S.li}>To operate your account and show you a relevant feed.</li>
        <li style={S.li}>To send notifications you've opted into — capped daily and never between 10pm and 8am your local time.</li>
        <li style={S.li}>To verify your email and keep the platform free of bots.</li>
        <li style={S.li}>To detect abuse, spam, and attempts to break into accounts.</li>
        <li style={S.li}>To meet legal obligations, including age verification.</li>
      </ul>

      <h2 style={S.h2}>Who we share it with</h2>
      <p style={S.p}>
        We do not sell your personal data. We share it only with the service providers needed to run
        the platform: our database host, our application hosting and CDN provider, and our
        transactional email provider. Each processes data on our instructions only. We may also
        disclose data where required by law.
      </p>
      <p style={S.p}>
        <strong>Push notifications.</strong> If you turn them on, your device's push token and the
        notification text (another member's display name and a short fixed message, never your posts
        or messages) go through Expo's push service to Apple or Google, who deliver it.
      </p>
      <p style={S.p}>
        <strong>Default profile pictures.</strong> Until you add a photo, your picture is your initials,
        drawn by DiceBear: your display name is part of the image address, so DiceBear receives it (and
        your device's IP address) when the picture loads.
      </p>
      <p style={S.p}>
        <strong>The Innkeeper (AI places guide).</strong> Only if you use it, and only after you
        allow it: to answer, the Innkeeper sends Anthropic, our AI provider, your name and headline,
        the places you've rated (with your notes), visited and saved, and your messages in that
        conversation. Anthropic processes this on our behalf to generate the reply. If you never
        open the Innkeeper, none of this is sent.
      </p>

      <h2 style={S.h2}>How long we keep it</h2>
      <p style={S.p}>
        We keep your data while your account is active. When you delete your account, your profile,
        posts, comments, photos (including the photo files themselves), messages, and connections are
        permanently erased. Places and groups you created stay for the members who use them, without
        your name; a cover photo you added to such a place stays with it. Moderation records (reports
        other members made about you, and actions our moderators took) are kept, so an account removed
        for abuse can't start again with a clean slate. Copies in our providers' encrypted backups and
        logs roll off within 30 days. The full list is on our{' '}
        <a href="/delete-account" style={S.a}>delete your account</a> page.
      </p>

      <h2 style={S.h2}>Your rights</h2>
      <ul style={S.ul}>
        <li style={S.li}>
          <strong>Delete</strong> — in the app, Account → Privacy &amp; data → Delete my account; this is
          immediate and irreversible. You can also delete it on the web at{' '}
          <a href="/delete-account" style={S.a}>drinkedinn.com/delete-account</a>, or, if you can't sign
          in, email <a href={`mailto:${PRIVACY_CONTACT}?subject=Delete%20my%20account`} style={S.a}>{PRIVACY_CONTACT}</a> from
          the address on your account. We'll check it's you, then delete it within 30 days.
        </li>
        <li style={S.li}><strong>Access and export</strong> — request a copy of your data from the same screen, or email us.</li>
        <li style={S.li}><strong>Correct</strong> — edit your profile at any time.</li>
        <li style={S.li}><strong>Object and restrict</strong> — turn off any notification category in settings.</li>
      </ul>
      <p style={S.p}>
        Depending on where you live, you may have additional rights under the GDPR, UK GDPR, or CCPA.
        Email <a href={`mailto:${PRIVACY_CONTACT}`} style={S.a}>{PRIVACY_CONTACT}</a> and we'll respond within 30 days.
      </p>

      <h2 style={S.h2}>Security</h2>
      <p style={S.p}>
        All traffic is encrypted in transit over HTTPS. Session tokens on mobile are stored in the
        device keychain rather than plain storage, and can be revoked from every device at once from
        the Security screen. Passwords are hashed with bcrypt. Access to production data is limited
        to those who need it.
      </p>

      <h2 style={S.h2}>Age restriction</h2>
      <p style={S.p}>
        DrinkedInn is strictly for adults: never under 18, and older in countries where we set a
        higher minimum. We verify date of birth at sign-up. If we learn that someone underage has created an account, we delete it.
      </p>

      <h2 style={S.h2}>Changes</h2>
      <p style={S.p}>
        If we make a material change to this policy we'll notify you in the app or by email before it
        takes effect.
      </p>
    </Shell>
  );
}

export function Terms() {
  return (
    <Shell kind="terms" eyebrow="Legal" title="Terms of Service">
      <p style={S.p}>
        These terms govern your use of DrinkedInn. By creating an account you agree to them. If you
        don't, please don't use the service.
      </p>

      <h2 style={S.h2}>Eligibility</h2>
      <p style={S.p}>
        You must be at least 18 years old, and older in some countries (for example, 21 in the United
        States). We check your date of birth against the minimum for your country when you sign up,
        and an account below it is not created. You must provide
        accurate registration details, and you're responsible for keeping your password secure and
        for everything that happens under your account.
      </p>

      <h2 style={S.h2}>What you can post</h2>
      <p style={S.p}>You keep ownership of everything you post. By posting, you grant us a non-exclusive licence to host, display, and distribute that content on the platform so the service can function. That licence ends when you delete the content or your account.</p>
      <p style={S.p}>You agree not to post content that:</p>
      <ul style={S.ul}>
        <li style={S.li}>Encourages dangerous behaviour, or excessive or underage use of alcohol or other substances.</li>
        <li style={S.li}>Harasses, threatens, impersonates, or defames anyone.</li>
        <li style={S.li}>Is unlawful, hateful, or sexually explicit.</li>
        <li style={S.li}>Infringes someone else's copyright or trademark.</li>
        <li style={S.li}>Is spam, a scam, or an unauthorised commercial promotion.</li>
      </ul>

      <h2 style={S.h2}>Acceptable use</h2>
      <p style={S.p}>
        Don't attempt to break, overload, scrape, or reverse-engineer the service, access another
        person's account, or bypass rate limits and security controls.
      </p>

      <h2 style={S.h2}>Moderation and termination</h2>
      <p style={S.p}>
        There is <strong>zero tolerance</strong> for objectionable content and for abusive behaviour
        towards other members. Content that harasses, threatens, sexualises anyone, or targets a person
        or group with hate is removed and the account behind it suspended — not warned.
      </p>
      <p style={S.p}>
        We aim to act on every report within <strong>24 hours</strong>. Reports involving a child&apos;s
        safety or an immediate risk of harm are triaged ahead of everything else.
      </p>
      <p style={S.p}>
        We may also remove content or suspend accounts that break these terms in other ways. You can
        delete your account at any time from Account → Privacy &amp; data. We&apos;ll give notice before
        terminating an account unless doing so would risk harm to others or breach the law.
      </p>

      <h2 style={S.h2}>The service is provided as-is</h2>
      <p style={S.p}>
        DrinkedInn is provided without warranties of any kind. We don't guarantee uninterrupted
        availability, and we're not liable for indirect or consequential losses arising from your use
        of the service, to the extent permitted by law.
      </p>

      <h2 style={S.h2}>Look after yourself</h2>
      <p style={S.p}>
        Nothing on DrinkedInn is medical advice. You are responsible for your own choices, including
        never driving while impaired. See our{' '}
        <a href="/guidelines" style={S.a}>community guidelines</a> for how we approach this.
      </p>

      <h2 style={S.h2}>Changes to these terms</h2>
      <p style={S.p}>
        We may update these terms. If a change is material we'll tell you before it takes effect.
        Continuing to use DrinkedInn after that means you accept the updated terms.
      </p>

      <h2 style={S.h2}>Contact</h2>
      <p style={S.p}>
        Questions about these terms: <a href={`mailto:${CONTACT}`} style={S.a}>{CONTACT}</a>.
      </p>
    </Shell>
  );
}

export function Guidelines() {
  return (
    <Shell kind="guidelines" eyebrow="Community" title="Community Guidelines">
      <div style={S.callout}>
        <p style={S.calloutT}>DrinkedInn is about the moments worth remembering — never about doing more of anything.</p>
        <p style={S.calloutP}>
          These aren't just words in a policy. Streaks reward taking part in the community, never how
          much you consume or spend. Notifications are capped and silenced overnight. The product is
          built so it can't nudge you toward excess.
        </p>
      </div>

      <h2 style={S.h2}>Be a decent person</h2>
      <ul style={S.ul}>
        <li style={S.li}>Disagree about a place, not about a person.</li>
        <li style={S.li}>No harassment, hate speech, or pile-ons.</li>
        <li style={S.li}>Don't impersonate anyone or misrepresent who you are.</li>
        <li style={S.li}>Don't share someone else's private information.</li>
      </ul>

      <h2 style={S.h2}>Risky content we don't allow</h2>
      <ul style={S.ul}>
        <li style={S.li}>Dangerous challenges or stunts, including anything that glorifies getting drunk or high.</li>
        <li style={S.li}>Anyone under the minimum age with alcohol, tobacco, vapes or drugs.</li>
        <li style={S.li}>Driving, or operating anything that needs a clear head, while impaired.</li>
        <li style={S.li}>Promoting drug use, or advice that puts people at risk.</li>
      </ul>

      <h2 style={S.h2}>Everyone's welcome</h2>
      <p style={S.p}>
        Nobody has to justify how they spend their evening, what they order, or why they skipped it.
        Pressuring someone about it is against these guidelines.
      </p>

      <h2 style={S.h2}>If things stop being fun</h2>
      <p style={S.p}>
        If you're worried about your wellbeing or someone else's, talk to a professional. Free,
        confidential helplines in most countries are listed at{' '}
        <a href="https://findahelpline.com/" target="_blank" rel="noopener noreferrer" style={S.a}>findahelpline.com</a>.
        There's no judgement here.
      </p>

      <h2 style={S.h2}>Reporting</h2>
      <p style={S.p}>
        Use the options menu on any post, story, comment, profile, message, group or event to report it,
        and Block on the same menu to stop someone reaching you. We act on reports within 24 hours and
        may remove content or suspend accounts. Serious safety concerns can go straight to{' '}
        <a href={`mailto:${CONTACT}`} style={S.a}>{CONTACT}</a>.
      </p>
    </Shell>
  );
}

// Child Safety Standards.
//
// Google Play requires every Social app to publish standards against child
// sexual abuse and exploitation, an in-app reporting path, a stated process for
// handling CSAM, and a designated point of contact — and the requirement
// applies whether or not the app admits minors. DrinkedInn is 18+ only, so this
// page exists to state the standard, not because children are expected here.
//
// Routed OUTSIDE the age gate on purpose: a reviewer, a parent or a regulator
// must be able to read it without creating an account.
export function ChildSafety() {
  return (
    <Shell kind="child-safety" eyebrow="Safety" title="Child Safety Standards">
      <div style={S.callout}>
        <p style={S.calloutT}>DrinkedInn has zero tolerance for child sexual abuse and exploitation.</p>
        <p style={S.calloutP}>
          We remove it, we ban the accounts behind it, and we report it to the authorities and to
          NCMEC where the law requires. There is no appeal path for this category.
        </p>
      </div>

      <h2 style={S.h2}>The standard</h2>
      <p style={S.p}>
        DrinkedInn is an adults-only service. You must be 18 or older, and older still in countries
        where we set a higher minimum, to hold an account. The following are prohibited without exception:
      </p>
      <ul style={S.ul}>
        <li style={S.li}>Child sexual abuse material (CSAM) in any form, real or generated.</li>
        <li style={S.li}>Sexualised depictions of minors, including drawings, animation and AI output.</li>
        <li style={S.li}>Grooming, solicitation, or any attempt to contact a minor for sexual purposes.</li>
        <li style={S.li}>Sextortion, or trading in material depicting minors.</li>
        <li style={S.li}>Content that normalises, advertises or seeks any of the above.</li>
      </ul>

      <h2 style={S.h2}>How to report it</h2>
      <p style={S.p}>
        In the DrinkedInn app, every post, story, comment, profile, message, group and event carries a
        report option in its <strong>•••</strong> menu; on the website, posts do. Child safety is a
        category in every one of those lists. Reports in
        this category are never deduplicated, never rate-limited and never auto-closed — each one
        reaches a human.
      </p>
      <p style={S.p}>
        You can also write directly to{' '}
        <a href={`mailto:${CHILD_SAFETY_CONTACT}`} style={S.a}>{CHILD_SAFETY_CONTACT}</a>, which is our
        designated child-safety contact. You do not need a DrinkedInn account to use it.
      </p>

      <h2 style={S.h2}>What we do when we receive one</h2>
      <ul style={S.ul}>
        <li style={S.li}>The content is removed and preserved as evidence rather than deleted outright.</li>
        <li style={S.li}>The account is suspended immediately, before any review of intent.</li>
        <li style={S.li}>We report to NCMEC and to local authorities where the law requires it.</li>
        <li style={S.li}>We honour valid legal process from law enforcement investigating a report.</li>
      </ul>

      <h2 style={S.h2}>If a child is in immediate danger</h2>
      <p style={S.p}>
        Contact your local emergency services first — not us. In the United States you can also
        reach the NCMEC CyberTipline at{' '}
        <a href="https://report.cybertip.org/" target="_blank" rel="noopener noreferrer" style={S.a}>report.cybertip.org</a>.
        In the United Kingdom, the IWF at{' '}
        <a href="https://report.iwf.org.uk/" target="_blank" rel="noopener noreferrer" style={S.a}>report.iwf.org.uk</a>.
      </p>

      <h2 style={S.h2}>Keeping minors off the service</h2>
      <p style={S.p}>
        Accounts are age-gated at sign-up and again per jurisdiction — the minimum age is set per
        country and is above 18 in several, including 21 in the United States and 25 in some
        markets. Where a market requires stronger assurance than self-declaration, we use a third-party
        provider that returns only a pass or fail and an age band. We never receive, transmit or
        store an identity document. An account we believe belongs to a minor is removed.
      </p>
    </Shell>
  );
}

// Account and data deletion, on the web.
//
// Google Play's data-safety form asks for a web page where people can delete
// their account, or ask for it to be deleted, without the app. /privacy only
// described the in-app path, which is no help to someone who has already
// uninstalled. This page gives all three routes: the in-app steps, deletion
// right here (signed in, or by signing in on this page for this one request),
// and an email address for anyone who cannot sign in at all.
//
// Routed OUTSIDE the age gate, like the legal pages: a Play reviewer, or a
// member who has lost access, must reach it with no barrier.
//
// "What gets deleted" and "What we keep" follow server/lib/deleteUser.js. If
// that file changes what it erases or retains, change this list, the privacy
// policy above, and DATA_SAFETY.md with it.

// Turns a failed sign-in or deletion into one plain sentence. The deletion
// endpoint has answered a wrong password with 401 and is moving to 403, so
// both are handled; a 401 that is not about the password means the session
// itself has ended.
//
// A suspended or closed account is refused at sign-in (403) and on every
// signed-in request (401), each carrying a `code` and the reason in full. It
// cannot sign in to delete itself here or in the app, so the email route is
// its way out; say so instead of "try again" or "wrong password".
const ACCOUNT_BLOCKED = ['account_banned', 'account_suspended'];

function deletionError(err, { step, signedIn }) {
  const status = err?.response?.status;
  const msg = err?.response?.data?.error || '';

  if (!err?.response) {
    return { text: "We couldn't reach DrinkedInn. Check your connection and try again." };
  }

  if (ACCOUNT_BLOCKED.includes(err.response.data?.code)) {
    return {
      text: `${msg ? `${msg} ` : ''}To have the account deleted, email ${PRIVACY_CONTACT} from the address on it.`,
      sessionEnded: signedIn,
    };
  }

  if (step === 'login') {
    if (status === 401) return { text: "That email and password don't match an account." };
    if (status === 429) return { text: msg || 'Too many tries. Wait a few minutes and try again.' };
    if (status === 400) return { text: msg || 'Enter your email and password.' };
    return { text: `We couldn't sign you in just now. Try again, or email ${PRIVACY_CONTACT}.` };
  }

  if (status === 403 || (status === 401 && /password/i.test(msg))) {
    return { text: 'That password is incorrect.' };
  }
  if (status === 401) {
    return signedIn
      ? { text: 'Your session has ended. Sign in below to carry on.', sessionEnded: true }
      : { text: `We couldn't confirm it's you. Try again, or email ${PRIVACY_CONTACT}.` };
  }
  if (status === 404) return { text: 'We could not find that account. It may already be deleted.' };
  if (status === 409 || status === 400) return { text: msg || 'Your account could not be deleted.' };
  if (status === 429) return { text: 'Too many tries. Wait a few minutes and try again.' };
  return { text: `We couldn't finish that. Try again in a minute, or email ${PRIVACY_CONTACT} and we'll do it for you.` };
}

function DeleteForm() {
  const { user, logout, loading } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const signedIn = !loading && !!user;

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!signedIn && !email.trim()) return setError('Enter the email address on your account.');
    if (!password) return setError('Enter your password to confirm.');
    if (!sure) return setError('Tick the box to confirm you understand this is permanent.');

    setBusy(true);
    let step = 'delete';
    try {
      // Signed out: sign in for this one request only. The token is sent on
      // the delete call and never stored, so nothing is left in the browser.
      let headers;
      if (!signedIn) {
        step = 'login';
        const { data } = await api.post('/auth/login', { email: email.trim(), password });
        if (!data?.token) throw new Error('No session returned');
        headers = { Authorization: `Bearer ${data.token}` };
        step = 'delete';
      }
      await api.delete('/users/me', { data: { password }, headers });
      setPassword('');
      setDone(true);
      if (signedIn) logout();
    } catch (err) {
      const { text, sessionEnded } = deletionError(err, { step, signedIn });
      if (sessionEnded) logout();
      setError(text);
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div style={S.callout} role="status">
        <p style={S.calloutT}>Your account has been deleted.</p>
        <p style={S.calloutP}>
          Everything listed under "What gets deleted" below is gone, and you're signed out
          everywhere. If the app is still on your phone, you can uninstall it. Thanks for spending
          time with us.
        </p>
      </div>
    );
  }

  if (loading) {
    return <p style={S.muted}>Checking whether you're signed in…</p>;
  }

  return (
    <form style={S.card} onSubmit={submit} noValidate>
      {signedIn ? (
        <p style={S.muted}>
          Signed in as <strong style={{ color: '#3D362B' }}>{user.email || user.name}</strong>.{' '}
          <button type="button" style={S.linkBtn} onClick={logout}>Not you? Sign out</button>
        </p>
      ) : (
        <>
          <p style={S.muted}>Sign in with your DrinkedInn email and password to delete your account here.</p>
          <label htmlFor="del-email" style={S.label}>Email</label>
          <input
            id="del-email" type="email" autoComplete="username" required
            value={email} onChange={(e) => setEmail(e.target.value)} style={S.input}
          />
        </>
      )}

      <label htmlFor="del-password" style={S.label}>
        {signedIn ? 'Your password, to confirm' : 'Password'}
      </label>
      <input
        id="del-password" type="password" autoComplete="current-password" required
        value={password} onChange={(e) => setPassword(e.target.value)} style={S.input}
      />

      <label style={S.check}>
        <input
          type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)}
          style={{ marginTop: 4, flexShrink: 0 }}
        />
        <span>I understand this deletes my account and everything in it, and it can't be undone.</span>
      </label>

      {error && <div style={S.error} role="alert">{error}</div>}

      <button type="submit" disabled={busy} style={{ ...S.danger, ...(busy ? S.dangerBusy : {}) }}>
        {busy ? 'Deleting…' : 'Delete my account forever'}
      </button>

      <p style={{ ...S.muted, margin: '14px 0 0' }}>
        Forgot your password? <a href="/forgot-password" style={S.a}>Reset it</a>, then come back here.
      </p>
    </form>
  );
}

export function DeleteAccount() {
  const mailto = `mailto:${PRIVACY_CONTACT}?subject=${encodeURIComponent('Delete my account')}`;

  return (
    <Shell kind="delete-account" eyebrow="Your data" title="Delete your DrinkedInn account">
      <div style={S.callout}>
        <p style={S.calloutT}>You can delete your account in the app, right here, or by emailing us.</p>
        <p style={S.calloutP}>
          Deletion is permanent. Your profile, posts, photos and messages are erased and can't be
          brought back.
        </p>
      </div>

      <h2 style={S.h2}>In the app</h2>
      <ol style={S.ol}>
        <li style={S.li}>Open DrinkedInn and tap <strong>Profile</strong> in the tab bar. This opens <strong>Account</strong>.</li>
        <li style={S.li}>Tap <strong>Privacy &amp; data</strong>, then <strong>Delete my account</strong>.</li>
        <li style={S.li}>Enter your password and confirm. It happens straight away.</li>
      </ol>

      <h2 style={S.h2}>On the web</h2>
      <DeleteForm />

      <h2 style={S.h2}>Can't sign in?</h2>
      <p style={S.p}>
        Email <a href={mailto} style={S.a}>{PRIVACY_CONTACT}</a> from the address on your account,
        with "Delete my account" as the subject. You don't need the app. The DrinkedInn team reads
        every request: we'll reply to that address to check it's really you, then delete the account
        within 30 days of your confirmation, usually much sooner. If you no longer use that address,
        write anyway and tell us the name on your profile, and we'll find a safe way to confirm it's you.
      </p>

      <h2 style={S.h2}>What gets deleted</h2>
      <ul style={S.ul}>
        <li style={S.li}>Your profile: name, email, date of birth, headline, bio, photo and interests.</li>
        <li style={S.li}>Everything you posted: moments, stories, comments, polls and votes, cheers and reshares, group posts, and events you created.</li>
        <li style={S.li}>Your photos, including the image files themselves.</li>
        <li style={S.li}>Your direct messages, sent and received.</li>
        <li style={S.li}>Your connections, blocks, group memberships, RSVPs, challenge entries and notifications.</li>
        <li style={S.li}>The places you saved, visited and rated, with your notes.</li>
        <li style={S.li}>Your settings, push tokens, sign-in sessions, and the usage and crash records tied to your account.</li>
      </ul>

      <h2 style={S.h2}>What we keep</h2>
      <ul style={S.ul}>
        <li style={S.li}>Places you added stay on the map for everyone, without your name. A cover photo you added to one stays with it.</li>
        <li style={S.li}>Groups you started stay for their members, without your name. Your own posts in them are deleted.</li>
        <li style={S.li}>Moderation records: reports other members made about you, and actions our moderators took. They're kept so an account removed for abuse can't start again with a clean slate.</li>
        <li style={S.li}>Copies in our providers' encrypted backups and logs roll off within 30 days.</li>
      </ul>
      <p style={S.p}>
        More detail is in our <a href="/privacy" style={S.a}>privacy policy</a>.
      </p>
    </Shell>
  );
}
