import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { AuthenticatedUserProfile } from '@radhix/shared-types';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  twoFactorCodeSchema,
} from '@radhix/validation';
import { CurrentUser, Public, SkipCsrf } from '../common/decorators';
import {
  ACCESS_COOKIE_NAME,
  CSRF_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
} from '../common/guards';
import { CryptoService } from '../common/crypto.service';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  ResetPasswordDto,
  TwoFactorCodeDto,
} from './auth.dto';
import { AuthService } from './auth.service';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
    private readonly cryptoService: CryptoService,
  ) {}

  @Public()
  @Get('csrf')
  getCsrfToken(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const existing = req.cookies?.[CSRF_COOKIE_NAME] as string | undefined;
    const csrfToken = existing || this.cryptoService.randomToken(24);
    res.cookie(CSRF_COOKIE_NAME, csrfToken, {
      ...this.getCookieBaseOptions(),
      httpOnly: false,
      path: '/',
    });
    return { csrfToken };
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.login(body, this.extractMeta(req));

    if (result.requiresTwoFactor) {
      return { requiresTwoFactor: true };
    }

    this.attachAuthCookies(
      res,
      result.accessToken!,
      result.refreshToken!,
      result.csrfToken!,
      result.accessTtlMinutes!,
      result.refreshTtlDays!,
    );

    return {
      requiresTwoFactor: false,
      user: result.user,
      csrfToken: result.csrfToken,
    };
  }

  @Public()
  @SkipCsrf()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const rawRefresh = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    const result = await this.authService.refresh(rawRefresh, this.extractMeta(req));

    this.attachAuthCookies(
      res,
      result.accessToken!,
      result.refreshToken!,
      result.csrfToken!,
      result.accessTtlMinutes!,
      result.refreshTtlDays!,
    );

    return {
      user: result.user,
      csrfToken: result.csrfToken,
    };
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(
    @CurrentUser() user: AuthenticatedUserProfile | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const rawRefresh = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    await this.authService.logout(user?.id, rawRefresh, this.extractMeta(req));
    this.clearAuthCookies(res);
    return { loggedOut: true };
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  async forgotPassword(
    @Body(new ZodValidationPipe(forgotPasswordSchema)) body: ForgotPasswordDto,
    @Req() req: Request,
  ) {
    return this.authService.forgotPassword(body.email, this.extractMeta(req));
  }

  @Public()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  async resetPassword(
    @Body(new ZodValidationPipe(resetPasswordSchema)) body: ResetPasswordDto,
    @Req() req: Request,
  ) {
    return this.authService.resetPassword(body.token, body.newPassword, this.extractMeta(req));
  }

  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  async changePassword(
    @CurrentUser('id') userId: string,
    @Body(new ZodValidationPipe(changePasswordSchema)) body: ChangePasswordDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.changePassword(userId, body, this.extractMeta(req));
    this.clearAuthCookies(res);
    return result;
  }

  @Get('me')
  me(@CurrentUser() user: AuthenticatedUserProfile) {
    return { user };
  }

  @Get('login-history')
  getLoginHistory(@CurrentUser('id') userId: string) {
    return this.authService.getLoginHistory(userId);
  }

  @Get('sessions')
  getSessions(@CurrentUser('id') userId: string) {
    return this.authService.getActiveSessions(userId);
  }

  @Delete('sessions/:id')
  revokeSession(@CurrentUser('id') userId: string, @Param('id') sessionId: string) {
    return this.authService.revokeSession(userId, sessionId);
  }

  @Post('2fa/setup')
  setupTwoFactor(@CurrentUser('id') userId: string) {
    return this.authService.setupTwoFactor(userId);
  }

  @Post('2fa/enable')
  @HttpCode(HttpStatus.OK)
  enableTwoFactor(
    @CurrentUser('id') userId: string,
    @Body(new ZodValidationPipe(twoFactorCodeSchema)) body: TwoFactorCodeDto,
    @Req() req: Request,
  ) {
    return this.authService.enableTwoFactor(userId, body.code, this.extractMeta(req));
  }

  @Post('2fa/disable')
  @HttpCode(HttpStatus.OK)
  disableTwoFactor(
    @CurrentUser('id') userId: string,
    @Body(new ZodValidationPipe(twoFactorCodeSchema)) body: TwoFactorCodeDto,
    @Req() req: Request,
  ) {
    return this.authService.disableTwoFactor(userId, body.code, this.extractMeta(req));
  }

  private attachAuthCookies(
    res: Response,
    accessToken: string,
    refreshToken: string,
    csrfToken: string,
    accessTtlMinutes: number,
    refreshTtlDays: number,
  ): void {
    const base = this.getCookieBaseOptions();
    res.cookie(ACCESS_COOKIE_NAME, accessToken, {
      ...base,
      httpOnly: true,
      path: '/',
      maxAge: accessTtlMinutes * 60 * 1000,
    });
    res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
      ...base,
      httpOnly: true,
      path: '/api/v1/auth',
      maxAge: refreshTtlDays * 24 * 60 * 60 * 1000,
    });
    res.cookie(CSRF_COOKIE_NAME, csrfToken, {
      ...base,
      httpOnly: false,
      path: '/',
      maxAge: refreshTtlDays * 24 * 60 * 60 * 1000,
    });
  }

  private clearAuthCookies(res: Response): void {
    const base = this.getCookieBaseOptions();
    res.clearCookie(ACCESS_COOKIE_NAME, { ...base, path: '/' });
    res.clearCookie(REFRESH_COOKIE_NAME, { ...base, path: '/api/v1/auth' });
    res.clearCookie(CSRF_COOKIE_NAME, { ...base, path: '/' });
  }

  private getCookieBaseOptions(): {
    sameSite: 'lax';
    secure: boolean;
    domain?: string;
  } {
    const rawDomain = this.configService.get<string>('COOKIE_DOMAIN')?.trim();
    const domain =
      rawDomain && rawDomain !== 'localhost' && rawDomain !== '127.0.0.1'
        ? rawDomain
        : undefined;
    return {
      sameSite: 'lax',
      secure: this.isSecureCookie(),
      ...(domain ? { domain } : {}),
    };
  }

  private isSecureCookie(): boolean {
    return this.configService.get<string>('COOKIE_SECURE') === 'true';
  }

  private extractMeta(req: Request): { ipAddress?: string; userAgent?: string } {
    return {
      ipAddress: req.ip || (req.headers['x-forwarded-for'] as string | undefined),
      userAgent: req.headers['user-agent'],
    };
  }
}
