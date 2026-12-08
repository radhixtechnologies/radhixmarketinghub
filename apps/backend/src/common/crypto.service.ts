import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

@Injectable()
export class CryptoService {
  private readonly encryptionKey: Buffer;

  constructor(private readonly configService: ConfigService) {
    const rawKey = this.configService.get<string>('ENCRYPTION_KEY') || '';
    if (/^[0-9a-fA-F]{64}$/.test(rawKey)) {
      this.encryptionKey = Buffer.from(rawKey, 'hex');
    } else if (rawKey.length >= 32) {
      this.encryptionKey = crypto.createHash('sha256').update(rawKey).digest();
    } else {
      // Deterministic dev-only fallback derived from JWT_ACCESS_SECRET if ENCRYPTION_KEY not set in test/dev
      const fallback = this.configService.get<string>('JWT_ACCESS_SECRET') || 'radhix-dev-fallback-key-change-me';
      this.encryptionKey = crypto.createHash('sha256').update(fallback).digest();
    }
  }

  encrypt(plaintext: string): string {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.encryptionKey, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
  }

  decrypt(ciphertext: string): string {
    const parts = ciphertext.split(':');
    if (parts.length !== 3) {
      throw new Error('Invalid encrypted payload format');
    }
    const [ivHex, tagHex, dataHex] = parts;
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      this.encryptionKey,
      Buffer.from(ivHex, 'hex'),
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  }

  maskSecret(secret: string | null | undefined, visibleSuffix = 4): string {
    if (!secret) return '';
    if (secret.length <= visibleSuffix) return '****';
    return `****${secret.slice(-visibleSuffix)}`;
  }

  sha256(value: string): string {
    return crypto.createHash('sha256').update(value).digest('hex');
  }

  randomToken(bytes = 32): string {
    return crypto.randomBytes(bytes).toString('hex');
  }

  timingSafeEqualHex(a: string, b: string): boolean {
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  }

  generateTotpSecret(bytes = 20): string {
    const random = crypto.randomBytes(bytes);
    let output = '';
    let bits = 0;
    let value = 0;
    for (const byte of random) {
      value = (value << 8) | byte;
      bits += 8;
      while (bits >= 5) {
        output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
        bits -= 5;
      }
    }
    if (bits > 0) {
      output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
    }
    return output;
  }

  verifyTotp(secretBase32: string, code: string, window = 1): boolean {
    if (!/^\d{6}$/.test(code)) return false;
    const key = this.decodeBase32(secretBase32);
    const currentStep = Math.floor(Date.now() / 1000 / 30);
    for (let offset = -window; offset <= window; offset++) {
      const candidate = this.generateHotp(key, currentStep + offset);
      if (this.timingSafeEqualHex(candidate, code)) {
        return true;
      }
    }
    return false;
  }

  buildOtpAuthUri(email: string, secret: string, issuer = 'Radhix Marketing Hub'): string {
    const label = encodeURIComponent(`${issuer}:${email}`);
    const encodedIssuer = encodeURIComponent(issuer);
    return `otpauth://totp/${label}?secret=${secret}&issuer=${encodedIssuer}&algorithm=SHA1&digits=6&period=30`;
  }

  private generateHotp(key: Buffer, counter: number): string {
    const buf = Buffer.alloc(8);
    buf.writeBigUInt64BE(BigInt(counter));
    const hmac = crypto.createHmac('sha1', key).update(buf).digest();
    const offset = hmac[hmac.length - 1] & 0x0f;
    const binary =
      ((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff);
    return String(binary % 1_000_000).padStart(6, '0');
  }

  private decodeBase32(input: string): Buffer {
    const clean = input.toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
    let bits = 0;
    let value = 0;
    const bytes: number[] = [];
    for (const ch of clean) {
      const idx = BASE32_ALPHABET.indexOf(ch);
      if (idx === -1) continue;
      value = (value << 5) | idx;
      bits += 5;
      if (bits >= 8) {
        bytes.push((value >>> (bits - 8)) & 0xff);
        bits -= 8;
      }
    }
    return Buffer.from(bytes);
  }
}
