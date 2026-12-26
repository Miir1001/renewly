import content from './content.json';

export type LegalDocKind = 'privacy' | 'terms';
export type LegalDoc = { title: string; updated: string; intro: string; sections: { heading: string; body: string[] }[] };

export const LEGAL_KINDS: LegalDocKind[] = ['privacy', 'terms'];

/** How to reach us, worded to fit "Questions: …". */
export function contactLine(supportEmail: string | null | undefined): string {
  return supportEmail ? `email ${supportEmail}` : 'use the Support link on Renewly’s App Store page';
}

/** The Privacy Policy or Terms of Use, with the contact filled in. The same text is published as web pages (scripts/build-legal.mjs). */
export function legalDoc(kind: LegalDocKind, supportEmail: string | null | undefined): LegalDoc {
  const doc = content[kind];
  const contact = contactLine(supportEmail);
  return {
    title: doc.title,
    updated: content.updated,
    intro: doc.intro,
    sections: doc.sections.map((s) => ({ heading: s.heading, body: s.body.map((b) => b.replaceAll('{contact}', contact)) })),
  };
}
