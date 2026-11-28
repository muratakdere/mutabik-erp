import { ConfigService } from '@nestjs/config';

const mockSendMail = jest.fn();
jest.mock('nodemailer', () => ({
  __esModule: true,
  default: {
    createTransport: jest.fn(() => ({ sendMail: mockSendMail })),
  },
}));

import { EmailService } from './email.service';

describe('EmailService', () => {
  beforeEach(() => mockSendMail.mockReset().mockResolvedValue({ messageId: 'mail-1' }));

  it('sends a verification link and escapes the user name in HTML', async () => {
    const values: Record<string, string> = {
      EMAIL_SMTP_HOST: 'mailpit',
      EMAIL_SMTP_PORT: '1025',
      EMAIL_FROM: 'Mutabık <no-reply@mutabik.local>',
      WEB_BASE_URL: 'http://localhost:3001',
      NODE_ENV: 'development',
    };
    const config = { get: (key: string, fallback?: string) => values[key] ?? fallback };
    const service = new EmailService(config as unknown as ConfigService);

    await service.sendVerificationEmail(
      'ada@example.test',
      '<Ada & Co>',
      'A'.repeat(43),
    );

    expect(mockSendMail).toHaveBeenCalledWith(expect.objectContaining({
      to: 'ada@example.test',
      text: expect.stringContaining(`#token=${'A'.repeat(43)}`),
      html: expect.stringContaining('&lt;Ada &amp; Co&gt;'),
    }));
  });

  it('sends a password reset link in the URL fragment', async () => {
    const config = { get: (key: string, fallback?: string) => ({
      WEB_BASE_URL: 'http://localhost:3001', EMAIL_SMTP_HOST: 'mailpit',
      EMAIL_SMTP_PORT: '1025', NODE_ENV: 'development',
    })[key] ?? fallback };
    const service = new EmailService(config as unknown as ConfigService);

    await service.sendPasswordResetEmail('ada@example.test', '<Ada>', 'B'.repeat(43));
    expect(mockSendMail).toHaveBeenCalledWith(expect.objectContaining({
      to: 'ada@example.test',
      text: expect.stringContaining(`/reset-password#token=${'B'.repeat(43)}`),
      html: expect.stringContaining('&lt;Ada&gt;'),
    }));
  });

  it('sends an invitation link and escapes the organization name', async () => {
    const config = { get: (key: string, fallback?: string) => ({
      WEB_BASE_URL: 'http://localhost:3001', EMAIL_SMTP_HOST: 'mailpit',
      EMAIL_SMTP_PORT: '1025', NODE_ENV: 'development',
    })[key] ?? fallback };
    const service = new EmailService(config as unknown as ConfigService);
    await service.sendInvitationEmail('ada@example.test', '<Acme & Co>', 'C'.repeat(43));
    expect(mockSendMail).toHaveBeenCalledWith(expect.objectContaining({
      to: 'ada@example.test',
      text: expect.stringContaining(`/accept-invitation#token=${'C'.repeat(43)}`),
      html: expect.stringContaining('&lt;Acme &amp; Co&gt;'),
    }));
  });
});
