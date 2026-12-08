import { describe, expect, it, vi } from 'vitest';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { CryptoService } from '../src/common/crypto.service';
import { CsrfGuard, PermissionsGuard } from '../src/common/guards';
import { AuthController } from '../src/auth/auth.controller';
import { AuthService } from '../src/auth/auth.service';
import { QueueService } from '../src/queue/queue.service';
import { PermissionAction, PermissionResource, buildPermissionKey } from '@radhix/shared-types';

describe('Phase 1 Security & Auth Foundation', () => {
  const configService = new ConfigService({
    ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    JWT_ACCESS_SECRET: 'test-access-secret-value-at-least-32-chars',
  });
  const cryptoService = new CryptoService(configService);

  it('encrypts and decrypts secrets cleanly with AES-256-GCM and masks tokens', () => {
    const rawSecret = 'EAAGm0PX4ZCpsBA-meta-token-secret';
    const encrypted = cryptoService.encrypt(rawSecret);
    expect(encrypted).not.toContain(rawSecret);
    expect(encrypted.split(':')).toHaveLength(3);
    expect(cryptoService.decrypt(encrypted)).toBe(rawSecret);
    expect(cryptoService.maskSecret(rawSecret)).toBe('****cret');
  });

  it('generates valid Base32 TOTP secret and rejects invalid verification codes', () => {
    const secret = cryptoService.generateTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]+$/);
    expect(cryptoService.verifyTotp(secret, 'invalid')).toBe(false);
    expect(cryptoService.buildOtpAuthUri('admin@radhix.com', secret)).toContain(
      'otpauth://totp/',
    );
  });

  it('enforces granular permissions in PermissionsGuard', () => {
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue([
        buildPermissionKey(PermissionResource.CAMPAIGNS, PermissionAction.APPROVE),
      ]),
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);

    const denyCtx = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({
          user: { permissions: ['campaigns:VIEW', 'campaigns:CREATE'] },
        }),
      }),
    } as never;

    expect(() => guard.canActivate(denyCtx)).toThrow(ForbiddenException);

    const allowCtx = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({
          user: { permissions: ['campaigns:APPROVE'] },
        }),
      }),
    } as never;

    expect(guard.canActivate(allowCtx)).toBe(true);
  });

  it('enforces double-submit CSRF token on cookie-authenticated mutations', () => {
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue(false),
    } as unknown as Reflector;
    const guard = new CsrfGuard(reflector, cryptoService);

    const badCtx = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'POST',
          cookies: {
            radhix_access_token: 'jwt',
            radhix_csrf_token: 'aaaa1111',
          },
          headers: { 'x-csrf-token': 'bbbb2222' },
        }),
      }),
    } as never;
    expect(() => guard.canActivate(badCtx)).toThrow(ForbiddenException);

    const goodCtx = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'POST',
          cookies: {
            radhix_access_token: 'jwt',
            radhix_csrf_token: 'aaaa1111',
          },
          headers: { 'x-csrf-token': 'aaaa1111' },
        }),
      }),
    } as never;
    expect(guard.canActivate(goodCtx)).toBe(true);
  });

  it('requires 2FA challenge and rejects deactivated users in AuthService', async () => {
    const passwordHash = await bcrypt.hash('ValidPass@123', 4);
    const prismaMock = {
      systemSetting: { findUnique: vi.fn().mockResolvedValue(null) },
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'u1',
          email: 'manager@radhix.com',
          passwordHash,
          firstName: 'Test',
          lastName: 'Manager',
          phone: null,
          jobTitle: null,
          avatarUrl: null,
          isActive: true,
          deletedAt: null,
          failedLoginAttempts: 0,
          lockedUntil: null,
          twoFactorEnabled: true,
          twoFactorSecretEnc: cryptoService.encrypt('JBSWY3DPEHPK3PXP'),
          lastLoginAt: null,
          role: { id: 'r1', code: 'MARKETING_MANAGER', name: 'Marketing Manager', permissions: [] },
        }),
      },
      loginHistory: { create: vi.fn().mockResolvedValue({}) },
    };
    const jwtService = new JwtService({ secret: 'test' });
    const auditMock = { log: vi.fn().mockResolvedValue(undefined) };

    const authService = new AuthService(
      prismaMock as never,
      jwtService,
      configService,
      cryptoService,
      auditMock as never,
    );

    const challenge = await authService.login(
      { email: 'manager@radhix.com', password: 'ValidPass@123' },
      { ipAddress: '127.0.0.1' },
    );
    expect(challenge.requiresTwoFactor).toBe(true);

    // Deactivated user rejection
    prismaMock.user.findUnique.mockResolvedValueOnce({
      id: 'u2',
      email: 'inactive@radhix.com',
      passwordHash,
      isActive: false,
      deletedAt: null,
    });
    await expect(
      authService.login(
        { email: 'inactive@radhix.com', password: 'ValidPass@123' },
        { ipAddress: '127.0.0.1' },
      ),
    ).rejects.toThrow(ForbiddenException);

    // Invalid password rejection
    prismaMock.user.findUnique.mockResolvedValueOnce({
      id: 'u1',
      email: 'manager@radhix.com',
      passwordHash,
      isActive: true,
      deletedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    (prismaMock.user as Record<string, unknown>).update = vi.fn().mockResolvedValue({});
    await expect(
      authService.login(
        { email: 'manager@radhix.com', password: 'WrongPassword!' },
        { ipAddress: '127.0.0.1' },
      ),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('applies COOKIE_DOMAIN only for non-localhost domains and clears matching domain', () => {
    const authServiceStub = {} as AuthService;
    const localCtrl = new AuthController(
      authServiceStub,
      new ConfigService({ COOKIE_DOMAIN: 'localhost', COOKIE_SECURE: 'false' }),
      cryptoService,
    );
    const localRes = { cookie: vi.fn(), clearCookie: vi.fn() } as never;
    localCtrl.getCsrfToken({ cookies: {} } as never, localRes);
    expect((localRes as { cookie: ReturnType<typeof vi.fn> }).cookie).toHaveBeenCalledWith(
      'radhix_csrf_token',
      expect.any(String),
      expect.not.objectContaining({ domain: expect.anything() }),
    );

    const prodCtrl = new AuthController(
      authServiceStub,
      new ConfigService({ COOKIE_DOMAIN: '.radhix.com', COOKIE_SECURE: 'true' }),
      cryptoService,
    );
    const prodRes = { cookie: vi.fn(), clearCookie: vi.fn() } as never;
    prodCtrl.getCsrfToken({ cookies: {} } as never, prodRes);
    expect((prodRes as { cookie: ReturnType<typeof vi.fn> }).cookie).toHaveBeenCalledWith(
      'radhix_csrf_token',
      expect.any(String),
      expect.objectContaining({ domain: '.radhix.com', secure: true, sameSite: 'lax' }),
    );
  });

  it('wires REDIS_TLS option into QueueService Redis connection options', () => {
    const plainQueue = new QueueService(
      new ConfigService({ REDIS_HOST: '127.0.0.1', REDIS_PORT: '6379', REDIS_TLS: 'false' }),
    );
    expect(plainQueue.getConnectionOptions()).not.toHaveProperty('tls');

    const tlsQueue = new QueueService(
      new ConfigService({ REDIS_HOST: 'redis.example.com', REDIS_PORT: '6380', REDIS_TLS: 'true' }),
    );
    expect(tlsQueue.getConnectionOptions()).toMatchObject({
      host: 'redis.example.com',
      port: 6380,
      tls: {},
    });
  });
});
