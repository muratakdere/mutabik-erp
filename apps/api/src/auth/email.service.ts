import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { Transporter } from 'nodemailer';

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

@Injectable()
export class EmailService {
  private readonly transporter: Transporter;
  private readonly from: string;
  private readonly webBaseUrl: string;

  constructor(configService: ConfigService) {
    const port = Number(configService.get<string>('EMAIL_SMTP_PORT', '1025'));
    const user = configService.get<string>('EMAIL_SMTP_USER');
    const password = configService.get<string>('EMAIL_SMTP_PASSWORD');
    const isProduction = configService.get<string>('NODE_ENV') === 'production';

    this.transporter = nodemailer.createTransport({
      host: configService.get<string>('EMAIL_SMTP_HOST', 'localhost'),
      port,
      secure: port === 465,
      requireTLS: isProduction && port !== 465,
      ...(user && password ? { auth: { user, pass: password } } : {}),
      connectionTimeout: 5_000,
      greetingTimeout: 5_000,
      socketTimeout: 10_000,
    });
    this.from = configService.get<string>(
      'EMAIL_FROM',
      'Mutabık <no-reply@mutabik.local>',
    );
    this.webBaseUrl = configService.get<string>(
      'WEB_BASE_URL',
      'http://localhost:3001',
    );
  }

  async sendPasswordResetEmail(email: string, firstName: string, token: string) {
    const resetUrl = new URL('/reset-password', this.webBaseUrl);
    resetUrl.hash = new URLSearchParams({ token }).toString();
    const safeFirstName = escapeHtml(firstName);

    await this.transporter.sendMail({
      from: this.from,
      to: email,
      subject: 'Mutabık şifre sıfırlama bağlantısı',
      text: [
        `Merhaba ${firstName},`,
        '',
        'Şifreni sıfırlamak için aşağıdaki bağlantıyı aç:',
        resetUrl.toString(),
        '',
        'Bu bağlantı 30 dakika geçerlidir ve yalnızca bir kez kullanılabilir.',
        'Bu isteği sen başlatmadıysan bu e-postayı yok sayabilirsin.',
      ].join('\n'),
      html: `<p>Merhaba ${safeFirstName},</p><p>Şifreni sıfırlamak için <a href="${resetUrl.toString()}">bağlantıyı aç</a>.</p><p>Bağlantı 30 dakika geçerlidir ve yalnızca bir kez kullanılabilir.</p><p>Bu isteği sen başlatmadıysan bu e-postayı yok sayabilirsin.</p>`,
    });
  }

  async sendVerificationEmail(email: string, firstName: string, token: string) {
    const verificationUrl = new URL('/verify-email', this.webBaseUrl);
    verificationUrl.hash = new URLSearchParams({ token }).toString();
    const safeFirstName = escapeHtml(firstName);

    await this.transporter.sendMail({
      from: this.from,
      to: email,
      subject: 'Mutabık e-posta adresini doğrula',
      text: [
        `Merhaba ${firstName},`,
        '',
        'Mutabık hesabını etkinleştirmek için aşağıdaki bağlantıyı aç:',
        verificationUrl.toString(),
        '',
        'Bu bağlantı 24 saat geçerlidir ve bir kez kullanılabilir.',
        'Bu kaydı sen başlatmadıysan bu e-postayı yok sayabilirsin.',
      ].join('\n'),
      html: `<p>Merhaba ${safeFirstName},</p><p>Mutabık hesabını etkinleştirmek için bu bağlantıyı kullan:</p><p><a href="${verificationUrl.toString()}">E-posta adresimi doğrula</a></p><p>Bağlantı 24 saat geçerlidir ve bir kez kullanılabilir.</p><p>Bu kaydı sen başlatmadıysan bu e-postayı yok sayabilirsin.</p>`,
    });
  }

  async sendInvitationEmail(email: string, organizationName: string, token: string) {
    const invitationUrl = new URL('/accept-invitation', this.webBaseUrl);
    invitationUrl.hash = new URLSearchParams({ token }).toString();
    const safeOrganizationName = escapeHtml(organizationName);

    await this.transporter.sendMail({
      from: this.from,
      to: email,
      subject: 'Mutabık şirket daveti',
      text: [
        `${organizationName} şirketine davet edildin.`,
        '',
        'Daveti incelemek için aşağıdaki bağlantıyı aç:',
        invitationUrl.toString(),
        '',
        'Bağlantı 7 gün geçerlidir. Bu daveti beklemiyorsan e-postayı yok sayabilirsin.',
      ].join('\n'),
      html: `<p>${safeOrganizationName} şirketine davet edildin.</p><p><a href="${invitationUrl.toString()}">Daveti incele</a></p><p>Bağlantı 7 gün geçerlidir. Bu daveti beklemiyorsan e-postayı yok sayabilirsin.</p>`,
    });
  }
}
