import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class LoginDto {
  @ApiProperty({ example: 'admin@radhix.com' })
  email!: string;

  @ApiProperty({ example: 'ChangeMe@Radhix2026!' })
  password!: string;

  @ApiPropertyOptional({ example: '123456' })
  totpCode?: string;
}

export class ForgotPasswordDto {
  @ApiProperty({ example: 'admin@radhix.com' })
  email!: string;
}

export class ResetPasswordDto {
  @ApiProperty()
  token!: string;

  @ApiProperty()
  newPassword!: string;
}

export class ChangePasswordDto {
  @ApiProperty()
  currentPassword!: string;

  @ApiProperty()
  newPassword!: string;
}

export class TwoFactorCodeDto {
  @ApiProperty({ example: '123456' })
  code!: string;
}
