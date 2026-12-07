import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";


const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

// Sanitize user input to prevent XSS in HTML emails
const escapeHtml = (str: string): string =>
  str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');

// Input length limits
const MAX_NAME_LENGTH = 100;
const MAX_PHONE_LENGTH = 20;
const MAX_MESSAGE_LENGTH = 5000;
const MAX_FIELD_LENGTH = 200;
const MAX_ATTACHMENTS = 5;
const MAX_ATTACHMENT_SIZE_BYTES = 5 * 1024 * 1024; // 5MB per file

const truncate = (val: unknown, max: number): string => {
  const str = typeof val === 'string' ? val.trim() : '';
  return str.slice(0, max);
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const body = await req.json();

    // Validate and sanitize inputs
    const name = truncate(body.name, MAX_NAME_LENGTH);
    const email = truncate(body.email, 255);
    const phone = truncate(body.phone, MAX_PHONE_LENGTH);
    const whatsapp = truncate(body.whatsapp, MAX_PHONE_LENGTH);
    const estate = truncate(body.estate, MAX_FIELD_LENGTH);
    const street = truncate(body.street, MAX_FIELD_LENGTH);
    const houseNumber = truncate(body.houseNumber, MAX_FIELD_LENGTH);
    const message = truncate(body.message, MAX_MESSAGE_LENGTH);
    const attachments = Array.isArray(body.attachments) ? body.attachments.slice(0, MAX_ATTACHMENTS) : [];

    const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    const PHONE_REGEX = /^\+?[\d\s\-()]{7,20}$/;

    if (!name || !message) {
      return new Response(JSON.stringify({ error: 'Name and message are required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    if (!email || !EMAIL_REGEX.test(email)) {
      return new Response(JSON.stringify({ error: 'A valid email address is required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    if ((phone && !PHONE_REGEX.test(phone)) || (whatsapp && !PHONE_REGEX.test(whatsapp))) {
      return new Response(JSON.stringify({ error: 'Please enter a valid phone number' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
    if (!RESEND_API_KEY) {
      throw new Error('RESEND_API_KEY not configured');
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Upload attachments server-side using service role
    let attachmentLinks = '';
    if (attachments.length > 0) {
      const timestamp = Date.now();
      const links: string[] = [];
      for (const att of attachments) {
        try {
          if (!att.base64 || typeof att.base64 !== 'string') continue;
          if (!att.name || typeof att.name !== 'string') continue;

          // Check base64 decoded size
          const estimatedSize = Math.ceil(att.base64.length * 0.75);
          if (estimatedSize > MAX_ATTACHMENT_SIZE_BYTES) continue;

          const bytes = Uint8Array.from(atob(att.base64), c => c.charCodeAt(0));
          // Sanitize filename — strip path traversal and non-alphanumeric chars except dots/dashes/underscores
          const safeName = String(att.name).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100);
          const ext = (safeName.split('.').pop() || '').toLowerCase();
          const ALLOWED: Record<string, string> = {
            jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
            pdf: 'application/pdf', doc: 'application/msword',
            docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', txt: 'text/plain',
          };
          const contentType = ALLOWED[ext];
          if (!contentType) continue;
          const isPdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
          const isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
          const isJpg = bytes[0] === 0xff && bytes[1] === 0xd8;
          const isGif = bytes[0] === 0x47 && bytes[1] === 0x49;
          const isWebp = bytes[8] === 0x57 && bytes[9] === 0x45;
          const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
          const isOle = bytes[0] === 0xd0 && bytes[1] === 0xcf;
          const magicOk =
            (ext === 'pdf' && isPdf) || (ext === 'png' && isPng) || ((ext === 'jpg' || ext === 'jpeg') && isJpg) ||
            (ext === 'gif' && isGif) || (ext === 'webp' && isWebp) || (ext === 'docx' && isZip) ||
            (ext === 'doc' && isOle) || ext === 'txt';
          if (!magicOk) continue;
          const filePath = `${timestamp}/${safeName}`;
          await supabase.storage.from('contact-attachments').upload(filePath, bytes, {
            contentType,
          });
          const { data } = await supabase.storage.from('contact-attachments').createSignedUrl(filePath, 60 * 60 * 24 * 7);
          if (data?.signedUrl) {
            links.push(`<li><a href="${escapeHtml(data.signedUrl)}">${escapeHtml(safeName)}</a></li>`);
          }
        } catch (e) {
          console.error('Attachment upload error:', e);
        }
      }
      if (links.length > 0) {
        attachmentLinks = `<h3>Attachments:</h3><ul>${links.join('')}</ul>`;
      }
    }

    // All user inputs are HTML-escaped to prevent XSS
    const htmlBody = `
      <h2>New Contact Message from Website</h2>
      <table style="border-collapse:collapse;width:100%">
        <tr><td style="padding:8px;border:1px solid #ddd;font-weight:bold">Name</td><td style="padding:8px;border:1px solid #ddd">${escapeHtml(name)}</td></tr>
        <tr><td style="padding:8px;border:1px solid #ddd;font-weight:bold">Email</td><td style="padding:8px;border:1px solid #ddd">${escapeHtml(email)}</td></tr>
        <tr><td style="padding:8px;border:1px solid #ddd;font-weight:bold">Phone</td><td style="padding:8px;border:1px solid #ddd">${escapeHtml(phone || 'N/A')}</td></tr>
        <tr><td style="padding:8px;border:1px solid #ddd;font-weight:bold">WhatsApp</td><td style="padding:8px;border:1px solid #ddd">${escapeHtml(whatsapp || 'N/A')}</td></tr>
        <tr><td style="padding:8px;border:1px solid #ddd;font-weight:bold">Estate</td><td style="padding:8px;border:1px solid #ddd">${escapeHtml(estate || 'N/A')}</td></tr>
        <tr><td style="padding:8px;border:1px solid #ddd;font-weight:bold">Street</td><td style="padding:8px;border:1px solid #ddd">${escapeHtml(street || 'N/A')}</td></tr>
        <tr><td style="padding:8px;border:1px solid #ddd;font-weight:bold">House Number</td><td style="padding:8px;border:1px solid #ddd">${escapeHtml(houseNumber || 'N/A')}</td></tr>
      </table>
      <h3>Message:</h3>
      <p>${escapeHtml(message)}</p>
      ${attachmentLinks}
    `;

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: 'SGV Website <bills@sgvnigeria.online>',
        reply_to: email,
        to: ['strathmoreglobalventures@gmail.com'],
        subject: `New Contact Message from ${escapeHtml(name).slice(0, 50)}`,
        html: htmlBody,
        tags: [{ name: "category", value: "contact-form" }],
      }),
    });

    const result = await res.json();

    if (!res.ok) {
      console.error('Resend error:', result);
      throw new Error(result.message || 'Failed to send email');
    }

    return new Response(JSON.stringify({ success: true }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error: unknown) {
    console.error('Error:', error);
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
