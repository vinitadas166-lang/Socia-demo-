import { Injectable } from '@nestjs/common';
import { EmailInterface } from '@gitroom/nestjs-libraries/emails/email.interface';
import { ResendProvider } from '@gitroom/nestjs-libraries/emails/resend.provider';
import { EmptyProvider } from '@gitroom/nestjs-libraries/emails/empty.provider';
import { NodeMailerProvider } from '@gitroom/nestjs-libraries/emails/node.mailer.provider';
import { SesProvider } from '@gitroom/nestjs-libraries/emails/ses.provider';
import { TemporalService } from 'nestjs-temporal-core';
import { timer } from '@gitroom/helpers/utils/timer';
import { randomUUID } from 'crypto';

@Injectable()
export class EmailService {
  emailService: EmailInterface;
  constructor(private _temporalService: TemporalService) {
    this.emailService = this.selectProvider(process.env.EMAIL_PROVIDER!);
    console.log('Email service provider:', this.emailService.name);
    for (const key of this.emailService.validateEnvKeys) {
      if (!process.env[key]) {
        console.error(`Missing environment variable: ${key}`);
      }
    }
  }

  hasProvider() {
    return !(this.emailService instanceof EmptyProvider);
  }

  selectProvider(provider: string) {
    switch (provider) {
      case 'resend':
        return new ResendProvider();
      case 'nodemailer':
        return new NodeMailerProvider();
      case 'ses':
        return new SesProvider();
      default:
        return new EmptyProvider();
    }
  }

  async sendEmail(
    to: string,
    subject: string,
    html: string,
    addTo: 'top' | 'bottom',
    replyTo?: string
  ) {
    if (!to || !subject) {
      return;
    }

    return this._temporalService.client
      .getRawClient()
      ?.workflow.start('sendSingleEmailWorkflow', {
        taskQueue: 'main',
        workflowId: `send_email_${randomUUID()}`,
        args: [{ to, subject, html, replyTo, addTo }],
      });
  }

  async sendEmailSync(
    to: string,
    subject: string,
    html: string,
    replyTo?: string
  ) {
    if (to.indexOf('@') === -1) {
      return;
    }

    if (!process.env.EMAIL_FROM_ADDRESS || !process.env.EMAIL_FROM_NAME) {
      console.log(
        'Email sender information not found in environment variables'
      );
      return;
    }

    const settingsUrl = `${process.env.FRONTEND_URL}/settings`;
    // Mail clients show an unsubscribe link next to the sender, it opens the
    // settings where the email notifications can be turned off
    const headers = process.env.FRONTEND_URL
      ? { 'List-Unsubscribe': `<${settingsUrl}>` }
      : undefined;

    const brandName = process.env.EMAIL_FROM_NAME || 'SOCIA';
    const modifiedHtml = `
    <div style="
        background-color: #f4f6fa;
        font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        padding: 32px 16px;
    ">
        <div style="
            background-color: #ffffff;
            border: 1px solid #e2e8f0;
            border-radius: 12px;
            box-shadow: 0 10px 25px -5px rgba(15, 23, 42, 0.08);
            max-width: 600px;
            margin: 0 auto;
            overflow: hidden;
        ">
            <div style="
                background: linear-gradient(135deg, #1d4ed8 0%, #2563eb 55%, #0ea5e9 100%);
                padding: 20px 32px;
                color: #ffffff;
            ">
                <div style="font-size: 20px; font-weight: 800; letter-spacing: 0.16em;">SOCIA</div>
                <div style="font-size: 12px; opacity: 0.9; margin-top: 2px;">All Your Socials. One Place.</div>
            </div>
            <div style="padding: 32px;">
                <h1 style="
                    font-size: 22px;
                    font-weight: 700;
                    margin: 0 0 16px 0;
                    text-align: left;
                    color: #0f172a;
                ">${subject}</h1>

                <div style="
                    margin-bottom: 28px;
                    color: #334155;
                    font-size: 15px;
                    line-height: 1.65;
                ">
                    ${html}
                </div>

                <div style="
                    border-top: 1px solid #e2e8f0;
                    padding-top: 16px;
                ">
                    <div style="
                        font-size: 14px;
                        font-weight: 700;
                        color: #0f172a;
                    ">${brandName}</div>
                    <div style="font-size: 12px; color: #64748b; margin-top: 4px;">
                      All Your Socials. One Place. &middot; Manage your notification preferences in your <a href="${settingsUrl}" style="color: #2563eb; text-decoration: underline;">account settings</a>.
                    </div>
                </div>
            </div>
        </div>
    </div>
    `;

    let lastErr: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const sends = await this.emailService.sendEmail(
          to,
          subject,
          modifiedHtml,
          process.env.EMAIL_FROM_NAME,
          process.env.EMAIL_FROM_ADDRESS,
          replyTo,
          headers
        );
        console.log(sends);
        return;
      } catch (err) {
        lastErr = err;
        console.log(`Email attempt ${attempt + 1}/3 failed:`, err);
        if (attempt < 2) {
          await timer(700);
        }
      }
    }
    console.log(`Email to ${to} failed after 3 attempts:`, lastErr);
  }
}
