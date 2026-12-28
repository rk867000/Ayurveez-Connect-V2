import nodemailer from 'nodemailer';
import { ADMIN_EMAIL } from './firebaseAuth.ts';
import { getPublicSiteUrl } from './payments.ts';
import { hasWelcomeEmailBeenSent, markWelcomeEmailSent } from './redis.ts';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isValidEmailAddress(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 200;
}

export async function sendWelcomeEmail(input: {
  uid?: string;
  email: string;
  name: string;
  role: 'patient' | 'doctor';
}): Promise<{ sent: boolean; configured: boolean; skipped?: boolean; message: string }> {
  const email = input.email.trim().toLowerCase();
  if (!isValidEmailAddress(email)) {
    return { sent: false, configured: false, message: 'Invalid recipient email.' };
  }

  const dedupeKey = `${input.uid || email}:${input.role}`;
  if (await hasWelcomeEmailBeenSent(dedupeKey)) {
    return { sent: true, configured: true, skipped: true, message: 'Welcome email already triggered.' };
  }

  const smtpUser = (process.env.SMTP_USER || ADMIN_EMAIL).trim();
  const smtpFrom = (process.env.SMTP_FROM || ADMIN_EMAIL).trim();
  const smtpPass = (process.env.SMTP_APP_PASSWORD || '').trim();
  const siteUrl = getPublicSiteUrl();

  if (!smtpPass) {
    console.warn(
      `[welcome-email] SMTP_APP_PASSWORD not configured. Skipping email to ${email} (${input.role}).`
    );
    return {
      sent: false,
      configured: false,
      message: 'SMTP_APP_PASSWORD is not configured on the server yet.',
    };
  }

  const safeName = escapeHtml(input.name.trim() || 'User');
  const isDoctor = input.role === 'doctor';
  const subject = isDoctor
    ? 'Welcome to Ayurveez Connect — Doctor Application Received'
    : 'Welcome to Ayurveez Connect — Ayurvedic Care, From Home';

  const bodyLead = isDoctor
    ? 'Thank you for registering as an Ayurvedic doctor on Ayurveez Connect. Your registration credentials and certificate have been received and will be reviewed by our admin team before your profile goes live.'
    : 'Welcome to Ayurveez Connect! Your account is ready. You can now browse verified Ayurvedic doctors, book teleconsultation slots online, and receive digital prescriptions from home.';

  const ctaLabel = isDoctor ? 'Open Ayurveez Connect' : 'Book Your First Consultation';

  const text = [
    `Namaste ${input.name.trim() || 'User'},`,
    '',
    bodyLead,
    '',
    `Visit Ayurveez Connect: ${siteUrl}`,
    '',
    'Warm regards,',
    'Ayurveez Connect Team',
    'ayurveez@gmail.com',
  ].join('\n');

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#FAF6EE;font-family:Arial,Helvetica,sans-serif;color:#102A22;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;background:#FAF6EE;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#FDFBF6;border:1px solid #E4D9BE;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="background:#0D3B2E;padding:24px 28px;color:#FAF6EE;border-bottom:3px solid #C49A3B;">
                <div style="font-size:22px;font-weight:700;letter-spacing:-0.01em;">Ayurveez Connect</div>
                <div style="font-size:12px;color:#D8B45F;margin-top:4px;letter-spacing:0.12em;text-transform:uppercase;">Ayurvedic care, from home.</div>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <h1 style="margin:0 0 12px;font-size:20px;color:#0D3B2E;">Namaste ${safeName},</h1>
                <p style="margin:0 0 18px;font-size:14px;line-height:1.65;color:#2C4A3F;">${escapeHtml(bodyLead)}</p>
                <p style="margin:0 0 24px;">
                  <a href="${siteUrl}" style="display:inline-block;padding:12px 24px;background:#0D3B2E;color:#FAF6EE;text-decoration:none;border-radius:10px;font-weight:600;font-size:14px;">${ctaLabel}</a>
                </p>
                <p style="margin:0 0 8px;font-size:13px;color:#355248;">Website link: <a href="${siteUrl}" style="color:#0D3B2E;font-weight:600;">${siteUrl}</a></p>
                <p style="margin:24px 0 0;font-size:12px;color:#5A736A;border-top:1px solid #E4D9BE;padding-top:16px;">
                  Warm regards,<br/>
                  <strong style="color:#0D3B2E;">Ayurveez Connect Team</strong><br/>
                  <a href="mailto:ayurveez@gmail.com" style="color:#9E7420;text-decoration:none;">ayurveez@gmail.com</a>
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: { user: smtpUser, pass: smtpPass },
  });

  await transporter.sendMail({
    from: `"Ayurveez Connect" <${smtpFrom}>`,
    to: email,
    replyTo: ADMIN_EMAIL,
    subject,
    text,
    html,
  });

  await markWelcomeEmailSent(dedupeKey);
  return { sent: true, configured: true, message: `Welcome email sent to ${email}.` };
}

export interface PrescriptionEmailInput {
  patientEmail: string;
  prescriptionId: string;
  patientName: string;
  patientAge: number | string;
  patientGender: string;
  doctorName: string;
  doctorDegree: string;
  doctorRegNumber: string;
  doctorStateCouncil?: string;
  clinicName?: string;
  clinicAddress?: string;
  clinicPhone?: string;
  date: string;
  diagnosis: string;
  notes?: string;
  medicines: { name: string; dose: string; timing: string; duration: string }[];
  dietAdvice?: string;
  lifestyleAdvice?: string;
  patientMessage?: string;
}

export async function sendPrescriptionEmail(
  input: PrescriptionEmailInput
): Promise<{ sent: boolean; configured: boolean; message: string }> {
  const email = input.patientEmail.trim().toLowerCase();
  if (!isValidEmailAddress(email)) {
    return { sent: false, configured: true, message: 'Patient email address is missing or invalid.' };
  }

  const smtpUser = (process.env.SMTP_USER || ADMIN_EMAIL).trim();
  const smtpFrom = (process.env.SMTP_FROM || ADMIN_EMAIL).trim();
  const smtpPass = (process.env.SMTP_APP_PASSWORD || '').trim();
  const siteUrl = getPublicSiteUrl();

  if (!smtpPass) {
    console.warn(
      `[prescription-email] SMTP_APP_PASSWORD not configured. Skipping email for ${input.prescriptionId} to ${email}.`
    );
    return {
      sent: false,
      configured: false,
      message: 'SMTP_APP_PASSWORD is not configured on the server yet.',
    };
  }

  const safe = (v: unknown) => escapeHtml(String(v ?? '').trim());
  const meds = Array.isArray(input.medicines) ? input.medicines.slice(0, 20) : [];

  const medRowsHtml = meds.length
    ? meds
        .map(
          (m, idx) => `
          <tr style="border-top:1px solid #E4D9BE;background:${idx % 2 === 0 ? '#FFFFFF' : '#FAF6EE'};">
            <td style="padding:8px 10px;font-size:12px;color:#9E7420;font-weight:700;">${idx + 1}</td>
            <td style="padding:8px 10px;font-size:13px;color:#0D3B2E;font-weight:700;">${safe(m.name)}</td>
            <td style="padding:8px 10px;font-size:12px;color:#243E35;">${safe(m.dose || '—')}</td>
            <td style="padding:8px 10px;font-size:12px;color:#243E35;">${safe(m.timing || '—')}</td>
            <td style="padding:8px 10px;font-size:12px;color:#243E35;">${safe(m.duration || '—')}</td>
          </tr>`
        )
        .join('')
    : `<tr><td colspan="5" style="padding:10px;font-size:12px;color:#4A645B;">No medicines listed.</td></tr>`;

  const medLinesText = meds.length
    ? meds
        .map((m, i) => `${i + 1}. ${m.name} | ${m.dose || '-'} | ${m.timing || '-'} | ${m.duration || '-'}`)
        .join('\n')
    : 'No medicines listed.';

  const safeRxId = String(input.prescriptionId || '').trim();
  const prescriptionUrl = safeRxId
    ? `${siteUrl}/rx/${encodeURIComponent(safeRxId)}`
    : siteUrl;
  const defaultPatientMessage = `Your Ayurvedic prescription from ${input.doctorName || 'your doctor'} has been approved and is ready. Please follow the prescribed medicines, diet, and lifestyle guidance below. You can view, save as PDF/image, or print your official prescription anytime by clicking the link below.`;
  const customMessage = String(input.patientMessage || '').trim();
  const displayMessage = customMessage || defaultPatientMessage;

  const subject = `Your Ayurvedic Prescription (${input.prescriptionId}) — ${input.doctorName}`;
  const text = [
    `Namaste ${input.patientName},`,
    '',
    displayMessage,
    customMessage
      ? 'Click the link below anytime to view, download as PDF/image, or print your official prescription.'
      : '',
    '',
    `View Prescription Link: ${prescriptionUrl}`,
    '(Please sign in with your registered Google account to open it securely.)',
    '',
    `Doctor: ${input.doctorName} (${input.doctorDegree}, Reg: ${input.doctorRegNumber})`,
    `Prescription ID: ${input.prescriptionId}`,
    `Date: ${input.date}`,
    input.clinicName
      ? `Clinic: ${input.clinicName}${input.clinicAddress ? ` — ${input.clinicAddress}` : ''}`
      : '',
    '',
    `Diagnosis: ${input.diagnosis}`,
    input.notes ? `Notes: ${input.notes}` : '',
    '',
    'Medicines:',
    medLinesText,
    '',
    input.dietAdvice ? `Diet Advice (Pathya): ${input.dietAdvice}` : '',
    input.lifestyleAdvice ? `Lifestyle Advice (Vihara): ${input.lifestyleAdvice}` : '',
    '',
    `Open directly: ${prescriptionUrl}`,
    '',
    'Warm regards,',
    'Ayurveez Connect Team (ayurveez@gmail.com)',
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n');

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#FAF6EE;font-family:Arial,Helvetica,sans-serif;color:#102A22;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:28px 14px;background:#FAF6EE;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;background:#FFFFFF;border:1px solid #E4D9BE;border-radius:14px;overflow:hidden;">
            <tr>
              <td style="background:#0D3B2E;padding:22px 26px;color:#FAF6EE;border-bottom:3px solid #C49A3B;">
                <div style="font-size:21px;font-weight:700;">Ayurveez Connect</div>
                <div style="font-size:11px;color:#D8B45F;margin-top:3px;letter-spacing:0.14em;text-transform:uppercase;">Approved Ayurvedic Prescription</div>
              </td>
            </tr>
            <tr>
              <td style="padding:24px 26px;">
                <div style="background:#FDFBF6;border:1px solid #E4D9BE;border-left:4px solid #C49A3B;border-radius:10px;padding:16px 18px;margin-bottom:20px;">
                  <div style="font-size:16px;font-weight:700;color:#0D3B2E;margin-bottom:6px;">Namaste ${safe(input.patientName)},</div>
                  <div style="font-size:13.5px;color:#243E35;line-height:1.6;white-space:pre-line;">${safe(displayMessage)}</div>
                  ${
                    customMessage
                      ? `<div style="font-size:12.5px;color:#4A645B;line-height:1.55;margin-top:8px;">Click the button or link below anytime to view, download as PDF/image, or print your official prescription.</div>`
                      : ''
                  }
                  <div style="margin-top:14px;">
                    <a href="${prescriptionUrl}" style="display:inline-block;padding:11px 22px;background:#0D3B2E;color:#FAF6EE;text-decoration:none;border-radius:8px;font-size:13px;font-weight:700;">View Prescription Online</a>
                  </div>
                  <div style="margin-top:10px;font-size:12px;color:#4A645B;word-break:break-all;">
                    Prescription link: <a href="${prescriptionUrl}" style="color:#0D3B2E;font-weight:600;text-decoration:underline;">${prescriptionUrl}</a>
                  </div>
                  <div style="margin-top:4px;font-size:11px;color:#6A8078;">
                    Please sign in with your registered Google account to open your prescription securely.
                  </div>
                </div>

                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-bottom:2px solid #0D3B2E;padding-bottom:14px;margin-bottom:16px;">
                  <tr>
                    <td valign="top" style="font-size:12px;color:#355248;line-height:1.5;">
                      <strong style="color:#0D3B2E;font-size:14px;">${safe(input.clinicName || `${input.doctorName} Clinic`)}</strong><br/>
                      ${input.clinicAddress ? `${safe(input.clinicAddress)}<br/>` : ''}
                      ${input.clinicPhone ? `<span style="color:#1B6650;font-weight:600;">Tel: ${safe(input.clinicPhone)}</span>` : ''}
                    </td>
                    <td valign="top" align="right" style="font-size:12px;color:#355248;line-height:1.5;">
                      <strong style="color:#0D3B2E;font-size:15px;">${safe(input.doctorName)}</strong><br/>
                      <span style="color:#1B6650;font-weight:600;">${safe(input.doctorDegree)}</span><br/>
                      Reg No: <strong>${safe(input.doctorRegNumber)}</strong><br/>
                      Date: <strong>${safe(input.date)}</strong>
                    </td>
                  </tr>
                </table>

                <div style="background:#FAF6EE;border:1px solid #E4D9BE;border-radius:10px;padding:12px 14px;margin-bottom:18px;font-size:12px;">
                  <strong>Patient:</strong> ${safe(input.patientName)} &nbsp;|&nbsp;
                  <strong>Age/Gender:</strong> ${safe(input.patientAge)} yrs · ${safe(input.patientGender)} &nbsp;|&nbsp;
                  <strong>Rx ID:</strong> <span style="font-family:monospace;">${safe(input.prescriptionId)}</span>
                </div>

                <div style="margin-bottom:14px;">
                  <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.12em;color:#9E7420;">Diagnosis (Nidana)</div>
                  <div style="font-size:15px;font-weight:700;color:#0D3B2E;margin-top:4px;">${safe(input.diagnosis)}</div>
                </div>

                ${
                  input.notes
                    ? `<div style="margin-bottom:16px;">
                        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.12em;color:#9E7420;">Clinical Notes</div>
                        <div style="font-size:13px;color:#243E35;line-height:1.55;margin-top:4px;white-space:pre-line;">${safe(input.notes)}</div>
                      </div>`
                    : ''
                }

                <div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.12em;color:#9E7420;margin-bottom:6px;">Rx — Prescribed Medicines</div>
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #E4D9BE;border-collapse:collapse;margin-bottom:18px;">
                  <thead>
                    <tr style="background:#0D3B2E;color:#FAF6EE;font-size:11px;text-transform:uppercase;">
                      <th align="left" style="padding:8px 10px;">#</th>
                      <th align="left" style="padding:8px 10px;">Medicine</th>
                      <th align="left" style="padding:8px 10px;">Dose</th>
                      <th align="left" style="padding:8px 10px;">Timing</th>
                      <th align="left" style="padding:8px 10px;">Duration</th>
                    </tr>
                  </thead>
                  <tbody>${medRowsHtml}</tbody>
                </table>

                ${
                  input.dietAdvice
                    ? `<div style="background:#FAF6EE;border:1px solid #E4D9BE;border-radius:10px;padding:12px 14px;margin-bottom:12px;">
                        <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#1B6650;">Diet Advice (Pathya)</div>
                        <div style="font-size:13px;color:#243E35;line-height:1.55;margin-top:4px;">${safe(input.dietAdvice)}</div>
                      </div>`
                    : ''
                }
                ${
                  input.lifestyleAdvice
                    ? `<div style="background:#FAF6EE;border:1px solid #E4D9BE;border-radius:10px;padding:12px 14px;margin-bottom:18px;">
                        <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#1B6650;">Lifestyle Advice (Vihara)</div>
                        <div style="font-size:13px;color:#243E35;line-height:1.55;margin-top:4px;">${safe(input.lifestyleAdvice)}</div>
                      </div>`
                    : ''
                }

                <p style="margin:18px 0 6px;">
                  <a href="${prescriptionUrl}" style="display:inline-block;padding:11px 22px;background:#0D3B2E;color:#FAF6EE;text-decoration:none;border-radius:8px;font-size:13px;font-weight:600;">View &amp; Download Prescription</a>
                </p>
                <p style="margin:0;font-size:11.5px;color:#4A645B;word-break:break-all;">
                  Or copy this link: <a href="${prescriptionUrl}" style="color:#0D3B2E;font-weight:600;">${prescriptionUrl}</a>
                </p>

                <p style="margin:22px 0 0;padding-top:14px;border-top:1px solid #E4D9BE;font-size:11px;color:#5A736A;line-height:1.5;">
                  Sent from <a href="mailto:ayurveez@gmail.com" style="color:#9E7420;text-decoration:none;font-weight:600;">ayurveez@gmail.com</a> · For urgent or emergency symptoms, please visit the nearest hospital.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: { user: smtpUser, pass: smtpPass },
  });

  await transporter.sendMail({
    from: `"Ayurveez Connect" <${smtpFrom}>`,
    to: email,
    replyTo: ADMIN_EMAIL,
    subject,
    text,
    html,
  });

  return { sent: true, configured: true, message: `Prescription emailed to ${email}.` };
}

export async function sendPaymentStatusEmail(input: {
  type: 'verified' | 'rejected';
  patientEmail: string;
  patientName: string;
  bookingId: string;
  doctorName: string;
  date: string;
  slot: string;
  consultationMode?: 'online' | 'clinic';
  clinicName?: string;
  clinicAddress?: string;
  meetingLink?: string;
  totalPayable?: number;
  rejectionReason?: string;
}): Promise<{ sent: boolean; configured: boolean; message: string }> {
  const email = input.patientEmail.trim().toLowerCase();
  if (!isValidEmailAddress(email)) {
    return { sent: false, configured: true, message: 'Patient email address is missing or invalid.' };
  }

  const smtpUser = (process.env.SMTP_USER || ADMIN_EMAIL).trim();
  const smtpFrom = (process.env.SMTP_FROM || ADMIN_EMAIL).trim();
  const smtpPass = (process.env.SMTP_APP_PASSWORD || '').trim();
  const siteUrl = getPublicSiteUrl();

  if (!smtpPass) {
    return {
      sent: false,
      configured: false,
      message: 'SMTP_APP_PASSWORD is not configured on the server yet.',
    };
  }

  const safe = (v: unknown) => escapeHtml(String(v ?? '').trim());
  const amountText =
    typeof input.totalPayable === 'number' && Number.isFinite(input.totalPayable)
      ? `₹${input.totalPayable.toFixed(2)}`
      : '';
  const isClinic = input.consultationMode === 'clinic';
  const safeLink =
    input.meetingLink && /^https?:\/\//i.test(input.meetingLink.trim())
      ? input.meetingLink.trim()
      : '';

  const subject =
    input.type === 'verified'
      ? `Booking Confirmed (${input.bookingId}) — ${input.doctorName} | Ayurveez Connect`
      : `Payment Verification Update (${input.bookingId}) — Ayurveez Connect`;

  const text =
    input.type === 'verified'
      ? [
          `Namaste ${input.patientName},`,
          '',
          'Your payment has been verified and your Ayurvedic consultation is CONFIRMED!',
          '',
          `Booking ID: ${input.bookingId}`,
          `Doctor: ${input.doctorName}`,
          `Date & Time: ${input.date} at ${input.slot}`,
          isClinic
            ? `Mode: Clinic Visit${input.clinicName ? ` — ${input.clinicName}` : ''}${input.clinicAddress ? ` (${input.clinicAddress})` : ''}`
            : 'Mode: Online Consultation',
          amountText ? `Amount Paid: ${amountText}` : '',
          input.meetingLink ? `Meeting Link / Contact: ${input.meetingLink}` : '',
          '',
          `View your appointments: ${siteUrl}`,
          '',
          'Warm regards,',
          'Ayurveez Connect Team (ayurveez@gmail.com)',
        ]
          .filter(Boolean)
          .join('\n')
      : [
          `Namaste ${input.patientName},`,
          '',
          `We could not verify the payment for booking ID ${input.bookingId} (${input.doctorName}, ${input.date} at ${input.slot}).`,
          input.rejectionReason ? `Note: ${input.rejectionReason}` : '',
          amountText ? `Expected Amount: ${amountText}` : '',
          '',
          'If you have already completed the transfer, please reply to this email or contact us at ayurveez@gmail.com with your payment screenshot and booking ID so we can assist you right away.',
          '',
          'Warm regards,',
          'Ayurveez Connect Team (ayurveez@gmail.com)',
        ]
          .filter(Boolean)
          .join('\n');

  const html =
    input.type === 'verified'
      ? `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#FAF6EE;font-family:Arial,Helvetica,sans-serif;color:#102A22;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:28px 14px;background:#FAF6EE;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background:#FFFFFF;border:1px solid #E4D9BE;border-radius:14px;overflow:hidden;">
            <tr>
              <td style="background:#0D3B2E;padding:22px 26px;color:#FAF6EE;border-bottom:3px solid #C49A3B;">
                <div style="font-size:21px;font-weight:700;">Ayurveez Connect</div>
                <div style="font-size:11px;color:#D8B45F;margin-top:3px;letter-spacing:0.14em;text-transform:uppercase;">Payment Verified · Booking Confirmed</div>
              </td>
            </tr>
            <tr>
              <td style="padding:26px;">
                <h1 style="margin:0 0 10px;font-size:20px;color:#0D3B2E;">Namaste ${safe(input.patientName)},</h1>
                <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#243E35;">
                  Great news! Your payment has been verified and your consultation is now <strong>confirmed</strong>.
                </p>
                <div style="background:#FAF6EE;border:1px solid #E4D9BE;border-left:4px solid #1B6650;border-radius:10px;padding:16px 18px;margin-bottom:18px;font-size:13px;line-height:1.8;">
                  <div><strong>Booking ID:</strong> <span style="font-family:monospace;color:#0D3B2E;">${safe(input.bookingId)}</span></div>
                  <div><strong>Doctor:</strong> ${safe(input.doctorName)}</div>
                  <div><strong>Date &amp; Time:</strong> ${safe(input.date)} at ${safe(input.slot)}</div>
                  <div><strong>Mode:</strong> ${isClinic ? `Clinic Visit${input.clinicName ? ` — ${safe(input.clinicName)}` : ''}` : 'Online Consultation'}</div>
                  ${isClinic && input.clinicAddress ? `<div><strong>Clinic Address:</strong> ${safe(input.clinicAddress)}</div>` : ''}
                  ${amountText ? `<div><strong>Amount Paid:</strong> ${safe(amountText)}</div>` : ''}
                </div>
                ${
                  input.meetingLink
                    ? `<div style="background:#E3EFEA;border:1px solid #1B6650;border-radius:10px;padding:14px 16px;margin-bottom:18px;">
                        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.12em;color:#1B6650;margin-bottom:6px;">Consultation Meeting Link</div>
                        ${
                          safeLink
                            ? `<p style="margin:0 0 10px;"><a href="${escapeHtml(safeLink)}" style="display:inline-block;padding:10px 18px;background:#0D3B2E;color:#FAF6EE;text-decoration:none;border-radius:8px;font-size:13px;font-weight:700;">Join Consultation</a></p>
                               <div style="font-size:12px;color:#0D3B2E;word-break:break-all;">${safe(safeLink)}</div>`
                            : `<div style="font-size:13.5px;font-weight:600;color:#0D3B2E;">${safe(input.meetingLink)}</div>`
                        }
                      </div>`
                    : ''
                }
                <p style="margin:18px 0 0;padding-top:14px;border-top:1px solid #E4D9BE;font-size:12px;color:#5A736A;line-height:1.5;">
                  Warm regards,<br/>
                  <strong style="color:#0D3B2E;">Ayurveez Connect Team</strong><br/>
                  <a href="mailto:ayurveez@gmail.com" style="color:#9E7420;text-decoration:none;">ayurveez@gmail.com</a>
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`
      : `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#FAF6EE;font-family:Arial,Helvetica,sans-serif;color:#102A22;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:28px 14px;background:#FAF6EE;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background:#FFFFFF;border:1px solid #E4D9BE;border-radius:14px;overflow:hidden;">
            <tr>
              <td style="background:#0D3B2E;padding:22px 26px;color:#FAF6EE;border-bottom:3px solid #C49A3B;">
                <div style="font-size:21px;font-weight:700;">Ayurveez Connect</div>
                <div style="font-size:11px;color:#D8B45F;margin-top:3px;letter-spacing:0.14em;text-transform:uppercase;">Payment Verification Update</div>
              </td>
            </tr>
            <tr>
              <td style="padding:26px;">
                <h1 style="margin:0 0 10px;font-size:20px;color:#0D3B2E;">Namaste ${safe(input.patientName)},</h1>
                <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#243E35;">
                  We could not verify the payment for booking ID <strong style="font-family:monospace;">${safe(input.bookingId)}</strong> with <strong>${safe(input.doctorName)}</strong> (${safe(input.date)} at ${safe(input.slot)}).
                </p>
                ${
                  input.rejectionReason
                    ? `<div style="background:#FFF1F2;border:1px solid #FECDD3;border-radius:10px;padding:12px 14px;margin-bottom:14px;font-size:13px;color:#9F1239;">
                        <strong>Note:</strong> ${safe(input.rejectionReason)}
                      </div>`
                    : ''
                }
                <p style="margin:0 0 18px;font-size:13.5px;line-height:1.6;color:#243E35;">
                  If you have already made the payment${amountText ? ` (${safe(amountText)})` : ''}, please contact us immediately at
                  <a href="mailto:ayurveez@gmail.com" style="color:#0D3B2E;font-weight:700;">ayurveez@gmail.com</a>
                  with your booking ID and payment screenshot so our team can resolve this quickly.
                </p>
                <p style="margin:18px 0 0;padding-top:14px;border-top:1px solid #E4D9BE;font-size:12px;color:#5A736A;line-height:1.5;">
                  Warm regards,<br/>
                  <strong style="color:#0D3B2E;">Ayurveez Connect Team</strong><br/>
                  <a href="mailto:ayurveez@gmail.com" style="color:#9E7420;text-decoration:none;">ayurveez@gmail.com</a>
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: { user: smtpUser, pass: smtpPass },
  });

  await transporter.sendMail({
    from: `"Ayurveez Connect" <${smtpFrom}>`,
    to: email,
    replyTo: ADMIN_EMAIL,
    subject,
    text,
    html,
  });

  return {
    sent: true,
    configured: true,
    message:
      input.type === 'verified'
        ? `Confirmation email sent to ${email}.`
        : `Rejection email sent to ${email}.`,
  };
}
