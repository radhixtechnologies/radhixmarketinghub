import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import * as QRCode from 'qrcode';
import { AuthenticatedUserProfile } from '@radhix/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { CryptoService } from '../common/crypto.service';
import { AuditService } from '../audit/audit.service';

export interface AuthSessionResult {
  requiresTwoFactor?: boolean;
  user?: AuthenticatedUserProfile;
  accessToken?: string;
  refreshToken?: string;
  csrfToken?: string;
  accessTtlMinutes?: number;
  refreshTtlDays?: number;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly cryptoService: CryptoService,
    private readonly auditService: AuditService,
  ) {}

  async login(
    input: { email: string; password: string; totpCode?: string },
    meta: { ipAddress?: string; userAgent?: string },
  ): Promise<AuthSessionResult> {
    const email = input.email.trim().toLowerCase();
    const settings = await this.prisma.systemSetting.findUnique({ where: { key: 'GLOBAL' } });
    const maxAttempts = settings?.maxFailedLoginAttempts ?? 5;
    const lockoutMinutes = settings?.lockoutDurationMinutes ?? 15;
    const accessTtlMinutes = settings?.sessionTimeoutMinutes ?? 15;
    const refreshTtlDays = settings?.refreshSessionDays ?? 7;

    const user = await this.prisma.user.findUnique({
      where: { email },
      include: {
        role: {
          include: {
            permissions: {
              include: { permission: true },
            },
          },
        },
      },
    });

    if (!user || user.deletedAt) {
      await this.recordLoginAttempt(null, email, false, 'INVALID_CREDENTIALS', meta);
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
    }

    if (!user.isActive) {
      await this.recordLoginAttempt(user.id, email, false, 'ACCOUNT_DEACTIVATED', meta);
      throw new ForbiddenException({
        code: 'ACCOUNT_DEACTIVATED',
        message: 'Your employee account has been deactivated. Contact Super Admin.',
      });
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      await this.recordLoginAttempt(user.id, email, false, 'ACCOUNT_LOCKED', meta);
      throw new ForbiddenException({
        code: 'ACCOUNT_LOCKED',
        message: `Account temporarily locked due to failed attempts. Try again after ${user.lockedUntil.toISOString()}.`,
      });
    }

    const passwordMatches = await bcrypt.compare(input.password, user.passwordHash);
    if (!passwordMatches) {
      const nextAttempts = user.failedLoginAttempts + 1;
      const shouldLock = nextAttempts >= maxAttempts;
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: shouldLock ? 0 : nextAttempts,
          lockedUntil: shouldLock
            ? new Date(Date.now() + lockoutMinutes * 60 * 1000)
            : null,
        },
      });
      await this.recordLoginAttempt(user.id, email, false, 'INVALID_PASSWORD', meta);
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
    }

    if (user.twoFactorEnabled) {
      const code = (input.totpCode || '').trim();
      if (!code) {
        return { requiresTwoFactor: true };
      }
      if (!user.twoFactorSecretEnc) {
        throw new BadRequestException('Two-factor configuration is incomplete');
      }
      const secret = this.cryptoService.decrypt(user.twoFactorSecretEnc);
      const validTotp = this.cryptoService.verifyTotp(secret, code);
      if (!validTotp) {
        await this.recordLoginAttempt(user.id, email, false, 'INVALID_2FA_CODE', meta);
        throw new UnauthorizedException({
          code: 'INVALID_2FA_CODE',
          message: 'Invalid 6-digit authenticator code',
        });
      }
    }

    // Create session & reset lockout
    const rawRefreshToken = this.cryptoService.randomToken(48);
    const refreshTokenHash = this.cryptoService.sha256(rawRefreshToken);
    const refreshExpiresAt = new Date(Date.now() + refreshTtlDays * 24 * 60 * 60 * 1000);

    const session = await this.prisma.userSession.create({
      data: {
        userId: user.id,
        refreshTokenHash,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
        expiresAt: refreshExpiresAt,
      },
    });

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
      },
    });

    await this.recordLoginAttempt(user.id, email, true, null, meta);
    await this.auditService.log({
      userId: user.id,
      action: 'LOGIN',
      resource: 'auth',
      resourceId: session.id,
      summary: `${user.email} signed in to Radhix Marketing Hub`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    const accessToken = await this.signAccessToken(user.id, user.email, session.id, accessTtlMinutes);
    const csrfToken = this.cryptoService.randomToken(24);

    return {
      requiresTwoFactor: false,
      user: this.serializeUser(user),
      accessToken,
      refreshToken: rawRefreshToken,
      csrfToken,
      accessTtlMinutes,
      refreshTtlDays,
    };
  }

  async refresh(
    rawRefreshToken: string | undefined,
    meta: { ipAddress?: string; userAgent?: string },
  ): Promise<AuthSessionResult> {
    if (!rawRefreshToken) {
      throw new UnauthorizedException({
        code: 'REFRESH_MISSING',
        message: 'Refresh token missing',
      });
    }

    const tokenHash = this.cryptoService.sha256(rawRefreshToken);
    const existingSession = await this.prisma.userSession.findUnique({
      where: { refreshTokenHash: tokenHash },
      include: {
        user: {
          include: {
            role: {
              include: {
                permissions: { include: { permission: true } },
              },
            },
          },
        },
      },
    });

    if (
      !existingSession ||
      existingSession.revokedAt ||
      existingSession.expiresAt <= new Date() ||
      !existingSession.user.isActive ||
      existingSession.user.deletedAt
    ) {
      throw new UnauthorizedException({
        code: 'REFRESH_INVALID',
        message: 'Session is no longer valid',
      });
    }

    const settings = await this.prisma.systemSetting.findUnique({ where: { key: 'GLOBAL' } });
    const accessTtlMinutes = settings?.sessionTimeoutMinutes ?? 15;
    const refreshTtlDays = settings?.refreshSessionDays ?? 7;

    // Rotate refresh token atomically
    const nextRefreshToken = this.cryptoService.randomToken(48);
    const nextHash = this.cryptoService.sha256(nextRefreshToken);
    const nextExpiresAt = new Date(Date.now() + refreshTtlDays * 24 * 60 * 60 * 1000);

    await this.prisma.userSession.update({
      where: { id: existingSession.id },
      data: {
        refreshTokenHash: nextHash,
        expiresAt: nextExpiresAt,
        lastUsedAt: new Date(),
        ipAddress: meta.ipAddress ?? existingSession.ipAddress,
        userAgent: meta.userAgent ?? existingSession.userAgent,
      },
    });

    const accessToken = await this.signAccessToken(
      existingSession.user.id,
      existingSession.user.email,
      existingSession.id,
      accessTtlMinutes,
    );
    const csrfToken = this.cryptoService.randomToken(24);

    return {
      user: this.serializeUser(existingSession.user),
      accessToken,
      refreshToken: nextRefreshToken,
      csrfToken,
      accessTtlMinutes,
      refreshTtlDays,
    };
  }

  async logout(
    userId: string | undefined,
    rawRefreshToken: string | undefined,
    meta: { ipAddress?: string; userAgent?: string },
  ): Promise<void> {
    if (rawRefreshToken) {
      const tokenHash = this.cryptoService.sha256(rawRefreshToken);
      await this.prisma.userSession.updateMany({
        where: { refreshTokenHash: tokenHash, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    if (userId) {
      await this.auditService.log({
        userId,
        action: 'LOGOUT',
        resource: 'auth',
        summary: 'User logged out',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
    }
  }

  async forgotPassword(
    emailInput: string,
    meta: { ipAddress?: string; userAgent?: string },
  ): Promise<{ message: string }> {
    const email = emailInput.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });

    if (user && user.isActive && !user.deletedAt) {
      const rawToken = this.cryptoService.randomToken(32);
      const tokenHash = this.cryptoService.sha256(rawToken);
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

      await this.prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt,
        },
      });

      await this.auditService.log({
        userId: user.id,
        action: 'PASSWORD_RESET_REQUESTED',
        resource: 'auth',
        summary: `Password reset requested for ${email}`,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      // Dispatch email via Outbox/SES when configured; never log raw token in production
      this.logger.log(`Password reset token generated for userId=${user.id} (expires ${expiresAt.toISOString()})`);
    }

    return {
      message:
        'If an active Radhix Technologies account matches that email, password reset instructions have been processed.',
    };
  }

  async resetPassword(
    token: string,
    newPassword: string,
    meta: { ipAddress?: string; userAgent?: string },
  ): Promise<{ message: string }> {
    const tokenHash = this.cryptoService.sha256(token);
    const resetRecord = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!resetRecord || resetRecord.usedAt || resetRecord.expiresAt <= new Date()) {
      throw new BadRequestException({
        code: 'INVALID_RESET_TOKEN',
        message: 'Password reset link is invalid or expired',
      });
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: resetRecord.userId },
        data: {
          passwordHash,
          passwordChangedAt: new Date(),
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      }),
      this.prisma.passwordResetToken.update({
        where: { id: resetRecord.id },
        data: { usedAt: new Date() },
      }),
      this.prisma.userSession.updateMany({
        where: { userId: resetRecord.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await this.auditService.log({
      userId: resetRecord.userId,
      action: 'PASSWORD_RESET_COMPLETED',
      resource: 'auth',
      summary: `Password reset completed for ${resetRecord.user.email}`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { message: 'Password has been reset successfully. Please sign in.' };
  }

  async changePassword(
    userId: string,
    input: { currentPassword: string; newPassword: string },
    meta: { ipAddress?: string; userAgent?: string },
  ): Promise<{ message: string }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    const valid = await bcrypt.compare(input.currentPassword, user.passwordHash);
    if (!valid) {
      throw new BadRequestException({
        code: 'INVALID_CURRENT_PASSWORD',
        message: 'Current password is incorrect',
      });
    }

    const passwordHash = await bcrypt.hash(input.newPassword, 12);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { passwordHash, passwordChangedAt: new Date() },
      }),
      this.prisma.userSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await this.auditService.log({
      userId,
      action: 'PASSWORD_CHANGED',
      resource: 'auth',
      summary: 'User updated account password',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { message: 'Password updated successfully. Please re-authenticate on other devices.' };
  }

  async setupTwoFactor(userId: string): Promise<{ qrCodeDataUrl: string; manualKey: string }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('User not found');

    const secret = this.cryptoService.generateTotpSecret();
    const encrypted = this.cryptoService.encrypt(secret);

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        twoFactorSecretEnc: encrypted,
      },
    });

    const otpAuthUri = this.cryptoService.buildOtpAuthUri(user.email, secret);
    const qrCodeDataUrl = await QRCode.toDataURL(otpAuthUri);

    return {
      qrCodeDataUrl,
      manualKey: secret,
    };
  }

  async enableTwoFactor(
    userId: string,
    code: string,
    meta: { ipAddress?: string; userAgent?: string },
  ): Promise<{ twoFactorEnabled: boolean }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.twoFactorSecretEnc) {
      throw new BadRequestException('Initialize two-factor setup first');
    }

    const secret = this.cryptoService.decrypt(user.twoFactorSecretEnc);
    if (!this.cryptoService.verifyTotp(secret, code)) {
      throw new BadRequestException({
        code: 'INVALID_2FA_CODE',
        message: 'Verification code is invalid or expired',
      });
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: { twoFactorEnabled: true },
    });

    await this.auditService.log({
      userId,
      action: '2FA_ENABLED',
      resource: 'auth',
      summary: 'Enabled two-factor authentication',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { twoFactorEnabled: true };
  }

  async disableTwoFactor(
    userId: string,
    code: string,
    meta: { ipAddress?: string; userAgent?: string },
  ): Promise<{ twoFactorEnabled: boolean }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.twoFactorEnabled || !user.twoFactorSecretEnc) {
      throw new BadRequestException('Two-factor authentication is not enabled');
    }

    const secret = this.cryptoService.decrypt(user.twoFactorSecretEnc);
    if (!this.cryptoService.verifyTotp(secret, code)) {
      throw new BadRequestException({
        code: 'INVALID_2FA_CODE',
        message: 'Verification code is invalid or expired',
      });
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        twoFactorEnabled: false,
        twoFactorSecretEnc: null,
      },
    });

    await this.auditService.log({
      userId,
      action: '2FA_DISABLED',
      resource: 'auth',
      summary: 'Disabled two-factor authentication',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { twoFactorEnabled: false };
  }

  async getLoginHistory(userId: string, limit = 25) {
    return this.prisma.loginHistory.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  async getActiveSessions(userId: string) {
    return this.prisma.userSession.findMany({
      where: {
        userId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      select: {
        id: true,
        ipAddress: true,
        userAgent: true,
        lastUsedAt: true,
        expiresAt: true,
        createdAt: true,
      },
      orderBy: { lastUsedAt: 'desc' },
    });
  }

  async revokeSession(userId: string, sessionId: string): Promise<{ revoked: boolean }> {
    const result = await this.prisma.userSession.updateMany({
      where: { id: sessionId, userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { revoked: result.count > 0 };
  }

  private async signAccessToken(
    userId: string,
    email: string,
    sessionId: string,
    ttlMinutes: number,
  ): Promise<string> {
    return this.jwtService.signAsync(
      { sub: userId, email, sessionId },
      {
        secret: this.configService.get<string>('JWT_ACCESS_SECRET') || 'dev-access-secret',
        expiresIn: `${ttlMinutes}m`,
      },
    );
  }

  private async recordLoginAttempt(
    userId: string | null,
    email: string,
    success: boolean,
    failureReason: string | null,
    meta: { ipAddress?: string; userAgent?: string },
  ): Promise<void> {
    await this.prisma.loginHistory.create({
      data: {
        userId,
        email,
        success,
        failureReason,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
      },
    });
  }

  private serializeUser(user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    phone: string | null;
    jobTitle: string | null;
    avatarUrl: string | null;
    isActive: boolean;
    twoFactorEnabled: boolean;
    lastLoginAt: Date | null;
    role: {
      id: string;
      code: string;
      name: string;
      permissions: Array<{ permission: { key: string } }>;
    };
  }): AuthenticatedUserProfile {
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      jobTitle: user.jobTitle,
      avatarUrl: user.avatarUrl,
      isActive: user.isActive,
      twoFactorEnabled: user.twoFactorEnabled,
      role: {
        id: user.role.id,
        code: user.role.code as AuthenticatedUserProfile['role']['code'],
        name: user.role.name,
      },
      permissions: user.role.permissions.map((rp) => rp.permission.key),
      lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    };
  }
}
