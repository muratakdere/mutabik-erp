import { PasswordService } from './password.service';

describe('PasswordService', () => {
  let service: PasswordService;

  beforeEach(() => {
    service = new PasswordService();
  });

  it('hashes and verifies a password', async () => {
    const hash = await service.hash('strong-password');

    expect(hash).not.toBe('strong-password');
    expect(hash.startsWith('scrypt$')).toBe(true);
    await expect(service.verify('strong-password', hash)).resolves.toBe(true);
    await expect(service.verify('wrong-password', hash)).resolves.toBe(false);
  });
});
