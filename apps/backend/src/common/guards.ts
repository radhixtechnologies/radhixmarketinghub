import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { AuthenticatedUserProfile, PermissionKey } from '@radhix/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { CryptoService } from './crypto.service';
import { IS_PUBLIC_KEY, PERMISSIONS_KEY, SKIP_CSRF_KEY } from './decorators';

export const ACCESS_COOKIE_NAME = 'radhix_access_token';
export const REFRESH_COOKIE_NAME = 'radhix_refresh_token';
export const CSRF_COOKIE_NAME = 'radhix_csrf_token';

interface JwtPayload {
  sub: string;
  email: string;
  sessionId?: string;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUserProfile }>();
    const token = this.extractToken(request);

    if (!token) {
      throw new UnauthorizedException({
        code: 'AUTH_REQUIRED',
        message: 'Authentication required',
      });
    }

    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(token, {
        secret: this.configService.get<string>('JWT_ACCESS_SECRET') || 'dev-access-secret',
      });
    } catch {
      throw new UnauthorizedException({
        code: 'TOKEN_INVALID',
        message: 'Session expired or invalid token',
      });
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: {
        role: {
          include: {
            permissions: {
              include: {
                permission: true,
              },
            },
          },
        },
      },
    });

    if (!user || !user.isActive || user.deletedAt) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_DISABLED',
        message: 'Account is deactivated or unavailable',
      });
    }

    const permissions = user.role.permissions.map((rp) => rp.permission.key);
    request.user = {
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
      permissions,
      lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    };

    return true;
  }

  private extractToken(request: Request): string | null {
    const cookieToken = request.cookies?.[ACCESS_COOKIE_NAME] as string | undefined;
    if (cookieToken) {
      return cookieToken;
    }

    const authHeader = request.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      return authHeader.slice(7).trim();
    }
    return null;
  }
}

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<PermissionKey[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!required || required.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{ user?: AuthenticatedUserProfile }>();
    const user = request.user;
    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }

    const granted = new Set(user.permissions);
    const missing = required.filter((perm) => !granted.has(perm));

    if (missing.length > 0) {
      throw new ForbiddenException({
        code: 'INSUFFICIENT_PERMISSIONS',
        message: 'You do not have permission to perform this action',
        details: { missing },
      });
    }

    return true;
  }
}

@Injectable()
export class CsrfGuard implements CanActivate {
  private static readonly SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

  constructor(
    private readonly reflector: Reflector,
    private readonly cryptoService: CryptoService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const skipCsrf = this.reflector.getAllAndOverride<boolean>(SKIP_CSRF_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (skipCsrf || isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    if (CsrfGuard.SAFE_METHODS.has(request.method.toUpperCase())) {
      return true;
    }

    // If authenticating purely with Bearer header (e.g. automated API tests or Swagger) without cookie, allow
    const hasCookieAuth = Boolean(request.cookies?.[ACCESS_COOKIE_NAME]);
    const hasBearerAuth = Boolean(request.headers.authorization?.startsWith('Bearer '));
    if (!hasCookieAuth && hasBearerAuth) {
      return true;
    }

    const cookieToken = request.cookies?.[CSRF_COOKIE_NAME] as string | undefined;
    const headerToken = request.headers['x-csrf-token'] as string | undefined;

    if (!cookieToken || !headerToken || !this.cryptoService.timingSafeEqualHex(cookieToken, headerToken)) {
      throw new ForbiddenException({
        code: 'CSRF_INVALID',
        message: 'Invalid or missing CSRF token',
      });
    }

    return true;
  }
}
