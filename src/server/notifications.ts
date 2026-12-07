import nodemailer from 'nodemailer';
import { db } from '../db/index.ts';
import { emailNotifications } from '../db/schema.ts';

export interface NotificationPayload {
  recipientEmail: string;
  subject: string;
  bodyText: string;
  eventType: string;
}

export async function dispatchAutomatedEmail(payload: NotificationPayload) {
  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  const smtpPort = Number(process.env.SMTP_PORT || '587');
  const smtpFrom = process.env.SMTP_FROM?.trim() || 'reservations@savannatable.co.ke';

  let deliveryMode: 'smtp' | 'logged_preview' = 'logged_preview';
  let status = 'sent';

  if (smtpHost && smtpUser && smtpPass) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      });

      await transporter.sendMail({
        from: smtpFrom,
        to: payload.recipientEmail,
        subject: payload.subject,
        text: payload.bodyText,
      });
      deliveryMode = 'smtp';
    } catch (error) {
      console.error('SMTP email dispatch failed, recording fallback log:', error);
      status = 'smtp_fallback_logged';
    }
  }

  const [saved] = await db
    .insert(emailNotifications)
    .values({
      recipientEmail: payload.recipientEmail,
      subject: payload.subject,
      bodyPreview: payload.bodyText,
      eventType: payload.eventType,
      deliveryMode,
      status,
    })
    .returning();

  return saved;
}
