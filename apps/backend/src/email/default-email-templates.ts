export interface EmailBlock {
  id: string;
  type:
    | 'heading'
    | 'text'
    | 'image'
    | 'button'
    | 'divider'
    | 'spacer'
    | 'social'
    | 'footer'
    | 'unsubscribe';
  content?: string;
  url?: string;
  alt?: string;
  fontSize?: number;
  color?: string;
  backgroundColor?: string;
  align?: 'left' | 'center' | 'right';
  padding?: number;
  height?: number;
}

export function renderEmailBlocksToHtml(blocks: EmailBlock[]): string {
  const rows = blocks
    .map((block) => {
      const bg = block.backgroundColor || '#ffffff';
      const pad = block.padding ?? 16;
      const align = block.align || 'left';
      const color = block.color || '#1f2937';

      switch (block.type) {
        case 'heading':
          return `<tr><td align="${align}" style="background:${bg};padding:${pad}px 24px;font-family:Arial,sans-serif;font-size:${block.fontSize || 24}px;font-weight:700;color:${color};line-height:1.3;">${block.content || ''}</td></tr>`;
        case 'text':
          return `<tr><td align="${align}" style="background:${bg};padding:${pad}px 24px;font-family:Arial,sans-serif;font-size:${block.fontSize || 15}px;color:${color};line-height:1.6;">${(block.content || '').replace(/\n/g, '<br/>')}</td></tr>`;
        case 'image':
          return `<tr><td align="${align}" style="background:${bg};padding:${pad}px 24px;"><img src="${block.url || ''}" alt="${block.alt || 'Radhix Technologies'}" style="max-width:100%;height:auto;border-radius:6px;display:block;" /></td></tr>`;
        case 'button':
          return `<tr><td align="${align}" style="background:${bg};padding:${pad}px 24px;"><a href="${block.url || 'https://radhix.com'}" style="display:inline-block;padding:12px 24px;background:${block.color || '#4f46e5'};color:#ffffff;font-family:Arial,sans-serif;font-size:14px;font-weight:600;text-decoration:none;border-radius:6px;">${block.content || 'Learn More'}</a></td></tr>`;
        case 'divider':
          return `<tr><td style="background:${bg};padding:${pad}px 24px;"><hr style="border:none;border-top:1px solid #e5e7eb;margin:0;" /></td></tr>`;
        case 'spacer':
          return `<tr><td style="height:${block.height || 24}px;line-height:${block.height || 24}px;background:${bg};">&nbsp;</td></tr>`;
        case 'social':
          return `<tr><td align="center" style="background:${bg};padding:${pad}px 24px;font-family:Arial,sans-serif;font-size:13px;color:#4f46e5;"><a href="https://radhix.com" style="color:#4f46e5;text-decoration:none;margin:0 8px;">Website</a> · <a href="https://linkedin.com" style="color:#4f46e5;text-decoration:none;margin:0 8px;">LinkedIn</a> · <a href="https://instagram.com" style="color:#4f46e5;text-decoration:none;margin:0 8px;">Instagram</a></td></tr>`;
        case 'footer':
          return `<tr><td align="center" style="background:${bg};padding:${pad}px 24px;font-family:Arial,sans-serif;font-size:12px;color:#6b7280;line-height:1.5;">${block.content || 'Radhix Technologies (Pvt Ltd) · The Next Technology Frontier'}</td></tr>`;
        case 'unsubscribe':
          return `<tr><td align="center" style="background:${bg};padding:${pad}px 24px;font-family:Arial,sans-serif;font-size:12px;color:#6b7280;">No longer wish to receive marketing updates? <a href="{{unsubscribe_url}}" style="color:#4f46e5;text-decoration:underline;">Unsubscribe here</a></td></tr>`;
      }
    })
    .join('');

  return `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f3f4f6;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:24px 0;"><tr><td align="center"><table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:8px;overflow:hidden;border:1px solid #e5e7eb;">${rows}</table></td></tr></table></body></html>`;
}

function buildPreset(
  name: string,
  category: string,
  subject: string,
  previewText: string,
  headline: string,
  body: string,
  ctaText: string,
  ctaUrl: string,
) {
  const blocks: EmailBlock[] = [
    {
      id: 'b-head',
      type: 'heading',
      content: headline,
      fontSize: 22,
      color: '#111827',
      backgroundColor: '#ffffff',
      padding: 20,
    },
    {
      id: 'b-body',
      type: 'text',
      content: body,
      fontSize: 15,
      color: '#374151',
      backgroundColor: '#ffffff',
      padding: 12,
    },
    {
      id: 'b-btn',
      type: 'button',
      content: ctaText,
      url: ctaUrl,
      color: '#4f46e5',
      align: 'left',
      padding: 16,
    },
    { id: 'b-div', type: 'divider', padding: 12 },
    {
      id: 'b-footer',
      type: 'footer',
      content: 'Radhix Technologies (Pvt Ltd) · The Next Technology Frontier · Delhi NCR, India',
      backgroundColor: '#f9fafb',
      padding: 16,
    },
    {
      id: 'b-unsub',
      type: 'unsubscribe',
      backgroundColor: '#f9fafb',
      padding: 10,
    },
  ];

  return {
    name,
    category,
    subject,
    previewText,
    builderJson: blocks,
    htmlContent: renderEmailBlocksToHtml(blocks),
    textContent: `${headline}\n\n${body}\n\n${ctaText}: ${ctaUrl}\n\nRadhix Technologies (Pvt Ltd) — The Next Technology Frontier`,
  };
}

export const READY_MADE_EMAIL_TEMPLATES = [
  buildPreset(
    'Website Development Offer',
    'MARKETING',
    'Launch a High-Converting Website for {{company_name|Your Business}}',
    'Modern, responsive web portals engineered by Radhix Technologies.',
    'Hello {{first_name|there}}, elevate your digital presence',
    'At Radhix Technologies, we build fast, SEO-ready, conversion-focused websites tailored for growing enterprises in {{city|India}}.\n\nLet us audit your current website and share a clear roadmap for {{service|Website Development}}.',
    'Book a Free Consultation',
    'https://radhix.com/services/website-development',
  ),
  buildPreset(
    'Digital Marketing Services',
    'MARKETING',
    'Scale Qualified Leads for {{company_name|Your Brand}}',
    'Performance SEO, paid acquisition, and conversion optimization.',
    'Grow Faster with Data-Driven Digital Marketing',
    'Hi {{first_name|Partner}},\n\nOur performance marketing specialists help B2B and B2C brands reduce acquisition cost while increasing qualified inbound enquiries.',
    'Explore Growth Plans',
    'https://radhix.com/services/digital-marketing',
  ),
  buildPreset(
    'Mobile App Development',
    'MARKETING',
    'Custom iOS & Android Apps Built for Scale — Radhix Technologies',
    'Native & cross-platform mobile applications engineered for reliability.',
    'Turn Your Mobile App Idea Into Production Reality',
    'Hello {{first_name|there}},\n\nWhether you need a customer-facing commerce app or an internal field operations tool for {{company_name|your team}}, Radhix delivers end-to-end mobile engineering.',
    'Request App Architecture Call',
    'https://radhix.com/services/mobile-apps',
  ),
  buildPreset(
    'CRM Software Promotion',
    'PRODUCT',
    'Unify Sales & Follow-Ups with Radhix Custom CRM Software',
    'Eliminate spreadsheet silos and track every prospect cleanly.',
    'Never Miss a Lead Follow-Up Again, {{first_name|Team}}',
    'Modern sales teams at {{company_name|growing companies}} need instant visibility into lead status, WhatsApp/Email communication history, and automated reminders.',
    'Schedule a CRM Demo',
    'https://radhix.com/solutions/crm',
  ),
  buildPreset(
    'ERP Software Promotion',
    'PRODUCT',
    'Streamline Operations for {{company_name|Your Enterprise}} with ERP',
    'Inventory, billing, HR, and finance unified in one workspace.',
    'Enterprise ERP Built Around Your Workflows',
    'Hello {{first_name|there}},\n\nReplace fragmented legacy tools with a modular ERP solution tailored to your exact approval chains, GST billing, and reporting needs.',
    'See ERP Modules',
    'https://radhix.com/solutions/erp',
  ),
  buildPreset(
    'Client Follow-up',
    'FOLLOW_UP',
    'Following up on {{service|your project enquiry}} — Radhix Technologies',
    'Checking in regarding your upcoming requirements.',
    'Hi {{first_name|there}}, checking in on your project',
    'Thank you for connecting with Radhix Technologies regarding {{service|your technology goals}}.\n\nWould this week work for a quick 15-minute call to review timeline and scope?',
    'Reply or Pick a Time',
    'https://radhix.com/contact',
  ),
  buildPreset(
    'Welcome Email',
    'ONBOARDING',
    'Welcome to Radhix Technologies, {{first_name|Partner}}!',
    'The Next Technology Frontier — we are excited to partner with you.',
    'Welcome Aboard, {{first_name|Valued Client}}!',
    'Thank you for choosing Radhix Technologies (Pvt Ltd). Our engineering and strategy teams are ready to support {{company_name|your business}} every step of the way.',
    'Visit Client Portal',
    'https://radhix.com',
  ),
  buildPreset(
    'Newsletter',
    'NEWSLETTER',
    'Radhix Tech Brief: Automation, Cloud & Web Engineering Insights',
    'Monthly technology highlights from Radhix Technologies.',
    'The Next Technology Frontier — Monthly Digest',
    'Hi {{first_name|Reader}},\n\nHere are this month’s engineering case studies, AI automation playbooks, and digital growth strategies from Radhix Technologies.',
    'Read Full Newsletter',
    'https://radhix.com/insights',
  ),
  buildPreset(
    'Service Enquiry',
    'TRANSACTIONAL',
    'We Received Your {{service|Technology}} Enquiry — Radhix Technologies',
    'A solutions architect will reach out shortly.',
    'Thank You for Reaching Out, {{first_name|there}}',
    'We have logged your enquiry for {{service|our services}} on behalf of {{company_name|your organization}}. A dedicated Radhix consultant will connect with you shortly via {{email|email}} or {{phone|phone}}.',
    'Explore Our Work',
    'https://radhix.com/portfolio',
  ),
  buildPreset(
    'Festival Greeting',
    'GREETING',
    'Warm Festive Wishes from Radhix Technologies',
    'Wishing you and your team prosperity and success.',
    'Warm Wishes to {{first_name|You}} & {{company_name|Your Team}}!',
    'On behalf of everyone at Radhix Technologies (Pvt Ltd), we wish you, your family, and your colleagues health, joy, and continued success in the year ahead.',
    'Connect with Radhix',
    'https://radhix.com',
  ),
];
